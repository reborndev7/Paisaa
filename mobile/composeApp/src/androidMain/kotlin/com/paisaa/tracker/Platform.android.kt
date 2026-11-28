package com.paisaa.tracker

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.browser.customtabs.CustomTabsIntent
import java.security.MessageDigest
import java.security.SecureRandom

actual object Platform {
    private lateinit var app: Context
    private val prefs by lazy { app.getSharedPreferences("paisaa", Context.MODE_PRIVATE) }

    fun init(context: Context) { app = context.applicationContext }

    actual fun openUrl(url: String) {
        val uri = Uri.parse(url)
        if (uri.scheme == "http" || uri.scheme == "https") {
            // Custom Tab = real browser, so Google allows sign-in (it blocks embedded WebViews).
            val tab = CustomTabsIntent.Builder().setShowTitle(true).build()
            tab.intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            tab.launchUrl(app, uri)
        } else {
            // mailto:, upi:// and the like go to whichever app handles them (mail app, GPay/PhonePe/Paytm...).
            val chooser = Intent.createChooser(Intent(Intent.ACTION_VIEW, uri), null).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            runCatching { app.startActivity(chooser) }
        }
    }

    actual fun sha256(data: ByteArray): ByteArray = MessageDigest.getInstance("SHA-256").digest(data)

    actual fun secureRandomBytes(size: Int): ByteArray = ByteArray(size).also { SecureRandom().nextBytes(it) }

    // ponytail: app-private SharedPreferences (sandboxed, excluded from backup via allowBackup=false).
    // Move the session id to the Android Keystore if the threat model ever includes rooted devices.
    actual fun getPref(key: String): String? = prefs.getString(key, null)

    actual fun setPref(key: String, value: String?) {
        prefs.edit().apply { if (value == null) remove(key) else putString(key, value) }.apply()
    }
}
