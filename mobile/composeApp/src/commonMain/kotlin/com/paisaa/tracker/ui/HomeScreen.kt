package com.paisaa.tracker.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.material3.Text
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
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
import com.paisaa.tracker.data.loadNetWorth
import com.paisaa.tracker.data.monthKeyNow
import com.paisaa.tracker.data.timeGreeting
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay

/** One row in "Recent activity": both sides of the ledger merged, newest first. */
private data class Activity(val key: String, val date: String, val title: String, val category: String?, val mode: String?,
                            val amount: Double, val credit: Boolean, val balance: Double?)

private data class HomeData(val summary: Summary, val trend: List<TrendPoint>, val recent: List<Activity>)

/** Same data as frontend/src/tabs/Dashboard.jsx. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(user: User, contentPadding: PaddingValues, openLedger: () -> Unit) {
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
    LaunchedEffect(reloadKey, DataVersion.value) { netWorth = runCatching { loadNetWorth() }.getOrNull() }
    LaunchedEffect(month, reloadKey, DataVersion.value) {
        while (true) { // the web refreshes every 60 s while visible; same here while this screen is shown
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
                if (data == null) error = e.message ?: "Couldn't load"
            }
            refreshing = false
            delay(60_000)
        }
    }

    PullToRefreshBox(isRefreshing = refreshing, onRefresh = { refreshing = true; reloadKey++ }, modifier = Modifier.fillMaxSize()) {
        LazyColumn(
            Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = contentPadding.calculateTopPadding() + 16.dp, bottom = contentPadding.calculateBottomPadding() + 24.dp),
            verticalArrangement = Arrangement.spacedBy(20.dp),
        ) {
            item { Greeting(user) }
            item {
                Column {
                    Text("Total Net Worth", fontSize = 13.5.sp, color = p.text2, fontWeight = FontWeight.Medium)
                    Text(netWorth?.let { fmtINRCompact(it) } ?: "—",
                        style = displayStyle(44).copy(color = if ((netWorth ?: 0.0) < 0) p.danger else p.text),
                        modifier = Modifier.padding(top = 4.dp))
                    Spacer(Modifier.height(14.dp))
                    MonthNav(months, month, { month = it }, Modifier.fillMaxWidth())
                }
            }
            val d = data
            when {
                d == null && error != null -> item { ErrorBox(error!!) { reloadKey++ } }
                d == null -> item { LoadingBox() }
                else -> {
                    item {
                        val spend = d.trend.takeLast(12).map { it.expenses }
                        SoftCard {
                            Row(verticalAlignment = Alignment.Bottom) {
                                Text("Spending trend", fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, color = p.text, modifier = Modifier.weight(1f))
                                if (spend.isNotEmpty()) Text("${fmtINRCompact(spend.average())} avg/mo", fontFamily = fonts.mono, fontSize = 12.sp, color = p.accentDeep, fontWeight = FontWeight.Bold)
                            }
                            Spacer(Modifier.height(10.dp))
                            if (spend.size >= 2) Sparkline(spend) else EmptyNote("Not enough months yet")
                        }
                    }
                    item {
                        val inc = d.summary.totalIncome; val exp = d.summary.totalExpense
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                StatTile("Income this Month", fmtINRCompact(inc), Tint.Sage, Modifier.weight(1f))
                                StatTile("Expenses this Month", fmtINRCompact(exp), Tint.Peach, Modifier.weight(1f))
                            }
                            StatTile("Savings Balance", fmtINRCompact(inc - exp), Tint.Lavender, Modifier.fillMaxWidth(),
                                valueColor = if (inc - exp < 0) p.danger else p.text)
                        }
                    }
                    item {
                        SoftCard {
                            CardTitle("Flow Analysis")
                            FlowBars(d.trend.map { it.key }, d.trend.map { it.income }, d.trend.map { it.expenses })
                        }
                    }
                    item {
                        SoftCard {
                            CardTitle("Category Mix")
                            CategoryDonut(d.summary.categoryBreakdown.map { it.category to it.value })
                        }
                    }
                    item { SectionHeader("Recent activity", "View ledger", openLedger) }
                    if (d.recent.isEmpty()) item { EmptyNote("No transactions this month yet.") }
                    items(d.recent, key = { it.key }) {
                        TxnRow(it.title, it.category, it.mode, it.amount, it.credit, it.balance, onClick = openLedger)
                    }
                }
            }
        }
    }
}

@Composable
private fun Greeting(user: User) {
    val first = user.name?.trim()?.split(" ")?.firstOrNull()?.ifBlank { null } ?: "there"
    Row(verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text("${timeGreeting()},", fontSize = 15.sp, color = p.text2, fontWeight = FontWeight.Medium)
            Text("$first 👋", style = displayStyle(38), maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 2.dp))
        }
        AsyncImage(
            model = user.pictureUrl, contentDescription = user.name,
            modifier = Modifier.size(56.dp).clip(CircleShape).background(p.surface2).border(1.dp, p.border, CircleShape),
        )
    }
}
