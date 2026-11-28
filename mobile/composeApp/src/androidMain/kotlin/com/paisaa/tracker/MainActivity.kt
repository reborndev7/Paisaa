package com.paisaa.tracker

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import com.paisaa.tracker.data.Auth

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        Platform.init(this)
        com.paisaa.tracker.ui.AppUpdater.init(this)
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        if (savedInstanceState == null && !handleAuth(intent)) Auth.refresh()
        setContent { App() }
    }

    // singleTask: the browser's paisaa://auth redirect lands here when the app is already running.
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleAuth(intent)
    }

    private fun handleAuth(intent: Intent?): Boolean {
        val data = intent?.data ?: return false
        if (data.scheme != "paisaa" || data.host != "auth") return false
        Auth.handleRedirect(data.toString())
        return true
    }
}
