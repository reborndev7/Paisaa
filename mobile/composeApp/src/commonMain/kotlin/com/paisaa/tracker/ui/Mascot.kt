package com.paisaa.tracker.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.paisaa.tracker.res.Res
import com.paisaa.tracker.res.mascot
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.painterResource

/** The PAISAA piggy bank. Used for the brand (login) and as the face of the AI assistant. */
@Composable
fun Mascot(size: Dp, modifier: Modifier = Modifier) {
    Image(painterResource(Res.drawable.mascot), "Paisaa", modifier.size(size))
}

// Coin slot position inside the mascot artwork (fractions of the image box).
private const val SLOT_X = 0.43f
private const val SLOT_Y = 0.25f
private val Gravity = CubicBezierEasing(0.55f, 0f, 0.9f, 0.6f)

/** Mascot with a ₹ coin that drops into its slot on a loop; the pig dips slightly as each coin lands. */
@Composable
fun MascotCoinDrop(size: Dp, modifier: Modifier = Modifier) {
    val coin = size * 0.16f
    val fall = remember { Animatable(0f) }
    val dip = remember { Animatable(0f) }
    LaunchedEffect(Unit) {
        delay(500)
        while (true) {
            fall.snapTo(0f)
            fall.animateTo(1f, tween(820, easing = Gravity))
            launch { dip.animateTo(1f, tween(90)); dip.animateTo(0f, tween(260, easing = CubicBezierEasing(0.16f, 1f, 0.3f, 1f))) }
            delay(1500)
        }
    }
    Box(modifier.size(size)) {
        // Drawn first so the pig's body hides it as it passes the slot.
        val t = fall.value
        val startY = -coin
        val endY = size * SLOT_Y + coin * 0.2f
        Box(
            Modifier
                .offset(x = size * SLOT_X - coin / 2, y = startY + (endY - startY) * t)
                .size(coin)
                .graphicsLayer {
                    alpha = (t * 6f).coerceAtMost(1f)
                    rotationY = 78f * t          // turns edge-on to fit the slot
                    cameraDistance = 12f * density
                }
                .background(Brush.verticalGradient(listOf(Color(0xFFFFD66B), Color(0xFFF2A922))), CircleShape)
                .border(coin * 0.07f, Color(0xFFD48A12), CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Text("₹", color = Color(0xFF9A5B00), fontSize = (coin.value * 0.5f).sp, fontWeight = FontWeight.Bold, fontFamily = fonts.body)
        }
        Mascot(size, Modifier.graphicsLayer {
            val d = dip.value
            scaleY = 1f - 0.035f * d
            scaleX = 1f + 0.015f * d
            transformOrigin = TransformOrigin(0.5f, 0.92f)
        })
    }
}
