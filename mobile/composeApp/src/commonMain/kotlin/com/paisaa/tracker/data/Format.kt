package com.paisaa.tracker.data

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

/** ₹1,23,456 (whole rupees, Indian grouping). */
fun fmtINR(n: Double): String {
    val r = n.roundToLong()
    return (if (r < 0) "-" else "") + "₹" + groupIndian(abs(r))
}

private fun oneDecimal(x: Double): String {
    val r = (abs(x) * 10).roundToLong()
    return (if (x < 0 && r != 0L) "-" else "") + "${r / 10}.${r % 10}"
}

/** ₹1.2L / ₹4.5K / ₹999 — same thresholds as fmtINRCompact on the web. */
fun fmtINRCompact(n: Double): String = when {
    abs(n) >= 100_000 -> "₹${oneDecimal(n / 100_000)}L"
    abs(n) >= 1_000 -> "₹${oneDecimal(n / 1_000)}K"
    else -> "₹${n.roundToLong()}"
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

private val CATEGORY_EMOJI = mapOf(
    "Food" to "🍔", "Lunch" to "🍱", "Eve Snacks" to "☕", "Grocery" to "🛒", "Groceries" to "🛒",
    "Shopping" to "🛍️", "Bills" to "⚡", "Rent" to "🏠", "Travel" to "✈️", "Trip" to "🧳",
    "Transport" to "🚕", "Petrol" to "⛽", "Investments" to "📈", "Credit Card Bill" to "💳",
    "For Me" to "🎁", "For Others" to "🤝", "Family" to "👨‍👩‍👧", "Date" to "❤️", "Leisure" to "🎬",
    "Misc" to "💸", "ATM Withdrawl" to "🏧", "House Building" to "🧱", "Salary" to "💰",
    "Paycheck" to "💰", "Refund" to "↩️", "Cashback" to "💸", "Dividend" to "📈", "From Friends" to "🤝",
)

/** User's own emoji (from /analytics/vocabulary) first, then the built-in map — like catEmoji on the web. */
fun catEmoji(cat: String?): String =
    Vocab.current?.let { v -> (v.expense + v.income).firstOrNull { it.label == cat }?.emoji } ?: CATEGORY_EMOJI[cat] ?: "💸"
