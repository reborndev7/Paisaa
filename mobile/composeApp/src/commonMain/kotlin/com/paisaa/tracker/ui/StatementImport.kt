package com.paisaa.tracker.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Checkbox
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.paisaa.tracker.data.Api
import com.paisaa.tracker.data.DataVersion
import com.paisaa.tracker.data.INCOME_ACCOUNTS
import com.paisaa.tracker.data.LedgerRow
import com.paisaa.tracker.data.Vocab
import com.paisaa.tracker.data.fmtDate
import com.paisaa.tracker.data.fmtINR
import com.paisaa.tracker.data.toJson
import kotlinx.coroutines.launch
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.Transient
import kotlinx.serialization.json.JsonObject

@Serializable
private data class StmtRow(
    val date: String = "", val description: String = "", val amount: Double = 0.0, val direction: String = "debit",
    val category: String? = null, @SerialName("card_payment") val cardPayment: Boolean = false, val duplicate: Boolean = false, val offset: Boolean = false,
    @SerialName("payment_mode") val paymentMode: String? = null, @SerialName("card_sure") val cardSure: Boolean = true,
    @Transient val keep: Boolean = true,
    @Transient val amt: String = "",                      // amount as typed while editing
    @Transient val saved: Boolean = false,                // booked on its own via the expense form (investments)
) {
    // Investments go into a holding, which only the full expense form knows how to pick.
    val isInvest get() = direction == "debit" && category.orEmpty().trim().lowercase().startsWith("invest")
    val amountOk get() = (amt.toDoubleOrNull() ?: 0.0) > 0
    val complete get() = date.isNotBlank() && description.isNotBlank() && amountOk && !category.isNullOrBlank()
}

private fun amtText(a: Double) = if (a == kotlin.math.floor(a) && a < 1e15) a.toLong().toString() else a.toString()

@Serializable
private data class StmtParse(val rows: List<StmtRow> = emptyList(), val format: String? = null, @SerialName("failed_chunks") val failedChunks: Int = 0)

@Serializable
private data class StmtCommitRow(val date: String, val description: String, val amount: Double, val direction: String, val category: String,
    @SerialName("payment_mode") val paymentMode: String? = null)

@Serializable
private data class StmtCommit(@SerialName("spend_mode") val spendMode: String, @SerialName("income_account") val incomeAccount: String, val rows: List<StmtCommitRow>)

/**
 * Bank or card statement -> transactions: pick a PDF/Excel/CSV, the AI reads the rows, you tick what to keep.
 * Likely duplicates and card-statement payment lines start unticked. Same flow as the website's Settings.
 */
@Composable
fun StatementImportCard() {
    val scope = rememberCoroutineScope()
    var kind by remember { mutableStateOf("Bank") }
    val isCard = kind == "Card"
    var modes by remember { mutableStateOf(emptyList<String>()) }
    var expenseCats by remember { mutableStateOf(emptyList<String>()) }
    var incomeCats by remember { mutableStateOf(emptyList<String>()) }
    LaunchedEffect(Unit) { Vocab.load().let { v -> modes = v.modes; expenseCats = v.expense.map { it.label }; incomeCats = v.income.map { it.label } } }
    var mode by remember { mutableStateOf<String?>(null) }
    var account by remember { mutableStateOf<String?>(null) }
    var file by remember { mutableStateOf<Pair<String, ByteArray>?>(null) }
    var password by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var rows by remember { mutableStateOf<List<StmtRow>?>(null) }
    var added by remember { mutableStateOf<Int?>(null) }
    var format by remember { mutableStateOf<String?>(null) }
    var editing by remember { mutableStateOf<Int?>(null) }
    var investRow by remember { mutableStateOf<Int?>(null) }

    val spendMode = mode ?: modes.firstOrNull() ?: ""
    val moneyIn = account ?: if (isCard) spendMode else INCOME_ACCOUNTS.first()
    val pick = rememberFilePicker(listOf("application/pdf", "text/csv", "text/comma-separated-values", "application/vnd.ms-excel",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")) { name, bytes ->
        if (bytes == null) error = "Couldn't open that file (10 MB max)" else { file = name to bytes; error = null; added = null }
    }

    SoftCard {
        CardTitle("Import a bank statement")
        Text("Pick a PDF, Excel or CSV statement. The AI reads the rows, you check them, and only what you tick gets added. Account numbers are masked first.",
            fontSize = 13.sp, color = p.text2, lineHeight = 19.sp)
        Spacer(Modifier.height(12.dp))
        val list = rows
        if (list == null) {
            Segmented(listOf("Bank", "Card"), kind, { kind = it; account = null }, { "$it statement" })
            Spacer(Modifier.height(10.dp))
            SelectInput(if (isCard) "Card (payment mode)" else "Spends go in as", spendMode, modes, { mode = it })
            Spacer(Modifier.height(8.dp))
            SelectInput(if (isCard) "Refunds go to" else "Money in goes to", moneyIn,
                (listOfNotNull(spendMode.takeIf { isCard }) + INCOME_ACCOUNTS + modes).distinct(), { account = it })
            Spacer(Modifier.height(10.dp))
            GlassButton(file?.first ?: "Choose statement file", pick, Modifier.fillMaxWidth(), tone = Tone.Plain, icon = Glyph.Add)
            if (file?.first?.endsWith(".pdf", ignoreCase = true) == true) {
                Spacer(Modifier.height(8.dp))
                TextInput("PDF password, if it has one", password, { password = it }, keyboard = KeyboardType.Password)
            }
            Spacer(Modifier.height(10.dp))
            GlassButton(if (busy) "Reading… (a minute or two)" else "Read statement", {
                val f = file ?: return@GlassButton
                busy = true; error = null
                scope.launch {
                    try {
                        val d = Api.upload<StmtParse>("/statements/parse", f.first, f.second,
                            buildMap { put("kind", if (isCard) "card" else "bank"); put("spend_mode", spendMode); put("income_account", moneyIn); if (password.isNotBlank()) put("password", password) })
                        rows = d.rows.map { it.copy(keep = !it.duplicate && !it.offset && !(isCard && it.cardPayment), amt = amtText(it.amount)) }; editing = null
                        format = d.format
                        if (d.failedChunks > 0) error = "Part of the statement couldn't be read. Check the list against your statement."
                    } catch (e: Exception) { error = e.message ?: "Couldn't read that statement" } finally { busy = false }
                }
            }, Modifier.fillMaxWidth(), enabled = file != null && !busy && spendMode.isNotBlank())
        } else {
            Text("Found ${list.size} transaction${if (list.size == 1) "" else "s"}${format?.takeIf { it != "AI" }?.let { " (read as $it)" } ?: ""}. Tap a row to edit any field, untick anything you don't want; possible duplicates start unticked.",
                fontSize = 12.5.sp, color = p.text2, lineHeight = 18.sp)
            list.forEachIndexed { i, r ->
                val put = { n: StmtRow -> rows = list.toMutableList().also { it[i] = n } }
                val open = editing == i
                if (i > 0) Box(Modifier.fillMaxWidth().height(1.dp).background(p.border.copy(alpha = 0.6f)))
                Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.Top) {
                    Checkbox(r.keep, { k -> put(r.copy(keep = k)) }, enabled = !r.saved)
                    Column(Modifier.weight(1f)) {
                        Row(Modifier.fillMaxWidth().clickable { editing = if (open) null else i }.padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(r.description.ifBlank { "No description" }, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold,
                                color = if (r.description.isBlank()) p.warning else p.text, maxLines = 1, modifier = Modifier.weight(1f))
                            Spacer(Modifier.width(8.dp))
                            Text((if (r.direction == "credit") "+" else "−") + fmtINR(r.amt.toDoubleOrNull() ?: 0.0), fontFamily = fonts.mono, fontSize = 13.5.sp,
                                fontWeight = FontWeight.Bold, color = if (r.direction == "credit") p.success else p.text)
                        }
                        Text(fmtDate(r.date) + when {
                            r.duplicate -> " · already in your ledger?"
                            r.offset -> " · cancelled out by a matching credit"
                            isCard && r.cardPayment -> " · card payment, likely logged from the bank"
                            else -> ""
                        } + if (open) " · Done" else " · Edit", fontSize = 11.5.sp, color = if (r.duplicate) p.warning else p.text2,
                            modifier = Modifier.clickable { editing = if (open) null else i })
                        if (open) {
                            Spacer(Modifier.height(6.dp))
                            TextInput("Description", r.description, { put(r.copy(description = it)) })
                            Spacer(Modifier.height(6.dp))
                            AmountInput("Amount", r.amt, { put(r.copy(amt = it)) })
                            Spacer(Modifier.height(6.dp))
                            DateInput("Date", r.date, { put(r.copy(date = it)) })
                            Spacer(Modifier.height(6.dp))
                            SelectInput("Type", r.direction, listOf("debit", "credit"), { d ->
                                // Spend and money-in use different category lists; drop a category that doesn't fit.
                                val cats = if (d == "debit") expenseCats else incomeCats
                                put(r.copy(direction = d, category = r.category?.takeIf { it in cats }))
                            }, display = { if (it == "debit") "Spend" else "Money in" })
                            Spacer(Modifier.height(6.dp))
                        }
                        if (r.direction == "debit" && (open || r.paymentMode != null)) {
                            SelectInput(if (r.cardSure) "Paid with" else "Paid with (unsure, check)", r.paymentMode ?: spendMode, modes,
                                { m -> put(r.copy(paymentMode = m, cardSure = true)) })
                        }
                        SelectInput("Category", r.category ?: "", if (r.direction == "debit") expenseCats else incomeCats,
                            { c -> put(r.copy(category = c)) }, display = { it.ifBlank { "Pick a category" } })
                        if (r.saved) Text("Added to your ledger and holdings", fontSize = 11.5.sp, color = p.success, fontWeight = FontWeight.SemiBold)
                        if (r.isInvest && r.keep) Text("Where did it go? →", fontSize = 12.sp, color = p.accent, fontWeight = FontWeight.Bold,
                            modifier = Modifier.clickable { investRow = i }.padding(vertical = 6.dp))
                    }
                }
            }
            val kept = list.filter { it.keep }
            val missing = kept.any { !it.complete }
            if (missing) Text("Every ticked row needs a date, description, amount above zero and a category", fontSize = 12.sp, color = p.warning, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 6.dp))
            Spacer(Modifier.height(10.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                GlassButton("Start over", { rows = null; error = null; investRow = null }, Modifier.weight(1f), tone = Tone.Plain, enabled = !busy)
                GlassButton(if (busy) "Adding…" else "Add ${kept.size}", {
                    val firstBad = list.indexOfFirst { it.keep && !it.complete }
                    // Open the first row that blocks the save instead of a button that does nothing.
                    if (firstBad >= 0) { editing = firstBad; error = "Fix \"${list[firstBad].description.ifBlank { "row ${firstBad + 1}" }}\" first: it needs a date, description, amount and category"; return@GlassButton }
                    val inv = kept.count { it.isInvest }
                    if (inv > 0) { error = "$inv investment${if (inv == 1) " still needs" else "s still need"} a holding: use \"Where did it go?\" on ${if (inv == 1) "that row" else "those rows"}."; return@GlassButton }
                    busy = true; error = null
                    scope.launch {
                        try {
                            Api.post<JsonObject>("/statements/commit", StmtCommit(spendMode, moneyIn,
                                kept.map { StmtCommitRow(it.date, it.description.trim(), it.amt.toDouble(), it.direction, it.category!!, it.paymentMode.takeIf { _ -> it.direction == "debit" }) }).toJson())
                            added = kept.size; rows = null; editing = null; file = null; password = ""; DataVersion.bump()
                        } catch (e: Exception) { error = e.message ?: "Couldn't add them" } finally { busy = false }
                    }
                }, Modifier.weight(1f), enabled = !busy && kept.isNotEmpty())
            }
        }
        error?.let { Text(it, fontSize = 12.5.sp, color = p.danger, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 10.dp)) }
        added?.let { Text("Added $it transaction${if (it == 1) "" else "s"} to your ledger.", fontSize = 13.sp, color = p.success, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 10.dp)) }
    }
    // A new entry (no id) pre-filled from the row; it books the holding via POST /expenses, then leaves the batch.
    investRow?.let { i -> rows?.getOrNull(i)?.let { r ->
        androidx.compose.runtime.key(i) {
            ExpenseSheet(LedgerRow(date = r.date, description = r.description.trim(), amount = r.amt.toDoubleOrNull() ?: 0.0, category = r.category,
                paymentMode = r.paymentMode ?: spendMode),
                onSaved = { rows = rows?.toMutableList()?.also { it[i] = it[i].copy(keep = false, saved = true) } }) { investRow = null }
        }
    } }
}
