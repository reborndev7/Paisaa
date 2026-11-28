package com.paisaa.tracker.ui

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/** Moving highlight across a placeholder shape. */
@Composable
fun Modifier.shimmer(shape: Shape = RoundedCornerShape(10.dp)): Modifier {
    val x by rememberInfiniteTransition().animateFloat(-400f, 1400f, infiniteRepeatable(tween(1300, easing = LinearEasing)))
    val base = if (p.isDark) Color.White.copy(alpha = 0.06f) else Color(0xFF3A3258).copy(alpha = 0.07f)
    val hi = if (p.isDark) Color.White.copy(alpha = 0.14f) else Color.White.copy(alpha = 0.9f)
    return clip(shape).background(base).background(Brush.linearGradient(listOf(Color.Transparent, hi, Color.Transparent), Offset(x, 0f), Offset(x + 300f, 120f)))
}

@Composable
fun Bone(width: Dp? = null, height: Dp = 14.dp, modifier: Modifier = Modifier, shape: Shape = RoundedCornerShape(8.dp)) =
    Box((if (width != null) modifier.width(width) else modifier.fillMaxWidth()).height(height).shimmer(shape))

/** A glass card with text-line placeholders. */
@Composable
fun SkeletonCard(lines: Int = 3, height: Dp? = null) {
    Column(Modifier.fillMaxWidth().glass().padding(18.dp).then(if (height != null) Modifier.height(height) else Modifier),
        verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Bone(120.dp, 16.dp)
        repeat(lines) { i -> Bone(height = 12.dp, modifier = Modifier.fillMaxWidth(if (i == lines - 1) 0.6f else 1f)) }
    }
}

/** Placeholder for a list row (icon, two lines, amount). */
@Composable
fun SkeletonRow() {
    Row(Modifier.fillMaxWidth().glass(elevation = 4.dp).padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(40.dp).shimmer(CircleShape))
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Bone(height = 13.dp, modifier = Modifier.fillMaxWidth(0.7f)); Bone(90.dp, 10.dp)
        }
        Spacer(Modifier.width(12.dp))
        Bone(64.dp, 14.dp)
    }
}

@Composable
fun SkeletonTiles(count: Int = 2) {
    Row(horizontalArrangement = Arrangement.spacedBy(Dim.gap)) {
        repeat(count) {
            Column(Modifier.weight(1f).glass(elevation = 4.dp).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Bone(height = 11.dp, modifier = Modifier.fillMaxWidth(0.7f)); Bone(height = 22.dp, modifier = Modifier.fillMaxWidth(0.5f))
            }
        }
    }
}

/** Generic screen skeleton: optional tiles, a chart card, then rows. */
@Composable
fun SkeletonScreen(tiles: Boolean = true, chart: Boolean = true, rows: Int = 5) {
    Column(verticalArrangement = Arrangement.spacedBy(Dim.gap)) {
        if (tiles) SkeletonTiles()
        if (chart) Column(Modifier.fillMaxWidth().glass().padding(18.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Bone(140.dp, 16.dp); Bone(height = 150.dp, shape = RoundedCornerShape(14.dp))
        }
        SkeletonGroup(rows)
    }
}

/** Skeleton for a grouped list panel. */
@Composable
fun SkeletonGroup(rows: Int = 5) {
    Column(Modifier.fillMaxWidth().glass(RoundedCornerShape(Dim.radius)).padding(vertical = 6.dp)) {
        repeat(rows) {
            Row(Modifier.fillMaxWidth().height(66.dp).padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(42.dp).shimmer(CircleShape))
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Bone(height = 13.dp, modifier = Modifier.fillMaxWidth(0.65f)); Bone(90.dp, 10.dp)
                }
                Bone(60.dp, 13.dp)
            }
        }
    }
}
