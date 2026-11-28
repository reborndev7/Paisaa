package com.paisaa.tracker.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.paisaa.tracker.data.Api
import io.ktor.client.request.get
import io.ktor.client.statement.bodyAsText
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable

/** Published next to the website by the release workflow: https://paisaa-tracker.vercel.app/app/version.json */
const val UPDATE_FEED = "https://paisaa-tracker.vercel.app/app/version.json"

@Serializable
data class Release(val versionCode: Int, val versionName: String = "", val url: String)

/** Installs a newer APK over the current one (same signing key → data and sign-in are kept). */
expect object AppUpdater {
    val installedVersion: Int
    /** Downloads [url]; reports 0..1 progress. Returns false on failure. */
    suspend fun download(url: String, onProgress: (Float) -> Unit): Boolean
    /** Hands the downloaded APK to the system installer (asks for the one-time "install unknown apps" permission if needed). */
    fun install()
}

/** Checks the feed on launch; if a newer build exists, offers a one-tap update. */
@Composable
fun UpdatePrompt() {
    var release by remember { mutableStateOf<Release?>(null) }
    var progress by remember { mutableFloatStateOf(-1f) }
    var failed by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    LaunchedEffect(Unit) {
        release = runCatching { Api.json.decodeFromString<Release>(Api.client.get(UPDATE_FEED).bodyAsText()) }.getOrNull()
            ?.takeIf { it.versionCode > AppUpdater.installedVersion }
    }
    val r = release ?: return
    Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.35f)).padding(24.dp), contentAlignment = Alignment.Center) {
        Column(Modifier.fillMaxWidth().glass(RoundedCornerShape(Dim.radius), elevation = 24.dp).padding(22.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                AnimatedIcon(Glyph.Refresh, 22.dp, p.accentDeep)
                FitText("Update available", displayStyle(20))
            }
            FitText("Version ${r.versionName}", labelStyle())
            if (progress >= 0f) LinearProgressIndicator({ progress }, Modifier.fillMaxWidth().height(6.dp), color = p.accent, trackColor = p.border)
            if (failed) FitText("Download failed. Try again.", labelStyle().copy(color = p.danger))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                GlassButton("Later", { release = null }, Modifier.weight(1f), tone = Tone.Plain, enabled = progress < 0f)
                GlassButton(if (progress >= 0f) "Downloading" else "Update", {
                    failed = false; progress = 0f
                    scope.launch {
                        if (AppUpdater.download(r.url) { progress = it }) AppUpdater.install() else failed = true
                        progress = -1f
                    }
                }, Modifier.weight(1.3f), enabled = progress < 0f, icon = Glyph.Check)
            }
        }
    }
}
