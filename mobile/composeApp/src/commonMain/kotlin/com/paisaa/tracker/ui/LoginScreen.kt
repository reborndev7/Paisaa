package com.paisaa.tracker.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.paisaa.tracker.data.Auth
import com.paisaa.tracker.res.Res
import com.paisaa.tracker.res.arcan
import com.paisaa.tracker.res.pig
import org.jetbrains.compose.resources.painterResource

@Composable
fun LoginScreen(error: String?) {
    Column(
        Modifier.fillMaxSize().background(p.bg).safeDrawingPadding().padding(horizontal = 28.dp, vertical = 24.dp),
    ) {
        Column(Modifier.weight(1f).fillMaxWidth(), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
            Box(Modifier.size(260.dp), contentAlignment = Alignment.Center) {
                Box(
                    Modifier.size(230.dp).clip(CircleShape).background(Color(0xFFEFE9D8)),
                    contentAlignment = Alignment.Center,
                ) {
                    Image(painterResource(Res.drawable.arcan), "Arcan", contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                }
                Badge("₹", "Balance", p.surface, Modifier.align(Alignment.TopStart).offset(y = 18.dp))
                Badge("🌱", "Savings", p.tintSage, Modifier.align(Alignment.TopEnd))
                Badge("✨", "Splurges", p.tintLavender, Modifier.align(Alignment.BottomStart))
                Badge("✈️", "Travel", p.tintPeach, Modifier.align(Alignment.BottomEnd).offset(y = (-14).dp))
            }
            Spacer(Modifier.height(36.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Image(painterResource(Res.drawable.pig), null, Modifier.size(44.dp).clip(RoundedCornerShape(12.dp)))
                Spacer(Modifier.width(10.dp))
                Text("paisaa", style = displayStyle(54, FontWeight.Bold))
            }
            Text("your money, on one page.", fontSize = 16.sp, color = p.text2, modifier = Modifier.padding(top = 12.dp))
            if (error != null) {
                Text(error, color = p.danger, fontSize = 13.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 18.dp))
            }
        }
        Button(
            onClick = { Auth.startLogin() },
            modifier = Modifier.fillMaxWidth().height(56.dp),
            shape = RoundedCornerShape(999.dp),
            colors = ButtonDefaults.buttonColors(containerColor = p.ctaBg, contentColor = p.ctaFg),
        ) {
            Text("G", fontWeight = FontWeight.ExtraBold, fontSize = 17.sp, color = Color(0xFF4285F4))
            Spacer(Modifier.width(10.dp))
            Text("let's get started", fontWeight = FontWeight.Bold, fontSize = 15.5.sp)
        }
    }
}

@Composable
private fun Badge(emoji: String, label: String, bg: Color, modifier: Modifier) {
    Row(
        modifier.clip(RoundedCornerShape(999.dp)).background(bg).border(1.dp, p.border, RoundedCornerShape(999.dp))
            .padding(horizontal = 12.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(emoji, fontSize = 12.sp)
        Spacer(Modifier.width(5.dp))
        Text(label, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, color = p.text)
    }
}
