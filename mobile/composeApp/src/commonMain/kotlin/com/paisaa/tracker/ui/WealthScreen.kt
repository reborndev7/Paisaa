package com.paisaa.tracker.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.paisaa.tracker.data.Api
import com.paisaa.tracker.data.Asset
import com.paisaa.tracker.data.BUCKET_META
import com.paisaa.tracker.data.DataVersion
import com.paisaa.tracker.data.MonthActual
import com.paisaa.tracker.data.Plan
import com.paisaa.tracker.data.SnapshotBody
import com.paisaa.tracker.data.TrackStatus
import com.paisaa.tracker.data.actionPlan
import com.paisaa.tracker.data.allocationRows
import com.paisaa.tracker.data.bucketTotals
import com.paisaa.tracker.data.computeStandings
import com.paisaa.tracker.data.fmtINR
import com.paisaa.tracker.data.fmtINRCompact
import com.paisaa.tracker.data.fmtMonthKey
import com.paisaa.tracker.data.loadLiveAssets
import com.paisaa.tracker.data.monthKeyNow
import com.paisaa.tracker.data.projectRoadmap
import com.paisaa.tracker.data.toJson
import com.paisaa.tracker.data.trackerRows
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonElement
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.roundToLong

private enum class WTab { Overview, Tracker, Roadmap }

private fun pct1(v: Double): String { val r = (abs(v) * 10).roundToLong(); return (if (v < 0) "-" else "") + "${r / 10}.${r % 10}%" }

/** frontend/src/tabs/Wealth.jsx: goal plan, projection, allocation drift, monthly tracker, roadmap. */
@Composable
fun WealthScreen(contentPadding: PaddingValues) {
    var tab by rememberSaveable { mutableStateOf(WTab.Overview) }
    var plan by remember { mutableStateOf<Plan?>(null) }
    var assets by remember { mutableStateOf<List<Asset>>(emptyList()) }
    var actuals by remember { mutableStateOf<List<MonthActual>>(emptyList()) }
    var error by remember { mutableStateOf<String?>(null) }
    var editPlan by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val version = DataVersion.value

    LaunchedEffect(version) {
        try {
            coroutineScope {
                val pl = async { Api.get<Plan>("/wealth/plan") }
                val a = async { loadLiveAssets() }
                val ac = async { runCatching { Api.get<List<MonthActual>>("/wealth/actuals") }.getOrDefault(emptyList()) }
                plan = pl.await(); assets = a.await(); actuals = ac.await()
            }
            error = null
        } catch (e: Exception) { error = e.message ?: "Couldn't load plan" }
    }

    val pl = plan
    LazyColumn(
        Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = contentPadding.calculateTopPadding() + 16.dp, bottom = contentPadding.calculateBottomPadding() + 24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (pl == null) {
            item { if (error != null) ErrorBox(error!!) { DataVersion.bump() } else LoadingBox() }
            return@LazyColumn
        }
        val totals = bucketTotals(assets)
        val roadmap = projectRoadmap(pl, totals.goal)
        val s = computeStandings(pl, totals.goal, roadmap)
        item {
            Text("GOAL · AGE ${pl.currentAge} → ${pl.goalAge}", fontFamily = fonts.mono, fontSize = 10.5.sp, letterSpacing = 1.5.sp, color = p.text2)
            Text("${pl.goalName.substringBefore(':')}.", style = displayStyle(30), modifier = Modifier.padding(top = 6.dp))
            Text("Target ${fmtINRCompact(pl.targetCorpus)} in ${(pl.months / 12.0).roundToLong()} years. EPF, PPF and NPS are tracked separately.",
                color = p.text2, fontSize = 13.5.sp, modifier = Modifier.padding(top = 6.dp))
        }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                StatTile("Progress", pct1(s.progressPct), Tint.Sage, Modifier.weight(1f))
                StatTile("Projected @ goal", fmtINRCompact(s.projectedBase), Tint.Blue, Modifier.weight(1f),
                    valueColor = if (s.onTrackBase) p.success else p.danger, sub = if (s.onTrackBase) "on plan" else "behind plan")
            }
        }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedButton({ editPlan = true }, shape = RoundedCornerShape(999.dp)) { Text("Edit plan", color = p.text) }
                OutlinedButton({
                    scope.launch {
                        try {
                            Api.post<JsonElement>("/wealth/snapshot", SnapshotBody(totals.netWorth, totals.byBucket).toJson())
                            Toast.show("Net worth snapshot saved")
                        } catch (e: Exception) { Toast.show(e.message ?: "Couldn't save snapshot") }
                    }
                }, shape = RoundedCornerShape(999.dp)) { Text("Snapshot net worth", color = p.text) }
            }
        }
        item {
            SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
                WTab.entries.forEachIndexed { i, t ->
                    SegmentedButton(tab == t, { tab = t }, SegmentedButtonDefaults.itemShape(i, WTab.entries.size), icon = {},
                        colors = SegmentedButtonDefaults.colors(activeContainerColor = p.accentLight, activeContentColor = p.accentDeep,
                            inactiveContainerColor = p.surface, inactiveContentColor = p.text2, activeBorderColor = p.border, inactiveBorderColor = p.border)) {
                        Text(t.name, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
        when (tab) {
            WTab.Overview -> {
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            StatTile("Goal corpus today", fmtINRCompact(s.goalCorpus), Tint.Sage, Modifier.weight(1f), sub = "${pct1(s.progressPct)} of target")
                            StatTile("Net worth", fmtINRCompact(totals.netWorth), Tint.Plain, Modifier.weight(1f))
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            StatTile("Projected (stress)", fmtINRCompact(s.projectedStress), Tint.Peach, Modifier.weight(1f),
                                valueColor = if (s.onTrackStress) p.success else p.danger, sub = "equity @ ${pl.stressEquity}%")
                            StatTile("Target in today's ₹", fmtINRCompact(s.targetTodayMoney), Tint.Lavender, Modifier.weight(1f), sub = "after ${pl.inflationPct}% inflation")
                        }
                    }
                }
                item {
                    SoftCard {
                        CardTitle("The path to your goal")
                        RoadmapChart(roadmap.map { it.corpus }, roadmap.map { it.corpusStress }, roadmap.map { it.age }, pl.targetCorpus)
                    }
                }
                item {
                    SoftCard {
                        CardTitle("Target vs current mix")
                        allocationRows(pl, totals.goal).forEach { a ->
                            val color = Color(BUCKET_META[a.bucket]!!.color)
                            Row(Modifier.fillMaxWidth().padding(top = 8.dp), verticalAlignment = Alignment.Bottom) {
                                Text("${BUCKET_META[a.bucket]!!.emoji} ${BUCKET_META[a.bucket]!!.label}", fontWeight = FontWeight.SemiBold, color = p.text, modifier = Modifier.weight(1f))
                                Text(pct1(a.currentPct), fontWeight = FontWeight.Bold, color = if (a.onTrack) p.success else p.danger, fontSize = 13.sp)
                                Text(" now · ${pct1(a.targetPct)} target", fontSize = 13.sp, color = p.text2)
                            }
                            Box(Modifier.fillMaxWidth().padding(top = 6.dp).height(8.dp).clip(RoundedCornerShape(99.dp)).background(p.surface2)) {
                                Box(Modifier.fillMaxWidth((a.currentPct / 100).toFloat().coerceIn(0f, 1f)).height(8.dp).clip(RoundedCornerShape(99.dp)).background(color))
                            }
                            Text("${fmtINR(a.value)} of ${fmtINR(a.targetValue)} · ${if (a.gap > 0) "${fmtINRCompact(a.gap)} to add" else "target met"}",
                                fontSize = 12.sp, color = p.text2, modifier = Modifier.padding(top = 4.dp))
                        }
                        Text("Green when within 5 points of target. Fix drift with new money, not by selling.", fontSize = 12.sp, color = p.text3, modifier = Modifier.padding(top = 12.dp))
                    }
                }
                item {
                    SoftCard {
                        CardTitle("Your action plan")
                        actionPlan(pl).forEach { Text("•  $it", fontSize = 14.sp, color = p.text, lineHeight = 21.sp, modifier = Modifier.padding(bottom = 8.dp)) }
                    }
                }
            }
            WTab.Tracker -> {
                val rows = trackerRows(pl, actuals, monthKeyNow()).reversed()
                item { Text("Planned SIP vs what you actually invested (Investments-category ledger entries).", fontSize = 13.sp, color = p.text2) }
                items(rows, key = { it.mk }) { r ->
                    val (fg, bg) = when (r.status) {
                        TrackStatus.OnTrack -> p.success to p.tintSage; TrackStatus.Short -> p.warning to p.tintPeach
                        TrackStatus.Missed -> p.danger to p.dangerLight; else -> p.text2 to p.surface2
                    }
                    SoftCard(padding = 14.dp) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(fmtMonthKey(r.mk), fontWeight = FontWeight.Bold, color = p.text)
                                Text("Invested ${fmtINR(r.goalActual)}${r.planned?.let { " of ${fmtINR(it.total)}" } ?: ""}", fontSize = 12.5.sp, color = p.text2)
                                r.cumGap?.let { Text("Running gap ${if (it >= 0) "+" else "−"}${fmtINRCompact(abs(it))}", fontSize = 11.5.sp, color = if (it >= 0) p.success else p.danger) }
                            }
                            Text(r.status.label, fontSize = 11.5.sp, fontWeight = FontWeight.Bold, color = fg,
                                modifier = Modifier.clip(RoundedCornerShape(999.dp)).background(bg).padding(horizontal = 10.dp, vertical = 3.dp))
                        }
                    }
                }
            }
            WTab.Roadmap -> items(roadmap, key = { it.year }) { r ->
                SoftCard(padding = 14.dp) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(if (r.year == 0) r.period else "Year ${r.year} · age ${r.age}", fontWeight = FontWeight.Bold, color = p.text)
                            if (r.year > 0) Text("${r.period} · SIP ${fmtINRCompact(r.sipTotal)}/mo", fontSize = 12.sp, color = p.text2)
                            Text("E ${fmtINRCompact(r.equity)} · D ${fmtINRCompact(r.debt)} · G ${fmtINRCompact(r.gold)}", fontSize = 11.5.sp, color = p.text3)
                        }
                        Column(horizontalAlignment = Alignment.End) {
                            Text(fmtINRCompact(r.corpus), style = displayStyle(17))
                            Text(pct1(r.pctTarget), fontSize = 11.5.sp, fontWeight = FontWeight.Bold, color = if (r.pctTarget >= 100) p.success else p.text2)
                        }
                    }
                }
            }
        }
    }

    if (editPlan && pl != null) PlanSheet(pl) { editPlan = false }
}

/** Base corpus (filled line), stress (dashed) and the target rule, by age. */
@Composable
private fun RoadmapChart(base: List<Double>, stress: List<Double>, ages: List<Int>, target: Double) {
    if (base.size < 2) return
    val accent = p.accent; val muted = p.text3; val danger = p.danger; val grid = p.border
    Column {
        Canvas(Modifier.fillMaxWidth().height(190.dp)) {
            val maxY = max(target * 1.08, base.max())
            val x = { i: Int -> i * size.width / (base.size - 1) }
            val y = { v: Double -> size.height - (v / maxY).toFloat() * size.height }
            for (f in 0..4) drawLine(grid, Offset(0f, size.height * f / 4), Offset(size.width, size.height * f / 4), 1f)
            val line = Path().apply { base.forEachIndexed { i, v -> if (i == 0) moveTo(x(i), y(v)) else lineTo(x(i), y(v)) } }
            drawPath(Path().apply { addPath(line); lineTo(size.width, size.height); lineTo(0f, size.height); close() }, accent.copy(alpha = 0.14f))
            drawPath(line, accent, style = Stroke(2.5.dp.toPx(), cap = StrokeCap.Round))
            drawPath(Path().apply { stress.forEachIndexed { i, v -> if (i == 0) moveTo(x(i), y(v)) else lineTo(x(i), y(v)) } }, muted,
                style = Stroke(1.6.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(10f, 10f))))
            drawLine(danger, Offset(0f, y(target)), Offset(size.width, y(target)), 1.4.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(12f, 9f)))
        }
        Row(Modifier.fillMaxWidth().padding(top = 6.dp)) {
            Text("age ${ages.first()}", fontSize = 10.sp, color = p.text2, modifier = Modifier.weight(1f))
            Text("age ${ages.last()}", fontSize = 10.sp, color = p.text2)
        }
        Row(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            LegendDot(accent, "Base"); LegendDot(muted, "Stress"); LegendDot(danger, "Target ${fmtINRCompact(target)}")
        }
    }
}

/** PlanModal.jsx: every plan input. */
@Composable
private fun PlanSheet(plan: Plan, onDismiss: () -> Unit) {
    var name by remember { mutableStateOf(plan.goalName) }
    var f by remember { mutableStateOf(mapOf(
        "target" to plan.targetCorpus, "months" to plan.months.toDouble(), "age" to plan.currentAge.toDouble(), "goalAge" to plan.goalAge.toDouble(),
        "stepup" to plan.stepupPct, "inflation" to plan.inflationPct, "eqR" to plan.equityReturn, "dR" to plan.debtReturn, "gR" to plan.goldReturn,
        "stress" to plan.stressEquity, "sipE" to plan.sipEquity, "sipD" to plan.sipDebt, "sipG" to plan.sipGold,
        "tE" to plan.targetEquityPct, "tD" to plan.targetDebtPct, "tG" to plan.targetGoldPct,
    ).mapValues { (_, v) -> if (v % 1.0 == 0.0) v.toLong().toString() else v.toString() }) }
    var start by remember { mutableStateOf(plan.startMonth) }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    fun d(k: String) = f[k]?.toDoubleOrNull()
    val mixOk = ((d("tE") ?: 0.0) + (d("tD") ?: 0.0) + (d("tG") ?: 0.0)).let { abs(it - 100) < 0.01 }
    val valid = name.isNotBlank() && f.values.all { it.toDoubleOrNull() != null } && (d("target") ?: 0.0) > 0 && Regex("""\d{4}-\d{2}""").matches(start) && mixOk

    @Composable
    fun num(label: String, k: String, m: Modifier) = AmountInput(label, f[k] ?: "", { v -> f = f + (k to v) }, m)

    FormSheet("Edit plan", onDismiss) {
        TextInput("Goal name", name, { name = it })
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) { num("Target corpus (₹)", "target", Modifier.weight(1f)); TextInput("Start (YYYY-MM)", start, { start = it.take(7) }, Modifier.weight(1f)) }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) { num("Months", "months", Modifier.weight(1f)); num("Age now", "age", Modifier.weight(1f)); num("Goal age", "goalAge", Modifier.weight(1f)) }
        Text("Monthly SIPs (year 1)", fontWeight = FontWeight.Bold, color = p.text)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) { num("Equity ₹", "sipE", Modifier.weight(1f)); num("Debt ₹", "sipD", Modifier.weight(1f)); num("Gold ₹", "sipG", Modifier.weight(1f)) }
        Text("Expected returns % a year", fontWeight = FontWeight.Bold, color = p.text)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) { num("Equity", "eqR", Modifier.weight(1f)); num("Debt", "dR", Modifier.weight(1f)); num("Gold", "gR", Modifier.weight(1f)) }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) { num("Stress equity", "stress", Modifier.weight(1f)); num("SIP step-up", "stepup", Modifier.weight(1f)); num("Inflation", "inflation", Modifier.weight(1f)) }
        Text("Target mix % (must total 100)", fontWeight = FontWeight.Bold, color = if (mixOk) p.text else p.danger)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) { num("Equity", "tE", Modifier.weight(1f)); num("Debt", "tD", Modifier.weight(1f)); num("Gold", "tG", Modifier.weight(1f)) }
        SheetButtons("Save plan", valid, busy, onPrimary = {
            val body = Plan(name.trim(), d("target")!!, start, d("months")!!.toInt(), d("age")!!.toInt(), d("goalAge")!!.toInt(), d("stepup")!!, d("inflation")!!,
                d("eqR")!!, d("dR")!!, d("gR")!!, d("stress")!!, d("sipE")!!, d("sipD")!!, d("sipG")!!, d("tE")!!, d("tD")!!, d("tG")!!)
            scope.launch {
                busy = true
                try { Api.put<JsonElement>("/wealth/plan", body.toJson()); Toast.show("Plan saved"); DataVersion.bump(); onDismiss() }
                catch (e: Exception) { Toast.show(e.message ?: "Couldn't save plan") } finally { busy = false }
            }
        }, onCancel = onDismiss)
    }
}

