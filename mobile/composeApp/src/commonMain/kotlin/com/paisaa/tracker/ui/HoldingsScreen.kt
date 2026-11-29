package com.paisaa.tracker.ui

import com.paisaa.tracker.data.Privacy
import com.paisaa.tracker.data.MASKED
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.layout.height
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.paisaa.tracker.data.Api
import com.paisaa.tracker.data.Asset
import com.paisaa.tracker.data.BankBalance
import com.paisaa.tracker.data.AssetBody
import com.paisaa.tracker.data.BUCKET_META
import com.paisaa.tracker.data.COMPOUND_FREQ
import com.paisaa.tracker.data.DataVersion
import com.paisaa.tracker.data.KIND_META
import com.paisaa.tracker.data.MfBody
import com.paisaa.tracker.data.MfTrade
import com.paisaa.tracker.data.MutualFund
import com.paisaa.tracker.data.Rsu
import com.paisaa.tracker.data.RsuBody
import com.paisaa.tracker.data.Settings
import com.paisaa.tracker.data.Stock
import com.paisaa.tracker.data.StockBody
import com.paisaa.tracker.data.StockTrade
import com.paisaa.tracker.data.bucketOf
import com.paisaa.tracker.data.countsToGoal
import com.paisaa.tracker.data.fdCurrentValue
import com.paisaa.tracker.data.fdMaturityValue
import com.paisaa.tracker.data.fmtDate
import com.paisaa.tracker.data.fmtINR
import com.paisaa.tracker.data.fmtINRCompact
import com.paisaa.tracker.data.toJson
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlin.math.abs
import kotlin.math.roundToLong

private enum class HTab(val label: String) { Funds("Funds"), Stocks("Stocks"), Rsus("RSUs"), Other("Other") }

private data class Holdings(val mf: List<MutualFund>, val stocks: List<Stock>, val rsu: List<Rsu>, val assets: List<Asset>)

private sealed interface HEdit {
    data class Fund(val f: MutualFund?) : HEdit
    data class Stk(val s: Stock?) : HEdit
    data class R(val r: Rsu?) : HEdit
    data class A(val a: Asset?) : HEdit
}

private fun pct(gain: Double, base: Double) = if (base > 0) gain / base * 100 else 0.0
private fun pctStr(v: Double): String { val r = (abs(v) * 10).roundToLong(); return (if (v < 0) "-" else "+") + "${r / 10}.${r % 10}%" }
private fun num(v: Double): String = if (v % 1.0 == 0.0) v.toLong().toString() else ((v * 10000).roundToLong() / 10000.0).toString()


/** frontend/src/tabs/Investments.jsx: mutual funds, stocks, RSU vests and other holdings (FDs, EPF, gold…). */
@Composable
fun HoldingsScreen(contentPadding: PaddingValues) {
    var tab by rememberSaveable { mutableStateOf(HTab.Funds) }
    var data by remember { mutableStateOf<Holdings?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var editing by remember { mutableStateOf<HEdit?>(null) }
    var refreshing by remember { mutableStateOf(false) }
    var importing by remember { mutableStateOf<Boolean?>(null) }   // true = stocks, false = funds
    val scope = rememberCoroutineScope()
    val version = DataVersion.value

    LaunchedEffect(version) {
        try {
            data = coroutineScope {
                val mf = async { Api.get<List<MutualFund>>("/investments/mf") }
                val st = async { Api.get<List<Stock>>("/investments/stocks") }
                val rsu = async { runCatching { Api.get<List<Rsu>>("/investments/rsu") }.getOrDefault(emptyList()) }
                val a = async { runCatching { Api.get<List<Asset>>("/wealth/assets") }.getOrDefault(emptyList()) }
                val bank = async { runCatching { Api.get<BankBalance>("/wealth/bank-balance") }.getOrNull() }
                // "Bank balance" shows the live ledger balance (same as the Wealth tab), not the figure typed in once.
                val b = bank.await()
                val assets = a.await().map { if (b != null && it.name == "Bank balance") it.copy(currentValue = b.total) else it }
                Holdings(mf.await(), st.await(), rsu.await(), assets)
            }
            error = null
        } catch (e: Exception) { error = e.message ?: "Couldn't load holdings" }
    }

    fun refresh() = scope.launch {
        refreshing = true
        try {
            val msg = when (tab) {
                HTab.Funds -> Api.post<JsonObject>("/investments/mf/refresh-nav").let { "NAVs refreshed for ${it["updated"]} of ${it["total"]} funds" }
                HTab.Stocks -> Api.post<JsonObject>("/investments/stocks/refresh").let {
                    if (it["market_open"]?.toString() == "false") "Market is closed — prices not updated" else "Live prices updated for ${it["updated"]} stocks"
                }
                HTab.Rsus -> { Api.post<JsonObject>("/investments/rsu/refresh"); "RSU prices updated" }
                HTab.Other -> "Nothing to refresh"
            }
            Toast.show(msg); DataVersion.bump()
        } catch (e: Exception) { Toast.show(e.message ?: "Refresh failed") }
        refreshing = false
    }

    Box(Modifier.fillMaxSize()) {
        LazyColumn(
            Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = contentPadding.calculateTopPadding() + 16.dp, bottom = contentPadding.calculateBottomPadding() + 96.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            item { ScreenTitle("Holdings") }
            val d = data
            if (d != null) item {
                // Same totals as portfolioTotals() on the web: funds + stocks.
                val inv = d.mf.sumOf { it.investedAmt ?: 0.0 } + d.stocks.sumOf { it.investedAmt ?: 0.0 }
                val cur = d.mf.sumOf { it.currentValue ?: 0.0 } + d.stocks.sumOf { it.currentValue ?: it.investedAmt ?: 0.0 }
                Row(horizontalArrangement = Arrangement.spacedBy(Dim.gap)) {
                    StatTile("Value", fmtINRCompact(cur), Tint.Sage, Modifier.weight(1f))
                    StatTile("Invested", fmtINRCompact(inv), Tint.Peach, Modifier.weight(1f))
                    StatTile("Returns", pctStr(pct(cur - inv, inv)), Tint.Lavender, Modifier.weight(1f), valueColor = if (cur - inv >= 0) p.success else p.danger)
                }
            }
            item {
                Segmented(HTab.entries, tab, { tab = it }, { it.label })
            }
            if (tab != HTab.Other) item {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    GlassButton(if (refreshing) "Refreshing" else if (tab == HTab.Funds) "Refresh NAVs" else "Refresh prices", { refresh() },
                        Modifier.weight(1f), tone = Tone.Plain, enabled = !refreshing, icon = Glyph.Refresh)
                    if (tab != HTab.Rsus) GlassButton("Import Groww", { importing = tab == HTab.Stocks }, Modifier.weight(1f), tone = Tone.Plain, icon = Glyph.Add)
                }
            }
            when {
                d == null && error != null -> item { ErrorBox(error!!) { DataVersion.bump() } }
                d == null -> item { SkeletonGroup(6) }
                tab == HTab.Funds -> if (d.mf.isEmpty()) item { EmptyNote("No funds yet. Every empire starts with one SIP.") } else item { Group(d.mf, inset = 16.dp) { f ->
                    val gain = (f.currentValue ?: 0.0) - (f.investedAmt ?: 0.0)
                    HoldingCard(f.fundName, "${num(f.units)} units", f.currentValue ?: 0.0,
                        f.investedAmt, gain, pct(gain, f.investedAmt ?: 0.0)) { editing = HEdit.Fund(f) }
                } }
                tab == HTab.Stocks -> if (d.stocks.isEmpty()) item { EmptyNote("No stocks yet. Your portfolio is at peace.") } else item { Group(d.stocks, inset = 16.dp) { s ->
                    val value = s.currentValue ?: s.investedAmt ?: 0.0
                    val gain = s.pnl ?: (value - (s.investedAmt ?: 0.0))
                    HoldingCard(s.symbol, "${num(s.quantity)} @ ${if (Privacy.hidden) MASKED else "₹" + num(s.avgBuyPrice)}", value,
                        s.investedAmt, gain, s.pnlPct ?: pct(gain, s.investedAmt ?: 0.0)) { editing = HEdit.Stk(s) }
                } }
                tab == HTab.Rsus -> if (d.rsu.isEmpty()) item { EmptyNote("No RSU vests yet. Patience, the cliff is coming.") } else item { Group(d.rsu, inset = 16.dp) { r ->
                    val value = r.currentValue ?: r.investedAmt
                    HoldingCard(r.symbol, "${num(r.quantity)} sh · ${fmtDate(r.vestDate)}", value, r.investedAmt,
                        r.pnl ?: 0.0, r.pnlPct ?: 0.0) { editing = HEdit.R(r) }
                } }
                else -> {
                    item(key = "nps") { NpsSetting() }
                    val manual = d.assets.filter { it.m.auto == null }
                    if (manual.isEmpty()) item { EmptyNote("Nothing else here. No gold, no FDs, no drama.") }
                    manual.groupBy { bucketOf(it) }.entries.sortedBy { BUCKET_META.keys.indexOf(it.key).let { i -> if (i < 0) 99 else i } }.forEach { (bucket, list) ->
                        item(key = "h-$bucket") {
                            SectionHeader("${BUCKET_META[bucket]?.label ?: bucket.replaceFirstChar { it.uppercase() }}  ·  ${fmtINRCompact(list.sumOf { fdCurrentValue(it) })}")
                        }
                        item(key = "g-$bucket") { Group(list) { a -> AssetCard(a) { editing = HEdit.A(a) } } }
                    }
                }
            }
        }
        GlassButton(when (tab) { HTab.Funds -> "Fund"; HTab.Stocks -> "Stock"; HTab.Rsus -> "RSU"; HTab.Other -> "Holding" },
            { editing = when (tab) { HTab.Funds -> HEdit.Fund(null); HTab.Stocks -> HEdit.Stk(null); HTab.Rsus -> HEdit.R(null); HTab.Other -> HEdit.A(null) } },
            Modifier.align(Alignment.BottomEnd).padding(end = Dim.gutter, bottom = contentPadding.calculateBottomPadding() - 8.dp), icon = Glyph.Add)
    }

    when (val e = editing) {
        is HEdit.Fund -> FundSheet(e.f) { editing = null }
        is HEdit.Stk -> StockSheet(e.s) { editing = null }
        is HEdit.R -> RsuSheet(e.r) { editing = null }
        is HEdit.A -> AssetSheet(e.a) { editing = null }
        null -> Unit
    }
    importing?.let { GrowwImportSheet(it) { importing = null } }
}

/** Investments.jsx NpsSetting: NPS is cut from salary, so the BFF adds this to the NPS holding on every Salary income. */
@Composable
private fun NpsSetting() {
    val scope = rememberCoroutineScope()
    var saved by remember { mutableStateOf<Double?>(null) }
    var v by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { saved = Settings.load().npsMonthly ?: 0.0; v = saved?.takeIf { it > 0 }?.let(::num) ?: "" }
    SoftCard(padding = 14.dp) {
        CardTitle("NPS monthly contribution")
        Text("Added to your NPS holding every time you log a Salary income.", style = metaStyle())
        Spacer(Modifier.size(10.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.Bottom) {
            AmountInput("₹ / month", v, { v = it }, Modifier.weight(1f))
            GlassButton(if (busy) "Saving" else "Save", {
                val amt = v.toDoubleOrNull() ?: 0.0
                busy = true
                scope.launch {
                    try { Api.put<JsonElement>("/settings", JsonObject(mapOf("nps_monthly" to JsonPrimitive(amt)))); saved = amt; Settings.load(); Toast.show("NPS amount saved, added on every salary entry") }
                    catch (e: Exception) { Toast.show(e.message ?: "Couldn't save") } finally { busy = false }
                }
            }, enabled = saved != null && !busy && (v.toDoubleOrNull() ?: 0.0) != saved)
        }
    }
}

@Composable
private fun HoldingCard(title: String, sub: String, value: Double, invested: Double?, gain: Double, gainPct: Double, onClick: () -> Unit) {
    Row(Modifier.fillMaxWidth().height(64.dp).clip(RoundedCornerShape(16.dp)).pressable(onClick).padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            FitText(title, bodyStyle(), min = 15.sp)
            FitText(sub, metaStyle())
        }
        Spacer(Modifier.width(10.dp))
        Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(3.dp)) {
            FitText(fmtINR(value), moneyStyle(), align = TextAlign.End)
            if (invested != null) FitText(pctStr(gainPct), metaStyle().copy(fontWeight = FontWeight.Bold, color = if (gain >= 0) p.success else p.danger), align = TextAlign.End)
        }
    }
}

@Composable
private fun AssetCard(a: Asset, onClick: () -> Unit) {
    val cur = fdCurrentValue(a)
    val mat = fdMaturityValue(a)
    Row(Modifier.fillMaxWidth().height(64.dp).clip(RoundedCornerShape(16.dp)).pressable(onClick).padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically) {
        EmojiBadge(assetEmoji(a.kind), 44.dp)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            FitText(a.name, bodyStyle(), min = 15.sp)
            FitText(listOfNotNull(KIND_META[a.kind]?.label, a.maturityDate?.let { fmtDate(it) }).joinToString("  ·  "), metaStyle())
        }
        Spacer(Modifier.width(10.dp))
        Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(3.dp)) {
            FitText(fmtINR(cur), moneyStyle(), align = TextAlign.End)
            val inv = a.invested?.takeIf { it > 0 }
            if (mat != null) FitText(fmtINRCompact(mat) + " at maturity", metaStyle(), align = TextAlign.End)
            else if (inv != null) FitText(pctStr(pct(cur - inv, inv)), metaStyle().copy(fontWeight = FontWeight.Bold, color = if (cur >= inv) p.success else p.danger), align = TextAlign.End)
        }
    }
}

// ── Sheets ────────────────────────────────────────────────────────────────────

@Composable
private fun rememberWrite(onDone: () -> Unit): Pair<Boolean, (String, suspend () -> Unit) -> Unit> {
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    return busy to { msg, block ->
        scope.launch {
            busy = true
            try { block(); Toast.show(msg); DataVersion.bump(); onDone() } catch (e: Exception) { Toast.show(e.message ?: "Failed") } finally { busy = false }
        }
    }
}

/** Buy/sell row shared by funds (units @ NAV) and stocks (qty @ price). */
@Composable
private fun TradeBlock(qtyLabel: String, priceLabel: String, busy: Boolean, onTrade: (buy: Boolean, qty: Double, price: Double) -> Unit) {
    var buy by remember { mutableStateOf(true) }
    var qty by remember { mutableStateOf("") }
    var price by remember { mutableStateOf("") }
    SoftCard(padding = 14.dp) {
        CardTitle("Trade")
        Segmented(listOf(true, false), buy, { buy = it }, { if (it) "Buy" else "Sell" })
        Spacer(Modifier.size(10.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            AmountInput(qtyLabel, qty, { qty = it }, Modifier.weight(1f))
            AmountInput(priceLabel, price, { price = it }, Modifier.weight(1f))
        }
        val q = qty.toDoubleOrNull() ?: 0.0; val pr = price.toDoubleOrNull() ?: 0.0
        Spacer(Modifier.size(10.dp))
        GlassButton(if (buy) "Record buy" else "Record sell", { onTrade(buy, q, pr) }, Modifier.fillMaxWidth(), enabled = q > 0 && pr > 0 && !busy)
    }
}

@Composable
private fun FundSheet(f: MutualFund?, onDismiss: () -> Unit) {
    var name by remember { mutableStateOf(f?.fundName ?: "") }
    var units by remember { mutableStateOf(f?.units?.let(::num) ?: "") }
    var nav by remember { mutableStateOf(f?.nav?.let(::num) ?: "") }
    var invested by remember { mutableStateOf(f?.investedAmt?.let(::num) ?: "") }
    var current by remember { mutableStateOf(f?.currentValue?.let(::num) ?: "") }
    var amc by remember { mutableStateOf(f?.amc ?: "") }
    var folio by remember { mutableStateOf(f?.folioNo ?: "") }
    var confirmDelete by remember { mutableStateOf(false) }
    val (busy, write) = rememberWrite(onDismiss)
    val valid = name.isNotBlank() && (units.toDoubleOrNull() ?: 0.0) > 0

    FormSheet(if (f == null) "Add mutual fund" else "Edit fund", onDismiss) {
        TextInput("Fund name", name, { name = it }, placeholder = "e.g. Parag Parikh Flexi Cap")
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            TextInput("AMC (optional)", amc, { amc = it }, Modifier.weight(1.4f), placeholder = "e.g. PPFAS")
            TextInput("Folio no (optional)", folio, { folio = it }, Modifier.weight(1f))
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            AmountInput("Units", units, { units = it }, Modifier.weight(1f))
            AmountInput("NAV (₹)", nav, { nav = it }, Modifier.weight(1f))
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            AmountInput("Invested (₹)", invested, { invested = it }, Modifier.weight(1f))
            AmountInput("Current value (₹)", current, { current = it }, Modifier.weight(1f))
        }
        if (f != null) TradeBlock("Units", "NAV (₹)", busy) { buy, q, px ->
            write(if (buy) "Purchased ${num(q)} units" else "Redeemed ${num(q)} units") {
                Api.post<JsonElement>("/investments/mf/${f.id}/trade", MfTrade(if (buy) "BUY" else "SELL", q, px).toJson())
            }
        }
        SheetButtons(if (f == null) "Add fund" else "Update", valid, busy,
            onPrimary = {
                val body = MfBody(name.trim(), units.toDouble(), nav.toDoubleOrNull(), invested.toDoubleOrNull(), current.toDoubleOrNull(),
                    amc.trim().ifBlank { null }, folio.trim().ifBlank { null }).toJson()
                write(if (f == null) "Fund added" else "Fund updated") {
                    if (f == null) Api.post<JsonElement>("/investments/mf", body) else Api.put<JsonElement>("/investments/mf/${f.id}", body)
                }
            }, onCancel = onDismiss, onDelete = f?.let { { confirmDelete = true } })
    }
    if (confirmDelete && f != null) ConfirmDialog("Remove fund?", "\"${f.fundName}\" and its value leave your holdings.", "Remove",
        onConfirm = { write("Fund removed") { Api.delete<JsonElement>("/investments/mf/${f.id}") } }, onDismiss = { confirmDelete = false })
}

@Composable
private fun StockSheet(s: Stock?, onDismiss: () -> Unit) {
    var symbol by remember { mutableStateOf(s?.symbol ?: "") }
    var qty by remember { mutableStateOf(s?.quantity?.let(::num) ?: "") }
    var avg by remember { mutableStateOf(s?.avgBuyPrice?.let(::num) ?: "") }
    var buyDate by remember { mutableStateOf("") }
    var confirmDelete by remember { mutableStateOf(false) }
    val (busy, write) = rememberWrite(onDismiss)
    val valid = symbol.isNotBlank() && (qty.toDoubleOrNull() ?: 0.0) > 0 && (avg.toDoubleOrNull() ?: 0.0) > 0

    FormSheet(if (s == null) "Add stock" else "Edit ${s.symbol}", onDismiss) {
        TextInput("NSE symbol", symbol, { symbol = it.uppercase().filter { c -> c.isLetterOrDigit() || c == '-' || c == '&' }.take(20) }, placeholder = "e.g. INFY")
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            AmountInput("Quantity", qty, { qty = it }, Modifier.weight(1f))
            AmountInput("Avg buy price (₹)", avg, { avg = it }, Modifier.weight(1f))
        }
        // Only a new stock logs a BUY transaction on that date (POST /investments/stocks); edits ignore it.
        if (s == null) DateInput("Buy date (optional)", buyDate, { buyDate = it })
        if (s != null) TradeBlock("Quantity", "Price (₹)", busy) { buy, q, px ->
            write(if (buy) "Bought ${num(q)} units" else "Sold ${num(q)} units") {
                Api.post<JsonElement>("/investments/stocks/${s.id}/trade", StockTrade(if (buy) "BUY" else "SELL", q, px).toJson())
            }
        }
        SheetButtons(if (s == null) "Add stock" else "Update", valid, busy,
            onPrimary = {
                val body = StockBody(symbol.trim(), qty.toDouble(), avg.toDouble(), buyDate.ifBlank { null }).toJson()
                write(if (s == null) "Stock added" else "Stock updated") {
                    if (s == null) Api.post<JsonElement>("/investments/stocks", body) else Api.put<JsonElement>("/investments/stocks/${s.id}", body)
                }
            }, onCancel = onDismiss, onDelete = s?.let { { confirmDelete = true } })
    }
    if (confirmDelete && s != null) ConfirmDialog("Remove ${s.symbol}?", "This stock leaves your holdings.", "Remove",
        onConfirm = { write("Stock removed") { Api.delete<JsonElement>("/investments/stocks/${s.id}") } }, onDismiss = { confirmDelete = false })
}

@Composable
private fun RsuSheet(r: Rsu?, onDismiss: () -> Unit) {
    var symbol by remember { mutableStateOf(r?.symbol ?: "") }
    var qty by remember { mutableStateOf(r?.quantity?.let(::num) ?: "") }
    var price by remember { mutableStateOf(r?.vestPrice?.let(::num) ?: "") }
    var date by remember { mutableStateOf(r?.vestDate?.take(10) ?: todayIso()) }
    var notes by remember { mutableStateOf(r?.notes ?: "") }
    var confirmDelete by remember { mutableStateOf(false) }
    val (busy, write) = rememberWrite(onDismiss)
    val valid = Regex("^[A-Z][A-Z.\\-]{0,11}$").matches(symbol) && (qty.toDoubleOrNull() ?: 0.0) > 0 && (price.toDoubleOrNull() ?: 0.0) > 0

    FormSheet(if (r == null) "Add RSU vest" else "Edit RSU vest", onDismiss) {
        TextInput("Ticker", symbol, { symbol = it.uppercase().filter { c -> c.isLetter() || c == '.' || c == '-' }.take(12) }, placeholder = "e.g. ENPH")
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            AmountInput("Shares", qty, { qty = it }, Modifier.weight(1f))
            AmountInput("Vest price ($)", price, { price = it }, Modifier.weight(1f))
        }
        DateInput("Vest date", date, { date = it })
        TextInput("Notes (optional)", notes, { notes = it })
        SheetButtons(if (r == null) "Add vest" else "Update", valid, busy,
            onPrimary = {
                val body = RsuBody(symbol, qty.toDouble(), price.toDouble(), date, notes.trim().ifBlank { null }).toJson()
                write(if (r == null) "RSU vest added" else "RSU vest updated") {
                    if (r == null) Api.post<JsonElement>("/investments/rsu", body) else Api.put<JsonElement>("/investments/rsu/${r.id}", body)
                }
            }, onCancel = onDismiss, onDelete = r?.let { { confirmDelete = true } })
    }
    if (confirmDelete && r != null) ConfirmDialog("Remove vest?", "This RSU lot leaves your holdings.", "Remove",
        onConfirm = { write("RSU vest removed") { Api.delete<JsonElement>("/investments/rsu/${r.id}") } }, onDismiss = { confirmDelete = false })
}

/** frontend/src/utils/wealth.js DEBT_TYPES: instruments a debt holding (kind fd) can be. Only "FD" values itself. */
private val DEBT_TYPES = listOf("FD", "RBI Bond", "Govt / SDL", "AAA / PSU Bond", "NSC", "Arbitrage", "Other")

/** FDs, EPF/PPF/NPS, gold, real estate… (AssetModal.jsx + DebtHoldingModal.jsx). FDs with start date + compounding value themselves. */
@Composable
private fun AssetSheet(a: Asset?, onDismiss: () -> Unit) {
    val str = { k: String -> (a?.meta?.get(k) as? JsonPrimitive)?.takeIf { it.isString }?.content }
    var kind by remember { mutableStateOf(a?.kind ?: "fd") }
    var name by remember { mutableStateOf(a?.name ?: "") }
    var invested by remember { mutableStateOf(a?.invested?.let(::num) ?: "") }
    var current by remember { mutableStateOf(a?.currentValue?.let(::num) ?: "") }
    var monthly by remember { mutableStateOf(a?.monthlyContribution?.let(::num) ?: "") }
    var rate by remember { mutableStateOf(a?.expectedReturn?.let(::num) ?: "") }
    var maturity by remember { mutableStateOf(a?.maturityDate?.take(10) ?: "") }
    var start by remember { mutableStateOf(a?.m?.startDate?.take(10) ?: "") }
    var compounding by remember { mutableStateOf(a?.m?.compounding ?: "Quarterly") }
    var counts by remember { mutableStateOf(a?.let { countsToGoal(it) } ?: (KIND_META[kind]?.counts ?: false)) }
    var bucket by remember { mutableStateOf(a?.let { bucketOf(it) } ?: (KIND_META[kind]?.bucket ?: "equity")) }
    var note by remember { mutableStateOf(a?.m?.note ?: "") }
    var bank by remember { mutableStateOf(str("bank") ?: "") }
    var instrument by remember { mutableStateOf(str("instrument") ?: "FD") }
    var confirmDelete by remember { mutableStateOf(false) }
    val (busy, write) = rememberWrite(onDismiss)
    val isDebt = kind == "fd"
    val isFd = isDebt && instrument == "FD"
    val fdComputed = isFd && start.isNotBlank() && (invested.toDoubleOrNull() ?: 0.0) > 0 && rate.toDoubleOrNull() != null
    val valid = name.isNotBlank() && (fdComputed || current.toDoubleOrNull() != null)

    FormSheet(if (a == null) "Add holding" else "Edit holding", onDismiss) {
        SelectInput("Type", kind, KIND_META.keys.toList(), {
            kind = it; if (a == null) { counts = KIND_META[it]?.counts ?: false; bucket = KIND_META[it]?.bucket ?: bucket }
        }, display = { KIND_META[it]?.label ?: it })
        TextInput("Name", name, { name = it }, placeholder = if (isDebt) "e.g. HDFC FD 2027" else "e.g. EPF")
        if (isDebt) Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            TextInput("Bank / institution", bank, { bank = it }, Modifier.weight(1f), placeholder = "e.g. HDFC Bank")
            SelectInput("Instrument", instrument, DEBT_TYPES, { instrument = it }, Modifier.weight(1f))
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            AmountInput(if (isFd) "Principal (₹)" else "Invested (₹)", invested, { invested = it }, Modifier.weight(1f))
            AmountInput(if (isDebt) "Rate (%)" else "Expected return (%)", rate, { rate = it }, Modifier.weight(1f))
        }
        if (isFd) {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                DateInput("Start date", start.ifBlank { todayIso() }, { start = it }, Modifier.weight(1f))
                SelectInput("Compounding", compounding, COMPOUND_FREQ.keys.toList(), { compounding = it }, Modifier.weight(1f))
            }
        }
        if (!fdComputed) AmountInput("Current value (₹)", current, { current = it })
        AmountInput("Monthly contribution (₹, optional)", monthly, { monthly = it })
        DateInput("Maturity date (optional)", maturity.ifBlank { "" }, { maturity = it })
        SelectInput("Bucket", bucket, BUCKET_META.keys.toList(), { bucket = it }, display = { BUCKET_META[it]?.label ?: it })
        TextInput("Note (optional)", note, { note = it })
        ToggleRow("Counts toward goal", counts, { counts = it })
        SheetButtons(if (a == null) "Add holding" else "Update", valid, busy,
            onPrimary = {
                // Keep every meta field we don't edit here, then apply ours.
                val meta = (a?.meta ?: JsonObject(emptyMap())).toMutableMap().apply {
                    put("counts", JsonPrimitive(counts)); put("bucket", JsonPrimitive(bucket))
                    if (note.isNotBlank()) put("note", JsonPrimitive(note.trim())) else remove("note")
                    if (isDebt) {
                        put("instrument", JsonPrimitive(instrument))
                        if (bank.isNotBlank()) put("bank", JsonPrimitive(bank.trim())) else remove("bank")
                    }
                    // Only an FD auto-values; drop the compounding inputs otherwise so the stored value is used.
                    if (isFd && start.isNotBlank()) { put("start_date", JsonPrimitive(start)); put("compounding", JsonPrimitive(compounding)) }
                    else if (!isFd) { remove("start_date"); remove("compounding") }
                }
                val draft = Asset(kind = kind, invested = invested.toDoubleOrNull(), currentValue = current.toDoubleOrNull(),
                    expectedReturn = rate.toDoubleOrNull(), meta = JsonObject(meta))
                val body = AssetBody(kind, name.trim(), invested.toDoubleOrNull(), if (fdComputed) fdCurrentValue(draft) else current.toDouble(),
                    rate.toDoubleOrNull(), maturity.ifBlank { null }, JsonObject(meta), monthly.toDoubleOrNull()).toJson()
                write(if (a == null) "Holding added" else "Holding updated") {
                    if (a == null) Api.post<JsonElement>("/wealth/assets", body) else Api.put<JsonElement>("/wealth/assets/${a.id}", body)
                }
            }, onCancel = onDismiss, onDelete = a?.let { { confirmDelete = true } })
    }
    if (confirmDelete && a != null) ConfirmDialog("Remove holding?", "\"${a.name}\" leaves your net worth.", "Remove",
        onConfirm = { write("Holding removed") { Api.delete<JsonElement>("/wealth/assets/${a.id}") } }, onDismiss = { confirmDelete = false })
}

