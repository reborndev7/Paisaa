package com.paisaa.tracker.data

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.serialization.Serializable

/** A payment spotted in a bank SMS, waiting for the user to confirm it into the ledger. */
@Serializable
data class DetectedTxn(
    val amount: Double,
    val credit: Boolean,
    val payee: String? = null,
    val account: String? = null,   // last digits, e.g. "1234"
    val bank: String? = null,
    val ref: String? = null,       // UPI ref / RRN, used to avoid double prompts
    val mode: String = "UPI",      // "UPI" | "Card" | "Netbanking"
    val creditCard: Boolean = false,
)

/** Set when the user taps "Add" on the payment popup; the Ledger opens a pre-filled sheet and clears it. */
object PendingTxn { var value by mutableStateOf<DetectedTxn?>(null) }

private val AMOUNT = Regex("""(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)""", RegexOption.IGNORE_CASE)
// SBI style: "debited by 367.0" with no currency marker.
private val BARE_AMOUNT = Regex("""\b(?:debited|credited|spent|paid|sent)\s+(?:by|of|for|with)?\s*([\d,]+(?:\.\d{1,2})?)\b""", RegexOption.IGNORE_CASE)
private val DEBIT = Regex("""\b(debited|spent|paid|sent|withdrawn|purchase|deducted|transferred|using|used|transaction|txn)\b""", RegexOption.IGNORE_CASE)
private val CREDIT = Regex("""\b(credited|received|deposited|refund(?:ed)?)\b""", RegexOption.IGNORE_CASE)
// Not a completed payment: OTPs, reminders, collect requests, failures, scheduled debits.
private val NOISE = Regex("""\b(otp|one time password|is due|due on|due date|requested|request from|declined|failed|will be|to be debited|mandate|e-?mandate|autopay set)\b""", RegexOption.IGNORE_CASE)
private val VPA = Regex("""\b(?:to|from|by|vpa)\s*:?\s*(?:vpa\s*)?([\w.\-]+@[a-z]+)\b""", RegexOption.IGNORE_CASE)
private val INFO = Regex("""info\s*:?\s*upi[/-]?[^/\s]*/([^/\n]+)""", RegexOption.IGNORE_CASE)
private val NAMED = Regex("""\b(?:to|at|from|towards)\s+([A-Za-z][A-Za-z0-9&.'* -]{1,40}?)(?=\s+(?:on|via|ref|refno|upi|avl|bal|thru|using|from|a/c|ac)\b|[.,;(]|\s*$)""", RegexOption.IGNORE_CASE)
private val ACCOUNT = Regex("""(?:a/c|acct|ac|account|card)\s*(?:no\.?)?\s*(?:ending\s*(?:with)?\s*)?[x*.]*(\d{3,6})\b""", RegexOption.IGNORE_CASE)
private val REF = Regex("""(?:upi\s*ref(?:erence)?|ref(?:erence)?|rrn|txn\s*id|transaction\s*id|utr)\s*(?:no\.?|number|#)?\s*[:\-]?\s*([A-Za-z0-9]{6,})""", RegexOption.IGNORE_CASE)
private val BANKS = listOf("HDFC", "SBI", "ICICI", "Axis", "Kotak", "IDFC", "Yes Bank", "IndusInd", "PNB", "Canara", "Federal", "AU Bank", "BOB")
// Words that look like a payee in NAMED but are not one.
private val NOT_PAYEE = Regex("""^(your|the|a/c|ac|account|card|you|beneficiary|bank|upi|imps|neft|rtgs)\b""", RegexOption.IGNORE_CASE)

/**
 * Pull a completed debit/credit out of a bank SMS. Returns null for anything that isn't one (OTP, bill reminder,
 * collect request, promo). Formats differ per bank, so every field except amount and direction is best-effort.
 */
fun parseBankSms(body: String, sender: String = ""): DetectedTxn? {
    val text = body.replace('\n', ' ')
    if (NOISE.containsMatchIn(text)) return null
    val amount = (AMOUNT.find(text) ?: BARE_AMOUNT.find(text))?.groupValues?.get(1)?.replace(",", "")?.toDoubleOrNull()?.takeIf { it > 0 } ?: return null
    val debit = DEBIT.find(text); val credit = CREDIT.find(text)
    val isCredit = when {
        debit == null && credit == null -> return null
        debit == null -> true
        credit == null -> false
        else -> credit.range.first < debit.range.first   // "credited to X... debited from Y": the first verb is about the user's account
    }
    val payee = (VPA.find(text)?.groupValues?.get(1)?.let(::prettyVpa)
        ?: INFO.find(text)?.groupValues?.get(1)?.trim()
        ?: NAMED.findAll(text).map { it.groupValues[1].trim() }.firstOrNull { !NOT_PAYEE.containsMatchIn(it) && !it.any(Char::isDigit) })
        ?.take(40)?.ifBlank { null }
    val upper = (text + " " + sender).uppercase()
    return DetectedTxn(
        amount = amount,
        credit = isCredit,
        payee = payee,
        account = ACCOUNT.find(text)?.groupValues?.get(1)?.takeLast(4),
        bank = BANKS.firstOrNull { it.uppercase() in upper },
        ref = REF.find(text)?.groupValues?.get(1),
        mode = when { Regex("""\bcard\b""", RegexOption.IGNORE_CASE).containsMatchIn(text) -> "Card"
                      Regex("""\b(neft|imps|rtgs|net ?banking)\b""", RegexOption.IGNORE_CASE).containsMatchIn(text) -> "Netbanking"
                      else -> "UPI" },
        creditCard = Regex("""credit\s*card""", RegexOption.IGNORE_CASE).containsMatchIn(text),
    )
}

/** "swiggy.stores@icici" → "Swiggy Stores"; "9876543210@ybl" → the raw VPA (a person, keep it recognisable). */
private fun prettyVpa(vpa: String): String {
    val handle = vpa.substringBefore('@')
    if (handle.count(Char::isDigit) > handle.length / 2) return vpa
    return handle.split('.', '-', '_').filter { it.isNotBlank() && !it.all(Char::isDigit) }
        .joinToString(" ") { w -> w.lowercase().replaceFirstChar(Char::uppercase) }.ifBlank { vpa }
}

private val CATEGORY_HINTS = listOf(
    Regex("swiggy|zomato|eatsure|domino|pizza|kfc|mcdonald|restaurant|cafe|food") to listOf("food", "lunch", "eat"),
    Regex("zepto|blinkit|bigbasket|instamart|dmart|grocer|kirana|fresh") to listOf("grocer"),
    Regex("uber|ola|rapido|metro|irctc|redbus|namma yatri") to listOf("transport", "travel", "cab"),
    Regex("indigo|air ?india|vistara|makemytrip|goibibo|cleartrip|oyo|hotel") to listOf("trip", "travel"),
    Regex("amazon|flipkart|myntra|ajio|meesho|nykaa|croma") to listOf("shopping"),
    Regex("jio|airtel|vodafone|\\bvi\\b|bescom|electric|broadband|act fibernet|tata play|gas") to listOf("bill"),
    Regex("netflix|spotify|youtube|prime|hotstar|bumble|tinder|bookmyshow|pvr|inox") to listOf("bill", "leisure", "entertain"),
    Regex("petrol|fuel|hpcl|iocl|bpcl|indian oil|shell") to listOf("petrol", "fuel"),
    Regex("apollo|pharm|1mg|netmeds|hospital|clinic|medplus") to listOf("health", "medic"),
    Regex("cred|credit card|cc bill") to listOf("credit card"),
)

/** Best-guess category from the payee, restricted to the user's own category names; null = let the form default. */
fun guessCategory(payee: String?, categories: List<String>): String? {
    val p = payee?.lowercase() ?: return null
    val wanted = CATEGORY_HINTS.firstOrNull { it.first.containsMatchIn(p) }?.second ?: return null
    return wanted.firstNotNullOfOrNull { w -> categories.firstOrNull { it.lowercase().contains(w) } }
}

/** An email alert forwarded by the Gmail script (bff/routes/alerts.js), parsed on-device like an SMS. */
@Serializable
data class InboxAlert(val id: Long, val receivedAt: String = "", val text: String = "")

/** Email alerts waiting for a decision: fetched on launch/resume, shown one at a time as the in-app popup. */
object EmailAlerts {
    var queue by mutableStateOf<List<Pair<Long, DetectedTxn>>>(emptyList())
        private set

    suspend fun refresh() {
        val alerts = runCatching { Api.get<List<InboxAlert>>("/alerts") }.getOrNull() ?: return
        val parsed = alerts.mapNotNull { a -> parseBankSms(a.text)?.let { a to it } }
            // Already added from its SMS copy: not a new payment.
            .filterNot { (a, t) -> ReviewQueue.consumed(t, runCatching { kotlinx.datetime.Instant.parse(a.receivedAt).toEpochMilliseconds() }.getOrElse { kotlinx.datetime.Clock.System.now().toEpochMilliseconds() }) }
            .map { (a, t) -> a.id to t }
        // Not a payment (promo, statement summary), or already added: clear it so it isn't fetched again.
        alerts.filter { a -> parsed.none { it.first == a.id } }.forEach { done(it.id) }
        queue = parsed
    }

    suspend fun done(id: Long) {
        queue = queue.filterNot { it.first == id }
        runCatching { Api.post<kotlinx.serialization.json.JsonElement>("/alerts/$id/done") }
    }
}
