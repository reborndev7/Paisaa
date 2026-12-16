package com.paisaa.tracker.ui

import androidx.compose.foundation.layout.size
import androidx.compose.foundation.background
import com.paisaa.tracker.data.ReviewQueue
import com.paisaa.tracker.data.PendingTxn
import com.paisaa.tracker.data.DetectedTxn
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.paisaa.tracker.data.Api
import com.paisaa.tracker.data.DataVersion
import com.paisaa.tracker.data.LedgerPage
import com.paisaa.tracker.data.LedgerRow
import com.paisaa.tracker.data.Settings
import com.paisaa.tracker.data.Summary
import com.paisaa.tracker.data.Vocab
import com.paisaa.tracker.data.fmtDate
import com.paisaa.tracker.data.fmtINR
import com.paisaa.tracker.data.fmtINRCompact
import com.paisaa.tracker.data.fmtMonthKey
import com.paisaa.tracker.data.monthKeyNow
import kotlinx.coroutines.delay
import kotlin.math.abs

private const val PAGE = 50

private sealed interface Editing {
    data class Expense(val row: LedgerRow?) : Editing
    data class Income(val row: LedgerRow?) : Editing
    data class Transfer(val row: LedgerRow?) : Editing
}

/** Unified ledger (frontend/src/tabs/Transactions.jsx): income, expenses and transfers with running balances. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LedgerScreen(contentPadding: PaddingValues) {
    // Card dues sit under the bank balances; their arrow opens the per-card view in place of the ledger.
    var showCards by rememberSaveable { mutableStateOf(false) }
    var dues by remember { mutableStateOf<com.paisaa.tracker.data.Dues?>(null) }
    LaunchedEffect(DataVersion.value) { dues = runCatching { Api.get<com.paisaa.tracker.data.Dues>("/dues") }.getOrNull() ?: dues }
    if (showCards) {
        SystemBack(true) { showCards = false }
        CardsScreen(contentPadding) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                GlassIconButton(Glyph.Back, { showCards = false }, contentDescription = "Back")
                ScreenTitle("Cards")
            }
        }
        return
    }
    var months by remember { mutableStateOf(emptyList<String>()) }
    // Multi-select filters: empty = all. Sent to the server joined by "|".
    var pickedMonths by remember { mutableStateOf(listOf(monthKeyNow())) }
    var cats by remember { mutableStateOf(emptyList<String>()) }
    var modes by remember { mutableStateOf(emptyList<String>()) }
    val month = pickedMonths.joinToString("|").ifEmpty { null }
    val category = cats.joinToString("|").ifEmpty { null }
    val mode = modes.joinToString("|").ifEmpty { null }
    var query by remember { mutableStateOf("") }
    var rows by remember { mutableStateOf<List<LedgerRow>?>(null) }
    var total by remember { mutableIntStateOf(0) }
    var page by remember { mutableIntStateOf(1) }
    var error by remember { mutableStateOf<String?>(null) }
    var summary by remember { mutableStateOf<Summary?>(null) }
    var balances by remember { mutableStateOf<LedgerRow?>(null) }
    var editing by remember { mutableStateOf<Editing?>(null) }

    var addMenu by remember { mutableStateOf(false) }
    var refreshing by remember { mutableStateOf(false) }
    val version = DataVersion.value

    LaunchedEffect(Unit) { Vocab.load(); Settings.load() }
    LaunchedEffect(version) {
        months = runCatching { Api.get<List<String>>("/analytics/available-months") }.getOrDefault(months)
        balances = runCatching { Api.get<LedgerPage>("/expenses", "with_balance" to 1, "page" to 1, "limit" to 1).let { it.balances ?: it.rows.firstOrNull() } }.getOrNull() ?: balances
    }
    // Category totals are per month: shown only when exactly one month is picked.
    LaunchedEffect(month, version) { summary = pickedMonths.singleOrNull()?.let { m -> runCatching { Api.get<Summary>("/analytics/summary/$m") }.getOrNull() ?: summary } }
    var loadedFor by remember { mutableStateOf<List<String?>?>(null) }
    LaunchedEffect(month, category, mode, query, version) {
        val filters = listOf(month, category, mode, query)
        val sameFilters = filters == loadedFor
        if (query.isNotEmpty() && !sameFilters) delay(300)
        if (!sameFilters) page = 1
        // A data change (edit, add, delete) reloads every page already shown, so the list and scroll stay where they were.
        val limit = if (sameFilters) page * PAGE else PAGE
        try {
            val r = Api.get<LedgerPage>("/expenses", "month" to month, "category" to category, "mode" to mode,
                "q" to query.ifBlank { null }, "include_income" to 1, "with_balance" to 1, "page" to 1, "limit" to limit)
            rows = r.rows; total = r.total; error = null; loadedFor = filters
        } catch (e: Exception) { error = e.message ?: "The ledger didn't show up. Pull to try again." }
        refreshing = false
    }
    LaunchedEffect(page) {
        if (page == 1) return@LaunchedEffect
        runCatching {
            Api.get<LedgerPage>("/expenses", "month" to month, "category" to category, "mode" to mode,
                "q" to query.ifBlank { null }, "include_income" to 1, "with_balance" to 1, "page" to page, "limit" to PAGE)
        }.onSuccess { rows = rows.orEmpty() + it.rows }
    }

    val list = rows
    val out = list.orEmpty().filter { !it.isIncome && !it.isTransfer }.sumOf { it.amount }
    val inn = list.orEmpty().filter { it.isIncome }.sumOf { it.amount }
    val settings = Settings.current

    Box(Modifier.fillMaxSize()) {
        PullToRefreshBox(refreshing, { refreshing = true; DataVersion.bump() }, Modifier.fillMaxSize()) {
            LazyColumn(
                Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = Dim.gutter, end = Dim.gutter, top = contentPadding.calculateTopPadding() + 8.dp,
                    bottom = contentPadding.calculateBottomPadding() + 64.dp),
                verticalArrangement = Arrangement.spacedBy(Dim.gap),
            ) {
                item { ScreenTitle("Ledger") }
                if (ReviewQueue.items.isNotEmpty()) item { ReviewCard() }
                if (balances?.accountBal != null || balances?.sbiBal != null) item {
                    Row(horizontalArrangement = Arrangement.spacedBy(Dim.gap)) {
                        balances?.accountBal?.let { StatTile(settings.primaryBank, fmtINR(it), Tint.Blue, Modifier.weight(1f), valueColor = if (it < 0) p.danger else p.text) }
                        balances?.sbiBal?.let { StatTile(settings.secondaryBank, fmtINR(it), Tint.Plain, Modifier.weight(1f), valueColor = if (it < 0) p.danger else p.text) }
                    }
                }
                dues?.cards?.takeIf { it.isNotEmpty() }?.let { cards -> item { DuesTile(cards) { showCards = true } }
                }
                item { SearchField(query) { query = it } }
                item {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilterMenu("All months", months, ::fmtMonthKey, pickedMonths, { pickedMonths = it }, Modifier.weight(1f))
                        FilterMenu("All categories", Vocab.current?.expense?.map { it.label }.orEmpty(), { it }, cats, { cats = it }, Modifier.weight(1f))
                        FilterMenu("All modes", Vocab.current?.modes.orEmpty(), { it }, modes, { modes = it }, Modifier.weight(1f))
                    }
                }
                val breakdown = summary?.categoryBreakdown.orEmpty().filter { it.value > 0 }
                if (breakdown.isNotEmpty()) item {
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(breakdown.take(12), key = { it.category }) { c ->
                            GlassChip("${c.category}  ${fmtINRCompact(c.value)}", selected = c.category in cats,
                                onClick = { cats = if (c.category in cats) cats - c.category else cats + c.category },
                                leading = { CategoryIcon(c.category, 24.dp) })
                        }
                    }
                }
                item {
                    Row(Modifier.fillMaxWidth().height(64.dp).glass(elevation = 4.dp).padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
                        Totals("In", fmtINRCompact(inn), p.success, Modifier.weight(1f))
                        Totals("Out", fmtINRCompact(out), p.text, Modifier.weight(1f))
                        Totals("Net", (if (inn - out >= 0) "+" else "−") + fmtINRCompact(abs(inn - out)), if (inn - out >= 0) p.success else p.danger, Modifier.weight(1f))
                    }
                }
                when {
                    list == null && error != null -> item { ErrorBox(error!!) { DataVersion.bump() } }
                    list == null -> item { SkeletonGroup(6) }
                    list.isEmpty() -> item { EmptyNote("Nothing matches these filters. Try loosening up a little.") }
                    else -> {
                        // One panel per day, the date as its label.
                        list.groupBy { it.date.take(10) }.forEach { (day, dayRows) ->
                            item(key = "d-$day") { GroupLabel(fmtDate(day)) }
                            item(key = "g-$day") {
                                Group(dayRows) { r ->
                                    LedgerItem(r) { editing = when { r.isIncome -> Editing.Income(r); r.isTransfer -> Editing.Transfer(r); else -> Editing.Expense(r) } }
                                }
                            }
                        }
                        if (list.size < total) item { GlassButton("Load more", { page++ }, Modifier.fillMaxWidth(), tone = Tone.Plain) }
                    }
                }
            }
        }

        Box(Modifier.align(Alignment.BottomEnd).padding(end = Dim.gutter, bottom = contentPadding.calculateBottomPadding() - 8.dp)) {
            GlassButton("Add", { addMenu = true }, icon = Glyph.Add)
            DropdownMenu(addMenu, { addMenu = false }, containerColor = p.surface, shape = RoundedCornerShape(Dim.radius)) {
                @Composable fun item(label: String, emoji: String, go: () -> Unit) = DropdownMenuItem(
                    { Text(label, fontFamily = fonts.body, fontWeight = FontWeight.Medium, fontSize = 16.sp, color = p.text) },
                    { addMenu = false; go() }, leadingIcon = { EmojiBadge(emoji, 32.dp) }, modifier = Modifier.height(56.dp))
                item("Expense", "💸") { editing = Editing.Expense(null) }
                item("Income", "💰") { editing = Editing.Income(null) }
                item("Transfer", "🔁") { editing = Editing.Transfer(null) }
            }
        }
    }

    when (val e = editing) {
        is Editing.Expense -> ExpenseSheet(e.row) { editing = null }
        is Editing.Income -> IncomeSheet(e.row) { editing = null }
        is Editing.Transfer -> TransferSheet(e.row, settings.primaryBank, settings.secondaryBank) { editing = null }
        null -> Unit
    }
}

@Composable
private fun Totals(label: String, value: String, color: androidx.compose.ui.graphics.Color, modifier: Modifier) {
    Column(modifier, horizontalAlignment = Alignment.CenterHorizontally) {
        FitText(label, metaStyle(), align = TextAlign.Center)
        FitText(value, moneyStyle(15).copy(color = color), align = TextAlign.Center)
    }
}

@Composable
private fun SearchField(value: String, onChange: (String) -> Unit) {
    Row(Modifier.fillMaxWidth().height(Dim.control).glass(RoundedCornerShape(Dim.radiusSm), elevation = 4.dp).padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically) {
        AnimatedIcon(Glyph.Search, 18.dp, p.text3)
        Spacer(Modifier.width(10.dp))
        Box(Modifier.weight(1f)) {
            if (value.isEmpty()) FitText("Search", bodyStyle().copy(color = p.text3))
            BasicTextField(value, onChange, singleLine = true, textStyle = bodyStyle(), cursorBrush = SolidColor(p.accent), modifier = Modifier.fillMaxWidth())
        }
        if (value.isNotEmpty()) AnimatedIcon(Glyph.Close, 16.dp, p.text2, modifier = Modifier.pressable({ onChange("") }))
    }
}

@Composable
private fun FilterMenu(allLabel: String, options: List<String>, display: (String) -> String, picked: List<String>,
                       onChange: (List<String>) -> Unit, modifier: Modifier) {
    var open by remember { mutableStateOf(false) }
    val label = picked.firstOrNull()?.let { display(it) + if (picked.size > 1) " +${picked.size - 1}" else "" } ?: allLabel
    Box(modifier) {
        Row(Modifier.fillMaxWidth().height(Dim.chip + 4.dp).glass(RoundedCornerShape(Dim.radiusSm), elevation = 3.dp).pressable({ open = true })
            .padding(start = 14.dp, end = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            FitText(label, labelStyle().copy(color = p.text), Modifier.weight(1f), min = 9.sp)
            AnimatedIcon(Glyph.ChevronDown, 14.dp, p.text2, replayKey = open)
        }
        DropdownMenu(open, { open = false }, containerColor = p.surface) {
            // Stays open so several can be ticked; "All …" clears the picks.
            @Composable fun item(text: String, sel: Boolean, go: () -> Unit) = DropdownMenuItem({ Text(text, maxLines = 1) }, go,
                trailingIcon = { if (sel) Text("✓", color = p.accent) })
            item(allLabel, picked.isEmpty()) { onChange(emptyList()); open = false }
            options.forEach { o -> item(display(o), o in picked) { onChange(if (o in picked) picked - o else picked + o) } }
        }
    }
}


@Composable
private fun LedgerItem(r: LedgerRow, onClick: () -> Unit) {
    val title = r.description.ifBlank { r.category ?: "Transaction" }
    val meta = when {
        r.isTransfer -> "Transfer"
        r.isIncome -> r.account
        else -> listOfNotNull(r.paymentMode, if (r.loan) "lent" else null).joinToString(" · ")
    }
    TxnRow(title, if (r.isTransfer) "Self Transfer" else r.category, meta, r.amount, r.isIncome, if (r.isTransfer) r.sbiBal else r.accountBal, onClick)
}

/** Payments spotted in bank SMS that weren't added yet (popup missed, ignored by timeout, or phone was offline). */
@Composable
private fun ReviewCard() {
    val items = ReviewQueue.items
    SoftCard {
        CardTitle("To review") { FitText("${items.size}", labelStyle()) }
        items.take(5).forEachIndexed { i, it ->
            if (i > 0) Box(Modifier.fillMaxWidth().height(1.dp).background(p.border.copy(alpha = 0.6f)))
            val t = it.txn
            Row(Modifier.fillMaxWidth().height(68.dp), verticalAlignment = Alignment.CenterVertically) {
                EmojiBadge(if (t.credit) "💰" else if (t.mode == "Card") "💳" else "📱", 40.dp)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    FitText((if (t.credit) "+" else "") + fmtINR(t.amount) + (t.payee?.let { "  ${if (t.credit) "from" else "to"} $it" } ?: ""),
                        bodyStyle().copy(color = if (t.credit) p.success else p.text), min = 13.sp)
                    FitText(listOfNotNull(t.bank, t.account?.let { a -> "··$a" }, t.mode, ago(it.at)).joinToString("  ·  "), metaStyle())
                }
                GlassIconButton(Glyph.Close, { ReviewQueue.remove(it.key) }, Modifier.padding(end = 8.dp), contentDescription = "Dismiss")
                Box(Modifier.size(48.dp).liquidAccent().pressable({ ReviewQueue.consume(t, it.at); PendingTxn.value = t }), contentAlignment = Alignment.Center) {
                    AnimatedIcon(Glyph.Add, 20.dp, androidx.compose.ui.graphics.Color.White)
                }
            }
        }
        if (items.size > 5) FitText("+${items.size - 5} more", metaStyle(), Modifier.padding(top = 6.dp))
    }
}

private fun ago(at: Long): String {
    val m = (kotlinx.datetime.Clock.System.now().toEpochMilliseconds() - at) / 60_000
    return when { m < 1 -> "just now"; m < 60 -> "${m}m ago"; m < 24 * 60 -> "${m / 60}h ago"; else -> "${m / (24 * 60)}d ago" }
}


/** Total card dues with the next due date; tapping opens the per-card view. */
@Composable
private fun DuesTile(cards: List<com.paisaa.tracker.data.CardDue>, onOpen: () -> Unit) {
    // Headline = everything owed on the cards (bank's "total outstanding"); the line below says what's due next.
    val owed = cards.sumOf { it.outstanding }
    val due = cards.sumOf { it.billedDue }
    val next = cards.filter { it.status != "paid" }.minByOrNull { it.dueDate }
    val late = cards.any { it.status == "overdue" }
    Row(Modifier.fillMaxWidth().glass(RoundedCornerShape(Dim.radiusSm)).pressable(onOpen).padding(horizontal = 16.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text("Credit card dues", fontSize = 12.sp, color = p.text2, fontWeight = FontWeight.SemiBold)
            Text(fmtINR(owed), fontFamily = fonts.mono, fontSize = 19.sp, fontWeight = FontWeight.Bold, color = if (late) p.danger else p.text)
            Text((if (due > 0) "${fmtINR(due)} · " else "") + (next?.let { "${it.label} due ${fmtDate(it.dueDate)}" } ?: "Nothing due"),
                fontSize = 12.sp, color = p.text2)
        }
        AnimatedIcon(Glyph.ChevronRight, 20.dp, p.text2)
    }
}
