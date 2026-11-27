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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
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
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.paisaa.tracker.data.Api
import com.paisaa.tracker.data.DataVersion
import com.paisaa.tracker.data.fmtDate
import com.paisaa.tracker.data.fmtINR
import com.paisaa.tracker.data.toJson
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlin.math.abs
import kotlin.math.round

@Serializable
private data class Loan(val id: String = "", val person: String = "", val direction: String = "lent", val amount: Double = 0.0,
                        val description: String? = null, val date: String = "", val settled: Boolean = false,
                        @SerialName("amount_paid") val amountPaid: Double = 0.0, val remaining: Double = 0.0)

@Serializable
private data class Participant(val id: String = "", val name: String = "", val share: Double = 0.0,
                               @SerialName("amount_paid") val amountPaid: Double = 0.0, val settled: Boolean = false)

@Serializable
private data class Split(val id: String = "", val description: String = "", @SerialName("total_amount") val totalAmount: Double = 0.0,
                         val date: String = "", @SerialName("paid_by") val paidBy: String = "me", val settled: Boolean = false,
                         val participants: List<Participant> = emptyList())

@Serializable private data class LoanBody(val person: String, val direction: String, val amount: Double, val description: String?, val date: String)
@Serializable private data class AmountBody(val amount: Double)
@Serializable private data class PersonSettle(val name: String, val amount: Double)
@Serializable private data class PartBody(val name: String, val share: Double)
@Serializable private data class SplitBody(val description: String, @SerialName("total_amount") val totalAmount: Double, val date: String,
                                           @SerialName("paid_by") val paidBy: String = "me", val participants: List<PartBody>)

/** One person's open items. net > 0: they owe you; net < 0: you owe them. */
private data class Person(val name: String, val loans: List<Loan>, val splitParts: List<Pair<Split, Participant>>) {
    val owedToMe get() = loans.filter { it.direction == "lent" && !it.settled }.sumOf { it.remaining } +
        splitParts.filter { !it.second.settled }.sumOf { it.second.share - it.second.amountPaid }
    val iOwe get() = loans.filter { it.direction == "borrowed" && !it.settled }.sumOf { it.remaining }
    val net get() = owedToMe - iOwe
}

/** frontend/src/tabs/People.jsx: loans (lent/borrowed) and bill splits, settled per person. */
@Composable
fun PeopleScreen(contentPadding: PaddingValues) {
    var loans by remember { mutableStateOf<List<Loan>?>(null) }
    var splits by remember { mutableStateOf<List<Split>>(emptyList()) }
    var error by remember { mutableStateOf<String?>(null) }
    var showSettled by remember { mutableStateOf(false) }
    var open by remember { mutableStateOf<String?>(null) }
    var adding by remember { mutableStateOf<String?>(null) } // "loan" | "split"
    var addMenu by remember { mutableStateOf(false) }
    val version = DataVersion.value

    LaunchedEffect(version, showSettled) {
        try {
            coroutineScope {
                val l = async { Api.get<List<Loan>>("/loans", "include_settled" to if (showSettled) 1 else null) }
                val s = async { Api.get<List<Split>>("/splits") }
                loans = l.await(); splits = s.await()
            }
            error = null
        } catch (e: Exception) { error = e.message ?: "Couldn't load" }
    }

    val people = run {
        val names = (loans.orEmpty().map { it.person } + splits.flatMap { s -> s.participants.map { it.name } }).map { it.trim() }.distinctBy { it.lowercase() }
        names.map { n ->
            Person(n, loans.orEmpty().filter { it.person.trim().equals(n, true) },
                splits.flatMap { s -> s.participants.filter { it.name.trim().equals(n, true) }.map { s to it } })
        }.filter { showSettled || abs(it.net) > 0.005 || it.owedToMe > 0.005 || it.iOwe > 0.005 }.sortedByDescending { abs(it.net) }
    }

    Box(Modifier.fillMaxSize()) {
        LazyColumn(
            Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 8.dp, bottom = contentPadding.calculateBottomPadding() + 96.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            item { Text("People", style = displayStyle(32)) }
            if (loans != null) item {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    StatTile("They owe you", fmtINR(people.sumOf { it.owedToMe }), Tint.Sage, Modifier.weight(1f), valueColor = p.success)
                    StatTile("You owe", fmtINR(people.sumOf { it.iOwe }), Tint.Peach, Modifier.weight(1f), valueColor = p.danger)
                }
            }
            item { ToggleRow("Show settled", showSettled, { showSettled = it }) }
            when {
                loans == null && error != null -> item { ErrorBox(error!!) { DataVersion.bump() } }
                loans == null -> item { LoadingBox() }
                people.isEmpty() -> item { EmptyNote("All square. Lend, borrow or split a bill to start tracking.") }
                else -> items(people, key = { it.name.lowercase() }) { pr ->
                    SoftCard(padding = 14.dp, onClick = { open = pr.name }) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Box(Modifier.size(42.dp).clip(CircleShape).background(p.accentLight), contentAlignment = Alignment.Center) {
                                Text(pr.name.take(1).uppercase(), style = displayStyle(18).copy(color = p.accent))
                            }
                            Spacer(Modifier.width(12.dp))
                            Column(Modifier.weight(1f)) {
                                Text(pr.name, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = p.text)
                                Text("${pr.loans.size} loans · ${pr.splitParts.size} splits", fontSize = 12.sp, color = p.text2)
                            }
                            Column(horizontalAlignment = Alignment.End) {
                                Text(fmtINR(abs(pr.net)), fontFamily = fonts.mono, fontWeight = FontWeight.Bold, color = if (pr.net >= 0) p.success else p.danger)
                                Text(if (abs(pr.net) < 0.005) "settled" else if (pr.net > 0) "owes you" else "you owe", fontSize = 11.sp, color = p.text2)
                            }
                        }
                    }
                }
            }
        }
        Box(Modifier.align(Alignment.BottomEnd).padding(end = 20.dp, bottom = contentPadding.calculateBottomPadding() + 16.dp)) {
            ExtendedFloatingActionButton(onClick = { addMenu = true }, containerColor = p.accent, contentColor = p.onAccent,
                icon = { Icon(Icons.Rounded.Add, null) }, text = { Text("Add", fontWeight = FontWeight.Bold) })
            DropdownMenu(addMenu, { addMenu = false }, containerColor = p.surface) {
                DropdownMenuItem({ Text("Lend / borrow") }, { addMenu = false; adding = "loan" }, leadingIcon = { Text("🤝") })
                DropdownMenuItem({ Text("Split a bill") }, { addMenu = false; adding = "split" }, leadingIcon = { Text("🧾") })
            }
        }
    }

    open?.let { name -> people.firstOrNull { it.name == name }?.let { PersonSheet(it) { open = null } } ?: run { open = null } }
    when (adding) {
        "loan" -> LoanSheet { adding = null }
        "split" -> SplitSheet { adding = null }
    }
}

@Composable
private fun rememberAct(): (String, suspend () -> Unit) -> Unit {
    val scope = rememberCoroutineScope()
    return { msg, block -> scope.launch { try { block(); Toast.show(msg); DataVersion.bump() } catch (e: Exception) { Toast.show(e.message ?: "Failed") } } }
}

@Composable
private fun PersonSheet(pr: Person, onDismiss: () -> Unit) {
    val act = rememberAct()
    var settleAmt by remember(pr.name) { mutableStateOf(pr.splitParts.filter { !it.second.settled }.sumOf { it.second.share - it.second.amountPaid }.takeIf { it > 0 }?.let { fmtPlain(it) } ?: "") }
    var partial by remember { mutableStateOf<Loan?>(null) }
    var deleting by remember { mutableStateOf<Pair<String, String>?>(null) } // label to path

    FormSheet(pr.name, onDismiss) {
        Text(if (abs(pr.net) < 0.005) "All settled." else if (pr.net > 0) "Owes you ${fmtINR(pr.net)}" else "You owe ${fmtINR(-pr.net)}",
            fontWeight = FontWeight.Bold, color = if (pr.net >= 0) p.success else p.danger)
        if (pr.loans.isNotEmpty()) Text("Loans", fontWeight = FontWeight.Bold, color = p.text2, fontSize = 13.sp)
        pr.loans.forEach { l ->
            SoftCard(padding = 12.dp) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("${if (l.direction == "lent") "You lent" else "You borrowed"} ${fmtINR(l.amount)}", fontWeight = FontWeight.SemiBold, color = p.text)
                        Text(listOfNotNull(fmtDate(l.date), l.description, if (l.amountPaid > 0 && !l.settled) "${fmtINR(l.amountPaid)} repaid" else null).joinToString(" · "),
                            fontSize = 12.sp, color = p.text2)
                    }
                    if (l.settled) Text("settled", fontSize = 11.sp, color = p.success, fontWeight = FontWeight.Bold)
                    IconButton({ deleting = "this loan" to "/loans/${l.id}" }) { Icon(Icons.Rounded.Close, "Delete", tint = p.text3) }
                }
                if (!l.settled) Row {
                    TextButton({ act("Loan settled") { Api.post<JsonElement>("/loans/${l.id}/settle") } }) { Text("Settle all ${fmtINR(l.remaining)}", color = p.success, fontWeight = FontWeight.Bold) }
                    TextButton({ partial = l }) { Text("Part payment", color = p.accentDeep) }
                }
            }
        }
        val open = pr.splitParts.filter { !it.second.settled }
        if (pr.splitParts.isNotEmpty()) Text("Splits", fontWeight = FontWeight.Bold, color = p.text2, fontSize = 13.sp)
        pr.splitParts.forEach { (s, part) ->
            SoftCard(padding = 12.dp) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(s.description, fontWeight = FontWeight.SemiBold, color = p.text)
                        Text("${fmtDate(s.date)} · share ${fmtINR(part.share)}${if (part.amountPaid > 0 && !part.settled) " · ${fmtINR(part.amountPaid)} paid" else ""}",
                            fontSize = 12.sp, color = p.text2)
                    }
                    if (part.settled) Text("settled", fontSize = 11.sp, color = p.success, fontWeight = FontWeight.Bold)
                    else TextButton({ act("Marked paid") { Api.post<JsonElement>("/splits/${s.id}/participants/${part.id}/settle") } }) { Text("Paid", color = p.success) }
                }
            }
        }
        if (open.isNotEmpty()) {
            Text("Settle splits", fontWeight = FontWeight.Bold, color = p.text, modifier = Modifier.padding(top = 6.dp))
            Text("Applies to their oldest unpaid splits first; part amounts are fine.", fontSize = 12.sp, color = p.text2)
            AmountInput("Amount received (₹)", settleAmt, { settleAmt = it })
            TextButton({ act("Settlement recorded") { Api.post<JsonElement>("/splits/person-settle", PersonSettle(pr.name, settleAmt.toDouble()).toJson()) } },
                enabled = (settleAmt.toDoubleOrNull() ?: 0.0) > 0) { Text("Record settlement", color = p.accentDeep, fontWeight = FontWeight.Bold) }
        }
    }
    partial?.let { l ->
        var amt by remember(l.id) { mutableStateOf("") }
        FormSheet("Part payment", { partial = null }) {
            Text("${fmtINR(l.remaining)} still open on this loan.", color = p.text2)
            AmountInput("Amount (₹)", amt, { amt = it })
            SheetButtons("Record", (amt.toDoubleOrNull() ?: 0.0) > 0, false, onPrimary = {
                act("Part payment recorded") { Api.post<JsonElement>("/loans/${l.id}/partial-settle", AmountBody(amt.toDouble()).toJson()) }; partial = null
            }, onCancel = { partial = null })
        }
    }
    deleting?.let { (label, path) ->
        ConfirmDialog("Delete $label?", "It disappears from ${pr.name}'s balance.", "Delete",
            onConfirm = { act("Deleted") { Api.delete<JsonElement>(path) } }, onDismiss = { deleting = null })
    }
}

private fun fmtPlain(v: Double): String { val r = round(v * 100) / 100; return if (r % 1.0 == 0.0) r.toLong().toString() else r.toString() }

@Composable
private fun PeopleNames(): List<String> {
    var names by remember { mutableStateOf(emptyList<String>()) }
    LaunchedEffect(Unit) { names = runCatching { Api.get<List<String>>("/loans/people-names") }.getOrDefault(emptyList()) }
    return names
}

/** Name field with one-tap suggestions from people you already track. */
@Composable
private fun NameInput(label: String, value: String, onChange: (String) -> Unit, names: List<String>) {
    TextInput(label, value, onChange)
    val hits = names.filter { value.isNotBlank() && it.contains(value, true) && !it.equals(value, true) }.take(4)
    if (hits.isNotEmpty()) Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        hits.forEach { n -> TextButton({ onChange(n) }) { Text(n, color = p.accentDeep, fontSize = 12.sp) } }
    }
}

@Composable
private fun LoanSheet(onDismiss: () -> Unit) {
    val names = PeopleNames()
    var lent by remember { mutableStateOf(true) }
    var person by remember { mutableStateOf("") }
    var amount by remember { mutableStateOf("") }
    var desc by remember { mutableStateOf("") }
    var date by remember { mutableStateOf(todayIso()) }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    FormSheet("Lend or borrow", onDismiss) {
        SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
            SegmentedButton(lent, { lent = true }, SegmentedButtonDefaults.itemShape(0, 2), icon = {}) { Text("I lent") }
            SegmentedButton(!lent, { lent = false }, SegmentedButtonDefaults.itemShape(1, 2), icon = {}) { Text("I borrowed") }
        }
        NameInput("Person", person, { person = it }, names)
        AmountInput("Amount (₹)", amount, { amount = it })
        TextInput("What for (optional)", desc, { desc = it })
        DateInput("Date", date, { date = it })
        SheetButtons("Save", person.isNotBlank() && (amount.toDoubleOrNull() ?: 0.0) > 0, busy, onPrimary = {
            scope.launch {
                busy = true
                try {
                    Api.post<JsonElement>("/loans", LoanBody(person.trim(), if (lent) "lent" else "borrowed", amount.toDouble(), desc.trim().ifBlank { null }, date).toJson())
                    Toast.show("Saved"); DataVersion.bump(); onDismiss()
                } catch (e: Exception) { Toast.show(e.message ?: "Couldn't save") } finally { busy = false }
            }
        }, onCancel = onDismiss)
    }
}

@Composable
private fun SplitSheet(onDismiss: () -> Unit) {
    val names = PeopleNames()
    var desc by remember { mutableStateOf("") }
    var total by remember { mutableStateOf("") }
    var date by remember { mutableStateOf(todayIso()) }
    var parts by remember { mutableStateOf(listOf("" to "")) }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val valid = desc.isNotBlank() && (total.toDoubleOrNull() ?: 0.0) > 0 && parts.any { it.first.isNotBlank() && (it.second.toDoubleOrNull() ?: 0.0) > 0 }
    FormSheet("Split a bill", onDismiss) {
        Text("You paid; each person owes you their share.", fontSize = 12.5.sp, color = p.text2)
        TextInput("Description", desc, { desc = it }, placeholder = "e.g. Goa villa")
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            AmountInput("Total (₹)", total, { total = it }, Modifier.weight(1f))
            DateInput("Date", date, { date = it }, Modifier.weight(1f))
        }
        parts.forEachIndexed { i, (n, sh) ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1.4f)) { NameInput("Name", n, { v -> parts = parts.toMutableList().also { it[i] = v to sh } }, names) }
                AmountInput("Share ₹", sh, { v -> parts = parts.toMutableList().also { it[i] = n to v } }, Modifier.weight(1f))
                if (parts.size > 1) IconButton({ parts = parts.filterIndexed { j, _ -> j != i } }) { Icon(Icons.Rounded.Close, "Remove", tint = p.text3) }
            }
        }
        Row {
            TextButton({ parts = parts + ("" to "") }) { Text("+ Person", color = p.accentDeep) }
            TextButton({
                val t = total.toDoubleOrNull() ?: return@TextButton
                val share = fmtPlain(round(t / (parts.size + 1) * 100) / 100) // you count as one of the people
                parts = parts.map { it.first to share }
            }) { Text("Split evenly (incl. you)", color = p.accentDeep) }
        }
        SheetButtons("Save split", valid, busy, onPrimary = {
            scope.launch {
                busy = true
                try {
                    val ps = parts.filter { it.first.isNotBlank() && (it.second.toDoubleOrNull() ?: 0.0) > 0 }.map { PartBody(it.first.trim(), it.second.toDouble()) }
                    Api.post<JsonElement>("/splits", SplitBody(desc.trim(), total.toDouble(), date, participants = ps).toJson())
                    Toast.show("Split saved"); DataVersion.bump(); onDismiss()
                } catch (e: Exception) { Toast.show(e.message ?: "Couldn't save") } finally { busy = false }
            }
        }, onCancel = onDismiss)
    }
}

