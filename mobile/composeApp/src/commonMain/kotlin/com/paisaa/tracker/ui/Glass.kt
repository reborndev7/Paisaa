package com.paisaa.tracker.ui

import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.TextAutoSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private val EaseOutQuart = CubicBezierEasing(0.25f, 1f, 0.5f, 1f)

// ── Design system ────────────────────────────────────────────────
// Glass reads as glass only over something with colour and depth, so the app sits on a slowly drifting
// light field. Surfaces are translucent with a bright top rim (specular edge) fading down the sides, a
// soft coloured shadow, and real backdrop blur where content scrolls underneath (nav bar, sheets).

object Dim {
    val control = 52.dp        // every button, field, select and segmented control
    val chip = 42.dp
    val radius = 18.dp         // cards, panels
    val radiusSm = 12.dp       // buttons, fields, chips, segments
    val gutter = 24.dp         // screen side margin
    val gap = 18.dp            // space between sections
}

/** Calm static canvas: cool tinted neutral with one faint azure wash at the top (gives the nav glass something to bend). */
@Composable
fun LightField(modifier: Modifier = Modifier.fillMaxSize()) {
    val dark = p.isDark
    val top = if (dark) Color(0xFF0F1A2C) else Color(0xFFF1F4F9)
    val bottom = if (dark) Color(0xFF0A1220) else Color(0xFFE6EBF3)
    val wash = if (dark) Color(0xFF1C3A66) else Color(0xFFCFE0F8)
    Canvas(modifier) {
        drawRect(Brush.verticalGradient(listOf(top, bottom)))
        drawRect(Brush.radialGradient(listOf(wash.copy(alpha = if (dark) 0.45f else 0.7f), Color.Transparent),
            Offset(size.width * 0.8f, -size.width * 0.1f), size.width * 1.1f))
    }
}

/** Surface: near-white solid panel, hairline border, small soft shadow. No sheen, no gradient. */
@Composable
fun Modifier.glass(shape: Shape = RoundedCornerShape(Dim.radius), tint: Color? = null, elevation: Dp = 10.dp): Modifier {
    val dark = p.isDark
    val fill = if (dark) Color(0xFF16223A) else Color(0xFFFCFDFE)
    val line = if (dark) Color.White.copy(alpha = 0.07f) else Color(0xFF1B2B45).copy(alpha = 0.07f)
    val shadowColor = if (dark) Color.Black.copy(alpha = 0.5f) else Color(0xFF2A4470).copy(alpha = 0.10f)
    return this
        .then(if (elevation > 0.dp) Modifier.shadow(elevation * 0.6f, shape, ambientColor = shadowColor, spotColor = shadowColor) else Modifier)
        .clip(shape)
        .background(fill)
        .then(if (tint != null) Modifier.background(tint.copy(alpha = if (dark) 0.18f else 0.10f)) else Modifier)
        .border(1.dp, line, shape)
}

/** Primary action / selection fill: flat azure, no gloss. */
@Composable
fun Modifier.liquidAccent(shape: Shape = RoundedCornerShape(Dim.radiusSm), elevation: Dp = 10.dp): Modifier {
    val fill = if (p.isDark) Color(0xFF4A90EE) else Color(0xFF2F74E0)
    val glow = Color(0xFF2F74E0).copy(alpha = 0.28f)
    return this
        .then(if (elevation > 0.dp) Modifier.shadow(elevation * 0.5f, shape, ambientColor = glow, spotColor = glow) else Modifier)
        .clip(shape)
        .background(fill)
}

/** Press feedback shared by every tappable glass element: a quick squash and spring back. */
@Composable
fun Modifier.pressable(onClick: () -> Unit, enabled: Boolean = true): Modifier {
    val src = remember { MutableInteractionSource() }
    val pressed by src.collectIsPressedAsState()
    val s by animateFloatAsState(if (pressed) 0.97f else 1f, tween(if (pressed) 90 else 200, easing = EaseOutQuart))
    return this.scale(s).clickable(src, null, enabled = enabled, onClick = onClick)
}

/** Single line, shrinks to fit instead of wrapping (keeps rows symmetric). */
@Composable
fun FitText(text: String, style: TextStyle, modifier: Modifier = Modifier, min: TextUnit = 9.sp, align: TextAlign = TextAlign.Start) {
    BasicText(
        text, modifier, style = style.copy(textAlign = align), maxLines = 1, overflow = TextOverflow.Ellipsis,
        autoSize = TextAutoSize.StepBased(minFontSize = min, maxFontSize = style.fontSize, stepSize = 0.5.sp),
    )
}

/** Equal-width segmented control with a sliding glass thumb; fixed height, labels never wrap. */
@Composable
fun <T> Segmented(options: List<T>, selected: T, onSelect: (T) -> Unit, label: (T) -> String, modifier: Modifier = Modifier.fillMaxWidth()) {
    val idx = options.indexOf(selected).coerceAtLeast(0)
    BoxWithConstraints(modifier.height(Dim.control).clip(RoundedCornerShape(Dim.radiusSm)).background(if (p.isDark) Color.White.copy(alpha = 0.06f) else Color(0xFF1B2B45).copy(alpha = 0.06f)).padding(4.dp)) {
        val segW = maxWidth / options.size
        val x by animateDpAsState(segW * idx, tween(220, easing = EaseOutQuart))
        Box(Modifier.offset(x = x).width(segW).fillMaxHeight().glass(RoundedCornerShape(Dim.radiusSm - 3.dp), elevation = 3.dp))
        Row(Modifier.fillMaxSize()) {
            options.forEachIndexed { i, o ->
                Box(Modifier.weight(1f).fillMaxHeight().clip(RoundedCornerShape(Dim.radiusSm)).clickable { onSelect(o) }, contentAlignment = Alignment.Center) {
                    FitText(label(o), TextStyle(fontFamily = fonts.body, fontSize = 14.5.sp, fontWeight = if (i == idx) FontWeight.SemiBold else FontWeight.Medium,
                        color = if (i == idx) p.text else p.text2), Modifier.padding(horizontal = 6.dp), align = TextAlign.Center)
                }
            }
        }
    }
}

/** Primary / secondary / danger glass button, fixed control height. */
enum class Tone { Primary, Plain, Danger }

@Composable
fun GlassButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, tone: Tone = Tone.Primary, enabled: Boolean = true,
                icon: Glyph? = null) {
    val fg = when (tone) { Tone.Primary -> Color.White; Tone.Danger -> p.danger; Tone.Plain -> p.text }
    val surface = when {
        tone == Tone.Primary -> if (enabled) Modifier.liquidAccent() else Modifier.clip(RoundedCornerShape(Dim.radiusSm)).background(p.accent.copy(alpha = 0.35f))
        tone == Tone.Danger -> Modifier.glass(RoundedCornerShape(Dim.radiusSm), tint = p.danger, elevation = 6.dp)
        else -> Modifier.glass(RoundedCornerShape(Dim.radiusSm), elevation = 0.dp)
    }
    Row(
        modifier.height(Dim.control).then(surface).pressable(onClick, enabled).padding(horizontal = 18.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center,
    ) {
        if (icon != null) { AnimatedIcon(icon, size = 18.dp, color = fg); Spacer(Modifier.width(8.dp)) }
        FitText(text, TextStyle(fontFamily = fonts.body, fontWeight = FontWeight.SemiBold, fontSize = 16.sp, color = if (enabled || tone == Tone.Primary) fg else p.text3))
    }
}

/** Round glass icon button (44dp), e.g. back, refresh. */
@Composable
fun GlassIconButton(icon: Glyph, onClick: () -> Unit, modifier: Modifier = Modifier, contentDescription: String? = null) {
    Box(modifier.size(48.dp).glass(RoundedCornerShape(Dim.radiusSm), elevation = 0.dp).pressable(onClick), contentAlignment = Alignment.Center) {
        AnimatedIcon(icon, size = 22.dp, color = p.text)
    }
}

/** Glass chip (filters, tags): fixed height, single line. */
@Composable
fun GlassChip(text: String, modifier: Modifier = Modifier, selected: Boolean = false, accent: Color = p.accent, onClick: (() -> Unit)? = null,
              leading: (@Composable () -> Unit)? = null) {
    Row(
        modifier.height(Dim.chip).then(if (selected) Modifier.clip(RoundedCornerShape(Dim.radiusSm)).background(p.text) else Modifier.glass(RoundedCornerShape(Dim.radiusSm), elevation = 0.dp))
            .then(if (onClick != null) Modifier.pressable(onClick) else Modifier).padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (leading != null) { leading(); Spacer(Modifier.width(6.dp)) }
        FitText(text, TextStyle(fontFamily = fonts.body, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = if (selected) p.bg else p.text))
    }
}
