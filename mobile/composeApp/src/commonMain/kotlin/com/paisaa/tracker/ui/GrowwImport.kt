package com.paisaa.tracker.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Checkbox
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.paisaa.tracker.data.Api
import com.paisaa.tracker.data.DataVersion
import com.paisaa.tracker.data.fmtINR
import com.paisaa.tracker.data.toJson
import kotlinx.coroutines.launch
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject

// Port of frontend/src/components/investments/GrowwImportModal.jsx: Groww CSV/XLSX export -> bulk holdings.

/** Zip entries by path (xlsx is a zip of XML parts). Platform zip reader; null if it isn't a zip. */
expect fun unzipEntries(bytes: ByteArray): Map<String, ByteArray>?

@Serializable
internal data class StockImport(
    val symbol: String, val name: String, val isin: String, val quantity: Double,
    @SerialName("avg_buy_price") val avgBuyPrice: Double, @SerialName("invested_amt") val investedAmt: Double? = null,
    @SerialName("current_price") val currentPrice: Double? = null, @SerialName("current_value") val currentValue: Double? = null,
)

@Serializable
internal data class MfImport(
    @SerialName("fund_name") val fundName: String, val amc: String? = null, @SerialName("folio_no") val folioNo: String? = null,
    val units: Double, val nav: Double? = null, @SerialName("invested_amt") val investedAmt: Double? = null,
    @SerialName("current_value") val currentValue: Double? = null, val xirr: Double? = null,
)

@Serializable private data class StockBulk(val stocks: List<StockImport>)
@Serializable private data class MfKey(@SerialName("folio_no") val folioNo: String?, @SerialName("fund_name") val fundName: String)
// in_file = every fund in the file, so the server drops only sold Groww funds and leaves unticked ones alone.
@Serializable private data class MfBulk(val holdings: List<MfImport>, @SerialName("in_file") val inFile: List<MfKey>, val source: String = "groww")

private val STOCK_COL = mapOf(
    "symbol" to listOf("Symbol", "NSE Symbol", "BSE Symbol", "Instrument", "Stock", "Ticker", "Script"),
    "name" to listOf("Stock Name", "Company Name", "Name", "Scrip Name", "Security Name"),
    "isin" to listOf("ISIN", "ISIN Code", "ISIN No", "ISIN Number"),
    "quantity" to listOf("Quantity", "Qty", "Qty.", "Net Qty.", "Shares", "No. of Shares"),
    "avg" to listOf("Average buy price", "Avg. Cost", "Avg Cost", "Avg. Cost Price", "Average Price", "Avg Buy Price", "Buy Price", "Purchase Price"),
    "invested" to listOf("Buy value", "Invested Value", "Invested Amount", "Investment", "Cost Value"),
    "price" to listOf("Closing price", "Current Price", "Market Price", "LTP", "Last Traded Price"),
    "value" to listOf("Closing value", "Current Value", "Market Value", "Present Value", "Portfolio Value"),
)
private val MF_COL = mapOf(
    "fund" to listOf("Scheme Name", "Fund Name", "Fund", "Scheme", "Name"),
    "amc" to listOf("AMC", "Fund House", "Mutual Fund", "Asset Management Company"),
    "folio" to listOf("Folio No.", "Folio Number", "Folio No", "Folio"),
    "units" to listOf("Units", "No. of Units", "Balance Units", "Current Units"),
    "nav" to listOf("NAV", "Current NAV", "NAV (₹)", "Latest NAV"),
    "invested" to listOf("Invested Value", "Invested Amount", "Investment", "Cost Value", "Purchase Value", "Total Invested"),
    "value" to listOf("Current Value", "Present Value", "Market Value", "Current Amount", "Portfolio Value"),
    "xirr" to listOf("XIRR", "XIRR (%)", "XIRR%", "Absolute XIRR"),
)
private val STOCK_TOKENS = listOf("symbol", "qty", "quantity", "avg", "price", "instrument", "stock name", "isin", "closing")
private val MF_TOKENS = listOf("fund", "scheme", "units", "nav", "invested", "value", "folio", "amc")

private fun cleanNum(v: String?): Double? = v?.replace(Regex("[₹,%\\s]"), "")?.toDoubleOrNull()?.takeIf { !it.isNaN() }

private fun Map<String, String>.col(candidates: List<String>?): String? = candidates.orEmpty().firstNotNullOfOrNull { c ->
    entries.firstOrNull { it.key.equals(c, ignoreCase = true) && it.value.isNotEmpty() }?.value
}

internal fun parseCsv(text: String): List<Map<String, String>> {
    val lines = text.trim().split(Regex("\\r?\\n")).filter { it.isNotEmpty() }
    if (lines.size < 2) return emptyList()
    fun split(line: String): List<String> {
        val cols = mutableListOf<String>(); val cur = StringBuilder(); var inQ = false
        for (ch in line) when {
            ch == '"' -> inQ = !inQ
            ch == ',' && !inQ -> { cols += cur.toString().trim(); cur.clear() }
            else -> cur.append(ch)
        }
        cols += cur.toString().trim(); return cols
    }
    val headers = split(lines[0])
    return lines.drop(1).map { l -> val c = split(l); headers.mapIndexed { i, h -> h to (c.getOrNull(i) ?: "") }.toMap() }
        .filter { r -> r.values.any { it.isNotEmpty() } }
}

private fun unescapeXml(s: String) = s.replace(Regex("&(#x?[0-9a-fA-F]+|amp|lt|gt|quot|apos);")) { m ->
    when (val e = m.groupValues[1]) {
        "amp" -> "&"; "lt" -> "<"; "gt" -> ">"; "quot" -> "\""; "apos" -> "'"
        else -> (if (e.startsWith("#x")) e.drop(2).toIntOrNull(16) else e.drop(1).toIntOrNull())?.let { Char(it).toString() } ?: m.value
    }
}

private val T_RE = Regex("<t[^>]*>(.*?)</t>", RegexOption.DOT_MATCHES_ALL)

/** One worksheet's XML -> grid of cell strings (shared strings resolved). */
internal fun sheetGrid(xml: String, shared: List<String>): List<List<String>> =
    Regex("<row\\b[^>]*?(?:/>|>(.*?)</row>)", RegexOption.DOT_MATCHES_ALL).findAll(xml).map { row ->
        val cells = mutableMapOf<Int, String>()
        var next = 0
        Regex("<c\\b([^>]*?)(?:/>|>(.*?)</c>)", RegexOption.DOT_MATCHES_ALL).findAll(row.groupValues[1]).forEach { c ->
            val attrs = c.groupValues[1]; val body = c.groupValues[2]
            val ref = Regex("\\br=\"([A-Z]+)").find(attrs)?.groupValues?.get(1)
            val idx = ref?.fold(0) { acc, ch -> acc * 26 + (ch - 'A' + 1) }?.minus(1) ?: next
            next = idx + 1
            val v = Regex("<v>(.*?)</v>", RegexOption.DOT_MATCHES_ALL).find(body)?.groupValues?.get(1)
            val text = when (Regex("\\bt=\"(\\w+)\"").find(attrs)?.groupValues?.get(1)) {
                "s" -> v?.toIntOrNull()?.let { shared.getOrNull(it) }
                "inlineStr" -> T_RE.findAll(body).joinToString("") { it.groupValues[1] }
                else -> v
            }
            cells[idx] = unescapeXml(text ?: "").trim()
        }
        val width = (cells.keys.maxOrNull() ?: -1) + 1
        List(width) { cells[it] ?: "" }
    }.toList()

/** GrowwImportModal.jsx parseXLSX: best sheet whose header row (in the first 25) matches >= 2 tokens. */
internal fun rowsFromGrids(grids: List<List<List<String>>>, tokens: List<String>): List<Map<String, String>> {
    var best = emptyList<Map<String, String>>()
    for (grid in grids) {
        var headerIdx = 0; var headerScore = 0
        grid.take(25).forEachIndexed { i, r ->
            val score = r.count { c -> c.lowercase().let { lc -> lc.isNotEmpty() && tokens.any { lc.contains(it) } } }
            if (score > headerScore) { headerScore = score; headerIdx = i }
        }
        if (headerScore < 2) continue
        val headers = grid[headerIdx]
        val minFilled = maxOf(2, headers.count { it.isNotEmpty() } * 2 / 5)
        val rows = grid.drop(headerIdx + 1).filter { r -> r.count { it.isNotEmpty() } >= minFilled }
            .map { r -> headers.mapIndexed { i, h -> h to (r.getOrNull(i) ?: "") }.toMap() }
        if (rows.size > best.size) best = rows
    }
    return best
}

private fun xlsxRows(bytes: ByteArray, tokens: List<String>): List<Map<String, String>> {
    val zip = unzipEntries(bytes) ?: error("Not a valid .xlsx file")
    val shared = zip["xl/sharedStrings.xml"]?.decodeToString()?.let { x ->
        Regex("<si>(.*?)</si>", RegexOption.DOT_MATCHES_ALL).findAll(x).map { si -> T_RE.findAll(si.groupValues[1]).joinToString("") { it.groupValues[1] } }.toList()   // unescaped per cell in sheetGrid
    }.orEmpty()
    val sheets = zip.filterKeys { it.startsWith("xl/worksheets/sheet") && it.endsWith(".xml") }.values
    return rowsFromGrids(sheets.map { sheetGrid(it.decodeToString(), shared) }, tokens)
}

internal fun parseStocks(rows: List<Map<String, String>>): List<StockImport> = rows.mapNotNull { r ->
    val s = StockImport(
        symbol = r.col(STOCK_COL["symbol"]).orEmpty().uppercase().trim(), name = r.col(STOCK_COL["name"]).orEmpty().trim(),
        isin = r.col(STOCK_COL["isin"]).orEmpty().uppercase().trim(), quantity = cleanNum(r.col(STOCK_COL["quantity"])) ?: 0.0,
        avgBuyPrice = cleanNum(r.col(STOCK_COL["avg"])) ?: 0.0, investedAmt = cleanNum(r.col(STOCK_COL["invested"])),
        currentPrice = cleanNum(r.col(STOCK_COL["price"])), currentValue = cleanNum(r.col(STOCK_COL["value"])),
    )
    s.takeIf { (it.symbol + it.name + it.isin).isNotEmpty() && it.quantity > 0 && it.avgBuyPrice > 0 }
}

internal fun parseFunds(rows: List<Map<String, String>>): List<MfImport> = rows.mapNotNull { r ->
    val xirr = r.col(MF_COL["xirr"])?.takeIf { !Regex("^n/?a$", RegexOption.IGNORE_CASE).matches(it) }?.let(::cleanNum)?.div(100)
    val h = MfImport(
        fundName = r.col(MF_COL["fund"]).orEmpty().trim(), amc = r.col(MF_COL["amc"])?.trim()?.ifEmpty { null },
        folioNo = r.col(MF_COL["folio"])?.trim()?.ifEmpty { null }, units = cleanNum(r.col(MF_COL["units"])) ?: 0.0,
        nav = cleanNum(r.col(MF_COL["nav"])), investedAmt = cleanNum(r.col(MF_COL["invested"])),
        currentValue = cleanNum(r.col(MF_COL["value"])), xirr = xirr,
    )
    h.takeIf { it.fundName.isNotEmpty() && it.units > 0 }
}

private fun num(v: Double): String = if (v % 1.0 == 0.0) v.toLong().toString() else v.toString()

private data class Pick(val title: String, val sub: String, val amount: Double, val keep: Boolean = true)

/** Groww holdings export (CSV or XLSX) -> tick list -> bulk import. [stocks] picks the stock or fund flow. */
@Composable
fun GrowwImportSheet(stocks: Boolean, onDismiss: () -> Unit) {
    val scope = rememberCoroutineScope()
    var stockRows by remember { mutableStateOf(emptyList<StockImport>()) }
    var fundRows by remember { mutableStateOf(emptyList<MfImport>()) }
    var picks by remember { mutableStateOf<List<Pick>?>(null) }
    var err by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }

    val pick = rememberFilePicker(listOf("text/csv", "text/comma-separated-values", "text/plain",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")) { name, bytes ->
        err = null
        try {
            if (bytes == null) error("Couldn't open that file (10 MB max)")
            if (name.endsWith(".xls", ignoreCase = true)) error("Old .xls files aren't supported. Export as .xlsx or .csv.")
            val tokens = if (stocks) STOCK_TOKENS else MF_TOKENS
            val raw = if (name.endsWith(".xlsx", ignoreCase = true)) xlsxRows(bytes, tokens) else parseCsv(bytes.decodeToString())
            if (stocks) {
                stockRows = parseStocks(raw)
                picks = stockRows.map { Pick(it.name.ifEmpty { it.symbol.ifEmpty { it.isin } }, "${num(it.quantity)} @ ${fmtINR(it.avgBuyPrice)}",
                    it.currentValue ?: it.investedAmt ?: (it.quantity * it.avgBuyPrice)) }
            } else {
                fundRows = parseFunds(raw)
                picks = fundRows.map { Pick(it.fundName, "${num(it.units)} units" + (it.folioNo?.let { f -> " · folio $f" } ?: ""), it.currentValue ?: it.investedAmt ?: 0.0) }
            }
            if (picks.isNullOrEmpty()) { picks = null; err = if (stocks) "No valid rows. The file needs columns like Symbol / Qty / Avg Cost." else "No valid rows. The file needs columns like Fund Name / Units / NAV." }
        } catch (e: Exception) { err = e.message ?: "Couldn't read that file" }
    }

    FormSheet(if (stocks) "Import stocks from Groww" else "Import funds from Groww", onDismiss) {
        val list = picks
        if (list == null) {
            Text("In Groww: Portfolio, then ${if (stocks) "Stocks" else "Mutual Funds"}, then the top-right menu, then Download. Pick that .xlsx or .csv here.",
                fontSize = 13.sp, color = p.text2, lineHeight = 19.sp)
            GlassButton("Choose Groww export", pick, Modifier.fillMaxWidth(), tone = Tone.Plain, icon = Glyph.Add)
        } else {
            Text("${list.size} row${if (list.size == 1) "" else "s"} found. Untick anything you don't want." +
                if (stocks) " Existing stocks with the same symbol get overwritten." else " Ticked funds are updated, unticked ones stay as they are, and Groww funds no longer in the file are removed.",
                fontSize = 12.5.sp, color = p.text2, lineHeight = 18.sp)
            Column {
                list.forEachIndexed { i, r ->
                    if (i > 0) Box(Modifier.fillMaxWidth().height(1.dp).background(p.border.copy(alpha = 0.6f)))
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(r.keep, { k -> picks = list.toMutableList().also { it[i] = r.copy(keep = k) } })
                        Column(Modifier.weight(1f)) {
                            Text(r.title, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, color = p.text, maxLines = 1)
                            Text(r.sub, fontSize = 11.5.sp, color = p.text2, maxLines = 1)
                        }
                        Spacer(Modifier.width(8.dp))
                        Text(fmtINR(r.amount), fontFamily = fonts.mono, fontSize = 13.5.sp, fontWeight = FontWeight.Bold, color = p.text)
                    }
                }
            }
            val kept = list.indices.filter { list[it].keep }
            SheetButtons(if (busy) "Importing…" else "Import ${kept.size}", kept.isNotEmpty(), busy, onPrimary = {
                busy = true; err = null
                scope.launch {
                    try {
                        val msg = if (stocks) {
                            val n = Api.post<JsonObject>("/investments/stocks/bulk", StockBulk(kept.map { stockRows[it] }).toJson())["count"]
                            // Same as the web's "Refresh live prices": a closed market or price outage shouldn't fail the import.
                            val live = runCatching { Api.post<JsonObject>("/investments/stocks/refresh") }.getOrNull()
                            "$n stocks imported" + if (live?.get("market_open")?.toString() == "true") ", live prices updated" else ""
                        } else "${Api.post<JsonObject>("/investments/mf/bulk", MfBulk(kept.map { fundRows[it] }, fundRows.map { MfKey(it.folioNo, it.fundName) }).toJson())["count"]} funds imported"
                        Toast.show(msg); DataVersion.bump(); onDismiss()
                    } catch (e: Exception) { err = e.message ?: "Import failed" } finally { busy = false }
                }
            }, onCancel = { picks = null; err = null })
        }
        err?.let { Text(it, fontSize = 12.5.sp, color = p.danger, fontWeight = FontWeight.SemiBold) }
    }
}
