package com.paisaa.tracker.ui

import androidx.compose.foundation.text.TextAutoSize
import androidx.compose.ui.unit.em
import androidx.compose.runtime.getValue
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.withStyle
import kotlin.math.roundToLong
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.paisaa.tracker.data.categoryColor
import com.paisaa.tracker.data.fmtINR
import com.paisaa.tracker.data.fmtINRCompact
import com.paisaa.tracker.data.Privacy
import com.paisaa.tracker.data.fmtMonthKey
import kotlin.math.abs
import kotlin.math.max

val p: Palette @Composable get() = LocalPalette.current
val fonts: Fonts @Composable get() = LocalFonts.current

enum class Tint { Plain, Sage, Peach, Lavender, Blue }

@Composable
fun Tint.color(): Color? = when (this) {
    // cool washes only: mint, sky, periwinkle, aqua
    Tint.Plain -> null; Tint.Sage -> Color(0xFF8ED9BC); Tint.Peach -> Color(0xFF8FC0F4)
    Tint.Lavender -> Color(0xFFA9B4F3); Tint.Blue -> Color(0xFF8CD7E6)
}

// Type scale — the only sizes used in the app.
// Hierarchy (from the reference): screen title 26 semibold · hero number 40 bold · card title 16 semibold ·
// body 15 medium · label 13 regular grey · meta 12 regular grey. Money uses the same sans with tabular figures.
@Composable fun labelStyle() = TextStyle(fontFamily = fonts.body, fontSize = 14.sp, fontWeight = FontWeight.Normal, color = p.text2)
@Composable fun bodyStyle() = TextStyle(fontFamily = fonts.body, fontSize = 16.sp, fontWeight = FontWeight.Medium, color = p.text)
@Composable fun metaStyle() = TextStyle(fontFamily = fonts.body, fontSize = 13.sp, fontWeight = FontWeight.Normal, color = p.text3)
@Composable fun moneyStyle(size: Int = 16) = TextStyle(fontFamily = fonts.body, fontSize = size.sp, fontWeight = FontWeight.SemiBold,
    color = p.text, fontFeatureSettings = "tnum")

/** Glass card. */
@Composable
fun SoftCard(modifier: Modifier = Modifier, padding: Dp = 22.dp, onClick: (() -> Unit)? = null, content: @Composable ColumnScope.() -> Unit) {
    Column(modifier.fillMaxWidth().glass().then(if (onClick != null) Modifier.pressable(onClick) else Modifier).padding(padding), content = content)
}

@Composable
fun CardTitle(text: String, action: (@Composable () -> Unit)? = null) {
    Row(Modifier.fillMaxWidth().height(40.dp).padding(bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        FitText(text, displayStyle(18), Modifier.weight(1f))
        action?.invoke()
    }
}

/** Screen title: one line, auto-shrinks. */
@Composable
fun ScreenTitle(text: String, trailing: (@Composable () -> Unit)? = null) {
    Row(Modifier.fillMaxWidth().height(64.dp), verticalAlignment = Alignment.CenterVertically) {
        FitText(text, displayStyle(32, FontWeight.Bold), Modifier.weight(1f))
        trailing?.invoke()
    }
}

@Composable
fun SectionHeader(title: String, action: String? = null, onAction: (() -> Unit)? = null) {
    Row(Modifier.fillMaxWidth().height(48.dp).padding(top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        FitText(title, displayStyle(19), Modifier.weight(1f))
        if (action != null) Row(Modifier.clip(RoundedCornerShape(Dim.radiusSm)).pressable({ onAction?.invoke() }).padding(horizontal = 8.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically) {
            FitText(action, labelStyle().copy(color = p.text3))
            AnimatedIcon(Glyph.ChevronRight, 14.dp, p.text3)
        }
    }
}

/** Stat tile: glass with a colour wash; label + value each on one line. */
@Composable
fun StatTile(label: String, value: String, tint: Tint, modifier: Modifier = Modifier, valueColor: Color = p.text, sub: String? = null) {
    Column(modifier.height(if (sub != null) 118.dp else 100.dp).glass(RoundedCornerShape(Dim.radius), elevation = 0.dp)
        .padding(horizontal = 18.dp, vertical = 18.dp), verticalArrangement = Arrangement.SpaceBetween) {
        FitText(label, labelStyle())
        FitText(value, displayStyle(26, FontWeight.Bold).copy(color = valueColor, fontFeatureSettings = "tnum"))
        if (sub != null) FitText(sub, metaStyle())
    }
}

private val CATEGORY_EMOJI = mapOf(
    "Food" to "🍔", "Lunch" to "🍱", "Eve Snacks" to "☕", "Grocery" to "🛒", "Groceries" to "🛒",
    "Shopping" to "🛍️", "Bills" to "⚡", "Rent" to "🏠", "Travel" to "✈️", "Trip" to "🧳",
    "Transport" to "🚕", "Petrol" to "⛽", "Investments" to "📈", "Credit Card Bill" to "💳",
    "For Me" to "🎁", "For Others" to "🤝", "Family" to "👨‍👩‍👧", "Date" to "❤️", "Leisure" to "🎬",
    "Misc" to "💸", "ATM Withdrawl" to "🏧", "House Building" to "🧱", "Salary" to "💰",
    "Paycheck" to "💰", "Refund" to "↩️", "Cashback" to "💸", "Dividend" to "📈", "From Friends" to "🤝",
    "Self Transfer" to "🔁",
)

/** Same lookup as the web's catEmoji: the user's own emoji from Settings, then the defaults. */
fun categoryEmoji(cat: String?): String {
    if (cat == null) return "💸"
    val v = com.paisaa.tracker.data.Vocab.current
    val own = v?.let { (it.expense + it.income).firstOrNull { l -> l.label == cat }?.emoji }
    return own?.takeIf { it.isNotBlank() } ?: CATEGORY_EMOJI[cat] ?: "💸"
}

/** Category badge: the 3D icon for its emoji, or the emoji on a soft tint when no render exists yet. */
@Composable
fun CategoryIcon(category: String?, size: Dp = 40.dp) {
    LaunchedEffect(Unit) { runCatching { com.paisaa.tracker.data.Vocab.load() } }
    EmojiBadge(categoryEmoji(category), size)
}

/** 3D icon chosen by emoji key. Every emoji maps to a render, so no emoji or line icon is ever drawn here. */
@Composable
fun EmojiBadge(emoji: String, size: Dp) = Icon3DImage(icon3d(emoji), size)

/** One ledger row: icon, title, meta line, signed amount + balance. Fixed height, nothing wraps. */
@Composable
fun TxnRow(title: String, category: String?, mode: String?, amount: Double, credit: Boolean, balance: Double? = null, onClick: (() -> Unit)? = null) {
    Row(
        Modifier.fillMaxWidth().height(78.dp).clip(RoundedCornerShape(18.dp)).then(if (onClick != null) Modifier.pressable(onClick) else Modifier)
            .padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        CategoryIcon(category, 48.dp)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            FitText(title, bodyStyle(), min = 15.sp)
            FitText(listOfNotNull(category, mode?.takeIf { it.isNotBlank() }).joinToString("  ·  "), metaStyle(), min = 10.sp)
        }
        Spacer(Modifier.width(10.dp))
        Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(3.dp)) {
            FitText((if (credit) "+" else "−") + fmtINR(abs(amount)), moneyStyle().copy(color = if (credit) p.success else p.text), align = TextAlign.End)
            if (balance != null) FitText(fmtINRCompact(balance), metaStyle(), align = TextAlign.End)
        }
    }
}

/** ‹ Jul 2026 › glass pill. [months] newest-first. */
@Composable
fun MonthNav(months: List<String>, month: String, onChange: (String) -> Unit, modifier: Modifier = Modifier) {
    val i = months.indexOf(month)
    Row(modifier.height(48.dp), verticalAlignment = Alignment.CenterVertically) {
        val prev = i in 0 until months.size - 1; val next = i > 0
        Box(Modifier.size(40.dp).clip(CircleShape).pressable({ if (prev) onChange(months[i + 1]) }, prev), contentAlignment = Alignment.Center) {
            AnimatedIcon(Glyph.Back, 18.dp, if (prev) p.text else p.text3)
        }
        FitText(fmtMonthKey(month), bodyStyle().copy(fontWeight = FontWeight.SemiBold), Modifier.weight(1f), align = TextAlign.Center)
        Box(Modifier.size(40.dp).clip(CircleShape).pressable({ if (next) onChange(months[i - 1]) }, next), contentAlignment = Alignment.Center) {
            AnimatedIcon(Glyph.ChevronRight, 18.dp, if (next) p.text else p.text3)
        }
    }
}

/**
 * Grouped list panel (reference style): one frosted card holding many rows, separated by inset hairlines,
 * instead of every row floating as its own card.
 */
@Composable
fun <T> Group(items: List<T>, modifier: Modifier = Modifier, inset: Dp = 76.dp, row: @Composable (T) -> Unit) {
    Column(modifier.fillMaxWidth().glass(RoundedCornerShape(Dim.radius)).padding(vertical = 8.dp)) {
        items.forEachIndexed { i, it ->
            row(it)
            if (i < items.lastIndex) Box(Modifier.padding(start = inset, end = 16.dp).fillMaxWidth().height(1.dp).background(p.border.copy(alpha = 0.7f)))
        }
    }
}

/** Small section label above a group (e.g. a date). */
@Composable
fun GroupLabel(text: String) = FitText(text, labelStyle().copy(color = p.text2, fontWeight = FontWeight.Medium, fontSize = 13.sp),
    Modifier.padding(start = 8.dp, top = 6.dp))

@Composable
fun ErrorBox(message: String, onRetry: () -> Unit) {
    Column(Modifier.fillMaxWidth().glass().padding(20.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Mascot(88.dp)
        FitText(message, bodyStyle().copy(color = p.text2), align = TextAlign.Center)
        GlassButton("Retry", onRetry, tone = Tone.Plain, icon = Glyph.Refresh)
    }
}

@Composable
fun EmptyNote(text: String) = FitText(text, labelStyle().copy(color = p.text3), Modifier.fillMaxWidth().padding(vertical = 12.dp), align = TextAlign.Center)

/** Kept for places that need a bare spinner-free wait (screens use skeletons instead). */
@Composable
fun LoadingBox(modifier: Modifier = Modifier.fillMaxWidth()) = Box(modifier) { SkeletonScreen(tiles = false, chart = false, rows = 3) }

// ── Charts (one visual language) ──────────────────────────────────────────────
// Smooth curves, capsule bars, a thin ring donut, baselines only. Everything grows in on first show.

@Composable
private fun rememberGrow(key: Any?): Animatable<Float, *> {
    val a = remember(key) { Animatable(0f) }
    LaunchedEffect(key) { a.animateTo(1f, tween(700, easing = FastOutSlowInEasing)) }
    return a
}

private fun smooth(points: List<Offset>): Path = Path().apply {
    if (points.isEmpty()) return@apply
    moveTo(points[0].x, points[0].y)
    for (i in 1 until points.size) {
        val a = points[i - 1]; val b = points[i]
        val mx = (a.x + b.x) / 2
        cubicTo(mx, a.y, mx, b.y, b.x, b.y)
    }
}

@Composable
fun Sparkline(data: List<Double>, modifier: Modifier = Modifier.fillMaxWidth().height(72.dp), color: Color = p.accent) {
    if (data.size < 2) return
    val grow = rememberGrow(data)
    Canvas(modifier) {
        val mx = data.max(); val mn = data.min(); val span = max(mx - mn, 1.0)
        val pts = data.mapIndexed { i, v -> Offset(i * size.width / (data.size - 1), (size.height - 8f) - ((v - mn) / span).toFloat() * (size.height - 16f) * grow.value) }
        val line = smooth(pts)
        drawPath(Path().apply { addPath(line); lineTo(size.width, size.height); lineTo(0f, size.height); close() },
            Brush.verticalGradient(listOf(color.copy(alpha = 0.28f), Color.Transparent)))
        drawPath(line, color, style = Stroke(width = 2.5.dp.toPx(), cap = StrokeCap.Round))
        drawCircle(color.copy(alpha = 0.25f), 8.dp.toPx(), pts.last())
        drawCircle(color, 4.dp.toPx(), pts.last())
    }
}

/** Income vs expense per month as capsule bars. */
@Composable
fun FlowBars(months: List<String>, income: List<Double>, expenses: List<Double>) {
    if (months.isEmpty()) return
    val inc = p.accent; val exp = p.expenseBar; val base = p.border
    val maxV = max((income + expenses).maxOrNull() ?: 1.0, 1.0)
    val grow = rememberGrow(months)
    Column {
        val measurer = androidx.compose.ui.text.rememberTextMeasurer()
        val axisStyle = metaStyle().copy(fontSize = 10.sp)
        Canvas(Modifier.fillMaxWidth().height(190.dp)) {
            val axisW = 40.dp.toPx()
            val n = months.size; val group = (size.width - axisW) / n
            val bw = (group * 0.26f).coerceAtMost(10.dp.toPx())
            val dots = androidx.compose.ui.graphics.PathEffect.dashPathEffect(floatArrayOf(3.dp.toPx(), 5.dp.toPx()))
            for (k in 0..4) {
                val gy = size.height - size.height * k / 4f
                drawLine(base, Offset(0f, gy), Offset(size.width - axisW, gy), 1.dp.toPx(), pathEffect = if (k == 0) null else dots)
                val t = measurer.measure(fmtINRCompact(maxV * k / 4), axisStyle)
                if (!Privacy.hidden) drawText(t, topLeft = Offset(size.width - axisW + 8.dp.toPx(), (gy - t.size.height / 2f).coerceIn(0f, size.height - t.size.height)))
            }
            for (i in 0 until n) {
                val cx = group * i + group / 2
                val ih = max((income[i] / maxV).toFloat() * size.height * grow.value, bw)
                val eh = max((expenses[i] / maxV).toFloat() * size.height * grow.value, bw)
                drawRoundRect(inc, Offset(cx - bw - 2f, size.height - ih), Size(bw, ih), CornerRadius(bw / 2))
                drawRoundRect(exp, Offset(cx + 2f, size.height - eh), Size(bw, eh), CornerRadius(bw / 2))
            }
        }
        Row(Modifier.fillMaxWidth().padding(top = 8.dp, end = 40.dp)) {
            months.forEach { FitText(fmtMonthKey(it).take(3), metaStyle().copy(fontSize = 10.sp), Modifier.weight(1f), min = 7.sp, align = TextAlign.Center) }
        }
        Row(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(16.dp)) { LegendDot(inc, "Income"); LegendDot(exp, "Expenses") }
    }
}

@Composable
fun LegendDot(color: Color, label: String, value: String? = null, modifier: Modifier = Modifier) {
    Row(modifier.height(22.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(8.dp).clip(CircleShape).background(color))
        Spacer(Modifier.width(8.dp))
        FitText(label, labelStyle().copy(color = p.text), if (value != null) Modifier.weight(1f) else Modifier)
        if (value != null) FitText(value, moneyStyle(12).copy(color = p.text2), align = TextAlign.End)
    }
}

/** Thin ring donut with the total in the middle and a legend (top 6). */
/**
 * Modern progress bar: tinted track in the bar's own hue, gradient fill that grows in, optional target tick.
 * [fraction] is clamped to 0..1; pass [target] (0..1) to mark a goal on the track.
 */
@Composable
fun ProgressBar(fraction: Float, color: Color, modifier: Modifier = Modifier, height: Dp = 10.dp, target: Float? = null) {
    val f by androidx.compose.animation.core.animateFloatAsState(fraction.coerceIn(0f, 1f),
        androidx.compose.animation.core.tween(700, easing = androidx.compose.animation.core.CubicBezierEasing(0.16f, 1f, 0.3f, 1f)))
    val hi = androidx.compose.ui.graphics.lerp(color, Color.White, 0.28f)
    Canvas(modifier.fillMaxWidth().height(height)) {
        val r = CornerRadius(size.height / 2)
        drawRoundRect(color.copy(alpha = 0.14f), cornerRadius = r)
        val w = size.width * f
        if (w > 0f) drawRoundRect(Brush.horizontalGradient(listOf(hi, color), 0f, w.coerceAtLeast(size.height)),
            size = Size(w.coerceAtLeast(size.height), size.height), cornerRadius = r)
        target?.let { t ->
            val x = size.width * t.coerceIn(0f, 1f)
            drawLine(color.copy(alpha = 0.9f), Offset(x, -size.height * 0.35f), Offset(x, size.height * 1.35f), strokeWidth = 2.dp.toPx(), cap = StrokeCap.Round)
        }
    }
}

/** Category spend: donut with the total in the middle, then full-width rows (3D icon, name, amount, share bar). */
@Composable
fun CategoryDonut(items: List<Pair<String, Double>>, sizeDp: Dp = 184.dp) {
    val data = items.filter { it.second > 0 }.sortedByDescending { it.second }
    val total = data.sumOf { it.second }
    if (total <= 0) { EmptyNote("Nothing spent this month. Suspicious, but okay."); return }
    val grow = rememberGrow(data)
    // Fold the tail into "Other" only when that hides two or more slices; one leftover keeps its own name.
    val keep = if (data.size <= 7) data.size else 6
    val top = data.take(keep)
    val rest = data.drop(keep).sumOf { it.second }
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(sizeDp), contentAlignment = Alignment.Center) {
            val colors = data.map { Color(categoryColor(it.first)) }
            Canvas(Modifier.fillMaxSize()) {
                val stroke = size.minDimension * 0.10f
                val inset = stroke / 2
                var start = -90f
                data.forEachIndexed { i, (_, v) ->
                    val sweep = (v / total * 360 * grow.value).toFloat()
                    if (sweep > 4f) drawArc(colors[i], start + 2f, sweep - 4f, false, Offset(inset, inset), Size(size.width - stroke, size.height - stroke),
                        style = Stroke(stroke, cap = StrokeCap.Round))
                    start += sweep
                }
            }
            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp)) {
                FitText(fmtINRCompact(total), displayStyle(26, FontWeight.Bold), Modifier.padding(horizontal = 28.dp), align = TextAlign.Center)
                FitText("spent", metaStyle(), align = TextAlign.Center)
            }
        }
        Spacer(Modifier.height(22.dp))
        Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            top.forEach { (cat, v) -> ShareRow(cat, v, total) }
            if (rest > 0) ShareRow("Other", rest, total)
        }
    }
}

@Composable
private fun ShareRow(cat: String, v: Double, total: Double) {
    val c = Color(categoryColor(cat))
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        CategoryIcon(cat, 36.dp)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(7.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                FitText(cat, bodyStyle(), Modifier.weight(1f), min = 14.sp)
                Spacer(Modifier.width(10.dp))
                FitText(fmtINRCompact(v), moneyStyle(15))
                FitText("  ${(v / total * 100).roundToLong()}%", metaStyle().copy(fontFeatureSettings = "tnum"))
            }
            ProgressBar((v / total).toFloat(), c, height = 6.dp)
        }
    }
}

// ── Reference-style pieces ────────────────────────────────────────────────────

/**
 * "₹12,480" big and bold with ".50" smaller and lighter. Shrinks to fit its width (sizes are in em, so the
 * paise scale with the rupees); [size] is the largest it gets.
 */
@Composable
fun HeroAmount(value: Double, size: Int = 40, color: Color = p.text, decimals: Boolean = true, modifier: Modifier = Modifier) {
    val whole = fmtINR(kotlin.math.floor(abs(value)) * (if (value < 0) -1 else 1))
    val decimals = decimals && !Privacy.hidden
    val paise = ((abs(value) * 100).roundToLong() % 100).toString().padStart(2, '0')
    val muted = p.text3
    androidx.compose.foundation.text.BasicText(
        androidx.compose.ui.text.buildAnnotatedString {
            append(whole)
            if (decimals) withStyle(androidx.compose.ui.text.SpanStyle(fontSize = 0.5.em, fontWeight = FontWeight.Medium, color = muted)) { append(".$paise") }
        },
        modifier,
        style = TextStyle(fontFamily = fonts.body, fontSize = size.sp, fontWeight = FontWeight.Bold, color = color, letterSpacing = (-0.02).em, fontFeatureSettings = "tnum"),
        maxLines = 1,
        autoSize = TextAutoSize.StepBased(minFontSize = 20.sp, maxFontSize = size.sp, stepSize = 1.sp),
    )
}

/** "▾ 12% less than last month" — green when good, red when not. */
@Composable
fun Delta(text: String, good: Boolean, up: Boolean) {
    val c = if (good) p.success else p.danger
    Row(verticalAlignment = Alignment.CenterVertically) {
        AnimatedIcon(Glyph.ChevronDown, 14.dp, c, modifier = Modifier.graphicsLayer { rotationZ = if (up) 180f else 0f })
        Spacer(Modifier.width(4.dp))
        FitText(text, labelStyle().copy(color = c, fontWeight = FontWeight.Medium))
    }
}

/**
 * Line chart in the reference style: crisp polyline, pale gradient fill, dotted gridlines, y labels on the
 * right, x labels underneath, and the high / low points marked with labelled green / red dots.
 */
@Composable
fun LineChart(values: List<Double>, labels: List<String>, modifier: Modifier = Modifier.fillMaxWidth(), height: Dp = 200.dp,
              format: (Double) -> String = { fmtINRCompact(it) }, secondary: List<Double>? = null, target: Double? = null,
              markEnd: Boolean = false) {
    if (values.size < 2) return
    val line = p.accent; val grid = p.border; val up = p.success; val down = p.danger; val axis = p.text3
    val grow = rememberGrow(values)
    val all = values + secondary.orEmpty() + listOfNotNull(target)
    val mx = all.max(); val mn = all.min()
    val top = mx + (mx - mn).coerceAtLeast(1.0) * 0.18; val bottom = (mn - (mx - mn) * 0.12).coerceAtLeast(0.0).let { if (mn < 0) mn * 1.1 else it }
    val iMax = values.indexOf(values.max()); val iMin = values.indexOf(values.min())
    val measurer = androidx.compose.ui.text.rememberTextMeasurer()
    val axisStyle = metaStyle().copy(fontSize = 10.sp, color = axis)
    val hiStyle = metaStyle().copy(fontSize = 10.5.sp, color = up, fontWeight = FontWeight.SemiBold)
    val loStyle = metaStyle().copy(fontSize = 10.5.sp, color = down, fontWeight = FontWeight.SemiBold)
    Column(modifier) {
        Canvas(Modifier.fillMaxWidth().height(height)) {
            val axisW = 40.dp.toPx()
            val w = size.width - axisW; val h = size.height
            val y = { v: Double -> (h - ((v - bottom) / (top - bottom)).toFloat() * h * grow.value) }
            val x = { i: Int -> i * w / (values.size - 1) }
            // dotted gridlines + right-hand labels
            val dots = androidx.compose.ui.graphics.PathEffect.dashPathEffect(floatArrayOf(3.dp.toPx(), 5.dp.toPx()))
            for (k in 0..4) {
                val v = bottom + (top - bottom) * k / 4
                val gy = h - h * k / 4f
                drawLine(grid, Offset(0f, gy), Offset(w, gy), 1.dp.toPx(), pathEffect = dots)
                if (!Privacy.hidden) {
                    val t = measurer.measure(format(v), axisStyle)
                    drawText(t, topLeft = Offset(w + 8.dp.toPx(), (gy - t.size.height / 2f).coerceIn(0f, h - t.size.height)))
                }
            }
            target?.let { t ->
                drawLine(down.copy(alpha = 0.8f), Offset(0f, y(t)), Offset(w, y(t)), 1.4.dp.toPx(),
                    pathEffect = androidx.compose.ui.graphics.PathEffect.dashPathEffect(floatArrayOf(8.dp.toPx(), 6.dp.toPx())))
            }
            secondary?.let { sec ->
                val sp = Path().apply { sec.forEachIndexed { i, v -> val pt = Offset(x(i), y(v)); if (i == 0) moveTo(pt.x, pt.y) else lineTo(pt.x, pt.y) } }
                drawPath(sp, axis, style = Stroke(1.5.dp.toPx(), pathEffect = androidx.compose.ui.graphics.PathEffect.dashPathEffect(floatArrayOf(5.dp.toPx(), 5.dp.toPx()))))
            }
            val pts = values.mapIndexed { i, v -> Offset(x(i), y(v)) }
            val path = Path().apply { pts.forEachIndexed { i, pt -> if (i == 0) moveTo(pt.x, pt.y) else lineTo(pt.x, pt.y) } }
            drawPath(Path().apply { addPath(path); lineTo(w, h); lineTo(0f, h); close() },
                Brush.verticalGradient(listOf(line.copy(alpha = 0.22f), line.copy(alpha = 0.02f))))
            drawPath(path, line, style = Stroke(width = 1.8.dp.toPx(), join = androidx.compose.ui.graphics.StrokeJoin.Round))
            // high / low markers with labels
            fun marker(i: Int, c: Color, style: TextStyle, above: Boolean) {
                val pt = pts[i]
                drawCircle(Color.White, 5.dp.toPx(), pt); drawCircle(c, 3.5.dp.toPx(), pt)
                if (Privacy.hidden) return
                val t = measurer.measure(format(values[i]), style)
                val lx = (pt.x - t.size.width / 2f).coerceIn(0f, w - t.size.width)
                val ly = if (above) pt.y - t.size.height - 8.dp.toPx() else pt.y + 8.dp.toPx()
                drawText(t, topLeft = Offset(lx, ly.coerceIn(0f, h - t.size.height)))
            }
            if (grow.value >= 1f) {
                if (markEnd) marker(values.lastIndex, line, hiStyle.copy(color = line), true)
                else { marker(iMax, up, hiStyle, true); if (iMin != iMax) marker(iMin, down, loStyle, false) }
            }
        }
        Row(Modifier.fillMaxWidth().padding(top = 8.dp, end = 40.dp)) {
            val step = maxOf(1, labels.size / 5)
            labels.forEachIndexed { i, l ->
                Box(Modifier.weight(1f), contentAlignment = Alignment.Center) {
                    if (i % step == 0 || i == labels.size - 1) FitText(l, axisStyle, align = TextAlign.Center, min = 7.sp)
                }
            }
        }
    }
}
