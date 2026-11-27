package com.paisaa.tracker

/** The few things shared code needs from the OS. Android in androidMain; iOS adds its own actual later. */
expect object Platform {
    /** Opens [url] in the system browser tab (Custom Tabs on Android). */
    fun openUrl(url: String)
    fun sha256(data: ByteArray): ByteArray
    fun secureRandomBytes(size: Int): ByteArray
    /** Small app-private key/value store (session id, pending sign-in verifier, theme). */
    fun getPref(key: String): String?
    fun setPref(key: String, value: String?)
}
