package com.paisaa.tracker.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.layer.GraphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/**
 * Liquid glass (Apple-style): the surface *refracts* what's behind it rather than just blurring it.
 * The scrolling content is recorded into [Backdrop.layer]; glass surfaces redraw that layer through a lens
 * shader (edge refraction, slight chromatic fringe, vibrancy) and add a specular rim + inner glow.
 */
@Stable
class Backdrop(val layer: GraphicsLayer) {
    var origin by mutableStateOf(Offset.Zero)
}

@Composable
fun rememberBackdrop(): Backdrop {
    val layer = rememberGraphicsLayer()
    return remember(layer) { Backdrop(layer) }
}

/** Put on the content that glass surfaces should refract. */
fun Modifier.backdropSource(b: Backdrop): Modifier = this
    .onGloballyPositioned { b.origin = it.positionInRoot() }
    .drawWithContent {
        b.layer.record { this@drawWithContent.drawContent() }
        drawLayer(b.layer)
    }

/**
 * Platform lens renderer: draws the backdrop region under this element through the refraction shader.
 * [magnify] > 1 zooms the content (used by the selection lens).
 */
@Composable
expect fun LiquidLens(backdrop: Backdrop, cornerRadius: Dp, refraction: Dp, blur: Dp, magnify: Float, modifier: Modifier)

/**
 * A liquid-glass surface: refracted backdrop, faint tint, specular rim and inner glow, then [content].
 */
@Composable
fun LiquidGlass(
    backdrop: Backdrop,
    modifier: Modifier = Modifier,
    cornerRadius: Dp = 999.dp,
    refraction: Dp = 14.dp,
    blur: Dp = 3.dp,
    magnify: Float = 1f,
    tint: Color = Color.Transparent,
    /** 0 = clear lens, 1 = solid frosted body. Content behind stays visible only at the refracting rim. */
    frost: Float = 0.16f,
    content: @Composable BoxScope.() -> Unit = {},
) {
    val dark = p.isDark
    Box(modifier) {
        LiquidLens(backdrop, cornerRadius, refraction, blur, magnify, Modifier.fillMaxSize())
        Canvas(Modifier.fillMaxSize()) {
            val r = minOf(cornerRadius.toPx(), size.minDimension / 2)
            val cr = CornerRadius(r)
            // body tint: barely there, so the refracted scene stays the hero
            drawRoundRect(if (dark) Color(0xFF1C1C1C).copy(alpha = frost) else Color.White.copy(alpha = frost), cornerRadius = cr)
            if (tint != Color.Transparent) drawRoundRect(tint, cornerRadius = cr)
            // inner glow along the top (light hitting the glass), fading downward
            drawRoundRect(Brush.verticalGradient(listOf(Color.White.copy(alpha = if (dark) 0.10f else 0.32f), Color.Transparent), 0f, size.height * 0.55f), cornerRadius = cr)
            // specular rim: bright top-left, dimmer bottom-right
            val w = 1.2.dp.toPx()
            drawRoundRect(
                Brush.linearGradient(
                    listOf(Color.White.copy(alpha = if (dark) 0.55f else 0.95f), Color.White.copy(alpha = 0.10f), Color.White.copy(alpha = if (dark) 0.25f else 0.45f)),
                    Offset.Zero, Offset(size.width, size.height),
                ),
                topLeft = Offset(w / 2, w / 2), size = Size(size.width - w, size.height - w), cornerRadius = CornerRadius(r - w / 2), style = Stroke(w),
            )
            // soft dark edge at the bottom gives the slab thickness
            drawRoundRect(Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = if (dark) 0.25f else 0.06f)), size.height * 0.6f, size.height),
                cornerRadius = cr)
        }
        content()
    }
}
