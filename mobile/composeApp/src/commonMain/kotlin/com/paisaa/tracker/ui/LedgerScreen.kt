package com.paisaa.tracker.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.SwapHoriz
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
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
import com.paisaa.tracker.data.LedgerPage
import com.paisaa.tracker.data.LedgerRow
import com.paisaa.tracker.data.Settings
import com.paisaa.tracker.data.Summary
import com.paisaa.tracker.data.Vocab
import com.paisaa.tracker.data.catEmoji
import com.paisaa.tracker.data.categoryColor
import com.paisaa.tracker.data.fmtDate
import com.paisaa.tracker.data.fmtINR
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

/** Unified ledger from frontend/src/tabs/Transactions.jsx: income + expenses + transfers with running balances. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LedgerScreen(contentPadding: PaddingValues) {
    var months by remember { mutableStateOf(emptyList<String>()) }
    var month by remember { mutableStateOf<String?>(monthKeyNow()) }
    var category by remember { mutableStateOf<String?>(null) }
    var mode by remember { mutableStateOf<String?>(null) }
    var query by remember { mutableStateOf("") }
    var rows by remember { mutableStateOf(emptyList<LedgerRow>()) }
    var total by remember { mutableIntStateOf(0) }
    var page by remember { mutableIntStateOf(1) }
    var loading by remember { mutableStateOf(true) }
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
        // Latest row carries the live running balance of each bank (not month-scoped).
        balances = runCatching { Api.get<LedgerPage>("/expenses", "with_balance" to 1, "page" to 1, "limit" to 1).rows.firstOrNull() }.getOrNull()
    }
    LaunchedEffect(month, version) {
        summary = month?.let { m -> runCatching { Api.get<Summary>("/analytics/summary/$m") }.getOrNull() }
    }
    LaunchedEffect(month, category, mode, query, version) {
        if (query.isNotEmpty()) delay(300) // debounce typing
        page = 1
        loading = true
        try {
            val r = Api.get<LedgerPage>("/expenses", "month" to month, "category" to category, "mode" to mode,
                "q" to query.ifBlank { null }, "include_income" to 1, "with_balance" to 1, "page" to 1, "limit" to PAGE)
            rows = r.rows; total = r.total; error = null
        } catch (e: Exception) { error = e.message ?: "Couldn't load ledger" }
        loading = false; refreshing = false
    }
    LaunchedEffect(page) {
        if (page == 1) return@LaunchedEffect
        runCatching {
            Api.get<LedgerPage>("/expenses", "month" to month, "category" to category, "mode" to mode,
                "q" to query.ifBlank { null }, "include_income" to 1, "with_balance" to 1, "page" to page, "limit" to PAGE)
        }.onSuccess { rows = rows + it.rows }
    }

    val out = rows.filter { !it.isIncome && !it.isTransfer }.sumOf { it.amount }
    val inn = rows.filter { it.isIncome }.sumOf { it.amount }
    val settings = Settings.current

    Box(Modifier.fillMaxSize()) {
        PullToRefreshBox(refreshing, { refreshing = true; DataVersion.bump() }, Modifier.fillMaxSize()) {
            LazyColumn(
                Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = contentPadding.calculateTopPadding() + 16.dp, bottom = contentPadding.calculateBottomPadding() + 96.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                item {
                    Text("Your ledger,\nall in one place.", style = displayStyle(32))
                    Text("Every rupee in and out, with your running bank balance.", color = p.text2, fontSize = 14.sp, modifier = Modifier.padding(top = 8.dp, bottom = 6.dp))
                }
                if (balances?.accountBal != null || balances?.sbiBal != null) item {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        balances?.accountBal?.let { BankChip(settings.primaryBank, it, Modifier.weight(1f)) }
                        balances?.sbiBal?.let { BankChip(settings.secondaryBank, it, Modifier.weight(1f)) }
                    }
                }
                val breakdown = summary?.categoryBreakdown.orEmpty().filter { it.value > 0 }
                if (breakdown.isNotEmpty()) item {
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(breakdown.take(10), key = { it.category }) { c ->
                            CategoryChip(c.category, c.value, category == c.category) { category = if (category == c.category) null else c.category }
                        }
                    }
                }
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            query, { query = it }, Modifier.fillMaxWidth(), singleLine = true,
                            placeholder = { Text("Search transactions…", color = p.text3) },
                            leadingIcon = { Icon(Icons.Rounded.Search, null, tint = p.text3) }, shape = RoundedCornerShape(14.dp),
                            colors = OutlinedTextFieldDefaults.colors(unfocusedBorderColor = p.border, focusedBorderColor = p.accent,
                                unfocusedContainerColor = p.surface, focusedContainerColor = p.surface),
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            FilterChipMenu(month?.let { fmtMonthKey(it) } ?: "All months", listOf<String?>(null) + months, { it?.let(::fmtMonthKey) ?: "All months" }, { month = it }, Modifier.weight(1f))
                            FilterChipMenu(category ?: "All categories", listOf<String?>(null) + Vocab.current?.expense?.map { it.label }.orEmpty(), { it ?: "All categories" }, { category = it }, Modifier.weight(1f))
                            FilterChipMenu(mode ?: "All modes", listOf<String?>(null) + Vocab.current?.modes.orEmpty(), { it ?: "All modes" }, { mode = it }, Modifier.weight(1f))
                        }
                    }
                }
                item {
                    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                        Totals("In", fmtINR(inn), p.success)
                        Totals("Out", fmtINR(out), p.text)
                        Totals("Net", (if (inn - out >= 0) "+" else "−") + fmtINR(abs(inn - out)), if (inn - out >= 0) p.success else p.danger)
                    }
                }
                when {
                    loading && rows.isEmpty() -> item { LoadingBox() }
                    error != null && rows.isEmpty() -> item { ErrorBox(error!!) { DataVersion.bump() } }
                    rows.isEmpty() -> item { EmptyNote("No transactions match these filters.") }
                    else -> {
                        items(rows, key = { "${it.rowType ?: "expense"}-${it.id}" }) { r -> LedgerItem(r, settings.secondaryBank) {
                            editing = when { r.isIncome -> Editing.Income(r); r.isTransfer -> Editing.Transfer(r); else -> Editing.Expense(r) }
                        } }
                        if (rows.size < total) item {
                            TextButton({ page++ }, Modifier.fillMaxWidth()) { Text("Load more (${total - rows.size} left)", color = p.accentDeep, fontWeight = FontWeight.Bold) }
                        }
                    }
                }
            }
        }

        Box(Modifier.align(Alignment.BottomEnd).padding(end = 20.dp, bottom = contentPadding.calculateBottomPadding() + 16.dp)) {
            ExtendedFloatingActionButton(
                onClick = { addMenu = true }, containerColor = p.accent, contentColor = p.onAccent,
                icon = { Icon(Icons.Rounded.Add, null) }, text = { Text("Add", fontWeight = FontWeight.Bold) },
            )
            DropdownMenu(addMenu, { addMenu = false }, containerColor = p.surface) {
                DropdownMenuItem({ Text("Expense") }, { addMenu = false; editing = Editing.Expense(null) }, leadingIcon = { Text("💸") })
                DropdownMenuItem({ Text("Income") }, { addMenu = false; editing = Editing.Income(null) }, leadingIcon = { Text("💰") })
                DropdownMenuItem({ Text("Self transfer") }, { addMenu = false; editing = Editing.Transfer(null) },
                    leadingIcon = { Icon(Icons.Rounded.SwapHoriz, null, tint = p.text2) })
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
private fun Totals(label: String, value: String, color: Color) {
    Column {
        Text(label, fontSize = 11.5.sp, color = p.text2, fontWeight = FontWeight.Medium)
        Text(value, fontFamily = fonts.mono, fontWeight = FontWeight.Bold, fontSize = 14.sp, color = color)
    }
}

@Composable
private fun BankChip(label: String, value: Double, modifier: Modifier) {
    Column(modifier.clip(RoundedCornerShape(12.dp)).background(p.surface2).border(1.dp, p.border, RoundedCornerShape(12.dp)).padding(12.dp)) {
        Text("${label.uppercase()} BALANCE", fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold, color = p.text2, letterSpacing = 0.5.sp)
        Text(fmtINR(value), fontFamily = fonts.mono, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp, color = if (value < 0) p.danger else p.text)
    }
}

@Composable
private fun CategoryChip(cat: String, amount: Double, active: Boolean, onClick: () -> Unit) {
    val c = Color(categoryColor(cat))
    Row(
        Modifier.clip(RoundedCornerShape(16.dp)).background(if (active) c.copy(alpha = 0.14f) else p.surface)
            .border(if (active) 1.5.dp else 1.dp, if (active) c else p.border, RoundedCornerShape(16.dp))
            .clickable(onClick = onClick).padding(horizontal = 12.dp, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(30.dp).clip(RoundedCornerShape(9.dp)).background(c.copy(alpha = 0.10f)), contentAlignment = Alignment.Center) { Text(catEmoji(cat), fontSize = 15.sp) }
        Spacer(Modifier.width(8.dp))
        Column {
            Text(cat, fontSize = 11.sp, color = p.text2, fontWeight = FontWeight.Medium)
            Text(fmtINR(amount), fontFamily = fonts.mono, fontWeight = FontWeight.Bold, fontSize = 13.sp, color = p.text)
        }
    }
}

@Composable
private fun <T> FilterChipMenu(label: String, options: List<T>, display: (T) -> String, onPick: (T) -> Unit, modifier: Modifier) {
    var open by remember { mutableStateOf(false) }
    Box(modifier) {
        Text(
            label, maxLines = 1, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, color = p.text,
            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(999.dp)).background(p.surface)
                .border(1.dp, p.border, RoundedCornerShape(999.dp)).clickable { open = true }.padding(horizontal = 12.dp, vertical = 9.dp),
        )
        DropdownMenu(open, { open = false }, containerColor = p.surface) {
            options.forEach { o -> DropdownMenuItem({ Text(display(o)) }, { onPick(o); open = false }) }
        }
    }
}

@Composable
private fun LedgerItem(r: LedgerRow, secondaryBank: String, onClick: () -> Unit) {
    val title = r.description.ifBlank { r.category ?: "Transaction" }
    when {
        r.isTransfer -> SoftCard(padding = 12.dp, onClick = onClick) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(40.dp).clip(RoundedCornerShape(999.dp)).background(p.tintBlue), contentAlignment = Alignment.Center) {
                    Icon(Icons.Rounded.SwapHoriz, null, tint = p.accentDeep)
                }
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(title, fontWeight = FontWeight.Bold, fontSize = 14.5.sp, color = p.text, maxLines = 1)
                    Text("${fmtDate(r.date)} · self transfer", fontSize = 11.5.sp, color = p.text2)
                }
                Column(horizontalAlignment = Alignment.End) {
                    Text(fmtINR(r.amount), fontFamily = fonts.mono, fontWeight = FontWeight.Bold, fontSize = 14.sp, color = p.text2)
                    r.sbiBal?.let { Text("$secondaryBank: ${fmtINR(it)}", fontSize = 11.sp, color = p.text2) }
                }
            }
        }
        else -> Column {
            Text(fmtDate(r.date), fontSize = 11.sp, color = p.text3, modifier = Modifier.padding(start = 4.dp, bottom = 3.dp))
            TxnRow(title, r.category, if (r.isIncome) r.account else listOfNotNull(r.paymentMode, if (r.loan) "lent" else null).joinToString(" · "),
                r.amount, r.isIncome, r.accountBal, onClick)
        }
    }
}
