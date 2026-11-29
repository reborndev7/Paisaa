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
import androidx.compose.foundation.shape.RoundedCornerShape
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
import com.paisaa.tracker.data.fmtINRCompact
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
            contentPadding = PaddingValues(start = Dim.gutter, end = Dim.gutter, top = 8.dp, bottom = contentPadding.calculateBottomPadding() + 64.dp),
            verticalArrangement = Arrangement.spacedBy(Dim.gap),
        ) {
            item { ScreenTitle("People") }
            if (loans != null) item {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    StatTile("They owe you", fmtINR(people.sumOf { it.owedToMe }), Tint.Sage, Modifier.weight(1f), valueColor = p.success)
                    StatTile("You owe", fmtINR(people.sumOf { it.iOwe }), Tint.Peach, Modifier.weight(1f), valueColor = p.danger)
                }
            }
            item { ToggleRow("Show settled", showSettled, { showSettled = it }) }
            when {
                loans == null && error != null -> item { ErrorBox(error!!) { DataVersion.bump() } }
                loans == null -> item { SkeletonGroup(4) }
                people.isEmpty() -> item { EmptyNote("All square. Nobody owes anybody. Rare. Cherish it.") }
                else -> item { Group(people) { pr ->
                    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).pressable({ open = pr.name }).padding(horizontal = 14.dp, vertical = 12.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Box(Modifier.size(42.dp).clip(CircleShape).background(p.accentLight), contentAlignment = Alignment.Center) {
                                Text(pr.name.take(1).uppercase(), style = displayStyle(18).copy(color = p.accent))
                            }
                            Spacer(Modifier.width(12.dp))
                            Column(Modifier.weight(1f)) {
                                FitText(pr.name, bodyStyle())
                                FitText("${pr.loans.size} loans  ·  ${pr.splitParts.size} splits", metaStyle())
                            }
                            Column(horizontalAlignment = Alignment.End) {
                                FitText(fmtINR(abs(pr.net)), moneyStyle().copy(color = if (pr.net >= 0) p.success else p.danger))
                                FitText(if (abs(pr.net) < 0.005) "settled" else if (pr.net > 0) "owes you" else "you owe", metaStyle())
                            }
                        }
                    }
                }
            } }
        }
        Box(Modifier.align(Alignment.BottomEnd).padding(end = Dim.gutter, bottom = contentPadding.calculateBottomPadding() - 8.dp)) {
            GlassButton("Add", { addMenu = true }, icon = Glyph.Add)
            DropdownMenu(addMenu, { addMenu = false }, containerColor = p.surface) {
                DropdownMenuItem({ Text("Lend / borrow") }, { addMenu = false; adding = "loan" }, leadingIcon = { AnimatedIcon(Glyph.People, 18.dp, p.text2) })
                DropdownMenuItem({ Text("Split a bill") }, { addMenu = false; adding = "split" }, leadingIcon = { AnimatedIcon(Glyph.Ledger, 18.dp, p.text2) })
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
        if (pr.loans.isNotEmpty()) SectionHeader("Loans")
        pr.loans.forEach { l ->
            SoftCard(padding = 12.dp) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("${if (l.direction == "lent") "You lent" else "You borrowed"} ${fmtINR(l.amount)}", fontWeight = FontWeight.SemiBold, color = p.text)
                        Text(listOfNotNull(fmtDate(l.date), l.description, if (l.amountPaid > 0 && !l.settled) "${fmtINR(l.amountPaid)} repaid" else null).joinToString(" · "),
                            fontSize = 12.sp, color = p.text2)
                    }
                    if (l.settled) Text("settled", fontSize = 11.sp, color = p.success, fontWeight = FontWeight.Bold)
                    GlassIconButton(Glyph.Trash, { deleting = "this loan" to "/loans/${l.id}" })
                }
                if (!l.settled) Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    GlassButton("Settle ${fmtINRCompact(l.remaining)}", { act("Loan settled") { Api.post<JsonElement>("/loans/${l.id}/settle") } }, Modifier.weight(1f))
                    GlassButton("Part pay", { partial = l }, Modifier.weight(1f), tone = Tone.Plain)
                }
            }
        }
        val open = pr.splitParts.filter { !it.second.settled }
        if (pr.splitParts.isNotEmpty()) SectionHeader("Splits")
        pr.splitParts.forEach { (s, part) ->
            SoftCard(padding = 12.dp) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(s.description, fontWeight = FontWeight.SemiBold, color = p.text)
                        Text("${fmtDate(s.date)} · ${if (s.paidBy == "me") "you paid" else "${s.paidBy} paid"} · share ${fmtINR(part.share)}${if (part.amountPaid > 0 && !part.settled) " · ${fmtINR(part.amountPaid)} paid" else ""}",
                            fontSize = 12.sp, color = p.text2)
                    }
                    if (part.settled) Text("settled", fontSize = 11.sp, color = p.success, fontWeight = FontWeight.Bold)
                    else GlassChip("Paid", accent = p.success, onClick = { act("Marked paid") { Api.post<JsonElement>("/splits/${s.id}/participants/${part.id}/settle") } })
                    GlassIconButton(Glyph.Trash, { deleting = "this split" to "/splits/${s.id}" })
                }
            }
        }
        if (open.isNotEmpty()) {
            SectionHeader("Settle splits")
            AmountInput("Amount received (₹)", settleAmt, { settleAmt = it })
            GlassButton("Record settlement", { act("Settlement recorded") { Api.post<JsonElement>("/splits/person-settle", PersonSettle(pr.name, settleAmt.toDouble()).toJson()) } },
                Modifier.fillMaxWidth(), enabled = (settleAmt.toDoubleOrNull() ?: 0.0) > 0)
        }
    }
    partial?.let { l ->
        var amt by remember(l.id) { mutableStateOf("") }
        FormSheet("Part payment", { partial = null }) {
            FitText("${fmtINR(l.remaining)} open", labelStyle())
            AmountInput("Amount (₹)", amt, { amt = it })
            SheetButtons("Record", (amt.toDoubleOrNull() ?: 0.0) > 0, false, onPrimary = {
                act("Part payment recorded") { Api.post<JsonElement>("/loans/${l.id}/partial-settle", AmountBody(amt.toDouble()).toJson()) }; partial = null
            }, onCancel = { partial = null })
        }
    }
    deleting?.let { (label, path) ->
        ConfirmDialog("Delete $label?", if (path.startsWith("/splits")) "The whole split goes, for everyone in it." else "It disappears from ${pr.name}'s balance.", "Delete",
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
private fun NameInput(label: String, value: String, onChange: (String) -> Unit, names: List<String>, placeholder: String? = null) {
    TextInput(label, value, onChange, placeholder = placeholder)
    val hits = names.filter { value.isNotBlank() && it.contains(value, true) && !it.equals(value, true) }.take(4)
    if (hits.isNotEmpty()) Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        hits.forEach { n -> GlassChip(n, onClick = { onChange(n) }) }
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
        Segmented(listOf(true, false), lent, { lent = it }, { if (it) "I lent" else "I borrowed" })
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
    var paidBy by remember { mutableStateOf("me") }
    var parts by remember { mutableStateOf(listOf("" to "")) }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val valid = desc.isNotBlank() && (total.toDoubleOrNull() ?: 0.0) > 0 && parts.any { it.first.isNotBlank() && (it.second.toDoubleOrNull() ?: 0.0) > 0 }
    FormSheet("Split a bill", onDismiss) {
        TextInput("Description", desc, { desc = it }, placeholder = "e.g. Goa villa")
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            AmountInput("Total (₹)", total, { total = it }, Modifier.weight(1f))
            DateInput("Date", date, { date = it }, Modifier.weight(1f))
        }
        NameInput("Paid by", paidBy, { paidBy = it }, names, placeholder = "me, or their name")
        parts.forEachIndexed { i, (n, sh) ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1.4f)) { NameInput("Name", n, { v -> parts = parts.toMutableList().also { it[i] = v to sh } }, names) }
                AmountInput("Share ₹", sh, { v -> parts = parts.toMutableList().also { it[i] = n to v } }, Modifier.weight(1f))
                if (parts.size > 1) GlassIconButton(Glyph.Close, { parts = parts.filterIndexed { j, _ -> j != i } })
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            GlassButton("Person", { parts = parts + ("" to "") }, Modifier.weight(1f), tone = Tone.Plain, icon = Glyph.Add)
            GlassButton("Split evenly", {
                val t = total.toDoubleOrNull() ?: return@GlassButton
                val share = fmtPlain(round(t / (parts.size + 1) * 100) / 100) // you count as one of the people
                parts = parts.map { it.first to share }
            }, Modifier.weight(1f), tone = Tone.Plain)
        }
        SheetButtons("Save split", valid, busy, onPrimary = {
            scope.launch {
                busy = true
                try {
                    val ps = parts.filter { it.first.isNotBlank() && (it.second.toDoubleOrNull() ?: 0.0) > 0 }.map { PartBody(it.first.trim(), it.second.toDouble()) }
                    Api.post<JsonElement>("/splits", SplitBody(desc.trim(), total.toDouble(), date, paidBy.trim().ifBlank { "me" }, ps).toJson())
                    Toast.show("Split saved"); DataVersion.bump(); onDismiss()
                } catch (e: Exception) { Toast.show(e.message ?: "Couldn't save") } finally { busy = false }
            }
        }, onCancel = onDismiss)
    }
}

