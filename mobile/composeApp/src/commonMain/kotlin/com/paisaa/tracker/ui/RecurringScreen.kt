package com.paisaa.tracker.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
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
import com.paisaa.tracker.data.Expense
import com.paisaa.tracker.data.ExpensePage
import com.paisaa.tracker.data.RecurringBody
import com.paisaa.tracker.data.RecurringTemplate
import com.paisaa.tracker.data.Vocab
import com.paisaa.tracker.data.fmtINR
import com.paisaa.tracker.data.toJson
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlinx.datetime.Clock
import kotlinx.datetime.DatePeriod
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.datetime.daysUntil
import kotlinx.datetime.minus
import kotlinx.datetime.plus
import kotlinx.datetime.todayIn
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.math.floor
import kotlin.math.round

/**
 * Days to this month's [day], or next month's once [paid]; negative = overdue. Same rule as the server's
 * billDues (bff/services/cards.js), so this screen and Home's "Upcoming dues" always agree.
 */
fun daysToDue(day: Int?, paid: Boolean): Int {
    if (day == null) return 999
    val today = Clock.System.todayIn(TimeZone.currentSystemDefault())
    val month = if (paid) today.plus(DatePeriod(months = 1)) else today
    val first = LocalDate(month.year, month.monthNumber, 1)
    val last = first.plus(DatePeriod(months = 1)).plus(DatePeriod(days = -1)).dayOfMonth // clamp 31st to short months
    return today.daysUntil(LocalDate(month.year, month.monthNumber, minOf(day, last)))
}

private fun ordinal(n: Int) = when { n in 11..13 -> "${n}th"; n % 10 == 1 -> "${n}st"; n % 10 == 2 -> "${n}nd"; n % 10 == 3 -> "${n}rd"; else -> "${n}th" }

// ── Auto-detect (port of frontend/src/components/dashboard/RecurringAutoDetect.jsx) ───────────────────────────────

// Inherently variable/discretionary categories: never treated as recurring.
private val SKIP_CATEGORIES = setOf("Petrol", "Grocery", "Groceries", "Date", "For Others", "For Me", "Eve Snacks",
    "Lunch", "Food", "Shopping", "Entertainment", "Travel")

// Merchant names that are clearly variable spend.
private val SKIP_PATTERNS = listOf("blinkit", "swiggy", "zomato", "big ?basket", "zepto", "petrol", "fuel", "nayara", "hpcl", "iocl", "bpcl",
    "gift", "date", "kfc", "mcdonald", "domino", "pizza", "amazon", "flipcart", "myntra", "instamart", "grocer", "vegetab", "dmart", "d mart",
).map { Regex("""\b$it\b""", RegexOption.IGNORE_CASE) }

/** First three words of the description, minus company suffixes; templates and detections are matched on this. */
internal fun normalizeDesc(desc: String): String = desc.lowercase()
    .replace(Regex("[^a-z0-9 ]"), " ")
    .replace(Regex("""\b(india|pvt|ltd|pvt ltd|limited|llc|corp|inc|services|technologies)\b"""), "")
    .replace(Regex("""\s+"""), " ").trim()
    .split(" ").take(3).joinToString(" ").take(36)

internal data class Detected(val key: String, val name: String, val amount: Double, val months: Int, val cadence: String,
                             val dom: Int?, val category: String?, val mode: String?)

/** Same normalized name and amount bucket in 2+ distinct months; top 10 by amount. */
internal fun detectRecurring(expenses: List<Expense>): List<Detected> {
    class G(val name: String) { val amounts = mutableListOf<Double>(); val months = mutableSetOf<String>(); val txns = mutableListOf<Expense>() }
    val groups = LinkedHashMap<String, G>()
    for (r in expenses) {
        if (r.category != null && r.category in SKIP_CATEGORIES) continue
        val name = normalizeDesc(r.description)
        if (name.isEmpty() || SKIP_PATTERNS.any { it.containsMatchIn(r.description) }) continue
        val bucket = floor(r.amount / maxOf(r.amount * 0.10, 1.0) + 0.5).toLong() // JS Math.round
        groups.getOrPut("$name|$bucket") { G(name) }.apply { amounts += r.amount; months += r.date.take(7); txns += r }
    }
    return groups.filterValues { it.months.size >= 2 }.map { (key, g) ->
        val last = g.txns.maxBy { it.date }
        Detected(key, g.name.split(" ").joinToString(" ") { w -> w.replaceFirstChar { it.uppercaseChar() } }, g.amounts.average(), g.months.size,
            if (g.months.size >= 3) "Monthly" else "Likely monthly", last.date.drop(8).take(2).toIntOrNull(), last.category, last.paymentMode)
    }.sortedByDescending { it.amount }.take(10)
}

/** Detected values can be blank or off-list; the API validates these fields. */
private fun Detected.toTemplate(): RecurringTemplate {
    val cats = Vocab.current?.expense?.map { it.label }.orEmpty()
    val modes = Vocab.current?.modes.orEmpty()
    return RecurringTemplate("", name, round(amount * 100) / 100, category?.takeIf { it.isNotBlank() && (cats.isEmpty() || it in cats) } ?: "Misc",
        mode?.takeIf { it.isNotBlank() && (modes.isEmpty() || it in modes) } ?: "UPI", dom)
}

private fun RecurringTemplate.body() = RecurringBody(name, amount, category ?: "Misc", paymentMode ?: "UPI", dayOfMonth ?: 1)

/** Monthly bills you post into the ledger with one tap, plus ones spotted in the last 4 months of expenses. */
@Composable
fun RecurringScreen(contentPadding: PaddingValues) {
    var templates by remember { mutableStateOf<List<RecurringTemplate>?>(null) }
    var expenses by remember { mutableStateOf(emptyList<Expense>()) }
    var error by remember { mutableStateOf<String?>(null) }
    var editing by remember { mutableStateOf<RecurringTemplate?>(null) } // id "" = new
    var deleting by remember { mutableStateOf<RecurringTemplate?>(null) }
    var busy by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    val version = DataVersion.value

    LaunchedEffect(Unit) { Vocab.load() }
    LaunchedEffect(version) {
        try { templates = Api.get<List<RecurringTemplate>>("/recurring", "include_inactive" to 1); error = null } catch (e: Exception) { error = e.message }
    }
    LaunchedEffect(version) {
        val today = Clock.System.todayIn(TimeZone.currentSystemDefault())
        expenses = coroutineScope {
            (0 until 4).map { i ->
                async { runCatching { Api.get<ExpensePage>("/expenses", "month" to today.minus(DatePeriod(months = i)).toString().take(7), "page" to 1, "limit" to 2000).rows }.getOrDefault(emptyList()) }
            }.awaitAll().flatten()
        }
    }
    fun act(tag: String, msg: String, block: suspend () -> Unit) = scope.launch {
        busy = tag
        try { block(); Toast.show(msg); DataVersion.bump() } catch (e: Exception) { Toast.show(e.message ?: "Failed") } finally { busy = null }
    }
    suspend fun create(t: RecurringTemplate): String =
        Api.post<JsonElement>("/recurring", t.body().toJson()).jsonObject["id"]!!.jsonPrimitive.content

    val thisMonth = todayIso().take(7)
    // Paid is read from the ledger first, so a bill you entered by hand isn't posted twice; the stamp covers renamed templates.
    val paidKeys = remember(expenses) { expenses.filter { it.date.take(7) == thisMonth }.map { normalizeDesc(it.description) }.toSet() }
    // Any saved template, active or dismissed, wins over a detection with the same name.
    val suggestions = remember(expenses, templates) {
        val saved = templates?.map { normalizeDesc(it.name) }?.toSet() ?: return@remember emptyList<Detected>()
        detectRecurring(expenses).filter { normalizeDesc(it.name) !in saved }
    }

    Box(Modifier.fillMaxSize()) {
        LazyColumn(
            Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = Dim.gutter, end = Dim.gutter, top = contentPadding.calculateTopPadding() + 8.dp, bottom = contentPadding.calculateBottomPadding() + 96.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            val list = templates?.filter { it.active != 0 }
            item {
                ScreenTitle("Recurring")
                FitText("${fmtINR(list.orEmpty().sumOf { it.amount })} / month", labelStyle())
            }
            when {
                list == null && error != null -> item { ErrorBox(error!!) { DataVersion.bump() } }
                list == null -> items(4) { SkeletonRow() }
                else -> {
                    if (list.isEmpty() && suggestions.isEmpty()) item { EmptyNote("No recurring payments yet. Lucky you.") }
                    fun paid(t: RecurringTemplate) = normalizeDesc(t.name) in paidKeys || t.lastPaidMonth == thisMonth
                    items(list.sortedBy { daysToDue(it.dayOfMonth, paid(it)) }, key = { it.id }) { t ->
                        val paid = paid(t)
                        RecurringCard(t.name, listOfNotNull(t.dayOfMonth?.let { "Monthly · ${ordinal(it)}" }, t.category, t.paymentMode).joinToString(" · "),
                            t.amount, t.dayOfMonth, paid) {
                            GlassButton(if (paid) "Paid this month" else "Post", { act(t.id, "Posted to ledger") { Api.post<JsonElement>("/recurring/${t.id}/post") } },
                                Modifier.weight(1f), enabled = !paid && busy == null, icon = Glyph.Check)
                            Spacer(Modifier.width(8.dp))
                            GlassIconButton(Glyph.Edit, { editing = t }, contentDescription = "Edit")
                            Spacer(Modifier.width(8.dp))
                            GlassIconButton(Glyph.Trash, { deleting = t }, contentDescription = "Delete")
                        }
                    }
                    if (suggestions.isNotEmpty()) item {
                        SectionHeader("Spotted in your ledger")
                        FitText("Showed up in 2+ of the last 4 months. Save it, or dismiss it for good.", metaStyle())
                    }
                    items(suggestions, key = { "s:" + it.key }) { d ->
                        val paid = normalizeDesc(d.name) in paidKeys
                        RecurringCard(d.name, listOfNotNull("${d.cadence} · ${d.months}mo", d.category).joinToString(" · "), d.amount, d.dom, paid) {
                            GlassButton(if (paid) "Paid this month" else "Mark paid", {
                                act(d.key, "Saved and posted") { Api.post<JsonElement>("/recurring/${create(d.toTemplate())}/post") }
                            }, Modifier.weight(1f), enabled = !paid && busy == null, icon = Glyph.Check)
                            Spacer(Modifier.width(8.dp))
                            GlassIconButton(Glyph.Edit, { editing = d.toTemplate() }, contentDescription = "Save as template")
                            Spacer(Modifier.width(8.dp))
                            // Materialise, then soft-delete: the inactive row keeps it from being suggested again.
                            GlassIconButton(Glyph.Close, { if (busy == null) act(d.key, "Dismissed") { Api.delete<JsonElement>("/recurring/${create(d.toTemplate())}") } },
                                contentDescription = "Dismiss")
                        }
                    }
                }
            }
        }
        GlassButton("Template", { editing = RecurringTemplate() }, Modifier.align(Alignment.BottomEnd).padding(end = Dim.gutter, bottom = contentPadding.calculateBottomPadding() - 8.dp), icon = Glyph.Add)
    }

    editing?.let { RecurringSheet(it) { editing = null } }
    deleting?.let { t ->
        ConfirmDialog("Delete template?", "\"${t.name}\" stops showing up here. Past posts stay in the ledger.", "Delete",
            onConfirm = { act(t.id, "Template deleted") { Api.delete<JsonElement>("/recurring/${t.id}") } }, onDismiss = { deleting = null })
    }
}

@Composable
private fun RecurringCard(name: String, meta: String, amount: Double, day: Int?, paid: Boolean, actions: @Composable RowScope.() -> Unit) {
    val days = daysToDue(day, paid)
    val (fg, bg) = when { paid -> p.success to p.tintSage; days <= 3 -> Color(0xFFD85070) to p.dangerLight; days <= 7 -> Color(0xFFE09040) to p.tintPeach; else -> p.success to p.tintSage }
    SoftCard(padding = 14.dp) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(44.dp).clip(RoundedCornerShape(12.dp)).background(p.accentLight), contentAlignment = Alignment.Center) {
                Text(name.take(1).uppercase(), style = displayStyle(18).copy(color = p.accent))
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(name, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = p.text, maxLines = 1)
                Text(meta, fontSize = 12.sp, color = p.text2, maxLines = 1)
            }
            Column(horizontalAlignment = Alignment.End) {
                Text(fmtINR(amount), style = displayStyle(16))
                if (paid || day != null) Text(if (paid) "Paid" else if (days < 0) "Overdue ${-days}d" else if (days == 0) "Due today" else "In $days days", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = fg,
                    modifier = Modifier.padding(top = 4.dp).clip(RoundedCornerShape(Dim.radiusSm)).background(bg).padding(horizontal = 8.dp, vertical = 2.dp))
            }
        }
        Row(Modifier.padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically, content = actions)
    }
}

/** New template (id ""), a saved one to edit (PUT), or a detection to save with tweaks (POST). */
@Composable
private fun RecurringSheet(initial: RecurringTemplate, onDismiss: () -> Unit) {
    // Keep the template's own value selectable even if the vocabulary no longer lists it.
    val cats = (Vocab.current?.expense?.map { it.label }.orEmpty() + listOfNotNull(initial.category)).distinct().ifEmpty { listOf("Bills") }
    val modes = (Vocab.current?.modes.orEmpty() + listOfNotNull(initial.paymentMode)).distinct().ifEmpty { listOf("UPI") }
    var name by remember { mutableStateOf(initial.name) }
    var amount by remember { mutableStateOf(initial.amount.takeIf { it > 0 }?.let { val r = round(it * 100) / 100; if (r % 1.0 == 0.0) r.toLong().toString() else r.toString() } ?: "") }
    var category by remember(cats) { mutableStateOf(initial.category?.takeIf { it in cats } ?: cats.first()) }
    var mode by remember(modes) { mutableStateOf(initial.paymentMode?.takeIf { it in modes } ?: modes.first()) }
    var day by remember { mutableStateOf((initial.dayOfMonth ?: 1).toString()) }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val dayN = day.toIntOrNull()
    val valid = name.isNotBlank() && (amount.toDoubleOrNull() ?: 0.0) > 0 && dayN != null && dayN in 1..31
    val editing = initial.id.isNotEmpty()

    FormSheet(if (editing) "Edit recurring" else "New recurring template", onDismiss) {
        TextInput("Name", name, { name = it }, placeholder = "e.g. Rent")
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            AmountInput("Amount (₹)", amount, { amount = it }, Modifier.weight(1f))
            TextInput("Day of month", day, { if (it.length <= 2 && it.all(Char::isDigit)) day = it }, Modifier.weight(1f),
                keyboard = androidx.compose.ui.text.input.KeyboardType.Number)
        }
        SelectInput("Category", category, cats, { category = it })
        SelectInput("Payment mode", mode, modes, { mode = it })
        SheetButtons(if (editing) "Save" else "Add template", valid, busy, onPrimary = {
            scope.launch {
                busy = true
                try {
                    val body = RecurringBody(name.trim(), amount.toDouble(), category, mode, dayN!!).toJson()
                    if (editing) Api.put<JsonElement>("/recurring/${initial.id}", body) else Api.post<JsonElement>("/recurring", body)
                    Toast.show(if (editing) "Template updated" else "Recurring template added"); DataVersion.bump(); onDismiss()
                } catch (e: Exception) { Toast.show(e.message ?: "Couldn't save") } finally { busy = false }
            }
        }, onCancel = onDismiss)
    }
}
