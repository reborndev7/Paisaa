package com.paisaa.tracker.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.MutableTransitionState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.paisaa.tracker.data.DetectedTxn
import com.paisaa.tracker.data.Vocab
import com.paisaa.tracker.data.fmtINR
import com.paisaa.tracker.data.guessCategory

/** Platform hooks for payment detection (Android: bank SMS receiver + overlay popup). */
expect object PaymentDetect {
    val supported: Boolean
    /** True when the toggle is on AND the needed permissions are granted. */
    fun active(): Boolean
    /** Turns detection on, asking for SMS + "display over other apps" as needed; off just stops prompting. */
    fun setEnabled(on: Boolean)
    fun enabled(): Boolean
}

/** Bumped by the platform when the app returns to the foreground (e.g. back from a permission screen). */
object ResumeTick { var value by androidx.compose.runtime.mutableIntStateOf(0) }

private val EaseOut = CubicBezierEasing(0.16f, 1f, 0.3f, 1f)

/** The card shown over other apps when a payment is spotted: what, where, and a one-tap way into the ledger. */
@Composable
fun PaymentPopupCard(txn: DetectedTxn, onAdd: () -> Unit, onIgnore: () -> Unit) {
    val shown = remember { MutableTransitionState(false).apply { targetState = true } }
    val cats = if (txn.credit) Vocab.current?.income else Vocab.current?.expense
    val category = guessCategory(txn.payee, cats?.map { it.label }.orEmpty())
    val emoji = when {
        category != null -> categoryEmoji(category)
        txn.credit -> "💰"
        txn.mode == "Card" -> "💳"
        else -> "📱"
    }
    AnimatedVisibility(shown, enter = slideInVertically(tween(320, easing = EaseOut)) { -it } + fadeIn(tween(200))) {
        Column(
            Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp).glass(RoundedCornerShape(Dim.radius), elevation = 18.dp).padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                EmojiBadge(emoji, 48.dp)
                Spacer(Modifier.width(14.dp))
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    val verb = if (txn.credit) "from" else "to"
                    FitText("${fmtINR(txn.amount)} ${txn.payee?.let { "$verb $it" } ?: if (txn.credit) "received" else "paid"}",
                        displayStyle(18).copy(color = if (txn.credit) p.success else p.text), min = 14.sp())
                    FitText(listOfNotNull(txn.bank, txn.account?.let { "··$it" }, txn.mode, category).joinToString("  ·  "), metaStyle())
                }
                Mascot(36.dp)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                GlassButton("Ignore", onIgnore, Modifier.weight(1f), tone = Tone.Plain)
                GlassButton("Add to ledger", onAdd, Modifier.weight(1.6f), icon = Glyph.Add)
            }
        }
    }
}

private fun Int.sp() = androidx.compose.ui.unit.TextUnit(this.toFloat(), androidx.compose.ui.unit.TextUnitType.Sp)
