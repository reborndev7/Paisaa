package com.paisaa.tracker.ui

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
import androidx.compose.foundation.shape.RoundedCornerShape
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
    val scope = rememberCoroutineScope()
    val version = DataVersion.value

    LaunchedEffect(version) {
        try {
            data = coroutineScope {
                val mf = async { Api.get<List<MutualFund>>("/investments/mf") }
                val st = async { Api.get<List<Stock>>("/investments/stocks") }
                val rsu = async { runCatching { Api.get<List<Rsu>>("/investments/rsu") }.getOrDefault(emptyList()) }
                val a = async { runCatching { Api.get<List<Asset>>("/wealth/assets") }.getOrDefault(emptyList()) }
                Holdings(mf.await(), st.await(), rsu.await(), a.await())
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
            item { Text("Holdings", style = displayStyle(32)) }
            val d = data
            if (d != null) item {
                // Same totals as portfolioTotals() on the web: funds + stocks.
                val inv = d.mf.sumOf { it.investedAmt ?: 0.0 } + d.stocks.sumOf { it.investedAmt ?: 0.0 }
                val cur = d.mf.sumOf { it.currentValue ?: 0.0 } + d.stocks.sumOf { it.currentValue ?: it.investedAmt ?: 0.0 }
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        StatTile("Portfolio value", fmtINRCompact(cur), Tint.Sage, Modifier.weight(1f))
                        StatTile("Invested", fmtINRCompact(inv), Tint.Peach, Modifier.weight(1f))
                    }
                    StatTile("Total returns", "${if (cur - inv >= 0) "+" else ""}${fmtINRCompact(cur - inv)}", Tint.Lavender, Modifier.fillMaxWidth(),
                        valueColor = if (cur - inv >= 0) p.success else p.danger, sub = pctStr(pct(cur - inv, inv)))
                }
            }
            item {
                SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth().padding(top = 6.dp)) {
                    HTab.entries.forEachIndexed { i, t ->
                        SegmentedButton(tab == t, { tab = t }, SegmentedButtonDefaults.itemShape(i, HTab.entries.size),
                            colors = SegmentedButtonDefaults.colors(activeContainerColor = p.accentLight, activeContentColor = p.accentDeep,
                                inactiveContainerColor = p.surface, inactiveContentColor = p.text2, activeBorderColor = p.border, inactiveBorderColor = p.border),
                            icon = {}) { Text(t.label, fontSize = 13.sp, fontWeight = FontWeight.SemiBold) }
                    }
                }
            }
            if (tab != HTab.Other) item {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                    TextButton({ refresh() }, enabled = !refreshing) {
                        Icon(Icons.Rounded.Refresh, null, tint = p.accentDeep, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text(if (refreshing) "Refreshing…" else when (tab) { HTab.Funds -> "Refresh NAVs"; else -> "Live prices" }, color = p.accentDeep, fontWeight = FontWeight.Bold)
                    }
                }
            }
            when {
                d == null && error != null -> item { ErrorBox(error!!) { DataVersion.bump() } }
                d == null -> item { LoadingBox() }
                tab == HTab.Funds -> if (d.mf.isEmpty()) item { EmptyNote("No mutual funds yet.") } else items(d.mf, key = { "mf${it.id}" }) { f ->
                    val gain = (f.currentValue ?: 0.0) - (f.investedAmt ?: 0.0)
                    HoldingCard(f.fundName, "${num(f.units)} units · NAV ${f.nav?.let { "₹" + num(it) } ?: "—"}", f.currentValue ?: 0.0,
                        f.investedAmt, gain, pct(gain, f.investedAmt ?: 0.0)) { editing = HEdit.Fund(f) }
                }
                tab == HTab.Stocks -> if (d.stocks.isEmpty()) item { EmptyNote("No stocks yet.") } else items(d.stocks, key = { "st${it.id}" }) { s ->
                    val value = s.currentValue ?: s.investedAmt ?: 0.0
                    val gain = s.pnl ?: (value - (s.investedAmt ?: 0.0))
                    HoldingCard(s.symbol, "${num(s.quantity)} @ ₹${num(s.avgBuyPrice)} · LTP ${s.currentPrice?.let { "₹" + num(it) } ?: "—"}", value,
                        s.investedAmt, gain, s.pnlPct ?: pct(gain, s.investedAmt ?: 0.0)) { editing = HEdit.Stk(s) }
                }
                tab == HTab.Rsus -> if (d.rsu.isEmpty()) item { EmptyNote("No RSU vests yet.") } else items(d.rsu, key = { "rsu${it.id}" }) { r ->
                    val value = r.currentValue ?: r.investedAmt
                    HoldingCard(r.symbol, "${num(r.quantity)} sh · vested ${fmtDate(r.vestDate)} @ $${num(r.vestPrice)}", value, r.investedAmt,
                        r.pnl ?: 0.0, r.pnlPct ?: 0.0) { editing = HEdit.R(r) }
                }
                else -> {
                    val manual = d.assets.filter { it.m.auto == null }
                    if (manual.isEmpty()) item { EmptyNote("Add FDs, EPF, PPF, NPS, gold, real estate…") }
                    manual.groupBy { bucketOf(it) }.entries.sortedBy { BUCKET_META.keys.indexOf(it.key).let { i -> if (i < 0) 99 else i } }.forEach { (bucket, list) ->
                        item(key = "h-$bucket") {
                            Text("${BUCKET_META[bucket]?.emoji ?: "📊"}  ${BUCKET_META[bucket]?.label ?: bucket.replaceFirstChar { it.uppercase() }} · ${fmtINRCompact(list.sumOf { fdCurrentValue(it) })}",
                                fontWeight = FontWeight.Bold, color = p.text2, fontSize = 13.sp, modifier = Modifier.padding(top = 8.dp))
                        }
                        items(list, key = { "a${it.id}" }) { a -> AssetCard(a) { editing = HEdit.A(a) } }
                    }
                }
            }
        }
        ExtendedFloatingActionButton(
            onClick = { editing = when (tab) { HTab.Funds -> HEdit.Fund(null); HTab.Stocks -> HEdit.Stk(null); HTab.Rsus -> HEdit.R(null); HTab.Other -> HEdit.A(null) } },
            modifier = Modifier.align(Alignment.BottomEnd).padding(end = 20.dp, bottom = contentPadding.calculateBottomPadding() + 16.dp),
            containerColor = p.accent, contentColor = p.onAccent,
            icon = { Icon(Icons.Rounded.Add, null) },
            text = { Text(when (tab) { HTab.Funds -> "Fund"; HTab.Stocks -> "Stock"; HTab.Rsus -> "RSU vest"; HTab.Other -> "Holding" }, fontWeight = FontWeight.Bold) },
        )
    }

    when (val e = editing) {
        is HEdit.Fund -> FundSheet(e.f) { editing = null }
        is HEdit.Stk -> StockSheet(e.s) { editing = null }
        is HEdit.R -> RsuSheet(e.r) { editing = null }
        is HEdit.A -> AssetSheet(e.a) { editing = null }
        null -> Unit
    }
}

@Composable
private fun HoldingCard(title: String, sub: String, value: Double, invested: Double?, gain: Double, gainPct: Double, onClick: () -> Unit) {
    SoftCard(padding = 14.dp, onClick = onClick) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(title, fontWeight = FontWeight.Bold, fontSize = 14.5.sp, color = p.text, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text(sub, fontSize = 12.sp, color = p.text2, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 2.dp))
            }
            Spacer(Modifier.width(10.dp))
            Column(horizontalAlignment = Alignment.End) {
                Text(fmtINR(value), fontFamily = fonts.mono, fontWeight = FontWeight.Bold, fontSize = 14.sp, color = p.text)
                if (invested != null) Text("${if (gain >= 0) "+" else ""}${fmtINRCompact(gain)} (${pctStr(gainPct)})", fontSize = 11.5.sp,
                    fontWeight = FontWeight.SemiBold, color = if (gain >= 0) p.success else p.danger)
            }
        }
    }
}

@Composable
private fun AssetCard(a: Asset, onClick: () -> Unit) {
    val cur = fdCurrentValue(a)
    val mat = fdMaturityValue(a)
    val emoji = KIND_META[a.kind]?.emoji ?: BUCKET_META[bucketOf(a)]?.emoji ?: "📊"
    SoftCard(padding = 14.dp, onClick = onClick) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(36.dp).clip(RoundedCornerShape(10.dp)).background(p.tintSage), contentAlignment = Alignment.Center) { Text(emoji, fontSize = 17.sp) }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(a.name, fontWeight = FontWeight.Bold, fontSize = 14.5.sp, color = p.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(listOfNotNull(KIND_META[a.kind]?.label, a.maturityDate?.let { "matures ${fmtDate(it)}" }, if (countsToGoal(a)) "counts to goal" else null).joinToString(" · "),
                    fontSize = 11.5.sp, color = p.text2, maxLines = 1)
            }
            Column(horizontalAlignment = Alignment.End) {
                Text(fmtINR(cur), fontFamily = fonts.mono, fontWeight = FontWeight.Bold, fontSize = 14.sp, color = p.text)
                a.invested?.takeIf { it > 0 }?.let { inv ->
                    val g = cur - inv
                    Text("${if (g >= 0) "+" else ""}${fmtINRCompact(g)} (${pctStr(pct(g, inv))})", fontSize = 11.5.sp, color = if (g >= 0) p.success else p.danger)
                }
                mat?.let { Text("at maturity ${fmtINRCompact(it)}", fontSize = 11.sp, color = p.text3) }
            }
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
        CardTitle("Record a trade")
        SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
            SegmentedButton(buy, { buy = true }, SegmentedButtonDefaults.itemShape(0, 2), icon = {}) { Text("Buy") }
            SegmentedButton(!buy, { buy = false }, SegmentedButtonDefaults.itemShape(1, 2), icon = {}) { Text("Sell") }
        }
        Spacer(Modifier.size(10.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            AmountInput(qtyLabel, qty, { qty = it }, Modifier.weight(1f))
            AmountInput(priceLabel, price, { price = it }, Modifier.weight(1f))
        }
        val q = qty.toDoubleOrNull() ?: 0.0; val pr = price.toDoubleOrNull() ?: 0.0
        TextButton({ onTrade(buy, q, pr) }, enabled = q > 0 && pr > 0 && !busy, modifier = Modifier.align(Alignment.End)) {
            Text(if (buy) "Record buy" else "Record sell", color = p.accentDeep, fontWeight = FontWeight.Bold)
        }
    }
}

@Composable
private fun FundSheet(f: MutualFund?, onDismiss: () -> Unit) {
    var name by remember { mutableStateOf(f?.fundName ?: "") }
    var units by remember { mutableStateOf(f?.units?.let(::num) ?: "") }
    var nav by remember { mutableStateOf(f?.nav?.let(::num) ?: "") }
    var invested by remember { mutableStateOf(f?.investedAmt?.let(::num) ?: "") }
    var current by remember { mutableStateOf(f?.currentValue?.let(::num) ?: "") }
    var confirmDelete by remember { mutableStateOf(false) }
    val (busy, write) = rememberWrite(onDismiss)
    val valid = name.isNotBlank() && (units.toDoubleOrNull() ?: 0.0) > 0

    FormSheet(if (f == null) "Add mutual fund" else "Edit fund", onDismiss) {
        TextInput("Fund name", name, { name = it }, placeholder = "e.g. Parag Parikh Flexi Cap")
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
                val body = MfBody(name.trim(), units.toDouble(), nav.toDoubleOrNull(), invested.toDoubleOrNull(), current.toDoubleOrNull()).toJson()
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
    var confirmDelete by remember { mutableStateOf(false) }
    val (busy, write) = rememberWrite(onDismiss)
    val valid = symbol.isNotBlank() && (qty.toDoubleOrNull() ?: 0.0) > 0 && (avg.toDoubleOrNull() ?: 0.0) > 0

    FormSheet(if (s == null) "Add stock" else "Edit ${s.symbol}", onDismiss) {
        TextInput("NSE symbol", symbol, { symbol = it.uppercase().filter { c -> c.isLetterOrDigit() || c == '-' || c == '&' }.take(20) }, placeholder = "e.g. INFY")
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            AmountInput("Quantity", qty, { qty = it }, Modifier.weight(1f))
            AmountInput("Avg buy price (₹)", avg, { avg = it }, Modifier.weight(1f))
        }
        if (s != null) TradeBlock("Quantity", "Price (₹)", busy) { buy, q, px ->
            write(if (buy) "Bought ${num(q)} units" else "Sold ${num(q)} units") {
                Api.post<JsonElement>("/investments/stocks/${s.id}/trade", StockTrade(if (buy) "BUY" else "SELL", q, px).toJson())
            }
        }
        SheetButtons(if (s == null) "Add stock" else "Update", valid, busy,
            onPrimary = {
                val body = StockBody(symbol.trim(), qty.toDouble(), avg.toDouble()).toJson()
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
        Text("US-listed shares, valued in ₹ at the live USD/INR rate. Cost basis uses the rate on the vest date.", fontSize = 12.5.sp, color = p.text2)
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

/** FDs, EPF/PPF/NPS, gold, real estate… (AssetModal.jsx). FDs with start date + compounding value themselves. */
@Composable
private fun AssetSheet(a: Asset?, onDismiss: () -> Unit) {
    var kind by remember { mutableStateOf(a?.kind ?: "fd") }
    var name by remember { mutableStateOf(a?.name ?: "") }
    var invested by remember { mutableStateOf(a?.invested?.let(::num) ?: "") }
    var current by remember { mutableStateOf(a?.currentValue?.let(::num) ?: "") }
    var rate by remember { mutableStateOf(a?.expectedReturn?.let(::num) ?: "") }
    var maturity by remember { mutableStateOf(a?.maturityDate?.take(10) ?: "") }
    var start by remember { mutableStateOf(a?.m?.startDate?.take(10) ?: "") }
    var compounding by remember { mutableStateOf(a?.m?.compounding ?: "Quarterly") }
    var counts by remember { mutableStateOf(a?.let { countsToGoal(it) } ?: (KIND_META[kind]?.counts ?: false)) }
    var confirmDelete by remember { mutableStateOf(false) }
    val (busy, write) = rememberWrite(onDismiss)
    val isFd = kind == "fd"
    val fdComputed = isFd && start.isNotBlank() && (invested.toDoubleOrNull() ?: 0.0) > 0 && rate.toDoubleOrNull() != null
    val valid = name.isNotBlank() && (fdComputed || current.toDoubleOrNull() != null)

    FormSheet(if (a == null) "Add holding" else "Edit holding", onDismiss) {
        SelectInput("Type", kind, KIND_META.keys.toList(), { kind = it; if (a == null) counts = KIND_META[it]?.counts ?: false },
            display = { "${KIND_META[it]?.emoji}  ${KIND_META[it]?.label}" })
        TextInput("Name", name, { name = it }, placeholder = if (isFd) "e.g. HDFC FD 2027" else "e.g. EPF")
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            AmountInput(if (isFd) "Principal (₹)" else "Invested (₹)", invested, { invested = it }, Modifier.weight(1f))
            AmountInput(if (isFd) "Rate (%)" else "Expected return (%)", rate, { rate = it }, Modifier.weight(1f))
        }
        if (isFd) {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                DateInput("Start date", start.ifBlank { todayIso() }, { start = it }, Modifier.weight(1f))
                SelectInput("Compounding", compounding, COMPOUND_FREQ.keys.toList(), { compounding = it }, Modifier.weight(1f))
            }
        }
        if (!fdComputed) AmountInput("Current value (₹)", current, { current = it })
        DateInput("Maturity date (optional)", maturity.ifBlank { "" }, { maturity = it })
        ToggleRow("Counts toward goal", counts, { counts = it }, "Included in the Wealth Plan corpus")
        SheetButtons(if (a == null) "Add holding" else "Update", valid, busy,
            onPrimary = {
                // Keep every meta field the web set (bank, instrument…), then apply ours.
                val meta = (a?.meta ?: JsonObject(emptyMap())).toMutableMap().apply {
                    put("counts", JsonPrimitive(counts))
                    if (isFd && start.isNotBlank()) { put("start_date", JsonPrimitive(start)); put("compounding", JsonPrimitive(compounding)) }
                }
                val draft = Asset(kind = kind, invested = invested.toDoubleOrNull(), currentValue = current.toDoubleOrNull(),
                    expectedReturn = rate.toDoubleOrNull(), meta = JsonObject(meta))
                val body = AssetBody(kind, name.trim(), invested.toDoubleOrNull(), if (fdComputed) fdCurrentValue(draft) else current.toDouble(),
                    rate.toDoubleOrNull(), maturity.ifBlank { null }, JsonObject(meta)).toJson()
                write(if (a == null) "Holding added" else "Holding updated") {
                    if (a == null) Api.post<JsonElement>("/wealth/assets", body) else Api.put<JsonElement>("/wealth/assets/${a.id}", body)
                }
            }, onCancel = onDismiss, onDelete = a?.let { { confirmDelete = true } })
    }
    if (confirmDelete && a != null) ConfirmDialog("Remove holding?", "\"${a.name}\" leaves your net worth.", "Remove",
        onConfirm = { write("Holding removed") { Api.delete<JsonElement>("/wealth/assets/${a.id}") } }, onDismiss = { confirmDelete = false })
}

