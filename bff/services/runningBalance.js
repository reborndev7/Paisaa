import { cardModeSet } from './cards.js'
/**
 * Walks expenses + income chronologically for ONE month and stamps each
 * expense row with:
 *
 *   account_bal        — running bank balance after this row
 *   credit_dues_total  — outstanding credit-card dues after this row
 *   credit_dues_<grp>  — per-card-group breakdown (optional, populated only
 *                        when CREDIT_MODE_GROUPS is configured)
 *
 * Logic:
 *  - Opening balance = monthly_balance.opening_bal for the month.
 *  - Opening dues = 0.
 *  - For each expense (in date asc, id asc order):
 *      • category == "Credit Card Bill"   → bank -= amount; clear dues on
 *           the group inferred from the description (CREDIT_BILL_TARGET_RE),
 *           falling back to default. If that group runs to zero, overflow
 *           clears other groups in declaration order.
 *      • payment_mode is a credit charge  → bank unchanged; add to that
 *           mode's group's dues.
 *      • anything else                    → bank -= amount.
 *  - For each income row except "Last Month Rollover": bank += amount.
 *  - Same-date rows: income applies before non-rollover expenses.
 *
 * Payment-mode classification is regex-driven. A mode is a credit-card mode
 * if it matches CREDIT_MODE_PATTERN. Per-card groups (so the UI can show
 * dues per card) are defined by CREDIT_MODE_GROUPS — JSON map of
 * { groupKey: "regex" }. Defaults preserve the legacy two-card behavior
 * (Scapia + HDFC) so historical imports continue to render correctly.
 */

const CREDIT_MODE_PATTERN = process.env.CREDIT_MODE_PATTERN
  ? new RegExp(process.env.CREDIT_MODE_PATTERN, 'i')
  : /\b(credit|scapia|charge\s*card|cc|amex)\b/i

const DEFAULT_GROUPS = {
  // Mode-name regexes. First match wins; anything that's a credit mode but
  // matches no group falls back to the last group declared here.
  scapia:  /scapia/i,
  jupiter: /jupiter/i,
  hdfc:    /credit|rupay\s*credit/i,
}

function parseGroups(raw, fallback) {
  if (!raw) return fallback
  try {
    const parsed = JSON.parse(raw)
    const out = {}
    for (const [k, v] of Object.entries(parsed)) {
      out[k] = new RegExp(v, 'i')
    }
    return out
  } catch {
    return fallback
  }
}

const CREDIT_MODE_GROUPS = parseGroups(process.env.CREDIT_MODE_GROUPS, DEFAULT_GROUPS)
const GROUP_KEYS = Object.keys(CREDIT_MODE_GROUPS)

const CREDIT_BILL_TARGET_RE = process.env.CREDIT_BILL_TARGET_RE
  ? new RegExp(process.env.CREDIT_BILL_TARGET_RE, 'i')
  : /scapia/i  // matches description; "scapia" → scapia group, else default

// Modes assigned to a card in Settings are card spends too, whatever they're called. Set at the top of every
// exported function from that user's db (requests run synchronously here, so it can't leak across users).
let CARD_MODES = new Set()
const useCards = (db) => { CARD_MODES = cardModeSet(db) }
const isCreditMode = (m) => typeof m === 'string' && (CREDIT_MODE_PATTERN.test(m) || CARD_MODES.has(m.trim().toLowerCase()))
const isSbiMode    = (m) => typeof m === 'string' && /^sbi\b/i.test(m)
// Money that isn't in a bank account: cash, and prepaid wallets like the Pluxee/Sodexo meal card.
// These neither leave HDFC/SBI nor add to them; anything else that isn't credit or SBI is HDFC.
const OFF_BANK_PATTERN = process.env.OFF_BANK_PATTERN
  ? new RegExp(process.env.OFF_BANK_PATTERN, 'i')
  : /^(cash|pluxee|sodexo|zeta|ticket\s*restaurant)\b|wallet|gift\s*card/i
const isCashMode   = (m) => typeof m === 'string' && OFF_BANK_PATTERN.test(m.trim())

function classifyMode(mode) {
  if (!isCreditMode(mode)) return null
  for (const key of GROUP_KEYS) {
    if (CREDIT_MODE_GROUPS[key].test(mode)) return key
  }
  return GROUP_KEYS[GROUP_KEYS.length - 1] ?? 'default'
}

/** Credit-destination income (e.g. a refund) pays down that card's dues instead of the bank balance. */
function applyCreditIncome(dues, account, amount) {
  const group = classifyMode(account)
  dues[group] = Math.max(0, r2((dues[group] ?? 0) - amount))
}

function inferBillTarget(description) {
  if (!description) return GROUP_KEYS[GROUP_KEYS.length - 1] ?? 'default'
  if (CREDIT_BILL_TARGET_RE.test(description)) {
    // pick the first group whose key shows up in the target-detection regex —
    // for the default config this is 'scapia'; for custom configs the user
    // can encode the target name into CREDIT_BILL_TARGET_RE.
    for (const key of GROUP_KEYS) {
      if (new RegExp(`\\b${key}\\b`, 'i').test(description)) return key
    }
    return GROUP_KEYS[0] ?? 'default'
  }
  // No keyword match — default to the LAST declared group, which by default
  // is the user's primary ("hdfc") so legacy data routes correctly.
  return GROUP_KEYS[GROUP_KEYS.length - 1] ?? 'default'
}

/** Round to 2 decimals using banker-safe arithmetic. */
const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100

/**
 * Compute a month's closing bank balance from opening + income - bank-only expenses.
 * Credit-mode expenses (CC/Scapia etc.) are excluded because they don't leave the bank;
 * only the eventual "Credit Card Bill" repayment payment does.
 */
export function calcDynamicClosing(db, monthKey, openingBal) {
  useCards(db)
  // Only HDFC-destination income counts toward HDFC closing balance; SBI/cash/
  // credit-card destinations flow into their own balance instead (see below).
  const incRows = db.prepare(`SELECT amount, account FROM income WHERE month_key = ?`).all(monthKey)
  const inc = incRows
    .filter(r => !isSbiMode(r.account) && !isCashMode(r.account) && !isCreditMode(r.account))
    .reduce((s, r) => s + r.amount, 0)
  const allExp = db.prepare('SELECT amount, payment_mode, category FROM expenses WHERE month_key = ?').all(monthKey)
  const bankOnly = allExp
    .filter(r => !isCreditMode(r.payment_mode) && !isSbiMode(r.payment_mode) && !isCashMode(r.payment_mode))
    .reduce((s, r) => s + r.amount, 0)
  // Self-transfers (from self_transfers table) also deduct from HDFC.
  const selfTransfersTable = db.prepare(`SELECT COALESCE(SUM(amount),0) as t FROM self_transfers WHERE month_key = ?`).get(monthKey).t
  return Math.round((openingBal + inc - bankOnly - selfTransfersTable) * 100) / 100
}

/**
 * Walk a single month with the full balance logic (mirrors fetchAllWithBalance)
 * and return the final HDFC bankBal. Used for carry-forward into the next month.
 */
export function calcMonthClosingFull(db, monthKey, openingBal) {
  useCards(db)
  let bankBal = openingBal
  const expRows = db.prepare(`SELECT id, date, amount, payment_mode, category, 'expense' AS row_type FROM expenses WHERE month_key = ? ORDER BY date ASC, id ASC`).all(monthKey)
  const incRows = db.prepare(`SELECT id, date, amount, account, description, 'income' AS row_type FROM income WHERE month_key = ? ORDER BY date ASC, id ASC`).all(monthKey)
  const stRows  = db.prepare(`SELECT id, date, amount, 'self_transfer' AS row_type FROM self_transfers WHERE month_key = ? ORDER BY date ASC, id ASC`).all(monthKey)

  const merged = [...expRows, ...incRows, ...stRows].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date)
    if (a.row_type !== b.row_type) {
      if (a.row_type === 'income') return -1
      if (b.row_type === 'income') return 1
    }
    return (a.id ?? 0) - (b.id ?? 0)
  })

  const dues = Object.fromEntries(GROUP_KEYS.map(k => [k, 0]))
  dues.default = 0

  for (const row of merged) {
    if (row.row_type === 'income') {
      // This walker only tracks HDFC bankBal; SBI/cash destinations don't add
      // here, and credit destinations pay down dues instead (tracked below,
      // though this function only returns bankBal so it's informational).
      if (isCreditMode(row.account)) {
        applyCreditIncome(dues, row.account, row.amount)
      } else if (!isSbiMode(row.account) && !isCashMode(row.account)) {
        bankBal = r2(bankBal + row.amount)
      }
      continue
    }
    if (row.row_type === 'self_transfer') {
      bankBal = r2(bankBal - row.amount)
      continue
    }
    if (row.category === 'Self Transfer') {
      bankBal = r2(bankBal - row.amount)
      continue
    }
    if (isSbiMode(row.payment_mode)) continue
    if (isCashMode(row.payment_mode)) continue
    if (isCreditMode(row.payment_mode)) {
      dues[classifyMode(row.payment_mode) ?? 'default'] = r2((dues[classifyMode(row.payment_mode) ?? 'default'] ?? 0) + row.amount)
      continue
    }
    if (row.category === 'Credit Card Bill') {
      bankBal = r2(bankBal - row.amount)
      continue
    }
    bankBal = r2(bankBal - row.amount)
  }
  return bankBal
}

/**
 * Compute the correct opening HDFC balance for `monthKey` by walking back
 * to the nearest anchor in monthly_balance, then projecting forward through
 * every gap month using the full walker logic.
 */
export function getCarriedOpeningBal(db, monthKey) {
  useCards(db)
  const mb = db.prepare('SELECT opening_bal FROM monthly_balance WHERE month_key = ?').get(monthKey)
  if (mb?.opening_bal != null) return mb.opening_bal

  const gapMonths = []
  let scanMk = getPrevMonthKey(monthKey)
  let anchorBal = null
  for (let i = 0; i < 24; i++) {
    const prevMb = db.prepare('SELECT opening_bal FROM monthly_balance WHERE month_key = ?').get(scanMk)
    if (prevMb?.opening_bal != null) { anchorBal = prevMb.opening_bal; break }
    gapMonths.unshift(scanMk)
    scanMk = getPrevMonthKey(scanMk)
  }
  let carried = anchorBal ?? 0
  if (anchorBal != null) carried = calcMonthClosingFull(db, scanMk, anchorBal)
  for (const gm of gapMonths) carried = calcMonthClosingFull(db, gm, carried)
  return carried
}

// Income row as a ledger line (opt-in): same balance stamps as expenses, with
// the destination account shown in the payment-mode column.
function incomeLine(row, bankBal, sbiBal, dues, totalDues) {
  const line = { ...row, row_type: 'income', payment_mode: row.account, account_bal: bankBal, sbi_bal: sbiBal, credit_dues_total: r2(totalDues()) }
  for (const g of GROUP_KEYS) line[`credit_dues_${g}`] = r2(dues[g] ?? 0)
  return line
}

export function fetchExpensesWithBalance(db, { monthKey, category, mode, q, page = 1, limit = 50, crypto, includeIncome = false }) {
  useCards(db)
  if (!monthKey) throw new Error('monthKey required')

  const mb = db.prepare('SELECT opening_bal FROM monthly_balance WHERE month_key = ?').get(monthKey)
  let bankBal
  if (mb?.opening_bal != null) {
    bankBal = mb.opening_bal
  } else {
    // Auto-carry-forward: walk back to find the nearest anchor month, collect
    // all intermediate months, then project forward through each one in order
    // so the per-month view always matches the All months view exactly.
    const gapMonths = []
    let scanMk = getPrevMonthKey(monthKey)
    let anchorBal = null
    for (let i = 0; i < 24; i++) {
      const prevMb = db.prepare('SELECT opening_bal FROM monthly_balance WHERE month_key = ?').get(scanMk)
      if (prevMb?.opening_bal != null) {
        anchorBal = prevMb.opening_bal
        break
      }
      gapMonths.unshift(scanMk) // prepend so oldest is first
      scanMk = getPrevMonthKey(scanMk)
    }
    let carried = anchorBal ?? 0
    // Walk the anchor month itself first, then each gap month in chronological order.
    if (anchorBal != null) carried = calcMonthClosingFull(db, scanMk, anchorBal)
    for (const gm of gapMonths) {
      carried = calcMonthClosingFull(db, gm, carried)
    }
    bankBal = carried
  }
  // Per-group dues, plus a synthetic 'default' for credit modes that don't
  // match any configured group (so they never silently fall off).
  const dues = Object.fromEntries(GROUP_KEYS.map(k => [k, 0]))
  dues.default = 0

  // SBI running balance: initial_bal + all inflows/outflows before this month.
  const sbiRow = db.prepare(`SELECT initial_bal FROM account_balances WHERE account = 'SBI'`).get()
  const sbiInitial = sbiRow?.initial_bal ?? 5065
  const { t: sbiTransfersPrior } = db.prepare(`
    SELECT COALESCE(SUM(amount),0) as t FROM self_transfers WHERE month_key < ?
  `).get(monthKey)
  const { t: sbiIncomePrior } = db.prepare(`
    SELECT COALESCE(SUM(amount),0) as t FROM income WHERE account = 'SBI' AND month_key < ?
  `).get(monthKey)
  const { t: sbiExpensesPrior } = db.prepare(`
    SELECT COALESCE(SUM(amount),0) as t FROM expenses WHERE payment_mode LIKE 'SBI%' AND month_key < ?
  `).get(monthKey)
  const { t: sbiExpenseTransfersPrior } = db.prepare(`
    SELECT COALESCE(SUM(amount),0) as t FROM expenses WHERE category = 'Self Transfer' AND month_key < ?
  `).get(monthKey)
  let sbiBal = r2(sbiInitial + sbiTransfersPrior + sbiIncomePrior + sbiExpenseTransfersPrior - sbiExpensesPrior)

  const expenseRows = db.prepare(`
    SELECT *, 'expense' AS row_type FROM expenses
    WHERE month_key = ?
    ORDER BY date ASC, id ASC
  `).all(monthKey)

  // `account` decides which balance the credit lands in (HDFC / SBI / card).
  const incomeRows = db.prepare(`
    SELECT id, date, amount, description, category, account, month_key, 'income' AS row_type FROM income
    WHERE month_key = ?
    ORDER BY date ASC, id ASC
  `).all(monthKey)

  const selfTransferRows = db.prepare(`
    SELECT id, date, amount, description, month_key, 'self_transfer' AS row_type FROM self_transfers
    WHERE month_key = ?
    ORDER BY date ASC, id ASC
  `).all(monthKey)

  if (crypto) {
    crypto.decryptRows(expenseRows, ['description'])
    crypto.decryptRows(incomeRows,  ['description'])
  }

  const filteredIncome = incomeRows.filter(r => r.description !== 'Last Month Rollover')

  const merged = [...expenseRows, ...filteredIncome, ...selfTransferRows].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date)
    if (a.row_type !== b.row_type) {
      if (a.row_type === 'income') return -1
      if (b.row_type === 'income') return 1
    }
    return a.id - b.id
  })

  const totalDues = () => Object.values(dues).reduce((s, v) => s + v, 0)

  const stamped = []
  for (const row of merged) {
    if (row.row_type === 'income') {
      if (isSbiMode(row.account)) {
        sbiBal = r2(sbiBal + row.amount)
      } else if (isCreditMode(row.account)) {
        applyCreditIncome(dues, row.account, row.amount)
      } else if (isCashMode(row.account)) {
        // Cash destination: no effect on any tracked balance.
      } else {
        bankBal = r2(bankBal + row.amount)
      }
      if (includeIncome) stamped.push(incomeLine(row, bankBal, sbiBal, dues, totalDues))
      continue
    }

    if (row.row_type === 'self_transfer') {
      bankBal = r2(bankBal - row.amount)
      sbiBal  = r2(sbiBal  + row.amount)
      const st = {
        ...row,
        category:          'Self Transfer',
        payment_mode:      'HDFC → SBI',
        account_bal:       bankBal,
        sbi_bal:           sbiBal,
        credit_dues_total: r2(totalDues()),
      }
      for (const g of GROUP_KEYS) st[`credit_dues_${g}`] = r2(dues[g] ?? 0)
      stamped.push(st)
      continue
    }

    if (row.category === 'Self Transfer') {
      bankBal = r2(bankBal - row.amount)
      sbiBal  = r2(sbiBal  + row.amount)
    } else if (isSbiMode(row.payment_mode)) {
      sbiBal = r2(sbiBal - row.amount)
    } else if (isCashMode(row.payment_mode)) {
      // Cash expenses don't touch the bank account balance
    } else if (row.category === 'Credit Card Bill') {
      bankBal = r2(bankBal - row.amount)
      // Bill payment: drain the targeted group first, then overflow to other
      // groups in declaration order — matches how a real CC bill payment
      // resolves dues across multiple cards.
      let remaining = row.amount
      const target = inferBillTarget(row.description)
      const order  = [target, ...GROUP_KEYS.filter(k => k !== target), 'default']
      for (const g of order) {
        if (remaining <= 0) break
        const have = dues[g] ?? 0
        const pay  = Math.min(have, remaining)
        dues[g]    = Math.max(0, r2(have - pay))
        remaining  = r2(remaining - pay)
      }
    } else {
      const group = classifyMode(row.payment_mode)
      if (group) {
        dues[group] = r2((dues[group] ?? 0) + row.amount)
      } else {
        bankBal = r2(bankBal - row.amount)
      }
    }

    const stampedRow = {
      ...row,
      account_bal:       bankBal,
      sbi_bal:           sbiBal,
      credit_dues_total: r2(totalDues()),
    }
    // Expose per-group dues as credit_dues_<group> for the UI tooltip.
    for (const g of GROUP_KEYS) {
      stampedRow[`credit_dues_${g}`] = r2(dues[g] ?? 0)
    }
    stamped.push(stampedRow)
  }

  let visible = stamped
  visible = applyListFilters(visible, { category, mode })
  if (q) {
    const needle = String(q).toLowerCase()
    visible = visible.filter(r => (r.description || '').toLowerCase().includes(needle))
  }

  visible.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date)
    return b.id - a.id
  })

  const total = visible.length
  const start = (page - 1) * limit
  const rows  = visible.slice(start, start + limit)

  return { rows, total, page, limit }
}

/** Ledger filters: category/mode/months are each a list (any match); empty or missing = no filter. */
export const filterList = v => (v == null ? [] : [].concat(v).flatMap(x => String(x).split('|'))).filter(Boolean)
function applyListFilters(rows, { months, category, mode }) {
  const m = filterList(months), c = filterList(category), p = filterList(mode)
  return rows.filter(r => (!m.length || m.includes(r.date?.slice(0, 7)))
    && (!c.length || c.includes(r.category)) && (!p.length || p.includes(r.payment_mode)))
}

function getPrevMonthKey(mk) {
  const [y, m] = mk.split('-').map(Number)
  if (m === 1) return `${y - 1}-12`
  return `${y}-${String(m - 1).padStart(2, '0')}`
}

/**
 * Walk ALL months chronologically, stamping each expense row with a running
 * bank balance that carries over correctly across month boundaries.
 * Credit-mode spends don't reduce bankBal; CC bill repayments do.
 */
export function fetchAllWithBalance(db, { months: monthFilter, category, mode, q, page = 1, limit = 50, crypto, includeIncome = false }) {
  useCards(db)
  const months = db.prepare(`
    SELECT DISTINCT month_key FROM (
      SELECT month_key FROM expenses
      UNION SELECT month_key FROM monthly_balance
      UNION SELECT month_key FROM income
      UNION SELECT month_key FROM self_transfers
    ) ORDER BY month_key ASC
  `).all().map(r => r.month_key)

  const allStamped = []

  let bankBal = 0
  const sbiRow = db.prepare(`SELECT initial_bal FROM account_balances WHERE account = 'SBI'`).get()
  let sbiBal = sbiRow?.initial_bal ?? 5065

  for (const monthKey of months) {
    const mb = db.prepare('SELECT opening_bal FROM monthly_balance WHERE month_key = ?').get(monthKey)
    if (mb?.opening_bal != null) {
      bankBal = mb.opening_bal
    }

    const expenseRows = db.prepare(`
      SELECT *, 'expense' AS row_type FROM expenses
      WHERE month_key = ?
      ORDER BY date ASC, id ASC
    `).all(monthKey)

    const incomeRows = db.prepare(`
      SELECT id, date, amount, description, category, account, month_key, 'income' AS row_type FROM income
      WHERE month_key = ?
      ORDER BY date ASC, id ASC
    `).all(monthKey)

    const selfTransferRows = db.prepare(`
      SELECT id, date, amount, description, month_key, 'self_transfer' AS row_type FROM self_transfers
      WHERE month_key = ?
      ORDER BY date ASC, id ASC
    `).all(monthKey)

    if (crypto) {
      crypto.decryptRows(expenseRows, ['description'])
      crypto.decryptRows(incomeRows,  ['description'])
    }

    const filteredIncome = incomeRows.filter(r => r.description !== 'Last Month Rollover')

    const merged = [...expenseRows, ...filteredIncome, ...selfTransferRows].sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date)
      if (a.row_type !== b.row_type) {
        if (a.row_type === 'income') return -1
        if (b.row_type === 'income') return 1
      }
      return a.id - b.id
    })

    const dues = Object.fromEntries(GROUP_KEYS.map(k => [k, 0]))
    dues.default = 0
    const totalDues = () => Object.values(dues).reduce((s, v) => s + v, 0)

    for (const row of merged) {
      if (row.row_type === 'income') {
        if (isSbiMode(row.account)) {
          sbiBal = r2(sbiBal + row.amount)
        } else if (isCashMode(row.account) || isCreditMode(row.account)) {
          // Cash/credit-card destinations don't touch either bank balance.
        } else {
          bankBal = r2(bankBal + row.amount)
        }
        if (includeIncome) allStamped.push(incomeLine(row, bankBal, sbiBal, dues, totalDues))
        continue
      }

      if (row.row_type === 'self_transfer') {
        bankBal = r2(bankBal - row.amount)
        sbiBal  = r2(sbiBal  + row.amount)
        const st = {
          ...row,
          category:          'Self Transfer',
          payment_mode:      'HDFC → SBI',
          account_bal:       bankBal,
          sbi_bal:           sbiBal,
          credit_dues_total: r2(totalDues()),
        }
        for (const g of GROUP_KEYS) st[`credit_dues_${g}`] = r2(dues[g] ?? 0)
        allStamped.push(st)
        continue
      }

      if (row.category === 'Self Transfer') {
        bankBal = r2(bankBal - row.amount)
        sbiBal  = r2(sbiBal  + row.amount)
      } else if (isSbiMode(row.payment_mode)) {
        sbiBal = r2(sbiBal - row.amount)
      } else if (isCashMode(row.payment_mode)) {
        // Cash expenses don't touch the bank account balance
      } else if (row.category === 'Credit Card Bill') {
        bankBal = r2(bankBal - row.amount)
        let remaining = row.amount
        const target = inferBillTarget(row.description)
        const order  = [target, ...GROUP_KEYS.filter(k => k !== target), 'default']
        for (const g of order) {
          if (remaining <= 0) break
          const have = dues[g] ?? 0
          const pay  = Math.min(have, remaining)
          dues[g]    = Math.max(0, r2(have - pay))
          remaining  = r2(remaining - pay)
        }
      } else {
        const group = classifyMode(row.payment_mode)
        if (group) {
          dues[group] = r2((dues[group] ?? 0) + row.amount)
        } else {
          bankBal = r2(bankBal - row.amount)
        }
      }

      const stampedRow = { ...row, account_bal: bankBal, sbi_bal: sbiBal, credit_dues_total: r2(totalDues()) }
      for (const g of GROUP_KEYS) stampedRow[`credit_dues_${g}`] = r2(dues[g] ?? 0)
      allStamped.push(stampedRow)
    }
  }

  let visible = allStamped
  visible = applyListFilters(visible, { months: monthFilter, category, mode })
  if (q) {
    const needle = String(q).toLowerCase()
    visible = visible.filter(r => (r.description || '').toLowerCase().includes(needle))
  }

  visible.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date)
    return b.id - a.id
  })

  const total = visible.length
  const start = (page - 1) * limit
  const rows  = visible.slice(start, start + limit)

  // Live balances after every row, income included: the latest expense row misses income logged after it.
  return { rows, total, page, limit, balances: { account_bal: bankBal, sbi_bal: sbiBal } }
}
