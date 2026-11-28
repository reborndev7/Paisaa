package com.paisaa.tracker.ui

import com.paisaa.tracker.data.Privacy
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.ExperimentalMaterial3Api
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
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import com.paisaa.tracker.data.Api
import com.paisaa.tracker.data.DataVersion
import com.paisaa.tracker.data.ExpensePage
import com.paisaa.tracker.data.Income
import com.paisaa.tracker.data.Summary
import com.paisaa.tracker.data.TrendPoint
import com.paisaa.tracker.data.User
import com.paisaa.tracker.data.fmtINRCompact
import androidx.compose.material3.Text
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.text.font.FontWeight
import com.paisaa.tracker.data.fmtINR
import com.paisaa.tracker.data.fmtDate
import com.paisaa.tracker.data.fmtMonthKey
import kotlin.math.roundToInt
import androidx.compose.foundation.layout.Box
import com.paisaa.tracker.data.loadNetWorth
import com.paisaa.tracker.data.monthKeyNow
import com.paisaa.tracker.data.timeGreeting
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay

private data class Activity(val key: String, val date: String, val title: String, val category: String?, val mode: String?,
                            val amount: Double, val credit: Boolean, val balance: Double?)

private data class HomeData(val summary: Summary, val trend: List<TrendPoint>, val recent: List<Activity>)

/** Same data as frontend/src/tabs/Dashboard.jsx. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(user: User, contentPadding: PaddingValues, openLedger: () -> Unit, openPage: (MorePage) -> Unit) {
    var months by remember { mutableStateOf(listOf(monthKeyNow())) }
    var month by remember { mutableStateOf(monthKeyNow()) }
    var data by remember { mutableStateOf<HomeData?>(null) }
    var netWorth by remember { mutableStateOf<Double?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var refreshing by remember { mutableStateOf(false) }
    var reloadKey by remember { mutableIntStateOf(0) }

    LaunchedEffect(Unit) {
        runCatching { Api.get<List<String>>("/analytics/available-months") }.getOrNull()?.takeIf { it.isNotEmpty() }?.let {
            months = it
            if (month !in it) month = it.first()
        }
    }
    LaunchedEffect(reloadKey, DataVersion.value) { netWorth = runCatching { loadNetWorth() }.getOrNull() ?: netWorth }
    LaunchedEffect(month, reloadKey, DataVersion.value) {
        while (true) { // refresh in place while visible
            try {
                data = coroutineScope {
                    val s = async { Api.get<Summary>("/analytics/summary/$month") }
                    val t = async { Api.get<List<TrendPoint>>("/analytics/monthly-trend", "months" to 12) }
                    val ex = async { runCatching { Api.get<ExpensePage>("/expenses", "month" to month, "page" to 1, "limit" to 20, "with_balance" to 1) }.getOrDefault(ExpensePage()) }
                    val inc = async { runCatching { Api.get<List<Income>>("/income", "month" to month) }.getOrDefault(emptyList()) }
                    val recent = (ex.await().rows.map { Activity("e${it.id}", it.date, it.description, it.category, it.paymentMode, it.amount, false, it.accountBal) } +
                        inc.await().map { Activity("i${it.id}", it.date, it.description, it.category, it.account, it.amount, true, null) })
                        .sortedByDescending { it.date }.take(8)
                    HomeData(s.await(), t.await(), recent)
                }
                error = null
            } catch (e: Exception) {
                if (data == null) error = e.message ?: "Something didn't load. Pull down to try again."
            }
            refreshing = false
            delay(com.paisaa.tracker.data.ApiCache.TTL_MS)   // refresh in place on the cache interval
        }
    }

    PullToRefreshBox(isRefreshing = refreshing, onRefresh = { refreshing = true; com.paisaa.tracker.data.ApiCache.invalidate(); reloadKey++ }, modifier = Modifier.fillMaxSize()) {
        LazyColumn(
            Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = Dim.gutter, end = Dim.gutter, top = contentPadding.calculateTopPadding() + 8.dp, bottom = contentPadding.calculateBottomPadding()),
            verticalArrangement = Arrangement.spacedBy(Dim.gap),
        ) {
            item { Greeting(user, openPage) }
            item {
                Column(Modifier.fillMaxWidth().padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        FitText("Net worth", labelStyle())
                        Spacer(Modifier.width(4.dp))
                        // Privacy: hides every amount in the app (percentages and chart shapes stay).
                        Box(Modifier.size(36.dp).clip(CircleShape).pressable({ Privacy.toggle() }), contentAlignment = Alignment.Center) {
                            AnimatedIcon(if (Privacy.hidden) Glyph.EyeOff else Glyph.Eye, 20.dp, p.text2, replayKey = Privacy.hidden)
                        }
                    }
                    if (netWorth == null) Bone(200.dp, 52.dp)
                    else HeroAmount(netWorth!!, 46, if (netWorth!! < 0) p.danger else p.text, modifier = Modifier.fillMaxWidth(0.85f))
                }
            }
            val d = data
            when {
                d == null && error != null -> item { ErrorBox(error!!) { reloadKey++ } }
                d == null -> item { SkeletonScreen(rows = 4) }
                else -> {
                    item {
                        val inc = d.summary.totalIncome; val exp = d.summary.totalExpense
                        Column(Modifier.fillMaxWidth().glass()) {
                            MonthNav(months, month, { month = it }, Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp))
                            Box(Modifier.fillMaxWidth().height(1.dp).background(p.border.copy(alpha = 0.6f)))
                            Row(Modifier.fillMaxWidth().height(92.dp).padding(horizontal = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                                Figure("Income", fmtINRCompact(inc), p.text, Modifier.weight(1f))
                                Box(Modifier.width(1.dp).height(40.dp).background(p.border.copy(alpha = 0.6f)))
                                Figure("Spent", fmtINRCompact(exp), p.text, Modifier.weight(1f))
                                Box(Modifier.width(1.dp).height(40.dp).background(p.border.copy(alpha = 0.6f)))
                                Figure("Saved", fmtINRCompact(inc - exp), if (inc - exp < 0) p.danger else p.success, Modifier.weight(1f))
                            }
                        }
                    }
                    item { UpcomingDues(reloadKey) }
                    item {
                        val trend = d.trend.takeLast(12)
                        val spend = trend.map { it.expenses }
                        val thisMonth = d.summary.totalExpense
                        val prev = trend.dropLast(1).lastOrNull()?.expenses
                        SoftCard(onClick = openLedger) {
                            Row(verticalAlignment = Alignment.Top) {
                                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                    FitText("The damage, over time", labelStyle())
                                    HeroAmount(thisMonth, 40)
                                    if (prev != null && prev > 0) {
                                        val ch = (thisMonth - prev) / prev * 100
                                        Delta("${kotlin.math.abs(ch).roundToInt()}% ${if (ch <= 0) "less" else "more"} than last month", good = ch <= 0, up = ch > 0)
                                    }
                                }
                                AnimatedIcon(Glyph.ChevronRight, 20.dp, p.text3)
                            }
                            Spacer(Modifier.height(22.dp))
                            if (spend.size >= 2) LineChart(spend, trend.map { fmtMonthKey(it.key).take(3) }) else EmptyNote("Need a few more months before this gets interesting")
                        }
                    }
                    item { SoftCard { CardTitle("Money in vs money out"); FlowBars(d.trend.map { it.key }, d.trend.map { it.income }, d.trend.map { it.expenses }) } }
                    item { SoftCard { CardTitle("Where it all went"); CategoryDonut(d.summary.categoryBreakdown.map { it.category to it.value }) } }
                    item { SectionHeader("Latest crimes", "See all", openLedger) }
                    if (d.recent.isEmpty()) item { EmptyNote("No transactions yet. Enjoy it while it lasts.") }
                    if (d.recent.isNotEmpty()) item {
                        Group(d.recent) { TxnRow(it.title, it.category, it.mode, it.amount, it.credit, it.balance, onClick = openLedger) }
                    }
                }
            }
        }
    }
}

@Composable
private fun Greeting(user: User, openPage: (MorePage) -> Unit) {
    val first = user.name?.trim()?.split(" ")?.firstOrNull()?.ifBlank { null } ?: "there"
    Row(Modifier.fillMaxWidth().height(84.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            FitText(timeGreeting().replaceFirstChar { it.uppercase() }, labelStyle().copy(fontSize = 18.sp))
            FitText(first, displayStyle(38))
        }
        // The profile picture opens the menu for Trends, People, Recurring and Settings.
        var menu by remember { mutableStateOf(false) }
        Box {
            AsyncImage(model = user.pictureUrl, contentDescription = "Menu",
                modifier = Modifier.size(56.dp).clip(CircleShape).glass(CircleShape, elevation = 0.dp).pressable({ menu = true }))
            // Small hamburger badge: says "this opens a menu".
            Box(Modifier.align(Alignment.TopEnd).offset(x = 4.dp, y = (-2).dp).size(22.dp).clip(CircleShape).background(p.surface)
                .border(1.dp, p.border, CircleShape), contentAlignment = Alignment.Center) {
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    repeat(3) { Box(Modifier.size(width = 10.dp, height = 1.6.dp).clip(RoundedCornerShape(1.dp)).background(p.text)) }
                }
            }
            ProfileMenu(menu, { menu = false }, openPage)
        }
    }
}


@Composable
private fun Figure(label: String, value: String, color: androidx.compose.ui.graphics.Color, modifier: Modifier) {
    Column(modifier.padding(horizontal = 14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        FitText(label, metaStyle())
        FitText(value, displayStyle(22, androidx.compose.ui.text.font.FontWeight.Bold).copy(color = color, fontFeatureSettings = "tnum"))
    }
}


/** Card bills and recurring bills, soonest first: what to pay and by when. Hidden when nothing has a due date. */
@Composable
private fun UpcomingDues(reloadKey: Int) {
    var dues by remember { mutableStateOf<com.paisaa.tracker.data.Dues?>(null) }
    LaunchedEffect(reloadKey, DataVersion.value) { dues = runCatching { Api.get<com.paisaa.tracker.data.Dues>("/dues") }.getOrNull() ?: dues }
    val d = dues ?: return
    data class Row3(val key: String, val emoji: String?, val category: String?, val title: String, val sub: String, val amount: Double, val due: String, val days: Int, val status: String)
    val rows = (d.cards.map { c ->
        Row3("c" + c.key, "💳", null, c.label, "Statement ${fmtDate(c.lastStatement)}" + if (c.unbilled > 0) " · ${fmtINR(c.unbilled)} unbilled" else "",
            c.billedDue, c.dueDate, c.daysToDue, c.status)
    } + d.bills.map { b ->
        Row3("b" + b.id, null, b.category, b.name, listOfNotNull(b.category, b.paymentMode).joinToString(" · "), b.amount, b.dueDate, b.daysToDue, b.status)
    }).sortedWith(compareBy({ it.status == "paid" }, { it.due }))
    if (rows.isEmpty()) return

    SoftCard {
        CardTitle("Coming for your wallet")
        rows.forEachIndexed { i, r ->
            if (i > 0) Box(Modifier.fillMaxWidth().height(1.dp).background(p.border.copy(alpha = 0.6f)))
            Row(Modifier.fillMaxWidth().padding(vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                if (r.emoji != null) EmojiBadge(r.emoji, 36.dp) else CategoryIcon(r.category, 36.dp)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(r.title, fontSize = 14.5.sp, fontWeight = FontWeight.Bold, color = p.text, maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
                    Text(r.sub, fontSize = 12.sp, color = p.text2, maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
                }
                Spacer(Modifier.width(8.dp))
                Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(fmtINR(r.amount), fontFamily = fonts.mono, fontSize = 14.sp, fontWeight = FontWeight.Bold, color = if (r.status == "paid") p.text3 else p.text)
                    val (fg, label) = when {
                        r.status == "paid" -> p.success to "Paid"
                        r.days < 0 -> p.danger to "Overdue ${-r.days}d"
                        r.days == 0 -> p.warning to "Due today"
                        r.days <= 5 -> p.warning to "Due in ${r.days}d"
                        else -> p.text2 to "Due ${fmtDate(r.due)}"
                    }
                    Text(label, fontSize = 11.sp, fontWeight = FontWeight.Bold, color = fg,
                        modifier = Modifier.clip(RoundedCornerShape(50)).background(fg.copy(alpha = 0.12f)).padding(horizontal = 8.dp, vertical = 2.dp))
                }
            }
        }
        if (d.unassigned.count > 0) Text("${d.unassigned.count} card payment${if (d.unassigned.count == 1) " isn't" else "s aren't"} linked to a card (${fmtINR(d.unassigned.total)}). Edit them in the Ledger and pick the card.",
            fontSize = 12.sp, color = p.text2, lineHeight = 17.sp, modifier = Modifier.padding(top = 8.dp))
    }
}
