package com.paisaa.tracker.ui

import com.paisaa.tracker.data.isOffline
import com.paisaa.tracker.data.Outbox
import com.paisaa.tracker.data.DetectedTxn
import com.paisaa.tracker.data.guessCategory
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.paisaa.tracker.data.Api
import com.paisaa.tracker.data.DataVersion
import com.paisaa.tracker.data.ExpenseBody
import com.paisaa.tracker.data.Settings
import com.paisaa.tracker.data.INCOME_ACCOUNTS
import com.paisaa.tracker.data.IncomeBody
import com.paisaa.tracker.data.LedgerRow
import com.paisaa.tracker.data.TransferBody
import com.paisaa.tracker.data.Vocab
import com.paisaa.tracker.data.toJson
import kotlinx.coroutines.launch
import kotlinx.datetime.Clock
import kotlinx.datetime.TimeZone
import kotlinx.datetime.todayIn
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.rememberScrollState
import androidx.compose.ui.Alignment
import androidx.compose.ui.text.input.KeyboardType
import com.paisaa.tracker.data.Asset
import com.paisaa.tracker.data.MutualFund
import com.paisaa.tracker.data.Stock
import com.paisaa.tracker.data.fmtINR

fun todayIso(): String = Clock.System.todayIn(TimeZone.currentSystemDefault()).toString()

private fun Double.plain(): String = if (this % 1.0 == 0.0) toLong().toString() else toString()

/**
 * Runs a write, toasts the result, bumps DataVersion so every screen reloads, then closes. With no connection the
 * write goes to the Outbox instead and syncs by itself later; a server rejection (validation) is shown as before.
 * [then] may add a second write that runs only after the first succeeds (or is queued right behind it).
 */
@Composable
private fun rememberSaver(onDone: () -> Unit, then: (Outbox.Op) -> Outbox.Op? = { null }): Pair<Boolean, (String, Outbox.Op) -> Unit> {
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    return busy to { okMsg, op ->
        scope.launch {
            busy = true
            try {
                Outbox.send(op)
                val next = then(op)
                val err = next?.let { runCatching { Outbox.send(it) }.exceptionOrNull() }
                if (next != null && err != null && err.isOffline()) Outbox.add(next)
                Toast.show(if (next != null && err != null && !err.isOffline()) "$okMsg. ${next.label} didn't save: ${err.message}" else okMsg)
                DataVersion.bump(); onDone()
            }
            catch (e: Exception) {
                if (e.isOffline()) { Outbox.add(op); then(op)?.let(Outbox::add); Toast.show("No internet. Saved on your phone; it'll sync when the Wi-Fi remembers you."); onDone() }
                else Toast.show(e.message ?: "Couldn't save")
            }
            finally { busy = false }
        }
    }
}

// Investment routing (AddExpenseModal.jsx): an Investments expense goes into a specific holding.
private fun isInvestCat(c: String?) = c.orEmpty().trim().lowercase().startsWith("invest")
private val INVEST_TYPES = listOf("mf" to "Mutual fund", "stock" to "Stock", "commodity" to "Commodity", "epf" to "EPF", "ppf" to "PPF", "fd" to "New FD", "other" to "Other holding")
private val ASSET_FILTER: Map<String, (Asset) -> Boolean> = mapOf(
    "commodity" to { a -> (a.m.bucket ?: "") == "gold" || a.kind in listOf("gold", "silver", "commodity") },
    "epf" to { a -> a.kind == "epf" },
    "ppf" to { a -> a.kind == "ppf" },
    "other" to { a -> a.m.bucket !in listOf("debt", "gold", "retirement") && a.kind !in listOf("fd", "epf", "ppf", "nps", "gold") },
)
private val BUCKET_FOR = mapOf("commodity" to "gold", "epf" to "retirement", "ppf" to "retirement", "other" to "other")
/** Web parseTarget: invest_target arrives as a JSON string (or already an object); anything else is no target. */
private fun parseTarget(t: JsonElement?): JsonObject? = runCatching {
    val p = t as? JsonPrimitive
    (if (p != null && p.isString) Json.parseToJsonElement(p.content) else t) as? JsonObject
}.getOrNull()

/** The picker state an earlier booking maps back to (asset bucket -> holding type). */
private fun investFrom(t: JsonObject?): Invest {
    t ?: return Invest()
    fun s(k: String) = (t[k] as? JsonPrimitive)?.contentOrNull
    val type = if (s("type") == "asset") BUCKET_FOR.entries.firstOrNull { it.value == s("bucket") }?.key ?: "other" else s("type").orEmpty()
    return Invest(type = type, id = s("id").orEmpty(), quantity = s("quantity").orEmpty())
}

private const val ADD_CAT = "\u0000add"

private data class Invest(val type: String = "", val id: String = "", val quantity: String = "", val fdName: String = "", val fdBank: String = "",
                          val fdRate: String = "", val fdComp: String = "Quarterly", val fdMaturity: String = "") {
    val valid get() = when (type) {
        "fd" -> (fdRate.toDoubleOrNull() ?: -1.0) >= 0
        "stock" -> id.isNotBlank() && (quantity.toDoubleOrNull() ?: 0.0) > 0
        else -> type.isNotBlank() && id.isNotBlank()
    }
    /** What the backend books this investment into (bff services/investRouting). */
    fun target(): JsonElement = when {
        type == "mf" -> buildJsonObject { put("type", "mf"); put("id", id.toLongOrNull()); put("bucket", "equity") }
        type == "stock" -> buildJsonObject { put("type", "stock"); put("id", id.toLongOrNull()); put("quantity", quantity.toDoubleOrNull()); put("bucket", "equity") }
        type == "fd" -> buildJsonObject {
            put("type", "fd"); put("bucket", "debt")
            putJsonObject("fd") {
                put("name", fdName.trim().ifBlank { "${fdBank.trim().ifBlank { "Bank" }} FD" })
                fdBank.trim().ifBlank { null }?.let { put("bank", it) }
                put("rate", fdRate.toDoubleOrNull()); put("compounding", fdComp)
                fdMaturity.ifBlank { null }?.let { put("maturity_date", it) }
            }
        }
        BUCKET_FOR[type] != null -> buildJsonObject { put("type", "asset"); put("id", id.toLongOrNull()); put("bucket", BUCKET_FOR[type]) }
        else -> JsonNull
    }
}

private data class Targets(val mf: List<MutualFund> = emptyList(), val stocks: List<Stock> = emptyList(), val assets: List<Asset> = emptyList())

@Serializable
private data class LastExpense(val amount: Double = 0.0, val category: String? = null, @SerialName("payment_mode") val paymentMode: String? = null)

/** Name field with one-tap suggestions (same as PeopleScreen's NameInput). */
@Composable
private fun NameHintInput(label: String, value: String, onChange: (String) -> Unit, names: List<String>) {
    TextInput(label, value, onChange)
    val hits = names.filter { value.isNotBlank() && it.contains(value, true) && !it.equals(value, true) }.take(4)
    if (hits.isNotEmpty()) Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        hits.forEach { n -> GlassChip(n, onClick = { onChange(n) }) }
    }
}

/**
 * Add / edit an expense: AddExpenseModal.jsx. [initial] with an id edits a saved expense; without one it only
 * pre-fills a new entry (e.g. a statement row). [onSaved] runs once the write went through or was queued.
 */
@Composable
fun ExpenseSheet(initial: LedgerRow?, prefill: DetectedTxn? = null, onSaved: () -> Unit = {}, onDismiss: () -> Unit) {
    LaunchedEffect(Unit) { Vocab.load() }
    val scope = rememberCoroutineScope()
    val isEdit = initial != null && initial.id.isNotBlank()
    val vocab = Vocab.current
    val cats = vocab?.expense?.map { it.label }.orEmpty()
    val modes = vocab?.modes.orEmpty()
    var date by remember { mutableStateOf(initial?.date?.take(10) ?: todayIso()) }
    var desc by remember { mutableStateOf(initial?.description ?: prefill?.payee ?: "") }
    var amount by remember { mutableStateOf(initial?.amount?.takeIf { it > 0 }?.plain() ?: prefill?.amount?.plain() ?: "") }
    var category by remember(cats) { mutableStateOf(initial?.category ?: guessCategory(prefill?.payee, cats) ?: cats.firstOrNull() ?: "") }
    var mode by remember(modes) { mutableStateOf(initial?.paymentMode ?: prefill?.let { modeFor(it, modes) } ?: modes.firstOrNull() ?: "") }
    var credit by remember { mutableStateOf(initial?.credit ?: prefill?.creditCard ?: false) }
    var loan by remember { mutableStateOf(initial?.loan ?: false) }
    var person by remember { mutableStateOf(initial?.loanPerson ?: "") }
    var confirmDelete by remember { mutableStateOf(false) }
    var extraCats by remember { mutableStateOf(emptyList<String>()) }
    var addingCat by remember { mutableStateOf(false) }
    var newCat by remember { mutableStateOf("") }
    var descTyped by remember { mutableStateOf(false) }
    var descHits by remember { mutableStateOf(emptyList<String>()) }
    var names by remember { mutableStateOf(emptyList<String>()) }
    var splitWith by remember { mutableStateOf(false) }
    var parts by remember { mutableStateOf(listOf("" to "")) }
    val prevTarget = remember(initial) { parseTarget(initial?.investTarget) }
    val hadTarget = initial?.investTarget.let { it != null && it !is JsonNull && (it as? JsonPrimitive)?.content?.isNotEmpty() != false }
    var invest by remember { mutableStateOf(investFrom(prevTarget)) }
    var investDirty by remember { mutableStateOf(false) }
    var targets by remember { mutableStateOf<Targets?>(null) }
    val setInv = { i: Invest -> invest = i; investDirty = true }
    val isInvest = isInvestCat(category)

    LaunchedEffect(Unit) { names = runCatching { Api.get<List<String>>("/loans/people-names") }.getOrDefault(emptyList()) }
    // Load the holdings an investment can go into, only when needed.
    LaunchedEffect(isInvest) {
        if (!isInvest || targets != null) return@LaunchedEffect
        coroutineScope {
            val mf = async { runCatching { Api.get<List<MutualFund>>("/investments/mf") }.getOrDefault(emptyList()) }
            val st = async { runCatching { Api.get<List<Stock>>("/investments/stocks") }.getOrDefault(emptyList()) }
            val a = async { runCatching { Api.get<List<Asset>>("/wealth/assets") }.getOrDefault(emptyList()) }
            targets = Targets(mf.await(), st.await(), a.await())
        }
    }
    LaunchedEffect(desc, descTyped) {
        if (!descTyped || desc.length < 2) { descHits = emptyList(); return@LaunchedEffect }
        delay(200)
        descHits = runCatching { Api.get<List<String>>("/expenses/autocomplete", "q" to desc) }.getOrDefault(emptyList())
    }

    // New investments must say where they go; edits of older entries only re-book if the user touches the routing.
    val investOk = !isInvest || (isEdit && !investDirty) || invest.valid
    // Kotlin null = omitted (leave the existing booking alone); JsonNull = remove it.
    val investPayload: JsonElement? = when {
        !isInvest -> if (hadTarget) JsonNull else null
        isEdit && !investDirty -> null
        else -> invest.target()
    }
    val (busy, save) = rememberSaver(
        onDone = {
            if (category.isNotBlank() && category !in cats) MainScope().launch { Vocab.load(force = true) }
            onSaved(); onDismiss()
        },
        then = { op ->
            val ps = parts.filter { it.first.isNotBlank() && (it.second.toDoubleOrNull() ?: 0.0) > 0 }
            if (op.method == "DELETE" || !splitWith || ps.isEmpty()) null
            else Outbox.Op("POST", "/splits", buildJsonObject {
                put("description", desc.trim()); put("total_amount", amount.toDouble()); put("date", date); put("paid_by", "me")
                putJsonArray("participants") { ps.forEach { (n, s) -> add(buildJsonObject { put("name", n.trim()); put("share", s.toDouble()) }) } }
            }, "Split for ${desc.trim()}", id = op.id + 1)
        },
    )
    val valid = desc.isNotBlank() && (amount.toDoubleOrNull() ?: 0.0) > 0 && category.isNotBlank() && mode.isNotBlank() && (!loan || person.isNotBlank()) && investOk

    FormSheet(if (isEdit) "Edit expense" else "Add expense", onDismiss) {
        if (vocab != null && (cats.isEmpty() || modes.isEmpty()) && !isEdit) {
            EmptyNote("Add categories and payment modes in Settings")
            return@FormSheet
        }
        DateInput("Date", date, { date = it })
        TextInput("Description", desc, { desc = it; descTyped = true }, placeholder = "e.g. Swiggy dinner")
        val hits = descHits.filter { !it.equals(desc, true) }
        if (hits.isNotEmpty()) Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            hits.forEach { s ->
                GlassChip(s, onClick = {
                    desc = s; descTyped = false
                    // Prefill last amount / category / payment mode for this merchant.
                    scope.launch {
                        runCatching { Api.get<LastExpense?>("/expenses/last", "description" to s) }.getOrNull()?.let { last ->
                            amount = last.amount.plain(); last.category?.ifBlank { null }?.let { category = it }; last.paymentMode?.ifBlank { null }?.let { mode = it }
                        }
                    }
                })
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            AmountInput("Amount (₹)", amount, { amount = it }, Modifier.weight(1f))
            SelectInput("Mode", mode, modes, { mode = it }, Modifier.weight(1f))
        }
        if (addingCat) {
            val confirmCat = {
                val t = newCat.trim()
                // Only staged locally: the server learns the category when an expense saves with it.
                if (t.isNotEmpty()) { if (t !in cats + extraCats) extraCats = extraCats + t; category = t; addingCat = false; newCat = "" }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Bottom) {
                TextInput("New category", newCat, { newCat = it }, Modifier.weight(1f))
                GlassButton("Add", confirmCat, enabled = newCat.isNotBlank())
                GlassIconButton(Glyph.Close, { addingCat = false; newCat = "" })
            }
        } else SelectInput("Category", category, (cats + extraCats).distinct() + ADD_CAT, { if (it == ADD_CAT) addingCat = true else category = it },
            display = { if (it == ADD_CAT) "+ Add category" else it })
        if (isInvest) InvestFields(invest, setInv, targets, alreadyBooked = hadTarget && !investDirty)
        ToggleRow("Credit card", credit, { credit = it })
        ToggleRow("Lent to someone", loan, { loan = it })
        if (loan) NameHintInput("Person", person, { person = it }, names)
        ToggleRow("Split with people", splitWith, { splitWith = it })
        if (splitWith) {
            parts.forEachIndexed { i, (n, sh) ->
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1.4f)) { NameHintInput("Name", n, { v -> parts = parts.toMutableList().also { it[i] = v to sh } }, names) }
                    AmountInput("Share (₹)", sh, { v -> parts = parts.toMutableList().also { it[i] = n to v } }, Modifier.weight(1f))
                    GlassIconButton(Glyph.Close, { parts = parts.filterIndexed { j, _ -> j != i } })
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                GlassButton("Person", { parts = parts + ("" to "") }, Modifier.weight(1f), tone = Tone.Plain, icon = Glyph.Add)
                GlassButton("Split evenly", {
                    val amt = amount.toDoubleOrNull()
                    if (amt != null && amt > 0 && parts.isNotEmpty()) {
                        val share = (kotlin.math.round(amt / (parts.size + 1) * 100) / 100).plain() // you count as one of the people
                        parts = parts.map { it.first to share }
                    }
                }, Modifier.weight(1f), tone = Tone.Plain)
            }
            val totalShares = parts.sumOf { it.second.toDoubleOrNull() ?: 0.0 }
            val amt = amount.toDoubleOrNull()
            if (totalShares > 0) FitText("Shares total ${fmtINR(totalShares)}" +
                (if (amt != null && kotlin.math.abs(totalShares - amt) > 0.5) " · differs from expense by ${fmtINR(kotlin.math.abs(totalShares - amt))}" else ""),
                metaStyle().copy(color = if (amt != null && kotlin.math.abs(totalShares - amt) > 0.5) p.warning else p.text2))
        }
        // A card bill payment says which card it paid, so each card's dues stay right.
        LaunchedEffect(Unit) { if (Settings.current.creditGroups.isEmpty()) Settings.load() }
        val cards = Settings.current.cards
        val isBill = category == "Credit Card Bill" && cards.isNotEmpty()
        var cardKey by remember(cards) { mutableStateOf(initial?.cardKey?.takeIf { k -> cards.any { it.key == k } } ?: cards.singleOrNull()?.key) }
        if (isBill) SelectInput("Which card did this pay?", cardKey ?: "", cards.map { it.key }, { cardKey = it },
            display = { k -> cards.firstOrNull { it.key == k }?.label ?: "Choose card" })
        SheetButtons(
            if (isEdit) "Update" else "Add expense", valid, busy,
            onPrimary = {
                val body = ExpenseBody(date, amount.toDouble(), desc.trim(), category, mode, credit, loan, person.trim().ifBlank { null }, initial?.emoji,
                    cardKey = if (isBill) cardKey else null, investTarget = investPayload).toJson()
                save(if (isEdit) "Expense updated" else "Expense added",
                    Outbox.Op(if (isEdit) "PUT" else "POST", if (isEdit) "/expenses/${initial!!.id}" else "/expenses", body, desc.trim()))
            },
            onCancel = onDismiss,
            onDelete = if (isEdit) { { confirmDelete = true } } else null,
        )
    }
    if (confirmDelete && initial != null && isEdit) ConfirmDialog("Delete expense?", "\"${initial.description}\" will be removed.", "Delete",
        onConfirm = { save("Expense deleted", Outbox.Op("DELETE", "/expenses/${initial.id}", label = initial.description)) }, onDismiss = { confirmDelete = false })
}

/** "Invest into" block: where the money went (fund / stock / holding / new FD). */
@Composable
private fun InvestFields(inv: Invest, set: (Invest) -> Unit, targets: Targets?, alreadyBooked: Boolean) {
    val t = targets ?: Targets()
    SelectInput("Invest into", inv.type, INVEST_TYPES.map { it.first }, { set(inv.copy(type = it, id = "")) },
        display = { k -> INVEST_TYPES.firstOrNull { it.first == k }?.second ?: k })
    when {
        inv.type == "mf" -> SelectInput("Fund", inv.id, t.mf.map { it.id }, { set(inv.copy(id = it)) }, display = { id ->
            t.mf.firstOrNull { it.id == id }?.let { f ->
                if (t.mf.count { it.fundName == f.fundName } > 1)
                    "${f.fundName} · " + (f.folioNo?.let { "Folio …${it.takeLast(4)}" } ?: "${(kotlin.math.round(f.units * 10) / 10)} units")
                else f.fundName
            } ?: id
        })
        inv.type == "stock" -> {
            SelectInput("Stock", inv.id, t.stocks.map { it.id }, { set(inv.copy(id = it)) }, display = { id -> t.stocks.firstOrNull { it.id == id }?.symbol ?: id })
            TextInput("Quantity bought", inv.quantity, { set(inv.copy(quantity = it)) }, placeholder = "e.g. 10", keyboard = KeyboardType.Decimal)
        }
        inv.type == "fd" -> {
            TextInput("Bank", inv.fdBank, { set(inv.copy(fdBank = it)) }, placeholder = "e.g. SBI")
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                TextInput("Rate (%)", inv.fdRate, { set(inv.copy(fdRate = it)) }, Modifier.weight(1f), placeholder = "7.1", keyboard = KeyboardType.Decimal)
                SelectInput("Compounding", inv.fdComp, listOf("Quarterly", "Semi-annually", "Annually"), { set(inv.copy(fdComp = it)) }, Modifier.weight(1f))
            }
            DateInput("Maturity", inv.fdMaturity, { set(inv.copy(fdMaturity = it)) })
        }
        ASSET_FILTER[inv.type] != null -> {
            val list = t.assets.filter(ASSET_FILTER.getValue(inv.type))
            SelectInput("Holding", inv.id, list.map { it.id }, { set(inv.copy(id = it)) }, display = { id -> list.firstOrNull { it.id == id }?.name ?: id })
        }
    }
    val empty = targets != null && when (inv.type) {
        "mf" -> t.mf.isEmpty()
        "stock" -> t.stocks.isEmpty()
        else -> ASSET_FILTER[inv.type]?.let { f -> t.assets.none(f) } ?: false
    }
    Text(when {   // wraps: the "already booked" hint doesn't fit one line
        empty -> "Nothing here yet. Add it in Holdings first."
        inv.type == "mf" -> "Units are bought at the NAV on the expense date."
        inv.type == "stock" -> "Price per share = amount ÷ quantity."
        inv.type == "fd" -> "Creates a new FD that starts on the expense date."
        inv.type.isNotEmpty() -> "Adds this amount to the holding."
        else -> "Pick where this money went so your holdings stay in sync."
    } + if (alreadyBooked) " Already booked — change it to re-book." else "", style = metaStyle().copy(color = if (empty) p.warning else p.text2))
}

/** Add / edit income (IncomeModal in Transactions.jsx). */
@Composable
fun IncomeSheet(initial: LedgerRow?, prefill: DetectedTxn? = null, onDismiss: () -> Unit) {
    LaunchedEffect(Unit) { Vocab.load() }
    val cats = Vocab.current?.income?.map { it.label }.orEmpty().ifEmpty { listOf("Salary", "Refund", "Cashback", "Dividend", "Gift", "Other Income") }
    var date by remember { mutableStateOf(initial?.date?.take(10) ?: todayIso()) }
    var desc by remember { mutableStateOf(initial?.description ?: prefill?.payee ?: "") }
    var amount by remember { mutableStateOf(initial?.amount?.plain() ?: prefill?.amount?.plain() ?: "") }
    var category by remember(cats) { mutableStateOf(initial?.category ?: guessCategory(prefill?.payee, cats) ?: cats.first()) }
    var account by remember { mutableStateOf(initial?.account ?: INCOME_ACCOUNTS.firstOrNull { a -> prefill?.bank?.equals(a, true) == true } ?: "HDFC") }
    var confirmDelete by remember { mutableStateOf(false) }
    val (busy, save) = rememberSaver(onDismiss)
    val valid = desc.isNotBlank() && (amount.toDoubleOrNull() ?: 0.0) > 0 && category.isNotBlank()

    FormSheet(if (initial == null) "Add income" else "Edit income", onDismiss) {
        DateInput("Date", date, { date = it })
        TextInput("Description", desc, { desc = it }, placeholder = "e.g. Monthly Salary")
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            SelectInput("Category", category, cats, { category = it }, Modifier.weight(1f))
            AmountInput("Amount (₹)", amount, { amount = it }, Modifier.weight(1f))
        }
        SelectInput("Income destination", account, INCOME_ACCOUNTS, { account = it })
        SheetButtons(
            if (initial == null) "Add income" else "Update", valid, busy,
            onPrimary = {
                val body = IncomeBody(date, amount.toDouble(), desc.trim(), category, account, initial?.emoji).toJson()
                save(if (initial == null) "Income added" else "Income updated",
                    Outbox.Op(if (initial == null) "POST" else "PUT", if (initial == null) "/income" else "/income/${initial.id}", body, desc.trim()))
            },
            onCancel = onDismiss,
            onDelete = initial?.let { { confirmDelete = true } },
        )
    }
    if (confirmDelete && initial != null) ConfirmDialog("Delete income?", "\"${initial.description}\" will be removed.", "Delete",
        onConfirm = { save("Income deleted", Outbox.Op("DELETE", "/income/${initial.id}", label = initial.description)) }, onDismiss = { confirmDelete = false })
}

/** Move money from the primary to the secondary bank (SelfTransferModal.jsx). */
@Composable
fun TransferSheet(initial: LedgerRow?, primary: String, secondary: String, onDismiss: () -> Unit) {
    var date by remember { mutableStateOf(initial?.date?.take(10) ?: todayIso()) }
    var amount by remember { mutableStateOf(initial?.amount?.plain() ?: "") }
    var desc by remember { mutableStateOf(initial?.description ?: "$primary to $secondary Transfer") }
    var confirmDelete by remember { mutableStateOf(false) }
    val (busy, save) = rememberSaver(onDismiss)
    val valid = desc.isNotBlank() && (amount.toDoubleOrNull() ?: 0.0) > 0

    FormSheet(if (initial == null) "Transfer" else "Edit transfer", onDismiss) {
        DateInput("Date", date, { date = it })
        AmountInput("Amount (₹)", amount, { amount = it })
        TextInput("Description", desc, { desc = it })
        SheetButtons(
            if (initial == null) "Add transfer" else "Update", valid, busy,
            onPrimary = {
                val body = TransferBody(date, amount.toDouble(), desc.trim()).toJson()
                save(if (initial == null) "Transfer added" else "Transfer updated",
                    Outbox.Op(if (initial == null) "POST" else "PUT", if (initial == null) "/self-transfers" else "/self-transfers/${initial.id}", body, desc.trim()))
            },
            onCancel = onDismiss,
            onDelete = initial?.let { { confirmDelete = true } },
        )
    }
    if (confirmDelete && initial != null) ConfirmDialog("Delete transfer?", "This self-transfer will be removed.", "Delete",
        onConfirm = { save("Transfer deleted", Outbox.Op("DELETE", "/self-transfers/${initial.id}", label = "Transfer")) }, onDismiss = { confirmDelete = false })
}

/** The user's payment mode that matches how a detected payment was made (UPI / card / netbanking). */
private fun modeFor(t: DetectedTxn, modes: List<String>): String? {
    val keys = when (t.mode) { "Card" -> if (t.creditCard) listOf("credit", "card") else listOf("debit", "card"); "Netbanking" -> listOf("net", "neft", "imps"); else -> listOf("upi") }
    return keys.firstNotNullOfOrNull { k -> modes.firstOrNull { it.lowercase().contains(k) } }
}
