import XLSX from 'xlsx'
import { parse, isValid, format } from 'date-fns'

// Category labels that should be treated as income rather than expense even
// when they appear in the expense columns of a legacy sheet layout. Match is
// case-insensitive substring against the imported category text.
const INCOME_CATEGORY_PATTERNS = [
  /salary/i, /paycheck/i, /refund/i, /cashback/i, /dividend/i,
  /investment\s*return/i, /\bgift\b/i, /from\s*friends/i,
]
const isIncomeCategory = (c) => !!c && INCOME_CATEGORY_PATTERNS.some(re => re.test(c))

// Optional category-rename map. Source label → target label. Lets a self-hoster
// rewrite ambiguous sheet labels (e.g. the literal string "New Expense" that
// some Excel templates use as a placeholder) into something meaningful for
// their own data, WITHOUT shipping that mapping in the public codebase.
//
//   .env example:
//   CATEGORY_ALIASES={"New Expense":"Bike","Other 1":"Subscriptions"}
let CATEGORY_ALIASES = {}
try {
  if (process.env.CATEGORY_ALIASES) {
    const parsed = JSON.parse(process.env.CATEGORY_ALIASES)
    if (parsed && typeof parsed === 'object') CATEGORY_ALIASES = parsed
  }
} catch { /* malformed env — fall back to no aliasing */ }

function parseSheetDate(raw, sheetYear, sheetMonth) {
  if (!raw) return null
  let d
  if (typeof raw === 'number') {
    d = XLSX.SSF.parse_date_code(raw)
    if (!d) return null
    d = new Date(d.y, d.m - 1, d.d)
  } else if (typeof raw === 'string') {
    const fmts = ['dd-MM-yyyy', 'yyyy-MM-dd', 'MM/dd/yyyy', 'dd/MM/yyyy']
    for (const fmt of fmts) {
      const p = parse(raw.trim(), fmt, new Date())
      if (isValid(p)) { d = p; break }
    }
  } else if (raw instanceof Date) {
    d = raw
  }
  if (!d || !isValid(d)) return null

  // Fix wrong-year dates: if parsed year differs from sheet year by ≤1, correct it
  if (Math.abs(d.getFullYear() - sheetYear) <= 1 && d.getFullYear() !== sheetYear) {
    d.setFullYear(sheetYear)
  }
  return format(d, 'yyyy-MM-dd')
}

function normalizeCategory(cat) {
  if (!cat) return 'Misc'
  const trimmed = String(cat).trim()
  // Apply env-configured rename map (e.g. "New Expense" → "Bike").
  if (Object.prototype.hasOwnProperty.call(CATEGORY_ALIASES, trimmed)) {
    return String(CATEGORY_ALIASES[trimmed]).trim() || trimmed
  }
  return trimmed
}

function normalizePaymentMode(mode) {
  if (!mode) return 'Other'
  // Pass through whatever the sheet has — the running-balance walker uses a
  // regex to spot credit-card modes, so we don't want to collapse names like
  // "Scapia Visa" or "Rupay Credit" into a generic bucket that loses identity.
  return String(mode).trim().slice(0, 32) || 'Other'
}

function sheetNameToYearMonth(name) {
  const monthMap = {
    jan:1, feb:2, mar:3, apr:4, may:5, jun:6,
    jul:7, aug:8, sep:9, oct:10, nov:11, dec:12,
    january:1, february:2, march:3, april:4, june:6,
    july:7, august:8, september:9, october:10, november:11, december:12,
  }
  const m = name.trim().match(/^([A-Za-z]+)[\s\-_](\d{2,4})$/)
  if (!m) return null
  const mon = monthMap[m[1].toLowerCase()]
  const yr  = m[2].length === 2 ? 2000 + parseInt(m[2]) : parseInt(m[2])
  if (!mon) return null
  return { year: yr, month: mon, key: `${yr}-${String(mon).padStart(2,'0')}` }
}

/**
 * Wipe all transactional data so a fresh import replaces it cleanly.
 * Budgets, recurring templates, stock holdings and MF holdings are preserved.
 */
export function wipeTransactionalData(db) {
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM expenses').run()
    db.prepare('DELETE FROM income').run()
    db.prepare('DELETE FROM monthly_balance').run()
    // Reset autoincrement counters so IDs start fresh
    try { db.prepare("DELETE FROM sqlite_sequence WHERE name IN ('expenses','income','monthly_balance')").run() } catch {}
  })
  tx()
}

/**
 * Synchronous on purpose: the import route runs it inside one transaction with wipeTransactionalData, so a bad
 * file rolls everything back. `source` is the uploaded Buffer (or a file path, for scripts).
 */
export function importXlsx(db, source, { crypto } = {}) {
  const enc = (s) => crypto ? crypto.encrypt(s) : s
  const opts = { cellDates: false, raw: true }
  const wb = Buffer.isBuffer(source) ? XLSX.read(source, { ...opts, type: 'buffer' }) : XLSX.readFile(source, opts)
  let totalExpenses = 0, totalIncome = 0, totalBalance = 0
  const expCatSet = new Set(), incCatSet = new Set()

  const insertExp = db.prepare(`
    INSERT OR IGNORE INTO expenses
      (date, amount, description, category, payment_mode, is_credit, month_key, source)
    VALUES (@date, @amount, @description, @category, @payment_mode, @is_credit, @month_key, 'import')
  `)
  const insertInc = db.prepare(`
    INSERT OR IGNORE INTO income
      (date, amount, description, category, month_key, source)
    VALUES (@date, @amount, @description, @category, @month_key, 'import')
  `)
  const upsertBal = db.prepare(`
    INSERT INTO monthly_balance (month_key, opening_bal, closing_bal, total_expense, total_income, credit_dues)
    VALUES (@month_key, @opening_bal, @closing_bal, @total_expense, @total_income, @credit_dues)
    ON CONFLICT(month_key) DO UPDATE SET
      closing_bal   = excluded.closing_bal,
      total_expense = excluded.total_expense,
      total_income  = excluded.total_income,
      credit_dues   = excluded.credit_dues
  `)

  const doImport = db.transaction(() => {
    for (const sheetName of wb.SheetNames) {
      const ym = sheetNameToYearMonth(sheetName)
      if (!ym) { console.warn('Skipping sheet:', sheetName); continue }

      const ws   = wb.Sheets[sheetName]
      const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null })

      let openingBal = 0, closingBal = 0, lastCreditDues = 0
      let sheetExpenses = 0, sheetIncome = 0

      // Actual column layout (0-based):
      // Expenses: A(0)=date, B(1)=amount, C(2)=description, D(3)=category, E(4)=payment_mode
      // Income:   G(6)=date, H(7)=amount, I(8)=description, J(9)=category
      // Balance:  L(11)=running balance
      // Credit:   N(13)=credit dues
      // Row index 3 = header/rollover row: H(7) = opening balance
      for (let i = 3; i < rows.length; i++) {
        const row = rows[i]
        if (!row || row.every(c => c === null || c === '')) continue

        // Opening balance from the rollover row (row index 3)
        if (i === 3) {
          openingBal = parseFloat(row[7]) || parseFloat(row[11]) || 0
        }

        // Running balance col L(11) — track last valid value as closing
        const bal = parseFloat(row[11])
        if (!isNaN(bal) && bal > 0) closingBal = bal

        // Credit dues col N(13)
        const creditVal = parseFloat(row[13])
        if (!isNaN(creditVal) && creditVal > 0) lastCreditDues = creditVal

        // --- Expense columns A-E ---
        const expRawDate = row[0]
        const expAmount  = parseFloat(row[1])
        const expDesc    = row[2] ? String(row[2]).trim() : null
        const expCat     = normalizeCategory(row[3])
        const expMode    = normalizePaymentMode(row[4])

        if (expRawDate && expDesc && !isNaN(expAmount) && expAmount > 0) {
          const date = parseSheetDate(expRawDate, ym.year, ym.month)
          if (date) {
            if (isIncomeCategory(expCat)) {
              insertInc.run({ date, amount: expAmount, description: enc(expDesc), category: expCat, month_key: ym.key })
              sheetIncome += expAmount
              incCatSet.add(expCat)
            } else {
              insertExp.run({ date, amount: expAmount, description: enc(expDesc), category: expCat, payment_mode: expMode, is_credit: 0, month_key: ym.key })
              sheetExpenses += expAmount
              expCatSet.add(expCat)
            }
          }
        }

        // --- Income columns G-J (can appear on the same row as an expense) ---
        const incRawDate = row[6]
        const incAmount  = parseFloat(row[7])
        const incDesc    = row[8] ? String(row[8]).trim() : null
        const incCat     = normalizeCategory(row[9])

        if (incRawDate && incDesc && !isNaN(incAmount) && incAmount > 0
            && incDesc !== 'Last Month Rollover') {
          const date = parseSheetDate(incRawDate, ym.year, ym.month)
          if (date) {
            insertInc.run({ date, amount: incAmount, description: enc(incDesc), category: incCat, month_key: ym.key })
            sheetIncome += incAmount
            incCatSet.add(incCat)
          }
        }
      }

      upsertBal.run({
        month_key:     ym.key,
        opening_bal:   openingBal,
        closing_bal:   closingBal,
        total_expense: sheetExpenses,
        total_income:  sheetIncome,
        credit_dues:   lastCreditDues,
      })

      totalExpenses += sheetExpenses
      totalIncome   += sheetIncome
      totalBalance++
    }
  })

  doImport()
  return {
    sheets: totalBalance,
    totalExpenses,
    totalIncome,
    expenseCategories: [...expCatSet],
    incomeCategories:  [...incCatSet],
  }
}
