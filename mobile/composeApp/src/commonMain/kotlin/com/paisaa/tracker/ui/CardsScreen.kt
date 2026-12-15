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
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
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
import com.paisaa.tracker.data.Api
import com.paisaa.tracker.data.CardDue
import com.paisaa.tracker.data.DataVersion
import com.paisaa.tracker.data.Dues
import com.paisaa.tracker.data.fmtDate
import com.paisaa.tracker.data.fmtINR

/** The Ledger's Cards view: one panel per card with what's due and by when, the last statement, this cycle so far and its transactions. */
@Composable
fun CardsScreen(contentPadding: PaddingValues, header: @Composable () -> Unit) {
    var dues by remember { mutableStateOf<Dues?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(DataVersion.value) {
        try { dues = Api.get<Dues>("/dues"); error = null } catch (e: Exception) { error = e.message ?: "Couldn't load cards" }
    }
    LazyColumn(
        Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = Dim.gutter, end = Dim.gutter, top = contentPadding.calculateTopPadding() + 8.dp, bottom = contentPadding.calculateBottomPadding() + 24.dp),
        verticalArrangement = Arrangement.spacedBy(Dim.gap),
    ) {
        item { header() }
        val d = dues
        when {
            d == null && error != null -> item { ErrorBox(error!!) { DataVersion.bump() } }
            d == null -> item { SkeletonScreen(rows = 2) }
            d.cards.isEmpty() -> item {
                SoftCard {
                    CardTitle("No cards set up yet")
                    Text("Add your cards in Settings: pick which payment modes belong to each, plus its statement and due day. Then this page does the math.",
                        fontSize = 13.sp, color = p.text2, lineHeight = 19.sp)
                }
            }
            else -> {
                item {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        StatTile("Due across cards", fmtINR(d.cards.sumOf { it.billedDue }), Tint.Peach, Modifier.weight(1f))
                        StatTile("Unbilled so far", fmtINR(d.cards.sumOf { it.unbilled }), Tint.Lavender, Modifier.weight(1f))
                    }
                }
                d.cards.forEach { c -> item(key = c.key) { CardPanel(c) } }
                if (d.unassigned.count > 0) item {
                    Text("${d.unassigned.count} card payment${if (d.unassigned.count == 1) " isn't" else "s aren't"} linked to any card (${fmtINR(d.unassigned.total)}). Open them in the Ledger and pick the card, so the numbers stay honest.",
                        fontSize = 12.sp, color = p.text2, lineHeight = 17.sp)
                }
            }
        }
    }
}

@Composable
private fun CardPanel(c: CardDue) {
    val (fg, line) = when {
        c.status == "paid" -> p.success to "All paid. Look at you."
        c.daysToDue < 0 -> p.danger to "Overdue by ${-c.daysToDue}d. The bank has noticed."
        c.daysToDue == 0 -> p.warning to "Due today. Like, today today."
        c.daysToDue <= 5 -> p.warning to "Due ${fmtDate(c.dueDate)}, in ${c.daysToDue}d"
        else -> p.text2 to "Due ${fmtDate(c.dueDate)}, in ${c.daysToDue} days"
    }
    SoftCard {
        Row(verticalAlignment = Alignment.CenterVertically) {
            EmojiBadge("💳", 40.dp)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(c.label, fontFamily = fonts.display, fontSize = 19.sp, fontWeight = FontWeight.Bold, color = p.text)
                Text("Cycle ends ${ordinal(c.statementDay)} · due ${ordinal(c.dueDay)}", fontSize = 12.sp, color = p.text2)
            }
        }
        Spacer(Modifier.height(12.dp))
        Text(fmtINR(c.billedDue), fontFamily = fonts.mono, fontSize = 28.sp, fontWeight = FontWeight.Bold, color = if (c.status == "paid") p.text3 else p.text)
        Text(line, fontSize = 12.sp, fontWeight = FontWeight.Bold, color = fg,
            modifier = Modifier.padding(top = 4.dp).clip(RoundedCornerShape(50)).background(fg.copy(alpha = 0.12f)).padding(horizontal = 10.dp, vertical = 3.dp))
        Spacer(Modifier.height(14.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Fact("Last statement", fmtINR(c.statementAmount), fmtDate(c.lastStatement), Modifier.weight(1f))
            Fact("Unbilled", fmtINR(c.unbilled), "next ${fmtDate(c.nextStatement)}", Modifier.weight(1f))
        }
        Spacer(Modifier.height(8.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Fact("Paid since", fmtINR(c.paidSince), "towards it", Modifier.weight(1f))
            Fact("Total owed", fmtINR(c.outstanding), "statement + unbilled", Modifier.weight(1f))
        }
        val groups = listOf(
            "This cycle, not billed yet" to c.transactions.filter { it.period == "unbilled" },
            "On the ${fmtDate(c.lastStatement)} statement" to c.transactions.filter { it.period == "statement" },
            "Payments since the statement" to c.transactions.filter { it.period == "payment" },
        ).filter { it.second.isNotEmpty() }
        if (groups.isEmpty()) Text("No spends this cycle. The card is resting.", fontSize = 13.sp, color = p.text3, modifier = Modifier.padding(top = 14.dp))
        groups.forEach { (title, rows) ->
            Text(title.uppercase(), fontSize = 11.sp, fontWeight = FontWeight.Bold, color = p.text2, letterSpacing = 0.8.sp, modifier = Modifier.padding(top = 16.dp, bottom = 2.dp))
            rows.forEachIndexed { i, x ->
                if (i > 0) Box(Modifier.fillMaxWidth().height(1.dp).background(p.border.copy(alpha = 0.6f)))
                Row(Modifier.fillMaxWidth().padding(vertical = 9.dp), verticalAlignment = Alignment.CenterVertically) {
                    if (x.kind == "charge") CategoryIcon(x.category, 32.dp) else EmojiBadge(if (x.kind == "payment") "💸" else "↩", 32.dp)
                    Spacer(Modifier.width(10.dp))
                    Column(Modifier.weight(1f)) {
                        Text(x.description.ifBlank { if (x.kind == "payment") "Bill payment" else "Refund" }, fontSize = 14.sp, fontWeight = FontWeight.SemiBold,
                            color = p.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(fmtDate(x.date) + (if (x.kind == "refund") " · refund" else x.mode?.let { " · $it" } ?: ""), fontSize = 11.5.sp, color = p.text2)
                    }
                    Text((if (x.kind == "charge") "" else "−") + fmtINR(x.amount), fontFamily = fonts.mono, fontSize = 14.sp, fontWeight = FontWeight.Bold,
                        color = if (x.kind == "charge") p.text else p.success)
                }
            }
        }
    }
}

@Composable
private fun Fact(label: String, value: String, sub: String, modifier: Modifier) {
    Column(modifier.clip(RoundedCornerShape(14.dp)).background(p.surface2).padding(horizontal = 12.dp, vertical = 10.dp)) {
        Text(label, fontSize = 11.5.sp, color = p.text2, fontWeight = FontWeight.SemiBold)
        Text(value, fontFamily = fonts.mono, fontSize = 16.sp, fontWeight = FontWeight.Bold, color = p.text, modifier = Modifier.padding(top = 3.dp))
        Text(sub, fontSize = 11.sp, color = p.text3, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

private fun ordinal(n: Int): String = n.toString() + when {
    n % 100 in 11..13 -> "th"; n % 10 == 1 -> "st"; n % 10 == 2 -> "nd"; n % 10 == 3 -> "rd"; else -> "th"
}
