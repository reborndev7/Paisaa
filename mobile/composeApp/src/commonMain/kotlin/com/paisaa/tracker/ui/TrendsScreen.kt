package com.paisaa.tracker.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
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
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.paisaa.tracker.data.Api
import com.paisaa.tracker.data.DataVersion
import com.paisaa.tracker.data.LedgerPage
import com.paisaa.tracker.data.Snapshot
import com.paisaa.tracker.data.catEmoji
import com.paisaa.tracker.data.categoryColor
import com.paisaa.tracker.data.fmtINRCompact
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
import kotlin.math.max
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

private data class TrendsData(val mom: Mom, val savings: List<SavingsRow>, val history: List<Snapshot>)

/** frontend/src/tabs/Trends.jsx: flows, savings rate, category trends, month-over-month, net worth, anomalies. */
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
    LaunchedEffect(version) {
        // AI anomaly pass over this month's spends (same call the web makes; quietly absent if the AI service is down).
        anomalies = runCatching {
            val rows = Api.get<LedgerPage>("/expenses", "month" to monthKeyNow(), "limit" to 500).rows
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
        item { Text("Trends", style = displayStyle(32)) }
        item {
            val ranges = listOf(3, 6, 12, 24)
            SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
                ranges.forEachIndexed { i, r ->
                    SegmentedButton(range == r, { range = r }, SegmentedButtonDefaults.itemShape(i, ranges.size), icon = {},
                        colors = SegmentedButtonDefaults.colors(activeContainerColor = p.accentLight, activeContentColor = p.accentDeep,
                            inactiveContainerColor = p.surface, inactiveContentColor = p.text2, activeBorderColor = p.border, inactiveBorderColor = p.border)) {
                        Text(if (r == 24) "2Y" else "${r}M", fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
        val d = data
        if (d == null) { item { if (error != null) ErrorBox(error!!) { DataVersion.bump() } else LoadingBox() }; return@LazyColumn }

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
                CardTitle("Income vs spend")
                FlowBars(flows.map { it.first }, flows.map { it.second }, flows.map { it.third })
            }
        }
        item {
            SoftCard {
                CardTitle("Savings rate")
                d.savings.forEach { s ->
                    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(fmtMonthKey(s.monthKey), fontSize = 12.sp, color = p.text2, modifier = Modifier.width(72.dp))
                        Box(Modifier.weight(1f).height(18.dp).clip(RoundedCornerShape(6.dp)).background(p.surface2)) {
                            Box(Modifier.fillMaxWidth((s.rate / 100).toFloat().coerceIn(0f, 1f)).height(18.dp).clip(RoundedCornerShape(6.dp))
                                .background(if (s.rate >= 20) p.success else if (s.rate >= 0) p.warning else p.danger))
                        }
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
                CardTitle("Category spend over time")
                MultiLine(top.map { (cat, row) -> Color(categoryColor(cat)) to d.mom.months.map { row[it] ?: 0.0 } })
                Column(Modifier.padding(top = 10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    top.forEach { (cat, row) -> LegendDot(Color(categoryColor(cat)), cat, fmtINRCompact(row.values.sum()), Modifier.fillMaxWidth()) }
                }
            }
        }
        item {
            MomCard(d.mom)
        }
        if (d.history.size >= 2) item {
            SoftCard {
                CardTitle("Net worth trajectory")
                Sparkline(d.history.map { it.total }, Modifier.fillMaxWidth().height(120.dp))
                Row(Modifier.fillMaxWidth().padding(top = 6.dp)) {
                    Text(d.history.first().date, fontSize = 10.sp, color = p.text2, modifier = Modifier.weight(1f))
                    Text("${d.history.last().date} · ${fmtINRCompact(d.history.last().total)}", fontSize = 10.sp, color = p.text2)
                }
            }
        }
        anomalies?.takeIf { it.anomalies.isNotEmpty() || !it.narration.isNullOrBlank() }?.let { a ->
            item {
                SoftCard {
                    CardTitle("AI anomaly highlights")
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

@Composable
private fun MultiLine(series: List<Pair<Color, List<Double>>>) {
    val grid = p.border
    Canvas(Modifier.fillMaxWidth().height(160.dp)) {
        val n = series.first().second.size
        val maxV = max(series.maxOf { it.second.maxOrNull() ?: 0.0 }, 1.0)
        for (f in 0..3) drawLine(grid, Offset(0f, size.height * f / 3), Offset(size.width, size.height * f / 3), 1f)
        series.forEach { (c, vals) ->
            val path = Path()
            vals.forEachIndexed { i, v ->
                val x = i * size.width / (n - 1); val y = size.height - (v / maxV).toFloat() * size.height
                if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
            }
            drawPath(path, c, style = Stroke(2.2.dp.toPx(), cap = StrokeCap.Round))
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
        Text("Avg/mo over complete months vs ${fmtMonthKey(trendMonth)}", fontSize = 12.sp, color = p.text2, modifier = Modifier.padding(bottom = 8.dp))
        mom.categories.sortedByDescending { avg[it] }.take(12).forEach { c ->
            val last = mom.matrix[c]?.get(trendMonth) ?: 0.0
            val a = avg[c] ?: 0.0
            val delta = if (a > 0) (last - a) / a * 100 else 0.0
            Row(Modifier.fillMaxWidth().padding(vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(catEmoji(c), fontSize = 15.sp)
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
