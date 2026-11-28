package com.paisaa.tracker.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.paisaa.tracker.data.Auth

@Composable
fun LoginScreen(error: String?) {
    Column(Modifier.fillMaxSize().safeDrawingPadding().padding(horizontal = 28.dp, vertical = 24.dp)) {
        Column(Modifier.weight(1f).fillMaxWidth(), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
            MascotCoinDrop(260.dp)
            Spacer(Modifier.height(28.dp))
            FitText("paisaa", displayStyle(56, FontWeight.Bold))
            FitText("Your money, minus the denial.", labelStyle().copy(fontSize = 17.sp), Modifier.padding(top = 8.dp))
            if (error != null) FitText(error, labelStyle().copy(color = p.danger), Modifier.padding(top = 16.dp), align = TextAlign.Center)
        }
        GlassButton("Continue with Google", { Auth.startLogin() }, Modifier.fillMaxWidth().height(Dim.control))
    }
}
