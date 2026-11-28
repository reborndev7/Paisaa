package com.paisaa.tracker

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import com.paisaa.tracker.data.Auth
import com.paisaa.tracker.data.DetectedTxn
import com.paisaa.tracker.data.PendingTxn
import com.paisaa.tracker.ui.PaymentDetect
import kotlinx.serialization.json.Json

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        Platform.init(this)
        com.paisaa.tracker.ui.AppUpdater.init(this)
        PaymentDetect.init(this)
        takeDetected(intent)
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        if (savedInstanceState == null && !handleAuth(intent)) Auth.refresh()
        setContent { App() }
    }

    // singleTask: the browser's paisaa://auth redirect lands here when the app is already running.
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (!handleAuth(intent)) takeDetected(intent)
    }

    /** Opened from the payment popup: hand the detected payment to the Ledger's pre-filled sheet. */
    private fun takeDetected(intent: Intent?) {
        val raw = intent?.getStringExtra(PaymentDetect.EXTRA) ?: return
        intent.removeExtra(PaymentDetect.EXTRA)
        PendingTxn.value = runCatching { Json.decodeFromString<DetectedTxn>(raw) }.getOrNull()
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        PaymentDetect.afterSmsPermission(this)
    }

    // Returning from Android settings: let Settings re-read permission state.
    override fun onResume() { super.onResume(); com.paisaa.tracker.data.ReviewQueue.reload(); com.paisaa.tracker.ui.ResumeTick.value++ }

    private fun handleAuth(intent: Intent?): Boolean {
        val data = intent?.data ?: return false
        if (data.scheme != "paisaa" || data.host != "auth") return false
        Auth.handleRedirect(data.toString())
        return true
    }
}
