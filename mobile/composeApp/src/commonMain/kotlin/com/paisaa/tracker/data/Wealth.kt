package com.paisaa.tracker.data

import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.datetime.Clock
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.datetime.daysUntil
import kotlinx.datetime.todayIn
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlin.math.max
import kotlin.math.pow
import kotlin.math.roundToLong

// Port of the net-worth half of frontend/src/hooks/useWealth.js + utils/wealth.js
// (assetsLive + bucketTotals), so Home shows the same number as the website.

val COMPOUND_FREQ = mapOf("Quarterly" to 4, "Semi-annually" to 2, "Annually" to 1)

private fun autoMeta(auto: String, bucket: String, counts: Boolean) =
    JsonObject(mapOf("auto" to JsonPrimitive(auto), "bucket" to JsonPrimitive(bucket), "counts" to JsonPrimitive(counts)))

data class KindMeta(val label: String, val emoji: String, val bucket: String, val counts: Boolean)

/** utils/wealth.js KIND_META: kind → default bucket and whether it counts toward the goal. */
val KIND_META = linkedMapOf(
    "nps" to KindMeta("NPS", "🪺", "retirement", false), "epf" to KindMeta("EPF", "🏢", "retirement", false),
    "ppf" to KindMeta("PPF", "🏛️", "retirement", false), "fd" to KindMeta("Fixed Deposit", "🏦", "debt", true),
    "esop" to KindMeta("ESOP", "📜", "equity", false), "rsu" to KindMeta("RSU", "📜", "equity", false),
    "gold" to KindMeta("Gold", "🪙", "gold", true), "silver" to KindMeta("Silver", "🥈", "gold", false),
    "commodity" to KindMeta("Commodity", "🛢️", "gold", false), "real_estate" to KindMeta("Real Estate", "🏠", "other", false),
    "cash" to KindMeta("Cash", "💵", "cash", false), "other" to KindMeta("Other", "📊", "equity", true),
)

data class BucketMeta(val label: String, val color: Long, val emoji: String)

val BUCKET_META = linkedMapOf(
    "equity" to BucketMeta("Equity", 0xFF4F7A5B, "📈"), "debt" to BucketMeta("Debt", 0xFFC08A3E, "🏦"),
    "gold" to BucketMeta("Commodities", 0xFFC9A227, "🪙"), "emergency" to BucketMeta("Emergency", 0xFF6B8CAE, "🛟"),
    "cash" to BucketMeta("Cash", 0xFF8A8F98, "💵"), "retirement" to BucketMeta("Retirement", 0xFF7A6BAE, "🪺"),
)
val GOAL_BUCKETS = listOf("equity", "debt", "gold")

fun bucketOf(a: Asset): String = a.m.bucket ?: KIND_META[a.kind]?.bucket ?: "other"
fun countsToGoal(a: Asset): Boolean = a.m.countsFlag ?: KIND_META[a.kind]?.counts ?: false

/** utils/wealth.js bucketTotals: per-bucket value, the equity/debt/gold goal split, and net worth. */
data class BucketTotals(val byBucket: Map<String, Double>, val goal: Map<String, Double>, val goalCorpus: Double, val netWorth: Double)

fun bucketTotals(assets: List<Asset>): BucketTotals {
    val by = mutableMapOf<String, Double>()
    val goal = mutableMapOf("equity" to 0.0, "debt" to 0.0, "gold" to 0.0)
    var nw = 0.0; var corpus = 0.0
    for (a in assets) {
        val v = fdCurrentValue(a); val b = bucketOf(a)
        by[b] = (by[b] ?: 0.0) + v
        nw += v
        if (countsToGoal(a) && b in GOAL_BUCKETS) { corpus += v; goal[b] = goal.getValue(b) + v }
    }
    return BucketTotals(by, goal, corpus, nw)
}

/** principal · (1 + r/n)^(n·t) at maturity, or null if not a computed FD. */
fun fdMaturityValue(a: Asset): Double? {
    if (!isComputedFd(a) || a.maturityDate == null) return null
    val start = runCatching { LocalDate.parse(a.m.startDate!!.take(10)) }.getOrNull() ?: return null
    val end = runCatching { LocalDate.parse(a.maturityDate.take(10)) }.getOrNull() ?: return null
    val t = max(0.0, start.daysUntil(end) / 365.25)
    val n = COMPOUND_FREQ[a.m.compounding] ?: 4
    return (a.invested!! * (1 + (a.expectedReturn!! / 100) / n).pow(n * t) * 100).roundToLong() / 100.0
}

private fun isComputedFd(a: Asset) =
    (a.invested ?: 0.0) != 0.0 && a.expectedReturn != null && a.m.startDate != null && a.m.compounding != null

/** principal · (1 + r/n)^(n·t), valued today; falls back to the stored value. */
fun fdCurrentValue(a: Asset): Double {
    if (!isComputedFd(a)) return a.currentValue ?: 0.0
    val start = runCatching { LocalDate.parse(a.m.startDate!!.take(10)) }.getOrNull() ?: return a.currentValue ?: 0.0
    val today = Clock.System.todayIn(TimeZone.currentSystemDefault())
    val t = max(0.0, start.daysUntil(today) / 365.25)
    val n = COMPOUND_FREQ[a.m.compounding] ?: 4
    val v = a.invested!! * (1 + (a.expectedReturn!! / 100) / n).pow(n * t)
    return (v * 100).roundToLong() / 100.0
}

/** Assets with the live ledger bank balance and real MF/stock/RSU holdings folded in. */
fun liveAssets(assets: List<Asset>, bank: BankBalance?, mf: List<Holding>, stocks: List<Holding>, rsu: List<Holding>): List<Asset> {
    var out = assets
    if (bank != null) {
        var hit = false
        out = out.map {
            if (it.m.auto == "bank" || it.name == "Bank balance") {
                hit = true
                it.copy(currentValue = bank.total, meta = JsonObject((it.meta ?: JsonObject(emptyMap())) + autoMeta("bank", "cash", false)))
            } else it
        }
        if (!hit && bank.total != 0.0) out = out + Asset(id = "auto-bank", kind = "cash", name = "Bank balance", currentValue = bank.total, meta = autoMeta("bank", "cash", false))
    }
    if (mf.isNotEmpty()) out = out + Asset(id = "auto-mf", name = "Mutual funds", invested = mf.sumOf { it.investedAmt }, currentValue = mf.sumOf { it.currentValue ?: 0.0 }, meta = autoMeta("mf", "equity", true))
    if (rsu.isNotEmpty()) {
        out = out.filter { it.kind != "rsu" } +
            Asset(id = "auto-rsu", kind = "rsu", name = "RSUs", invested = rsu.sumOf { it.investedAmt }, currentValue = rsu.sumOf { it.currentValue ?: it.investedAmt }, meta = autoMeta("rsu", "equity", false))
    }
    if (stocks.isNotEmpty()) out = out + Asset(id = "auto-stocks", name = "Stocks", invested = stocks.sumOf { it.investedAmt }, currentValue = stocks.sumOf { it.currentValue ?: 0.0 }, meta = autoMeta("stocks", "equity", true))
    return out
}

fun netWorth(assets: List<Asset>): Double = bucketTotals(assets).netWorth

/** Fetches everything net worth depends on, in parallel. Optional feeds degrade to empty like the web. */
suspend fun loadNetWorth(): Double = netWorth(loadLiveAssets())

suspend fun loadLiveAssets(): List<Asset> = coroutineScope {
    val a = async { Api.get<List<Asset>>("/wealth/assets") }
    val bank = async { runCatching { Api.get<BankBalance>("/wealth/bank-balance") }.getOrNull() }
    val mf = async { runCatching { Api.get<List<Holding>>("/investments/mf") }.getOrDefault(emptyList()) }
    val st = async { runCatching { Api.get<List<Holding>>("/investments/stocks") }.getOrDefault(emptyList()) }
    val rsu = async { runCatching { Api.get<List<Holding>>("/investments/rsu") }.getOrDefault(emptyList()) }
    liveAssets(a.await(), bank.await(), mf.await(), st.await(), rsu.await())
}
