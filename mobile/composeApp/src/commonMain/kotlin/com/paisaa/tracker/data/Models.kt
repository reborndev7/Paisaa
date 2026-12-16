package com.paisaa.tracker.data

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonPrimitive

// Mirrors the BFF's JSON. Every field has a default so a missing/null column never
// crashes decoding (Api.json uses coerceInputValues + ignoreUnknownKeys).

@Serializable
data class User(
    val id: String = "",
    val email: String = "",
    val name: String? = null,
    @SerialName("picture_url") val pictureUrl: String? = null,
)

@Serializable
data class Summary(
    @SerialName("total_income") val totalIncome: Double = 0.0,
    @SerialName("total_expense") val totalExpense: Double = 0.0,
    val balance: Balance? = null,
    @SerialName("category_breakdown") val categoryBreakdown: List<CategoryTotal> = emptyList(),
)

@Serializable
data class Balance(@SerialName("closing_bal") val closingBal: Double = 0.0)

@Serializable
data class CategoryTotal(val category: String = "", val total: Double? = null, val amount: Double? = null) {
    val value: Double get() = total ?: amount ?: 0.0
}

@Serializable
data class TrendPoint(
    @SerialName("month_key") val monthKey: String? = null,
    val month: String? = null,
    val income: Double = 0.0,
    val expenses: Double = 0.0,
) {
    val key: String get() = monthKey ?: month ?: ""
}

@Serializable
data class Expense(
    val id: String = "",
    val date: String = "",
    val description: String = "",
    val category: String? = null,
    @SerialName("payment_mode") val paymentMode: String? = null,
    val amount: Double = 0.0,
    @SerialName("account_bal") val accountBal: Double? = null,
)

@Serializable
data class ExpensePage(val rows: List<Expense> = emptyList(), val total: Int = 0)

@Serializable
data class Income(
    val id: String = "",
    val date: String = "",
    val description: String = "",
    val category: String? = null,
    val account: String? = null,
    val amount: Double = 0.0,
)

// ── Wealth ────────────────────────────────────────────────────────────────────

@Serializable
data class Asset(
    val id: String = "",
    val kind: String = "other",
    val name: String = "",
    val invested: Double? = null,
    @SerialName("current_value") val currentValue: Double? = null,
    @SerialName("expected_return") val expectedReturn: Double? = null,
    @SerialName("maturity_date") val maturityDate: String? = null,
    @SerialName("monthly_contribution") val monthlyContribution: Double? = null,
    /** Raw so edits round-trip fields the app doesn't model (bank, instrument, …). */
    val meta: JsonObject? = null,
) {
    val m: AssetMeta get() = meta?.let { runCatching { Api.json.decodeFromJsonElement(AssetMeta.serializer(), it) }.getOrNull() } ?: AssetMeta()
}

@Serializable
data class AssetMeta(
    val bucket: String? = null,
    /** Stored loosely by the web app (true/false or 1/0). */
    val counts: JsonElement? = null,
    val auto: String? = null,
    @SerialName("start_date") val startDate: String? = null,
    val compounding: String? = null,
    val note: String? = null,
) {
    val countsFlag: Boolean?
        get() = (counts as? JsonPrimitive)?.let { it.booleanOrNull ?: it.doubleOrNull?.let { n -> n != 0.0 } }
}

@Serializable
data class Holding(
    @SerialName("current_value") val currentValue: Double? = null,
    @SerialName("invested_amt") val investedAmt: Double = 0.0,
)

@Serializable
data class BankBalance(val total: Double = 0.0)

@Serializable
data class ExchangeRequest(val code: String, val verifier: String)

@Serializable
data class ExchangeResponse(val sid: String)

// ── Ledger ────────────────────────────────────────────────────────────────────

/** A /expenses row. With include_income=1 the list also carries income and self-transfer rows (row_type). */
@Serializable
data class LedgerRow(
    val id: String = "",
    @SerialName("row_type") val rowType: String? = null, // null/"expense" | "income" | "self_transfer"
    val date: String = "",
    val description: String = "",
    val category: String? = null,
    @SerialName("payment_mode") val paymentMode: String? = null,
    val account: String? = null,
    val amount: Double = 0.0,
    @SerialName("is_credit") val isCredit: JsonElement? = null,
    @SerialName("is_loan") val isLoan: JsonElement? = null,
    @SerialName("loan_person") val loanPerson: String? = null,
    @SerialName("account_bal") val accountBal: Double? = null,
    @SerialName("sbi_bal") val sbiBal: Double? = null,
    val emoji: String? = null, // per-row emoji override; must round-trip on edit or the BFF clears it
    @SerialName("card_key") val cardKey: String? = null,    // card a Credit Card Bill payment paid
    @SerialName("invest_target") val investTarget: JsonElement? = null, // holding an investment was booked into (JSON string)
) {
    val isIncome get() = rowType == "income"
    val isTransfer get() = rowType == "self_transfer"
    val credit get() = isCredit.truthy()
    val loan get() = isLoan.truthy()
}

@Serializable
data class LedgerPage(val rows: List<LedgerRow> = emptyList(), val total: Int = 0, val balances: LedgerRow? = null)

fun JsonElement?.truthy(): Boolean =
    (this as? JsonPrimitive)?.let { it.booleanOrNull ?: it.doubleOrNull?.let { n -> n != 0.0 } ?: (it.content == "1") } ?: false

data class Labelled(val label: String, val emoji: String?)

/** Entries come as {label, emoji} objects or bare strings (the web accepts both). */
private fun List<JsonElement>.labelled(): List<Labelled> = mapNotNull { e ->
    when (e) {
        is JsonObject -> e["label"]?.jsonPrimitive?.contentOrNull?.let { Labelled(it, e["emoji"]?.jsonPrimitive?.contentOrNull) }
        is JsonPrimitive -> e.contentOrNull?.let { Labelled(it, null) }
        else -> null
    }
}

@Serializable
data class Vocabulary(
    val expenseCategories: List<JsonElement> = emptyList(),
    val incomeCategories: List<JsonElement> = emptyList(),
    val paymentModes: List<JsonElement> = emptyList(),
) {
    val expense: List<Labelled> get() = expenseCategories.labelled()
    val income: List<Labelled> get() = incomeCategories.labelled()
    val modes: List<String> get() = paymentModes.labelled().map { it.label }
}

@Serializable
data class Bank(val name: String = "", val role: String? = null)

@Serializable
data class UserSettings(
    val banks: List<Bank> = emptyList(),
    @SerialName("nps_monthly") val npsMonthly: Double? = null,
    @SerialName("credit_groups") val creditGroups: List<CreditCard> = emptyList(),
) {
    /** Cards set up with payment modes (older regex-only entries have none and are skipped). */
    val cards get() = creditGroups.filter { it.modes.isNotEmpty() }
    val primaryBank get() = banks.firstOrNull { it.role == "primary" }?.name ?: "Primary"
    val secondaryBank get() = banks.firstOrNull { it.role == "secondary" }?.name ?: "Secondary"
}

@Serializable
data class ExpenseBody(
    val date: String,
    val amount: Double,
    val description: String,
    val category: String,
    @SerialName("payment_mode") val paymentMode: String,
    @SerialName("is_credit") val isCredit: Boolean = false,
    @SerialName("is_loan") val isLoan: Boolean = false,
    @SerialName("loan_person") val loanPerson: String? = null,
    val emoji: String? = null,
    /** Card a "Credit Card Bill" payment paid; null is omitted, so an edit keeps the stored card. */
    @SerialName("card_key") val cardKey: String? = null,
    /** Holding an investment goes into. Kotlin null is omitted (keep the stored booking); JsonNull removes it. */
    @SerialName("invest_target") val investTarget: JsonElement? = null,
)

/** A credit card with its billing cycle (user_settings.credit_groups). */
@Serializable
data class CreditCard(
    val key: String = "",
    val label: String = "",
    val modes: List<String> = emptyList(),
    @SerialName("statement_day") val statementDay: Int = 1,
    @SerialName("due_day") val dueDay: Int = 20,
)

/** GET /dues: each card's cycle and recurring bills' due dates. */
@Serializable
data class Dues(val cards: List<CardDue> = emptyList(), val bills: List<BillDue> = emptyList(), val unassigned: Unassigned = Unassigned())

@Serializable
data class CardDue(
    val key: String = "", val label: String = "",
    @SerialName("last_statement_date") val lastStatement: String = "",
    @SerialName("due_date") val dueDate: String = "",
    @SerialName("days_to_due") val daysToDue: Int = 0,
    @SerialName("billed_due") val billedDue: Double = 0.0,
    val unbilled: Double = 0.0,
    val status: String = "due",
    val modes: List<String> = emptyList(),
    @SerialName("statement_day") val statementDay: Int = 1,
    @SerialName("due_day") val dueDay: Int = 1,
    @SerialName("next_statement_date") val nextStatement: String = "",
    @SerialName("statement_amount") val statementAmount: Double = 0.0,
    @SerialName("paid_since_statement") val paidSince: Double = 0.0,
    val outstanding: Double = 0.0,
    val transactions: List<CardTxn> = emptyList(),
)

/** A card's transaction since its last statement period began; period is statement | unbilled | payment. */
@Serializable
data class CardTxn(
    val date: String = "", val amount: Double = 0.0, val kind: String = "charge",
    val description: String = "", val mode: String? = null, val category: String? = null, val period: String = "statement",
)

@Serializable
data class BillDue(
    val id: String = "", val name: String = "", val amount: Double = 0.0,
    val category: String? = null, @SerialName("payment_mode") val paymentMode: String? = null,
    @SerialName("due_date") val dueDate: String = "",
    @SerialName("days_to_due") val daysToDue: Int = 0,
    val status: String = "due",
)

@Serializable
data class Unassigned(val count: Int = 0, val total: Double = 0.0)

@Serializable
data class IncomeBody(val date: String, val amount: Double, val description: String, val category: String, val account: String, val emoji: String? = null)

@Serializable
data class TransferBody(val date: String, val amount: Double, val description: String)

@Serializable
data class RecurringTemplate(
    val id: String = "",
    val name: String = "",
    val amount: Double = 0.0,
    val category: String? = null,
    @SerialName("payment_mode") val paymentMode: String? = null,
    @SerialName("day_of_month") val dayOfMonth: Int? = null,
    val active: Int = 1, // 0 = soft-deleted / dismissed (only returned with ?include_inactive=1)
    @SerialName("last_paid_month") val lastPaidMonth: String? = null,
)

@Serializable
data class RecurringBody(
    val name: String,
    val amount: Double,
    val category: String,
    @SerialName("payment_mode") val paymentMode: String,
    @SerialName("day_of_month") val dayOfMonth: Int,
)

// ── Holdings ──────────────────────────────────────────────────────────────────

@Serializable
data class MutualFund(
    val id: String = "",
    @SerialName("fund_name") val fundName: String = "",
    val amc: String? = null,
    @SerialName("folio_no") val folioNo: String? = null,
    val units: Double = 0.0,
    val nav: Double? = null,
    @SerialName("nav_date") val navDate: String? = null,
    @SerialName("invested_amt") val investedAmt: Double? = null,
    @SerialName("current_value") val currentValue: Double? = null,
)

@Serializable
data class Stock(
    val id: String = "",
    val symbol: String = "",
    val exchange: String? = null,
    @SerialName("company_name") val companyName: String? = null,
    val quantity: Double = 0.0,
    @SerialName("avg_buy_price") val avgBuyPrice: Double = 0.0,
    @SerialName("current_price") val currentPrice: Double? = null,
    @SerialName("invested_amt") val investedAmt: Double? = null,
    @SerialName("current_value") val currentValue: Double? = null,
    val pnl: Double? = null,
    @SerialName("pnl_pct") val pnlPct: Double? = null,
)

@Serializable
data class Rsu(
    val id: String = "",
    val symbol: String = "",
    val quantity: Double = 0.0,
    @SerialName("vest_price") val vestPrice: Double = 0.0,
    @SerialName("vest_date") val vestDate: String = "",
    @SerialName("current_price") val currentPrice: Double? = null,
    @SerialName("fx_rate") val fxRate: Double? = null,
    @SerialName("invested_amt") val investedAmt: Double = 0.0,
    @SerialName("current_value") val currentValue: Double? = null,
    val pnl: Double? = null,
    @SerialName("pnl_pct") val pnlPct: Double? = null,
    @SerialName("day_change") val dayChange: Double? = null,
    val notes: String? = null,
)

@Serializable
data class MfBody(
    @SerialName("fund_name") val fundName: String,
    val units: Double,
    val nav: Double? = null,
    @SerialName("invested_amt") val investedAmt: Double? = null,
    @SerialName("current_value") val currentValue: Double? = null,
    val amc: String? = null,
    @SerialName("folio_no") val folioNo: String? = null,
)

@Serializable
data class StockBody(val symbol: String, val quantity: Double, @SerialName("avg_buy_price") val avgBuyPrice: Double,
                     @SerialName("buy_date") val buyDate: String? = null)

@Serializable
data class RsuBody(val symbol: String, val quantity: Double, @SerialName("vest_price") val vestPrice: Double,
                   @SerialName("vest_date") val vestDate: String, val notes: String? = null)

@Serializable
data class MfTrade(val type: String, val units: Double, val nav: Double)

@Serializable
data class StockTrade(val type: String, val quantity: Double, val price: Double)

@Serializable
data class AssetBody(
    val kind: String,
    val name: String,
    val invested: Double? = null,
    @SerialName("current_value") val currentValue: Double,
    @SerialName("expected_return") val expectedReturn: Double? = null,
    @SerialName("maturity_date") val maturityDate: String? = null,
    val meta: JsonElement? = null,
    @SerialName("monthly_contribution") val monthlyContribution: Double? = null,
)
