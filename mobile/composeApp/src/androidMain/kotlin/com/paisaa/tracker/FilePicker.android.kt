package com.paisaa.tracker.ui

import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalContext

private const val MAX_BYTES = 10 * 1024 * 1024   // same cap as the server's MAX_UPLOAD_MB default

@Composable
actual fun rememberFilePicker(mimeTypes: List<String>, onPicked: (name: String, bytes: ByteArray?) -> Unit): () -> Unit {
    val ctx = LocalContext.current
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        val name = ctx.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
            if (c.moveToFirst()) c.getString(0) else null
        } ?: "statement"
        val bytes = runCatching {
            ctx.contentResolver.openInputStream(uri)?.use { s -> s.readBytes().takeIf { it.size <= MAX_BYTES } }
        }.getOrNull()
        onPicked(name, bytes)
    }
    return { launcher.launch(mimeTypes.toTypedArray()) }
}
