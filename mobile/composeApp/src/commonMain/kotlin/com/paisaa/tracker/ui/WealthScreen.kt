package com.paisaa.tracker.ui

import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.Spacer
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
        contentPadding = PaddingValues(start = Dim.gutter, end = Dim.gutter, top = contentPadding.calculateTopPadding() + 8.dp, bottom = contentPadding.calculateBottomPadding()),
        verticalArrangement = Arrangement.spacedBy(Dim.gap),
    ) {
        if (pl == null) {
            item { if (error != null) ErrorBox(error!!) { DataVersion.bump() } else SkeletonScreen(rows = 3) }
            return@LazyColumn
        }
        val totals = bucketTotals(assets)
        val roadmap = projectRoadmap(pl, totals.goal)
        val s = computeStandings(pl, totals.goal, roadmap)
        item {
            ScreenTitle(pl.goalName.substringBefore(':')) { GlassIconButton(Glyph.Edit, { editPlan = true }, contentDescription = "Edit plan") }
        }
        item {
            // Goal card: one clear figure (progress), the bar, and the two numbers that explain it.
            SoftCard(padding = 24.dp) {
                Row(verticalAlignment = Alignment.Bottom) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        FitText("Progress", labelStyle())
                        FitText(pct1(s.progressPct), displayStyle(44, FontWeight.Bold).copy(fontFeatureSettings = "tnum"))
                    }
                    FitText("of ${fmtINRCompact(pl.targetCorpus)} by ${pl.goalAge}", labelStyle(), Modifier.padding(bottom = 8.dp))
                }
                Spacer(Modifier.height(16.dp))
                ProgressBar((s.progressPct / 100).toFloat(), p.accent, height = 12.dp)
                Spacer(Modifier.height(22.dp))
                Row {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        FitText("Net worth", metaStyle())
                        FitText(fmtINRCompact(totals.netWorth), displayStyle(22, FontWeight.Bold).copy(fontFeatureSettings = "tnum"))
                    }
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp), horizontalAlignment = Alignment.End) {
                        FitText("Projected at ${pl.goalAge}", metaStyle())
                        FitText(fmtINRCompact(s.projectedBase), displayStyle(22, FontWeight.Bold).copy(fontFeatureSettings = "tnum",
                            color = if (s.onTrackBase) p.success else p.danger))
                    }
                }
                Spacer(Modifier.height(20.dp))
                GlassButton("Save snapshot", {
                    scope.launch {
                        try {
                            Api.post<JsonElement>("/wealth/snapshot", SnapshotBody(totals.netWorth, totals.byBucket).toJson())
                            Toast.show("Snapshot saved")
                        } catch (e: Exception) { Toast.show(e.message ?: "Couldn't save snapshot") }
                    }
                }, Modifier.fillMaxWidth(), tone = Tone.Plain, icon = Glyph.Check)
            }
        }
        item {
            Segmented(WTab.entries, tab, { tab = it }, { it.name })
        }
        when (tab) {
            WTab.Overview -> {
                item {
                    SoftCard(padding = 0.dp) {
                        FigureRow("Goal corpus", fmtINRCompact(s.goalCorpus), "What the plan builds by ${pl.goalAge}")
                        Divider()
                        FigureRow("Stress case", fmtINRCompact(s.projectedStress), "If returns run lower", if (s.onTrackStress) p.success else p.danger)
                        Divider()
                        FigureRow("Target in today's money", fmtINRCompact(s.targetTodayMoney), "After inflation")
                    }
                }
                item {
                    SoftCard {
                        CardTitle("Projection")
                        LineChart(roadmap.map { it.corpus }, roadmap.map { "${it.age}" }, secondary = roadmap.map { it.corpusStress },
                            target = pl.targetCorpus, markEnd = true)
                        Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                            LegendDot(p.accent, "Base"); LegendDot(p.text3, "Stress"); LegendDot(p.danger, "Target")
                        }
                    }
                }
                item {
                    SoftCard {
                        CardTitle("Allocation")
                        allocationRows(pl, totals.goal).forEach { a ->
                            val color = Color(BUCKET_META[a.bucket]!!.color)
                            Row(Modifier.fillMaxWidth().height(28.dp).padding(top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                                FitText(BUCKET_META[a.bucket]!!.label, bodyStyle(), Modifier.weight(1f))
                                FitText("${pct1(a.currentPct)} / ${pct1(a.targetPct)}", moneyStyle(12).copy(color = if (a.onTrack) p.success else p.danger))
                            }
                            ProgressBar((a.currentPct / 100).toFloat(), color, Modifier.padding(top = 8.dp), target = (a.targetPct / 100).toFloat())
                            FitText(if (a.gap > 0) "${fmtINRCompact(a.gap)} to add" else "Target met", metaStyle(), Modifier.padding(top = 4.dp))
                        }
                    }
                }
                item {
                    SoftCard {
                        CardTitle("Playbook")
                        actionPlan(pl).forEach { Text("•  $it", fontSize = 14.sp, color = p.text, lineHeight = 21.sp, modifier = Modifier.padding(bottom = 8.dp)) }
                    }
                }
            }
            WTab.Tracker -> {
                val rows = trackerRows(pl, actuals, monthKeyNow()).reversed()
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
                                modifier = Modifier.clip(RoundedCornerShape(Dim.radiusSm)).background(bg).padding(horizontal = 10.dp, vertical = 3.dp))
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

/** Label + explanation on the left, figure on the right; one line each, nothing squeezed. */
@Composable
private fun FigureRow(label: String, value: String, hint: String, color: Color = p.text) {
    Row(Modifier.fillMaxWidth().height(76.dp).padding(horizontal = 22.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            FitText(label, bodyStyle(), min = 14.sp)
            FitText(hint, metaStyle())
        }
        Spacer(Modifier.width(12.dp))
        FitText(value, displayStyle(20, FontWeight.Bold).copy(color = color, fontFeatureSettings = "tnum"))
    }
}

@Composable
private fun Divider() = Box(Modifier.fillMaxWidth().padding(horizontal = 22.dp).height(1.dp).background(p.border.copy(alpha = 0.6f)))
