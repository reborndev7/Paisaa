package com.paisaa.tracker.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.paisaa.tracker.data.Api
import com.paisaa.tracker.data.DataVersion
import com.paisaa.tracker.data.LedgerPage
import com.paisaa.tracker.data.LedgerRow
import com.paisaa.tracker.data.Privacy
import com.paisaa.tracker.data.Snapshot
import com.paisaa.tracker.data.categoryColor
import com.paisaa.tracker.data.fmtINRCompact
import com.paisaa.tracker.data.fmtDate
import com.paisaa.tracker.data.fmtMonthKey
import com.paisaa.tracker.data.monthKeyNow
import com.paisaa.tracker.data.toJson
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlin.math.abs
import kotlin.math.roundToLong

@Serializable
private data class Mom(val months: List<String> = emptyList(), val categories: List<String> = emptyList(), val matrix: Map<String, Map<String, Double>> = emptyMap())

@Serializable
private data class SavingsRow(@SerialName("month_key") val monthKey: String = "", @SerialName("savings_rate") val rate: Double = 0.0,
                              val income: Double = 0.0, val expenses: Double = 0.0)

@Serializable
private data class Anomaly(val description: String = "", val category: String? = null, val date: String? = null, val severity: String? = null)

@Serializable
private data class Anomalies(val anomalies: List<Anomaly> = emptyList(), val narration: String? = null)

/** Categories that move money rather than spend it (utils/insights.js NOT_SPEND). */
private val NOT_SPEND = setOf("Investments", "Investment", "Self Transfer", "Credit Card Bill")

@Serializable
private data class CatSeries(val category: String = "", val values: List<Double> = emptyList())

@Serializable
private data class CatTrend(val labels: List<String>? = null, val months: List<String> = emptyList(), val granularity: String = "month",
                            val series: List<CatSeries> = emptyList())

/** Trends.jsx TREND_PALETTE / TREND_OTHER: distinct hues for the top 6, neutral "Other". */
private val TREND_PALETTE = listOf(0xFF3B82F6, 0xFFF59E0B, 0xFF10B981, 0xFFEF4444, 0xFF8B5CF6, 0xFF06B6D4).map { Color(it) }
private val TREND_OTHER = Color(0xFF94A3B8)

private data class TrendSeries(val category: String, val values: List<Double>, val color: Color)

/** Real spend only, ranked; top 6 keep their own colour, the rest fold into "Other" (Trends.jsx). */
private fun rankTrend(c: CatTrend, n: Int): List<TrendSeries> {
    val ranked = c.series.filter { it.category !in NOT_SPEND && it.values.sum() > 0 }.sortedByDescending { it.values.sum() }
    val out = ranked.take(6).mapIndexed { i, r -> TrendSeries(r.category, r.values, TREND_PALETTE[i]) }
    val rest = ranked.drop(6)
    return if (rest.isEmpty()) out else out + TrendSeries("Other", List(n) { i -> rest.sumOf { it.values.getOrElse(i) { 0.0 } } }, TREND_OTHER)
}

private data class TrendsData(val mom: Mom, val savings: List<SavingsRow>, val history: List<Snapshot>)

/** frontend/src/tabs/Trends.jsx: flows, savings rate, category trends, month-over-month, net worth, anomalies. */
@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
fun TrendsScreen(contentPadding: PaddingValues) {
    var range by remember { mutableIntStateOf(6) }
    var data by remember { mutableStateOf<TrendsData?>(null) }
    var anomalies by remember { mutableStateOf<Anomalies?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    val version = DataVersion.value

    LaunchedEffect(range, version) {
        try {
            data = coroutineScope {
                val m = async { Api.get<Mom>("/analytics/mom", "months" to range) }
                val s = async { Api.get<List<SavingsRow>>("/analytics/savings-rate", "months" to range) }
                val h = async { runCatching { Api.get<List<Snapshot>>("/wealth/history") }.getOrDefault(emptyList()) }
                TrendsData(m.await(), s.await().sortedBy { it.monthKey }, h.await())
            }
            error = null
        } catch (e: Exception) { error = e.message ?: "Couldn't load trends" }
    }
    var trend by remember { mutableStateOf<CatTrend?>(null) }
    var hiddenCats by remember { mutableStateOf(setOf<String>()) }
    // Web: 3 months reads weekly, longer ranges monthly.
    val granularity = if (range == 3) "week" else "month"
    LaunchedEffect(range, version) {
        trend = runCatching { Api.get<CatTrend>("/analytics/category-trend", "months" to range, "granularity" to granularity) }.getOrNull()
        hiddenCats = emptySet()
    }
    var heatMonths by remember { mutableStateOf(listOf(monthKeyNow())) }
    var heatMonth by remember { mutableStateOf(monthKeyNow()) }
    var heatRows by remember { mutableStateOf<List<LedgerRow>>(emptyList()) }
    LaunchedEffect(Unit) {
        runCatching { Api.get<List<String>>("/analytics/available-months") }.getOrNull()?.takeIf { it.isNotEmpty() }?.let {
            heatMonths = it
            if (heatMonth !in it) heatMonth = it.first()
        }
    }
    LaunchedEffect(heatMonth, version) {
        // One fetch feeds the heatmap and the AI anomaly pass, like the web (anomalies quietly absent if the AI service is down).
        heatRows = runCatching { Api.get<LedgerPage>("/expenses", "month" to heatMonth, "limit" to 500).rows }.getOrDefault(emptyList())
        anomalies = runCatching {
            val rows = heatRows
            if (rows.isEmpty()) null
            else Api.post<Anomalies>("/analytics/anomalies", JsonObject(mapOf("rows" to rows.map {
                JsonObject(mapOf("id" to JsonPrimitive(it.id), "date" to JsonPrimitive(it.date), "description" to JsonPrimitive(it.description),
                    "category" to JsonPrimitive(it.category), "amount" to JsonPrimitive(it.amount)))
            }.toJson())))
        }.getOrNull()
    }

    LazyColumn(
        Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 8.dp, bottom = contentPadding.calculateBottomPadding() + 24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { ScreenTitle("Trends") }
        item {
            val ranges = listOf(3, 6, 12, 24)
            Segmented(ranges, range, { range = it }, { if (it == 24) "2Y" else "${it}M" })
        }
        val d = data
        if (d == null) { item { if (error != null) ErrorBox(error!!) { DataVersion.bump() } else SkeletonScreen(rows = 2) }; return@LazyColumn }

        // Spend excludes transfers/investments, matching the web's flows.
        val spendBy = d.mom.matrix.filterKeys { it !in NOT_SPEND }
        val flows = d.savings.map { s -> Triple(s.monthKey, s.income, spendBy.values.sumOf { it[s.monthKey] ?: 0.0 }) }
        val inc = flows.sumOf { it.second }; val spend = flows.sumOf { it.third }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                StatTile("Income", fmtINRCompact(inc), Tint.Sage, Modifier.weight(1f))
                StatTile("Spend", fmtINRCompact(spend), Tint.Peach, Modifier.weight(1f))
                StatTile("Net", fmtINRCompact(inc - spend), Tint.Lavender, Modifier.weight(1f), valueColor = if (inc >= spend) p.success else p.danger)
            }
        }
        item {
            SoftCard {
                CardTitle("Cash flow")
                FlowBars(flows.map { it.first }, flows.map { it.second }, flows.map { it.third })
            }
        }
        item {
            SoftCard {
                CardTitle("Savings rate")
                d.savings.forEach { s ->
                    Row(Modifier.fillMaxWidth().padding(vertical = 7.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(fmtMonthKey(s.monthKey), fontSize = 12.sp, color = p.text2, modifier = Modifier.width(72.dp))
                        ProgressBar((s.rate / 100).toFloat(), if (s.rate >= 20) p.success else if (s.rate >= 0) p.warning else p.danger, Modifier.weight(1f))
                        Text("${s.rate.roundToLong()}%", fontFamily = fonts.mono, fontSize = 12.sp, fontWeight = FontWeight.Bold,
                            color = if (s.rate < 0) p.danger else p.text, modifier = Modifier.width(48.dp).padding(start = 8.dp))
                    }
                }
            }
        }
        // Top categories over time.
        val top = spendBy.entries.sortedByDescending { e -> e.value.values.sum() }.take(5)
        if (top.isNotEmpty() && d.mom.months.size >= 2) item {
            SoftCard {
                CardTitle("Top categories")
                // Ranked rows instead of overlapping lines: share bar against the biggest category, plus each one's own monthly trend.
                val maxTotal = top.first().value.values.sum()
                Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    top.forEach { (cat, row) ->
                        val total = row.values.sum()
                        val c = Color(categoryColor(cat))
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            CategoryIcon(cat, 36.dp)
                            Spacer(Modifier.width(12.dp))
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(cat, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = p.text, maxLines = 1,
                                        overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                                    Text(fmtINRCompact(total), fontFamily = fonts.mono, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = p.text)
                                }
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    ProgressBar((total / maxTotal).toFloat(), c, Modifier.weight(1f), height = 8.dp)
                                    Text(if (spend > 0) "${(total / spend * 100).roundToLong()}%" else "", fontSize = 11.sp, color = p.text2,
                                        modifier = Modifier.width(40.dp).padding(start = 8.dp))
                                }
                            }
                            Spacer(Modifier.width(12.dp))
                            Sparkline(d.mom.months.map { row[it] ?: 0.0 }, Modifier.width(56.dp).height(32.dp), c)
                        }
                    }
                }
            }
        }
        trend?.let { t ->
            val labels = t.labels ?: t.months
            val series = rankTrend(t, labels.size)
            if (series.isNotEmpty() && labels.isNotEmpty()) item {
                SoftCard {
                    CardTitle("Spend by category")
                    Text("Taller bar, rougher ${if (t.granularity == "week") "week" else "month"}. Tap a category to hide it. Investments and transfers don't count, relax.",
                        fontSize = 12.sp, color = p.text2, lineHeight = 18.sp)
                    Spacer(Modifier.height(12.dp))
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        series.forEach { s ->
                            val on = s.category !in hiddenCats
                            GlassChip(s.category, selected = on, onClick = {
                                // Keep at least one category visible (web toggleCat).
                                hiddenCats = if (on) (hiddenCats + s.category).takeIf { it.size < series.size } ?: hiddenCats else hiddenCats - s.category
                            }, leading = { Box(Modifier.size(8.dp).clip(CircleShape).background(if (on) s.color else p.text3)) })
                        }
                    }
                    Spacer(Modifier.height(14.dp))
                    StackedBars(labels, series.filter { it.category !in hiddenCats },
                        { k -> if (t.granularity == "week") fmtDate(k).take(6) else fmtMonthKey(k).take(3) })
                }
            }
        }
        item {
            MomCard(d.mom)
        }
        item {
            SoftCard {
                CardTitle("Daily spend heatmap")
                MonthNav(heatMonths, heatMonth, { heatMonth = it })
                Spacer(Modifier.height(8.dp))
                DayHeatmap(heatMonth, heatRows)
            }
        }
        if (d.history.size >= 2) item {
            SoftCard {
                FitText("Net worth", labelStyle())
                HeroAmount(d.history.last().total, 30)
                val first = d.history.first().total
                if (first > 0) { val ch = (d.history.last().total - first) / first * 100
                    Delta("${kotlin.math.abs(ch).roundToLong()}% since ${fmtDate(d.history.first().date)}", good = ch >= 0, up = ch >= 0) }
                Spacer(Modifier.height(14.dp))
                LineChart(d.history.map { it.total }, d.history.map { fmtDate(it.date).take(6) })
            }
        }
        anomalies?.takeIf { it.anomalies.isNotEmpty() || !it.narration.isNullOrBlank() }?.let { a ->
            item {
                SoftCard {
                    CardTitle("Plot twists")
                    a.narration?.takeIf { it.isNotBlank() }?.let { Text(it, fontSize = 13.sp, color = p.text2, lineHeight = 20.sp) }
                    a.anomalies.forEach { x ->
                        Row(Modifier.padding(top = 10.dp), verticalAlignment = Alignment.Top) {
                            Box(Modifier.padding(top = 5.dp).size(8.dp).clip(CircleShape).background(if (x.severity == "high") p.danger else p.warning))
                            Spacer(Modifier.width(10.dp))
                            Column {
                                Text(x.description, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = p.text)
                                Text(listOfNotNull(x.category, x.date).joinToString(" · "), fontSize = 12.sp, color = p.text2)
                            }
                        }
                    }
                }
            }
        }
    }
}

/** Month-over-month per category: run-rate average over complete months vs the last complete month. */
@Composable
private fun MomCard(mom: Mom) {
    if (mom.months.isEmpty()) return
    val now = monthKeyNow()
    val full = mom.months.filter { it != now }.ifEmpty { mom.months }
    val avg = mom.categories.associateWith { c -> full.sumOf { mom.matrix[c]?.get(it) ?: 0.0 } / full.size }
    val trendMonth = if (mom.months.size > 1 && mom.months.last() == now) mom.months[mom.months.size - 2] else mom.months.last()
    SoftCard {
        CardTitle("Month-over-month")
        mom.categories.sortedByDescending { avg[it] }.take(12).forEach { c ->
            val last = mom.matrix[c]?.get(trendMonth) ?: 0.0
            val a = avg[c] ?: 0.0
            val delta = if (a > 0) (last - a) / a * 100 else 0.0
            Row(Modifier.fillMaxWidth().padding(vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                CategoryIcon(c, 28.dp)
                Spacer(Modifier.width(8.dp))
                Text(c, fontSize = 13.sp, color = p.text, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                Text(fmtINRCompact(a), fontFamily = fonts.mono, fontSize = 12.sp, color = p.text2, modifier = Modifier.padding(end = 10.dp))
                Text(fmtINRCompact(last), fontFamily = fonts.mono, fontSize = 12.sp, fontWeight = FontWeight.Bold, color = p.text, modifier = Modifier.padding(end = 8.dp))
                if (a > 0) Text("${if (delta > 0) "↑" else if (delta < 0) "↓" else "–"}${abs(delta).roundToLong()}%", fontSize = 11.sp, fontWeight = FontWeight.Bold,
                    color = if (delta > 10) p.danger else if (delta < -10) p.success else p.text2, modifier = Modifier.width(44.dp))
            }
        }
    }
}

/** components/trends/CategoryTrendChart.jsx: one stacked bar per period, height = total, segments = categories. */
@Composable
private fun StackedBars(labels: List<String>, series: List<TrendSeries>, label: (String) -> String) {
    val totals = labels.indices.map { i -> series.sumOf { it.values.getOrElse(i) { 0.0 } } }
    val maxV = maxOf(totals.maxOrNull() ?: 1.0, 1.0)
    val grid = p.border
    val measurer = rememberTextMeasurer()
    val axisStyle = metaStyle().copy(fontSize = 10.sp)
    Canvas(Modifier.fillMaxWidth().height(200.dp)) {
        val axisW = 40.dp.toPx()
        val n = labels.size; val group = (size.width - axisW) / n
        val bw = (group * 0.72f).coerceAtMost(44.dp.toPx())
        val dots = PathEffect.dashPathEffect(floatArrayOf(3.dp.toPx(), 5.dp.toPx()))
        for (k in 0..4) {
            val gy = size.height - size.height * k / 4f
            drawLine(grid, Offset(0f, gy), Offset(size.width - axisW, gy), 1.dp.toPx(), pathEffect = if (k == 0) null else dots)
            val t = measurer.measure(fmtINRCompact(maxV * k / 4), axisStyle)
            if (!Privacy.hidden) drawText(t, topLeft = Offset(size.width - axisW + 8.dp.toPx(), (gy - t.size.height / 2f).coerceIn(0f, size.height - t.size.height)))
        }
        val r = CornerRadius(6.dp.toPx())
        for (i in 0 until n) {
            val x = group * i + (group - bw) / 2
            var y = size.height
            val segs = series.filter { it.values.getOrElse(i) { 0.0 } > 0 }
            segs.forEachIndexed { j, s ->
                val h = (s.values[i] / maxV).toFloat() * size.height
                if (j == segs.lastIndex) drawPath(Path().apply { addRoundRect(RoundRect(Rect(x, y - h, x + bw, y), topLeft = r, topRight = r)) }, s.color)
                else drawRect(s.color, Offset(x, y - h), Size(bw, h))
                y -= h
            }
        }
    }
    // Thin out labels so weekly ranges stay legible on a phone.
    val step = (labels.size + 5) / 6
    Row(Modifier.fillMaxWidth().padding(top = 8.dp, end = 40.dp)) {
        labels.forEachIndexed { i, k ->
            FitText(if (i % step == 0) label(k) else "", metaStyle().copy(fontSize = 10.sp), Modifier.weight(1f), min = 7.sp, align = TextAlign.Center)
        }
    }
}

/** Trends.jsx SpendHeatmap day mode: one cell per day of the month, accent alpha by that day's spend. */
@Composable
private fun DayHeatmap(monthKey: String, rows: List<LedgerRow>) {
    val days = rows.filter { it.date.startsWith(monthKey) && (it.rowType == null || it.rowType == "expense") }
        .groupBy { it.date.drop(8).take(2).toIntOrNull() ?: 0 }.mapValues { (_, r) -> r.sumOf { it.amount } }
    val maxDay = maxOf(days.values.maxOrNull() ?: 1.0, 1.0)
    val y = monthKey.take(4).toIntOrNull() ?: 2000; val m = monthKey.drop(5).toIntOrNull() ?: 1
    val count = when (m) { 2 -> if (y % 4 == 0 && (y % 100 != 0 || y % 400 == 0)) 29 else 28; 4, 6, 9, 11 -> 30; else -> 31 }
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        (1..count).chunked(7).forEach { week ->
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                for (slot in 0 until 7) {
                    val d = week.getOrNull(slot)
                    if (d == null) { Spacer(Modifier.weight(1f)); continue }
                    val v = days[d] ?: 0.0
                    val alpha = if (v > 0) 0.15f + (v / maxDay).toFloat() * 0.8f else 0f
                    Box(Modifier.weight(1f).aspectRatio(1f).clip(RoundedCornerShape(7.dp))
                        .background(if (v > 0) p.accent.copy(alpha = alpha) else p.surface2), contentAlignment = Alignment.Center) {
                        Text("$d", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = if (alpha > 0.6f) Color.White else p.text2)
                    }
                }
            }
        }
    }
    val total = days.values.sum()
    Text(if (total > 0) "${fmtINRCompact(total)} across ${days.size} days" else "No spend this month", fontSize = 12.sp, color = p.text2,
        modifier = Modifier.padding(top = 10.dp))
}
