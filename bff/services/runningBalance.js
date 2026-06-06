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
  // matches no group falls back to 'default'.
  scapia: /scapia/i,
  hdfc:   /credit|rupay\s*credit/i,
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

const isCreditMode = (m) => typeof m === 'string' && CREDIT_MODE_PATTERN.test(m)

function classifyMode(mode) {
  if (!isCreditMode(mode)) return null
  for (const key of GROUP_KEYS) {
    if (CREDIT_MODE_GROUPS[key].test(mode)) return key
  }
  return GROUP_KEYS[GROUP_KEYS.length - 1] ?? 'default'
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
  const inc = db.prepare('SELECT COALESCE(SUM(amount),0) as t FROM income WHERE month_key = ?').get(monthKey).t
  const allExp = db.prepare('SELECT amount, payment_mode, category FROM expenses WHERE month_key = ?').all(monthKey)
  const bankOnly = allExp
    .filter(r => !isCreditMode(r.payment_mode))
    .reduce((s, r) => s + r.amount, 0)
  return Math.round((openingBal + inc - bankOnly) * 100) / 100
}

export function fetchExpensesWithBalance(db, { monthKey, category, mode, q, page = 1, limit = 50, crypto }) {
  if (!monthKey) throw new Error('monthKey required')

  const mb = db.prepare('SELECT opening_bal FROM monthly_balance WHERE month_key = ?').get(monthKey)
  let bankBal
  if (mb?.opening_bal != null) {
    bankBal = mb.opening_bal
  } else {
    const prevMk = getPrevMonthKey(monthKey)
    const prevMb = db.prepare('SELECT opening_bal FROM monthly_balance WHERE month_key = ?').get(prevMk)
    bankBal = prevMb ? calcDynamicClosing(db, prevMk, prevMb.opening_bal) : 0
  }
  // Per-group dues, plus a synthetic 'default' for credit modes that don't
  // match any configured group (so they never silently fall off).
  const dues = Object.fromEntries(GROUP_KEYS.map(k => [k, 0]))
  dues.default = 0

  const expenseRows = db.prepare(`
    SELECT *, 'expense' AS row_type FROM expenses
    WHERE month_key = ?
    ORDER BY date ASC, id ASC
  `).all(monthKey)

  const incomeRows = db.prepare(`
    SELECT id, date, amount, description, category, month_key, 'income' AS row_type FROM income
    WHERE month_key = ?
    ORDER BY date ASC, id ASC
  `).all(monthKey)

  if (crypto) {
    crypto.decryptRows(expenseRows, ['description'])
    crypto.decryptRows(incomeRows,  ['description'])
  }

  const filteredIncome = incomeRows.filter(r => r.description !== 'Last Month Rollover')

  const merged = [...expenseRows, ...filteredIncome].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date)
    if (a.row_type !== b.row_type) return a.row_type === 'income' ? -1 : 1
    return a.id - b.id
  })

  const totalDues = () => Object.values(dues).reduce((s, v) => s + v, 0)

  const stamped = []
  for (const row of merged) {
    if (row.row_type === 'income') {
      bankBal = r2(bankBal + row.amount)
      continue
    }

    if (row.category === 'Credit Card Bill') {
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
      credit_dues_total: r2(totalDues()),
    }
    // Expose per-group dues as credit_dues_<group> for the UI tooltip.
    for (const g of GROUP_KEYS) {
      stampedRow[`credit_dues_${g}`] = r2(dues[g] ?? 0)
    }
    stamped.push(stampedRow)
  }

  let visible = stamped
  if (category) visible = visible.filter(r => r.category === category)
  if (mode)     visible = visible.filter(r => r.payment_mode === mode)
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
export function fetchAllWithBalance(db, { category, mode, q, page = 1, limit = 50, crypto }) {
  const months = db.prepare(`
    SELECT DISTINCT month_key FROM (
      SELECT month_key FROM expenses
      UNION SELECT month_key FROM monthly_balance
    ) ORDER BY month_key ASC
  `).all().map(r => r.month_key)

  const allStamped = []

  let bankBal = 0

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
      SELECT id, date, amount, description, category, month_key, 'income' AS row_type FROM income
      WHERE month_key = ?
      ORDER BY date ASC, id ASC
    `).all(monthKey)

    if (crypto) {
      crypto.decryptRows(expenseRows, ['description'])
      crypto.decryptRows(incomeRows,  ['description'])
    }

    const filteredIncome = incomeRows.filter(r => r.description !== 'Last Month Rollover')

    const merged = [...expenseRows, ...filteredIncome].sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date)
      if (a.row_type !== b.row_type) return a.row_type === 'income' ? -1 : 1
      return a.id - b.id
    })

    const dues = Object.fromEntries(GROUP_KEYS.map(k => [k, 0]))
    dues.default = 0
    const totalDues = () => Object.values(dues).reduce((s, v) => s + v, 0)

    for (const row of merged) {
      if (row.row_type === 'income') {
        bankBal = r2(bankBal + row.amount)
        continue
      }

      if (row.category === 'Credit Card Bill') {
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

      const stampedRow = { ...row, account_bal: bankBal, credit_dues_total: r2(totalDues()) }
      for (const g of GROUP_KEYS) stampedRow[`credit_dues_${g}`] = r2(dues[g] ?? 0)
      allStamped.push(stampedRow)
    }
  }

  let visible = allStamped
  if (category) visible = visible.filter(r => r.category === category)
  if (mode)     visible = visible.filter(r => r.payment_mode === mode)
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
