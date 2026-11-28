package com.paisaa.tracker.data

import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue

import kotlinx.datetime.Clock
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import kotlinx.datetime.todayIn
import kotlin.math.abs
import kotlin.math.roundToLong

// Ports of frontend/src/utils/formatters.js — same output strings as the website.

private fun groupIndian(n: Long): String {
    val s = n.toString()
    if (s.length <= 3) return s
    val head = s.dropLast(3)
    val pairs = head.reversed().chunked(2).joinToString(",").reversed()
    return "$pairs,${s.takeLast(3)}"
}

/**
 * Privacy mode (the eye next to Net worth): every amount renders as "₹ ••••"; percentages and chart shapes stay.
 * Read during composition/drawing, so flipping it redraws every screen. Remembered on this phone.
 */
object Privacy {
    var hidden by androidx.compose.runtime.mutableStateOf(com.paisaa.tracker.Platform.getPref("hide_amounts") == "1")
        private set
    fun toggle() { hidden = !hidden; com.paisaa.tracker.Platform.setPref("hide_amounts", if (hidden) "1" else null) }
}

const val MASKED = "₹ ••••"

/** ₹1,23,456 (whole rupees, Indian grouping). */
fun fmtINR(n: Double): String {
    if (Privacy.hidden) return MASKED
    val r = n.roundToLong()
    return (if (r < 0) "−" else "") + "₹" + groupIndian(abs(r))
}

private fun oneDecimal(x: Double): String {
    val r = (abs(x) * 10).roundToLong()
    return (if (x < 0 && r != 0L) "-" else "") + "${r / 10}.${r % 10}"
}

/** ₹1.2L / ₹4.5K / ₹999 — same thresholds as fmtINRCompact on the web. */
fun fmtINRCompact(n: Double): String {
    if (Privacy.hidden) return MASKED
    val sign = if (n < 0 && abs(n) >= 0.5) "−" else ""
    val a = abs(n)
    return sign + when {
        a >= 100_000 -> "₹${oneDecimal(a / 100_000)}L"
        a >= 1_000 -> "₹${oneDecimal(a / 1_000)}K"
        else -> "₹${a.roundToLong()}"
    }
}

private val MONTHS = listOf("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")

/** "2026-07" -> "Jul 2026" */
fun fmtMonthKey(mk: String): String {
    val (y, m) = mk.split("-").let { (it.getOrNull(0) ?: "") to (it.getOrNull(1)?.toIntOrNull() ?: 0) }
    return if (m in 1..12) "${MONTHS[m - 1]} $y" else mk
}

/** "2026-07-14" -> "14 Jul 2026" */
fun fmtDate(iso: String): String {
    val p = iso.take(10).split("-")
    val m = p.getOrNull(1)?.toIntOrNull() ?: return iso
    return "${p.getOrNull(2)} ${MONTHS.getOrElse(m - 1) { "" }} ${p[0]}"
}

fun monthKeyNow(): String {
    val d = Clock.System.todayIn(TimeZone.currentSystemDefault())
    return "${d.year}-${d.monthNumber.toString().padStart(2, '0')}"
}

fun timeGreeting(): String {
    val h = Clock.System.now().toLocalDateTime(TimeZone.currentSystemDefault()).hour
    return when { h < 12 -> "good morning"; h < 17 -> "good afternoon"; else -> "good evening" }
}

// Same hash palette as frontend/src/utils/categoryColors.js so categories keep their colours.
private val PALETTE = longArrayOf(
    0xFF6FB89A, 0xFFF2A968, 0xFFB291E6, 0xFF6FA8E0, 0xFFF0C04E,
    0xFF4FA383, 0xFFEE7A56, 0xFFEC85A6, 0xFFA6C24E, 0xFF4FB8AE,
    0xFFC77CDC, 0xFFE8A24E, 0xFF5E97DC, 0xFFF09359, 0xFF7FC266,
    0xFFDE73B0, 0xFF4F9C86, 0xFFF2B44E, 0xFF6E9AD8, 0xFFE8825E,
)

fun categoryColor(cat: String?): Long {
    if (cat.isNullOrEmpty()) return 0xFF6B7280
    var h = 0L
    for (c in cat) h = (h * 31 + c.code) and 0xFFFFFFFFL // JS: (h*31 + code) >>> 0
    return PALETTE[(h % PALETTE.size).toInt()]
}
