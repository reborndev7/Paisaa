package com.paisaa.tracker.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.paisaa.tracker.data.Api
import com.paisaa.tracker.data.DataVersion
import com.paisaa.tracker.data.RecurringBody
import com.paisaa.tracker.data.RecurringTemplate
import com.paisaa.tracker.data.Vocab
import com.paisaa.tracker.data.fmtINR
import com.paisaa.tracker.data.toJson
import kotlinx.coroutines.launch
import kotlinx.datetime.Clock
import kotlinx.datetime.DatePeriod
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.datetime.daysUntil
import kotlinx.datetime.plus
import kotlinx.datetime.todayIn
import kotlinx.serialization.json.JsonElement

/** Days until the next [day] of a month (frontend/src/tabs/Recurring.jsx daysUntilNext). */
fun daysUntilNext(day: Int?): Int {
    if (day == null) return 999
    val today = Clock.System.todayIn(TimeZone.currentSystemDefault())
    fun on(y: Int, m: Int): LocalDate { // clamp 31st to short months
        val first = LocalDate(y, m, 1)
        val last = first.plus(DatePeriod(months = 1)).plus(DatePeriod(days = -1)).dayOfMonth
        return LocalDate(y, m, minOf(day, last))
    }
    val thisMonth = on(today.year, today.monthNumber)
    if (thisMonth >= today) return today.daysUntil(thisMonth)
    val next = today.plus(DatePeriod(months = 1))
    return today.daysUntil(on(next.year, next.monthNumber))
}

private fun ordinal(n: Int) = when { n in 11..13 -> "${n}th"; n % 10 == 1 -> "${n}st"; n % 10 == 2 -> "${n}nd"; n % 10 == 3 -> "${n}rd"; else -> "${n}th" }

/** Monthly bills you post into the ledger with one tap. */
@Composable
fun RecurringScreen(contentPadding: PaddingValues) {
    var items by remember { mutableStateOf<List<RecurringTemplate>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var adding by remember { mutableStateOf(false) }
    var deleting by remember { mutableStateOf<RecurringTemplate?>(null) }
    val scope = rememberCoroutineScope()
    val version = DataVersion.value

    LaunchedEffect(version) {
        try { items = Api.get<List<RecurringTemplate>>("/recurring"); error = null } catch (e: Exception) { error = e.message }
    }
    fun act(msg: String, block: suspend () -> Unit) = scope.launch {
        try { block(); Toast.show(msg); DataVersion.bump() } catch (e: Exception) { Toast.show(e.message ?: "Failed") }
    }

    Box(Modifier.fillMaxSize()) {
        LazyColumn(
            Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = contentPadding.calculateTopPadding() + 16.dp, bottom = contentPadding.calculateBottomPadding() + 96.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            item {
                Text("Recurring", style = displayStyle(32))
                val list = items.orEmpty()
                Text("${list.size} templates · ${fmtINR(list.sumOf { it.amount })}/mo", color = p.text2, modifier = Modifier.padding(top = 6.dp, bottom = 6.dp))
            }
            val list = items
            when {
                list == null && error != null -> item { ErrorBox(error!!) { DataVersion.bump() } }
                list == null -> item { LoadingBox() }
                list.isEmpty() -> item { EmptyNote("No recurring templates yet. Add rent, SIPs, subscriptions…") }
                else -> items(list.sortedBy { daysUntilNext(it.dayOfMonth) }, key = { it.id }) { t ->
                    val days = daysUntilNext(t.dayOfMonth)
                    val (fg, bg) = when { days <= 3 -> Color(0xFFD85070) to p.dangerLight; days <= 7 -> Color(0xFFE09040) to p.tintPeach; else -> p.success to p.tintSage }
                    SoftCard(padding = 14.dp) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Box(Modifier.size(44.dp).clip(RoundedCornerShape(12.dp)).background(p.accentLight), contentAlignment = Alignment.Center) {
                                Text(t.name.take(1).uppercase(), style = displayStyle(18).copy(color = p.accent))
                            }
                            Spacer(Modifier.width(12.dp))
                            Column(Modifier.weight(1f)) {
                                Text(t.name, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = p.text, maxLines = 1)
                                Text(listOfNotNull(t.dayOfMonth?.let { "Monthly · ${ordinal(it)}" }, t.category, t.paymentMode).joinToString(" · "),
                                    fontSize = 12.sp, color = p.text2, maxLines = 1)
                            }
                            Column(horizontalAlignment = Alignment.End) {
                                Text(fmtINR(t.amount), style = displayStyle(16))
                                if (t.dayOfMonth != null) Text(if (days == 0) "Due today" else "In $days days", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = fg,
                                    modifier = Modifier.padding(top = 4.dp).clip(RoundedCornerShape(999.dp)).background(bg).padding(horizontal = 8.dp, vertical = 2.dp))
                            }
                        }
                        Row(Modifier.padding(top = 6.dp)) {
                            TextButton({ act("Posted to ledger") { Api.post<JsonElement>("/recurring/${t.id}/post") } }) { Text("+ Post to ledger", color = p.success, fontWeight = FontWeight.Bold) }
                            Spacer(Modifier.weight(1f))
                            TextButton({ deleting = t }) { Text("Delete", color = p.danger) }
                        }
                    }
                }
            }
        }
        ExtendedFloatingActionButton(
            onClick = { adding = true },
            modifier = Modifier.align(Alignment.BottomEnd).padding(end = 20.dp, bottom = contentPadding.calculateBottomPadding() + 16.dp),
            containerColor = p.accent, contentColor = p.onAccent,
            icon = { Icon(Icons.Rounded.Add, null) }, text = { Text("Template", fontWeight = FontWeight.Bold) },
        )
    }

    if (adding) RecurringSheet { adding = false }
    deleting?.let { t ->
        ConfirmDialog("Delete template?", "\"${t.name}\" stops showing up here. Past posts stay in the ledger.", "Delete",
            onConfirm = { act("Template deleted") { Api.delete<JsonElement>("/recurring/${t.id}") } }, onDismiss = { deleting = null })
    }
}

@Composable
private fun RecurringSheet(onDismiss: () -> Unit) {
    LaunchedEffect(Unit) { Vocab.load() }
    val cats = Vocab.current?.expense?.map { it.label }.orEmpty().ifEmpty { listOf("Bills") }
    val modes = Vocab.current?.modes.orEmpty().ifEmpty { listOf("UPI") }
    var name by remember { mutableStateOf("") }
    var amount by remember { mutableStateOf("") }
    var category by remember(cats) { mutableStateOf(cats.first()) }
    var mode by remember(modes) { mutableStateOf(modes.first()) }
    var day by remember { mutableStateOf("1") }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val dayN = day.toIntOrNull()
    val valid = name.isNotBlank() && (amount.toDoubleOrNull() ?: 0.0) > 0 && dayN != null && dayN in 1..31

    FormSheet("New recurring template", onDismiss) {
        TextInput("Name", name, { name = it }, placeholder = "e.g. Rent")
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            AmountInput("Amount (₹)", amount, { amount = it }, Modifier.weight(1f))
            TextInput("Day of month", day, { if (it.length <= 2 && it.all(Char::isDigit)) day = it }, Modifier.weight(1f),
                keyboard = androidx.compose.ui.text.input.KeyboardType.Number)
        }
        SelectInput("Category", category, cats, { category = it })
        SelectInput("Payment mode", mode, modes, { mode = it })
        SheetButtons("Add template", valid, busy, onPrimary = {
            scope.launch {
                busy = true
                try {
                    Api.post<JsonElement>("/recurring", RecurringBody(name.trim(), amount.toDouble(), category, mode, dayN!!).toJson())
                    Toast.show("Recurring template added"); DataVersion.bump(); onDismiss()
                } catch (e: Exception) { Toast.show(e.message ?: "Couldn't save") } finally { busy = false }
            }
        }, onCancel = onDismiss)
    }
}
