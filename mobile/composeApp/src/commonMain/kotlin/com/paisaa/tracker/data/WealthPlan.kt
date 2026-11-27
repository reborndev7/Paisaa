package com.paisaa.tracker.data

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.pow

// Port of the plan half of frontend/src/utils/wealth.js. The server stores only the
// plan config + raw holdings; every projection is computed client-side, as on the web.

@Serializable
data class Plan(
    @SerialName("goal_name") val goalName: String = "My goal",
    @SerialName("target_corpus") val targetCorpus: Double = 10_000_000.0,
    @SerialName("start_month") val startMonth: String = "2026-01",
    val months: Int = 120,
    @SerialName("current_age") val currentAge: Int = 30,
    @SerialName("goal_age") val goalAge: Int = 40,
    @SerialName("stepup_pct") val stepupPct: Double = 10.0,
    @SerialName("inflation_pct") val inflationPct: Double = 6.0,
    @SerialName("equity_return") val equityReturn: Double = 12.0,
    @SerialName("debt_return") val debtReturn: Double = 7.0,
    @SerialName("gold_return") val goldReturn: Double = 8.0,
    @SerialName("stress_equity") val stressEquity: Double = 8.0,
    @SerialName("sip_equity") val sipEquity: Double = 0.0,
    @SerialName("sip_debt") val sipDebt: Double = 0.0,
    @SerialName("sip_gold") val sipGold: Double = 0.0,
    @SerialName("target_equity_pct") val targetEquityPct: Double = 60.0,
    @SerialName("target_debt_pct") val targetDebtPct: Double = 30.0,
    @SerialName("target_gold_pct") val targetGoldPct: Double = 10.0,
)

@Serializable
data class MonthActual(@SerialName("month_key") val monthKey: String = "", val total: Double = 0.0, val buckets: Map<String, Double> = emptyMap())

@Serializable
data class Snapshot(val date: String = "", val total: Double = 0.0)

@Serializable
data class SnapshotBody(val total: Double, val breakdown: Map<String, Double>)

private class Growth(val yearEnd: List<Double>, val yearSip: List<Double>, val yearInvested: List<Double>)

/** Monthly compounding; the SIP steps up every 12 months. */
private fun growBucket(start: Double, monthlySip: Double, annualPct: Double, stepupPct: Double, months: Int): Growth {
    val rm = annualPct / 100 / 12
    var v = start; var sip = monthlySip; var block = 0.0
    val ye = mutableListOf<Double>(); val ys = mutableListOf<Double>(); val yi = mutableListOf<Double>()
    for (m in 1..months) {
        v = v * (1 + rm) + sip
        block += sip
        if (m % 12 == 0) { ye += v; ys += sip; yi += block; block = 0.0; sip *= 1 + stepupPct / 100 }
    }
    if (months % 12 != 0) { ye += v; ys += sip; yi += block }
    return Growth(ye, ys, yi)
}

private val MON = listOf("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")

fun addMonthKey(mk: String, n: Int): String {
    val (y, m) = mk.split("-").map { it.toInt() }
    val idx = y * 12 + (m - 1) + n
    return "${idx / 12}-${(idx % 12 + 1).toString().padStart(2, '0')}"
}

private fun monthLabel(mk: String, n: Int): String { val k = addMonthKey(mk, n); return "${MON[k.substring(5).toInt() - 1]} ${k.take(4)}" }

fun monthDiff(a: String, b: String): Int {
    val (ay, am) = a.split("-").map { it.toInt() }; val (by, bm) = b.split("-").map { it.toInt() }
    return (by - ay) * 12 + (bm - am)
}

data class RoadmapRow(val year: Int, val period: String, val age: Int, val sipTotal: Double, val investedThisYear: Double,
                      val equity: Double, val debt: Double, val gold: Double, val corpus: Double, val pctTarget: Double, val corpusStress: Double)

fun projectRoadmap(plan: Plan, cur: Map<String, Double>): List<RoadmapRow> {
    val e0 = cur["equity"] ?: 0.0; val d0 = cur["debt"] ?: 0.0; val g0 = cur["gold"] ?: 0.0
    val years = ceil(plan.months / 12.0).toInt()
    val eq = growBucket(e0, plan.sipEquity, plan.equityReturn, plan.stepupPct, plan.months)
    val db = growBucket(d0, plan.sipDebt, plan.debtReturn, plan.stepupPct, plan.months)
    val gd = growBucket(g0, plan.sipGold, plan.goldReturn, plan.stepupPct, plan.months)
    val es = growBucket(e0, plan.sipEquity, plan.stressEquity, plan.stepupPct, plan.months)
    val rows = mutableListOf(RoadmapRow(0, "Today (${monthLabel(plan.startMonth, 0)})", plan.currentAge, 0.0, 0.0, e0, d0, g0,
        e0 + d0 + g0, (e0 + d0 + g0) / plan.targetCorpus * 100, e0 + d0 + g0))
    for (i in 0 until years) {
        val corpus = eq.yearEnd[i] + db.yearEnd[i] + gd.yearEnd[i]
        rows += RoadmapRow(
            i + 1, "${monthLabel(plan.startMonth, i * 12)} – ${monthLabel(plan.startMonth, (i + 1) * 12 - 1)}", plan.currentAge + i + 1,
            eq.yearSip[i] + db.yearSip[i] + gd.yearSip[i], eq.yearInvested[i] + db.yearInvested[i] + gd.yearInvested[i],
            eq.yearEnd[i], db.yearEnd[i], gd.yearEnd[i], corpus, corpus / plan.targetCorpus * 100, es.yearEnd[i] + db.yearEnd[i] + gd.yearEnd[i],
        )
    }
    return rows
}

data class Standings(val goalCorpus: Double, val progressPct: Double, val projectedBase: Double, val projectedStress: Double,
                     val targetTodayMoney: Double, val onTrackBase: Boolean, val onTrackStress: Boolean)

fun computeStandings(plan: Plan, cur: Map<String, Double>, roadmap: List<RoadmapRow>): Standings {
    val corpus = (cur["equity"] ?: 0.0) + (cur["debt"] ?: 0.0) + (cur["gold"] ?: 0.0)
    val last = roadmap.last()
    return Standings(corpus, corpus / plan.targetCorpus * 100, last.corpus, last.corpusStress,
        plan.targetCorpus / (1 + plan.inflationPct / 100).pow(plan.months / 12.0),
        last.corpus >= plan.targetCorpus, last.corpusStress >= plan.targetCorpus)
}

data class AllocationRow(val bucket: String, val value: Double, val currentPct: Double, val targetPct: Double, val targetValue: Double, val gap: Double, val onTrack: Boolean)

/** Target vs current mix with the sheet's 5-point drift tolerance. */
fun allocationRows(plan: Plan, cur: Map<String, Double>): List<AllocationRow> {
    val total = GOAL_BUCKETS.sumOf { cur[it] ?: 0.0 }.takeIf { it != 0.0 } ?: 1.0
    val targets = mapOf("equity" to plan.targetEquityPct, "debt" to plan.targetDebtPct, "gold" to plan.targetGoldPct)
    return GOAL_BUCKETS.map { b ->
        val v = cur[b] ?: 0.0; val cp = v / total * 100; val tp = targets.getValue(b); val tv = plan.targetCorpus * tp / 100
        AllocationRow(b, v, cp, tp, tv, tv - v, abs(cp - tp) <= 5)
    }
}

data class Planned(val equity: Double, val debt: Double, val gold: Double) { val total get() = equity + debt + gold }

fun plannedForMonth(plan: Plan, mk: String): Planned? {
    val idx = monthDiff(plan.startMonth, mk)
    if (idx < 0 || idx >= plan.months) return null
    val f = (1 + plan.stepupPct / 100).pow(idx / 12)
    return Planned(plan.sipEquity * f, plan.sipDebt * f, plan.sipGold * f)
}

enum class TrackStatus(val label: String) { PrePlan("Before plan"), InProgress("This month"), OnTrack("On track"), Short("Short"), Missed("Missed") }

data class TrackerRow(val mk: String, val planned: Planned?, val goalActual: Double, val status: TrackStatus, val gap: Double?, val cumGap: Double?)

private val PLAN_COUNTED = listOf("equity", "debt", "gold", "unassigned")

/** Last [span] months: planned vs actually invested (Investments-category ledger entries). */
fun trackerRows(plan: Plan, actuals: List<MonthActual>, nowMk: String, span: Int = 12): List<TrackerRow> {
    val by = actuals.associateBy { it.monthKey }
    var cum = 0.0
    return (span - 1 downTo 0).map { i ->
        val mk = addMonthKey(nowMk, -i)
        val a = by[mk]?.buckets.orEmpty()
        val actual = PLAN_COUNTED.sumOf { a[it] ?: 0.0 }
        val planned = plannedForMonth(plan, mk)
        val status = when {
            planned == null -> TrackStatus.PrePlan
            mk == nowMk -> TrackStatus.InProgress
            actual >= planned.total * 0.95 -> TrackStatus.OnTrack
            actual > 0 -> TrackStatus.Short
            else -> TrackStatus.Missed
        }
        if (planned != null && mk != nowMk) cum += actual - planned.total
        TrackerRow(mk, planned, actual, status, planned?.let { actual - it.total }, planned?.let { cum })
    }
}

/** The playbook text from actionPlan(), built from the user's own plan. */
fun actionPlan(plan: Plan): List<String> {
    val goalEnd = addMonthKey(plan.startMonth, plan.months - 1)
    val glide = addMonthKey(plan.startMonth, maxOf(0, plan.months - 24))
    return listOf(
        "Keep 6 months of expenses as an emergency fund in a liquid fund or sweep-in FD. It is not part of the goal.",
        "Monthly: ${fmtINR(plan.sipEquity)} equity (index / flexi-cap / stocks), ${fmtINR(plan.sipDebt)} debt (arbitrage fund or NSC), ${fmtINR(plan.sipGold)} commodities (Gold ETF / FoF). Raise SIPs ${plan.stepupPct.toInt()}% every year.",
        "As each FD matures, follow the debt plan. Never break an FD early.",
        "Lock long-term debt so it matures by your goal date ($goalEnd): RBI Floating Rate Bonds (7-year) and 5-year NSCs only while they still mature in time.",
        "Gold: use a Gold ETF or Gold fund-of-funds. Avoid digital gold apps (unregulated, no investor protection).",
        "RSUs: sell on vest, move proceeds into equity funds, and log them in the ledger as Investments.",
        "From $glide: start a glide path — route new money to debt and shift some equity to debt each half-year.",
    )
}
