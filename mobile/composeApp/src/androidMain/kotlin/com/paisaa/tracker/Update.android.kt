package com.paisaa.tracker.ui

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import com.paisaa.tracker.data.Api
import io.ktor.client.request.prepareGet
import io.ktor.client.statement.bodyAsChannel
import io.ktor.http.contentLength
import io.ktor.http.isSuccess
import io.ktor.utils.io.readAvailable
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File

actual object AppUpdater {
    private lateinit var app: Context
    fun init(context: Context) { app = context.applicationContext }

    private val apk get() = File(app.cacheDir, "updates/paisaa.apk")

    actual val installedVersion: Int
        get() = app.packageManager.getPackageInfo(app.packageName, 0).let {
            if (Build.VERSION.SDK_INT >= 28) it.longVersionCode.toInt() else @Suppress("DEPRECATION") it.versionCode
        }

    actual suspend fun download(url: String, onProgress: (Float) -> Unit): String? = withContext(Dispatchers.IO) {
        try {
            apk.parentFile?.mkdirs()
            apk.delete()
            Api.client.prepareGet(url).execute { resp ->
                if (!resp.status.isSuccess()) error("server returned ${resp.status.value}")
                val total = resp.contentLength() ?: -1L
                val ch = resp.bodyAsChannel()
                val buf = ByteArray(64 * 1024)
                var done = 0L
                apk.outputStream().use { out ->
                    while (true) {
                        val n = ch.readAvailable(buf, 0, buf.size)
                        if (n < 0) break
                        if (n == 0) { if (ch.isClosedForRead) break else continue }
                        out.write(buf, 0, n); done += n
                        if (total > 0) withContext(Dispatchers.Main) { onProgress(done.toFloat() / total) }
                    }
                }
            }
            // An error page or a cut-off download must never reach the installer: an APK is a zip, so it starts "PK".
            val head = ByteArray(2).also { b -> apk.inputStream().use { it.read(b) } }
            if (apk.length() < 500_000 || head[0] != 'P'.code.toByte() || head[1] != 'K'.code.toByte()) error("the file isn't a valid app package")
            null
        } catch (e: Exception) {
            apk.delete()
            e.message ?: "no connection"
        }
    }

    actual fun install(): Boolean = runCatching {
        if (Build.VERSION.SDK_INT >= 26 && !app.packageManager.canRequestPackageInstalls()) {
            // One-time permission: Android requires the user to allow PAISAA to install its own updates.
            app.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${app.packageName}"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            return@runCatching false
        }
        val uri = FileProvider.getUriForFile(app, "${app.packageName}.updates", apk)
        app.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK))
        true
    }.getOrDefault(false)
}
