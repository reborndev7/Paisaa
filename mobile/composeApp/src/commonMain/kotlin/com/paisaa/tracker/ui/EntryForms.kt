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

fun todayIso(): String = Clock.System.todayIn(TimeZone.currentSystemDefault()).toString()

private fun Double.plain(): String = if (this % 1.0 == 0.0) toLong().toString() else toString()

/**
 * Runs a write, toasts the result, bumps DataVersion so every screen reloads, then closes. With no connection the
 * write goes to the Outbox instead and syncs by itself later; a server rejection (validation) is shown as before.
 */
@Composable
private fun rememberSaver(onDone: () -> Unit): Pair<Boolean, (String, Outbox.Op) -> Unit> {
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    return busy to { okMsg, op ->
        scope.launch {
            busy = true
            try { Outbox.send(op); Toast.show(okMsg); DataVersion.bump(); onDone() }
            catch (e: Exception) {
                if (e.isOffline()) { Outbox.add(op); Toast.show("No internet. Saved on your phone; it'll sync when the Wi-Fi remembers you."); onDone() }
                else Toast.show(e.message ?: "Couldn't save")
            }
            finally { busy = false }
        }
    }
}

/** Add / edit an expense — the core of AddExpenseModal.jsx (credit-card + lent-to-someone flags). */
@Composable
fun ExpenseSheet(initial: LedgerRow?, prefill: DetectedTxn? = null, onDismiss: () -> Unit) {
    LaunchedEffect(Unit) { Vocab.load() }
    val vocab = Vocab.current
    val cats = vocab?.expense?.map { it.label }.orEmpty()
    val modes = vocab?.modes.orEmpty()
    var date by remember { mutableStateOf(initial?.date?.take(10) ?: todayIso()) }
    var desc by remember { mutableStateOf(initial?.description ?: prefill?.payee ?: "") }
    var amount by remember { mutableStateOf(initial?.amount?.plain() ?: prefill?.amount?.plain() ?: "") }
    var category by remember(cats) { mutableStateOf(initial?.category ?: guessCategory(prefill?.payee, cats) ?: cats.firstOrNull() ?: "") }
    var mode by remember(modes) { mutableStateOf(initial?.paymentMode ?: prefill?.let { modeFor(it, modes) } ?: modes.firstOrNull() ?: "") }
    var credit by remember { mutableStateOf(initial?.credit ?: prefill?.creditCard ?: false) }
    var loan by remember { mutableStateOf(initial?.loan ?: false) }
    var person by remember { mutableStateOf(initial?.loanPerson ?: "") }
    var confirmDelete by remember { mutableStateOf(false) }
    val (busy, save) = rememberSaver(onDismiss)
    val valid = desc.isNotBlank() && (amount.toDoubleOrNull() ?: 0.0) > 0 && category.isNotBlank() && mode.isNotBlank() && (!loan || person.isNotBlank())

    FormSheet(if (initial == null) "Add expense" else "Edit expense", onDismiss) {
        if (vocab != null && (cats.isEmpty() || modes.isEmpty()) && initial == null) {
            EmptyNote("Add categories and payment modes in Settings")
            return@FormSheet
        }
        DateInput("Date", date, { date = it })
        TextInput("Description", desc, { desc = it }, placeholder = "e.g. Swiggy dinner")
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            AmountInput("Amount (₹)", amount, { amount = it }, Modifier.weight(1f))
            SelectInput("Mode", mode, modes, { mode = it }, Modifier.weight(1f))
        }
        SelectInput("Category", category, cats, { category = it })
        if (category.trim().lowercase().startsWith("invest")) {
            FitText("Assign the holding on the website", metaStyle().copy(color = p.warning))
        }
        ToggleRow("Credit card", credit, { credit = it })
        ToggleRow("Lent to someone", loan, { loan = it })
        if (loan) TextInput("Person", person, { person = it })
        // A card bill payment says which card it paid, so each card's dues stay right.
        LaunchedEffect(Unit) { if (Settings.current.creditGroups.isEmpty()) Settings.load() }
        val cards = Settings.current.cards
        val isBill = category == "Credit Card Bill" && cards.isNotEmpty()
        var cardKey by remember(cards) { mutableStateOf(initial?.cardKey?.takeIf { k -> cards.any { it.key == k } } ?: cards.singleOrNull()?.key) }
        if (isBill) SelectInput("Which card did this pay?", cardKey ?: "", cards.map { it.key }, { cardKey = it },
            display = { k -> cards.firstOrNull { it.key == k }?.label ?: "Choose card" })
        SheetButtons(
            if (initial == null) "Add expense" else "Update", valid, busy,
            onPrimary = {
                val body = ExpenseBody(date, amount.toDouble(), desc.trim(), category, mode, credit, loan, person.trim().ifBlank { null }, initial?.emoji,
                    cardKey = if (isBill) cardKey else null).toJson()
                save(if (initial == null) "Expense added" else "Expense updated",
                    Outbox.Op(if (initial == null) "POST" else "PUT", if (initial == null) "/expenses" else "/expenses/${initial.id}", body, desc.trim()))
            },
            onCancel = onDismiss,
            onDelete = initial?.let { { confirmDelete = true } },
        )
    }
    if (confirmDelete && initial != null) ConfirmDialog("Delete expense?", "\"${initial.description}\" will be removed.", "Delete",
        onConfirm = { save("Expense deleted", Outbox.Op("DELETE", "/expenses/${initial.id}", label = initial.description)) }, onDismiss = { confirmDelete = false })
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
