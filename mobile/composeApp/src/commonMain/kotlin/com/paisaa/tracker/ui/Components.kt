package com.paisaa.tracker.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.paisaa.tracker.data.catEmoji
import com.paisaa.tracker.data.categoryColor
import com.paisaa.tracker.data.fmtINR
import com.paisaa.tracker.data.fmtINRCompact
import com.paisaa.tracker.data.fmtMonthKey
import kotlin.math.abs
import kotlin.math.max

val p: Palette @Composable get() = LocalPalette.current
val fonts: Fonts @Composable get() = LocalFonts.current

enum class Tint { Plain, Sage, Peach, Lavender, Blue }

@Composable
fun Tint.bg(): Color = when (this) {
    Tint.Plain -> p.surface; Tint.Sage -> p.tintSage; Tint.Peach -> p.tintPeach
    Tint.Lavender -> p.tintLavender; Tint.Blue -> p.tintBlue
}

/** White rounded card with a hairline border (the web's <Card>). */
@Composable
fun SoftCard(modifier: Modifier = Modifier, padding: Dp = 18.dp, onClick: (() -> Unit)? = null, content: @Composable ColumnScope.() -> Unit) {
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(20.dp),
        color = p.surface,
        border = BorderStroke(1.dp, p.border),
        onClick = onClick ?: {},
        enabled = onClick != null,
    ) { Column(Modifier.padding(padding), content = content) }
}

@Composable
fun CardTitle(text: String, action: (@Composable () -> Unit)? = null) {
    Row(Modifier.fillMaxWidth().padding(bottom = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(text, style = displayStyle(17), modifier = Modifier.weight(1f))
        action?.invoke()
    }
}

@Composable
fun SectionHeader(title: String, action: String? = null, onAction: (() -> Unit)? = null) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Bottom) {
        Text(title, style = displayStyle(20), modifier = Modifier.weight(1f))
        if (action != null) TextButton(onClick = { onAction?.invoke() }) {
            Text(action, color = p.accentDeep, fontWeight = FontWeight.Bold, fontSize = 13.5.sp)
        }
    }
}

/** Tinted stat tile: small grey label over a big display number (StatCards on the web). */
@Composable
fun StatTile(label: String, value: String, tint: Tint, modifier: Modifier = Modifier, valueColor: Color = p.text, sub: String? = null) {
    Column(
        modifier.clip(RoundedCornerShape(18.dp)).background(tint.bg()).border(1.dp, p.border.copy(alpha = 0.6f), RoundedCornerShape(18.dp))
            .padding(horizontal = 16.dp, vertical = 16.dp),
    ) {
        Text(label, fontSize = 12.5.sp, color = p.text2, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Spacer(Modifier.height(6.dp))
        Text(value, style = displayStyle(22).copy(color = valueColor), maxLines = 1)
        if (sub != null) Text(sub, fontSize = 11.5.sp, color = p.text2, modifier = Modifier.padding(top = 4.dp))
    }
}

@Composable
fun Pill(text: String) {
    Text(
        text, fontSize = 11.sp, color = p.text2, fontWeight = FontWeight.Medium, maxLines = 1,
        modifier = Modifier.clip(RoundedCornerShape(999.dp)).background(p.surface2).padding(horizontal = 8.dp, vertical = 2.dp),
    )
}

/** One ledger row: emoji chip, title + pills, signed amount and running balance. */
@Composable
fun TxnRow(title: String, category: String?, mode: String?, amount: Double, credit: Boolean, balance: Double? = null, onClick: (() -> Unit)? = null) {
    val c = Color(categoryColor(category))
    SoftCard(padding = 12.dp, onClick = onClick) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(40.dp).clip(CircleShape).background(c.copy(alpha = 0.12f)), contentAlignment = Alignment.Center) {
                Text(catEmoji(category), fontSize = 18.sp)
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(title, fontSize = 14.5.sp, fontWeight = FontWeight.Bold, color = p.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Row(Modifier.padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    category?.let { Pill(it) }
                    mode?.takeIf { it.isNotBlank() }?.let { Pill(it) }
                }
            }
            Spacer(Modifier.width(8.dp))
            Column(horizontalAlignment = Alignment.End) {
                Text(
                    (if (credit) "+" else "−") + fmtINR(abs(amount)),
                    fontFamily = fonts.mono, fontWeight = FontWeight.Bold, fontSize = 14.sp,
                    color = if (credit) p.accentDeep else p.text,
                )
                if (balance != null) Text("Bal: ${fmtINRCompact(balance)}", fontSize = 11.sp, color = p.text2)
            }
        }
    }
}

/** ‹ Jul 2026 › pill. [months] is newest-first, like /analytics/available-months. */
@Composable
fun MonthNav(months: List<String>, month: String, onChange: (String) -> Unit, modifier: Modifier = Modifier) {
    val i = months.indexOf(month)
    Row(
        modifier.clip(RoundedCornerShape(999.dp)).background(p.surface).border(1.dp, p.border, RoundedCornerShape(999.dp)),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconButton(onClick = { onChange(months[i + 1]) }, enabled = i in 0 until months.size - 1) {
            Icon(Icons.AutoMirrored.Rounded.KeyboardArrowLeft, "Previous month", tint = p.text2)
        }
        Text(fmtMonthKey(month), fontWeight = FontWeight.Bold, color = p.text, textAlign = TextAlign.Center, modifier = Modifier.weight(1f))
        IconButton(onClick = { onChange(months[i - 1]) }, enabled = i > 0) {
            Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, "Next month", tint = p.text2)
        }
    }
}

@Composable
fun LoadingBox(modifier: Modifier = Modifier.fillMaxWidth().height(160.dp)) {
    Box(modifier, contentAlignment = Alignment.Center) { CircularProgressIndicator(color = p.accent, strokeWidth = 2.5.dp) }
}

@Composable
fun ErrorBox(message: String, onRetry: () -> Unit) {
    Column(Modifier.fillMaxWidth().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Text(message, color = p.text2, textAlign = TextAlign.Center)
        TextButton(onClick = onRetry) { Text("Try again", color = p.accentDeep, fontWeight = FontWeight.Bold) }
    }
}

@Composable
fun EmptyNote(text: String) = Text(text, color = p.text3, fontSize = 13.sp, modifier = Modifier.padding(vertical = 8.dp))

// ── Charts ────────────────────────────────────────────────────────────────────

@Composable
fun Sparkline(data: List<Double>, modifier: Modifier = Modifier.fillMaxWidth().height(70.dp), color: Color = p.accent) {
    if (data.size < 2) return
    Canvas(modifier) {
        val mx = data.max(); val mn = data.min(); val span = max(mx - mn, 1.0)
        val stepX = size.width / (data.size - 1)
        val y = { v: Double -> (size.height - 6f) - ((v - mn) / span).toFloat() * (size.height - 12f) }
        val line = Path().apply { data.forEachIndexed { i, v -> if (i == 0) moveTo(0f, y(v)) else lineTo(i * stepX, y(v)) } }
        val fill = Path().apply { addPath(line); lineTo(size.width, size.height); lineTo(0f, size.height); close() }
        drawPath(fill, color.copy(alpha = 0.10f))
        drawPath(line, color, style = Stroke(width = 2.5.dp.toPx(), cap = StrokeCap.Round))
        drawCircle(color, 4.dp.toPx(), Offset(size.width, y(data.last())))
    }
}

/** Income (accent) vs expense (peach) bars per month, scrolls with the card width. */
@Composable
fun FlowBars(months: List<String>, income: List<Double>, expenses: List<Double>) {
    if (months.isEmpty()) return
    val inc = p.accent; val exp = p.expenseBar; val grid = p.border
    val maxV = max((income + expenses).maxOrNull() ?: 1.0, 1.0)
    Column {
        Canvas(Modifier.fillMaxWidth().height(170.dp)) {
            val n = months.size
            val group = size.width / n
            val bw = (group * 0.28f).coerceAtMost(14.dp.toPx())
            for (f in listOf(0f, 0.5f, 1f)) {
                val gy = size.height * (1 - f)
                drawLine(grid, Offset(0f, gy), Offset(size.width, gy), 1f)
            }
            for (i in 0 until n) {
                val cx = group * i + group / 2
                val ih = (income[i] / maxV).toFloat() * size.height
                val eh = (expenses[i] / maxV).toFloat() * size.height
                drawRoundRect(inc, Offset(cx - bw - 1.5f, size.height - ih), Size(bw, max(ih, 2f)), CornerRadius(4.dp.toPx()))
                drawRoundRect(exp, Offset(cx + 1.5f, size.height - eh), Size(bw, max(eh, 2f)), CornerRadius(4.dp.toPx()))
            }
        }
        Row(Modifier.fillMaxWidth().padding(top = 6.dp)) {
            months.forEach { Text(fmtMonthKey(it).take(3), fontSize = 9.sp, color = p.text2, textAlign = TextAlign.Center, modifier = Modifier.weight(1f)) }
        }
        Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            LegendDot(inc, "Income"); LegendDot(exp, "Expenses")
        }
    }
}

@Composable
fun LegendDot(color: Color, label: String, value: String? = null, modifier: Modifier = Modifier) {
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(8.dp).clip(RoundedCornerShape(2.dp)).background(color))
        Spacer(Modifier.width(6.dp))
        Text(label, fontSize = 12.sp, color = p.text, fontWeight = FontWeight.Medium, modifier = if (value != null) Modifier.weight(1f) else Modifier)
        if (value != null) Text(value, fontSize = 12.sp, color = p.text2, fontWeight = FontWeight.SemiBold)
    }
}

/** Category donut with total in the middle and a legend (top 8). */
@Composable
fun CategoryDonut(items: List<Pair<String, Double>>, sizeDp: Dp = 150.dp) {
    val data = items.filter { it.second > 0 }.sortedByDescending { it.second }
    val total = data.sumOf { it.second }
    if (total <= 0) { EmptyNote("No expenses this month"); return }
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(sizeDp), contentAlignment = Alignment.Center) {
            val colors = data.map { Color(categoryColor(it.first)) }
            Canvas(Modifier.fillMaxSize()) {
                val stroke = size.minDimension * 0.2f
                var start = -90f
                data.forEachIndexed { i, (_, v) ->
                    val sweep = (v / total * 360).toFloat()
                    drawArc(colors[i], start, sweep - 0.8f, false, Offset(stroke / 2, stroke / 2),
                        Size(size.width - stroke, size.height - stroke), style = Stroke(stroke))
                    start += sweep
                }
            }
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text("Total Spent", fontSize = 10.sp, color = p.text2, fontWeight = FontWeight.SemiBold)
                Text(fmtINRCompact(total), style = displayStyle(16))
            }
        }
        Spacer(Modifier.width(16.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
            data.take(8).forEach { (cat, v) -> LegendDot(Color(categoryColor(cat)), cat, fmtINRCompact(v), Modifier.fillMaxWidth()) }
        }
    }
}
