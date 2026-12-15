/**
 * chatContext.js
 * Enriches a chat message with real DB data before forwarding to the LLM.
 * Parses the user's query for: date range, category intent, and query type.
 * Returns a structured context string the LLM can reason over directly.
 */
import { cardStatus } from './cards.js'

// ---------------------------------------------------------------------------
// Category synonym map — maps natural-language keywords to the substrings the
// user's actual category names probably contain. The matcher uses case-
// insensitive substring matching against the user's own categories, so the
// list works for any category vocabulary without needing to know them up
// front. Add or override via env (CATEGORY_SYNONYMS as JSON) if needed.
// ---------------------------------------------------------------------------
const DEFAULT_SYNONYMS = {
  food:       ['food', 'meal', 'lunch', 'dinner', 'snack'],
  grocery:    ['grocer', 'super', 'market'],
  groceries:  ['grocer'],
  rent:       ['rent'],
  travel:     ['travel', 'trip', 'taxi', 'uber', 'ride'],
  fuel:       ['fuel', 'petrol', 'gas'],
  bills:      ['bill', 'utility', 'electric', 'internet', 'phone'],
  utilities:  ['utility', 'electric', 'gas', 'water'],
  family:     ['family', 'parent'],
  shopping:   ['shopping', 'clothes', 'apparel'],
  personal:   ['personal'],
  investment: ['invest'],
  investments:['invest'],
  loan:       ['loan'],
  loans:      ['loan'],
  credit:     ['credit card'],
  misc:       ['misc', 'other'],
  entertainment: ['entertain', 'movie', 'subscription'],
}
let CATEGORY_GROUPS = DEFAULT_SYNONYMS
try {
  if (process.env.CATEGORY_SYNONYMS) {
    const parsed = JSON.parse(process.env.CATEGORY_SYNONYMS)
    if (parsed && typeof parsed === 'object') CATEGORY_GROUPS = parsed
  }
} catch { /* malformed env — fall back to defaults */ }

// Keywords that suggest "all categories" / overview queries
const OVERVIEW_WORDS = ['all', 'every', 'total', 'overall', 'overview', 'spending', 'spend', 'spent', 'expense', 'expenses', 'breakdown', 'summary']

// ---------------------------------------------------------------------------
// Date range parser — handles "after Aug 2025", "since Jan 2026", "in 2025",
//   "last 3 months", "this year", "between X and Y", specific month like "March 2026"
// ---------------------------------------------------------------------------
const MONTH_NAMES = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
  january: '01', february: '02', march: '03', april: '04',
  june: '06', july: '07', august: '08', september: '09',
  october: '10', november: '11', december: '12',
}

function parseMonthYear(word, yearHint) {
  const lw = word.toLowerCase()
  const mo = MONTH_NAMES[lw]
  if (!mo) return null
  const yr = yearHint || new Date().getFullYear()
  return `${yr}-${mo}`
}

function extractDateRange(msg) {
  const lower = msg.toLowerCase()
  const today = new Date()
  const todayKey = today.toISOString().slice(0, 7)

  // "this month" — check FIRST to avoid greedy month+year match below
  if (lower.includes('this month')) {
    return { from: todayKey, to: todayKey, label: 'this month' }
  }

  // "last month" / "previous month"
  if (/\b(last month|previous month|prev month)\b/.test(lower)) {
    const d = new Date(today); d.setMonth(d.getMonth() - 1)
    return { from: d.toISOString().slice(0, 7), to: d.toISOString().slice(0, 7), label: 'last month' }
  }

  // "this year" / "this financial year"
  if (lower.includes('this year') || lower.includes('this fy') || lower.includes('financial year')) {
    const fiscalStart = today.getMonth() >= 3 ? `${today.getFullYear()}-04` : `${today.getFullYear() - 1}-04`
    return { from: fiscalStart, to: todayKey, label: 'this financial year' }
  }

  // "last N months"
  const lastNMatch = lower.match(/last\s+(\d+)\s+months?/)
  if (lastNMatch) {
    const n = parseInt(lastNMatch[1])
    const from = new Date(today)
    from.setMonth(from.getMonth() - n + 1)
    return { from: from.toISOString().slice(0, 7), to: todayKey, label: `last ${n} months` }
  }

  // "from/since/after MONTH YEAR [till date|till now|to date|to now]"
  const sinceMatch = lower.match(/(?:after|since|from)\s+([a-z]+)\s+(\d{4})/)
  if (sinceMatch) {
    const mo = MONTH_NAMES[sinceMatch[1]]
    const yr = sinceMatch[2]
    if (mo) return { from: `${yr}-${mo}`, to: todayKey, label: `${sinceMatch[1]} ${yr} onwards` }
  }

  // "MONTH YEAR till date / till now / to date / to now / up to today"
  const tillDateMatch = lower.match(/([a-z]+)\s+(\d{4})\s+(?:till|until|to|up\s+to)\s+(?:date|now|today)/)
  if (tillDateMatch) {
    const mo = MONTH_NAMES[tillDateMatch[1]]
    const yr = tillDateMatch[2]
    if (mo) return { from: `${yr}-${mo}`, to: todayKey, label: `${tillDateMatch[1]} ${yr} till date` }
  }

  // "in 2025" / "during 2025"
  const yearMatch = lower.match(/\b(20\d{2})\b/)
  if (yearMatch && !lower.match(/after|since|from|last|before/)) {
    const yr = yearMatch[1]
    return { from: `${yr}-01`, to: `${yr}-12`, label: `year ${yr}` }
  }

  // Specific "March 2026" / "in March 2026"
  const specificMonth = lower.match(/(?:in\s+|for\s+)?([a-z]+)\s+(20\d{2})/)
  if (specificMonth) {
    const mo = MONTH_NAMES[specificMonth[1]]
    if (mo) return { from: `${specificMonth[2]}-${mo}`, to: `${specificMonth[2]}-${mo}`, label: `${specificMonth[1]} ${specificMonth[2]}` }
  }

  return null // no date filter — all time
}

// ---------------------------------------------------------------------------
// Category intent extractor
// ---------------------------------------------------------------------------
function extractCategories(msg, allCategories = []) {
  const lower = msg.toLowerCase()
  const matched = new Set()
  const matchedKeys = []
  const catLower = allCategories.map(c => c.toLowerCase())

  for (const [key, patterns] of Object.entries(CATEGORY_GROUPS)) {
    const re = new RegExp(`(?<![a-z])${key.replace(/_/g, '[\\s_]')}(?![a-z])`)
    if (!re.test(lower)) continue
    matchedKeys.push(key)
    // Find the user's actual categories that match any of the synonym patterns.
    const pats = Array.isArray(patterns) ? patterns : [patterns]
    for (const p of pats) {
      const needle = String(p).toLowerCase()
      for (let i = 0; i < catLower.length; i++) {
        if (catLower[i].includes(needle)) matched.add(allCategories[i])
      }
    }
  }

  // Detect exclusion phrasing — "what else apart from X", "other than Y",
  // "except Z". In that case the matched categories must be EXCLUDED from the
  // results, not used as the scope. (Previously these were treated as the scope,
  // so "apart from Bills" wrongly returned ONLY Bills.)
  const isExclusion = /\b(apart from|other than|aside from|besides|except(?:ing)?|excluding|not including|without)\b/i.test(lower)

  if (matched.size > 0) {
    if (isExclusion) {
      const ex = [...matched]
      return { categories: null, excludeCategories: ex, label: `all except ${ex.join(', ')}` }
    }
    return { categories: [...matched], excludeCategories: [], label: matchedKeys.join(', ') }
  }

  for (const w of OVERVIEW_WORDS) {
    if (lower.includes(w)) return { categories: null, excludeCategories: [], label: 'all categories' }
  }

  return { categories: null, excludeCategories: [], label: 'all categories' }
}

// ---------------------------------------------------------------------------
// Main enrichment function
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Whole-app snapshot sent with every chat: holdings, people, trends, budgets,
// recurring and the wealth plan, so the assistant can answer about any screen.
// Names and amounts only; never folio numbers, account ids or broker details.
// ---------------------------------------------------------------------------
const inr = n => `${n < 0 ? '-' : ''}₹${Math.abs(Math.round(n || 0)).toLocaleString('en-IN')}`
const pct = (cur, inv) => (inv > 0 ? `${((cur - inv) / inv * 100).toFixed(1)}%` : 'n/a')

export function buildHoldingsContext(db, crypto) {
  const has = t => db.prepare(`SELECT 1 FROM sqlite_master WHERE type='table' AND name=?`).get(t)
  const lines = []
  const classes = []

  if (has('stock_holdings')) {
    const rows = db.prepare(`SELECT symbol, company_name, quantity, avg_buy_price, current_price, invested_amt, current_value
                             FROM stock_holdings ORDER BY current_value DESC`).all()
    if (crypto) crypto.decryptRows(rows, ['company_name'])
    if (rows.length) {
      let inv = 0, cur = 0
      lines.push('--- STOCKS (symbol | qty | avg buy | price | invested | value | P&L) ---')
      for (const r of rows) {
        const i = r.invested_amt ?? r.quantity * r.avg_buy_price
        const c = r.current_value ?? (r.current_price != null ? r.quantity * r.current_price : i)
        inv += i; cur += c
        lines.push(`  ${r.symbol}${r.company_name ? ` (${r.company_name})` : ''} | ${r.quantity} | ${inr(r.avg_buy_price)} | ${r.current_price != null ? inr(r.current_price) : 'no price'} | ${inr(i)} | ${inr(c)} | ${inr(c - i)} (${pct(c, i)})`)
      }
      classes.push(['Stocks', inv, cur])
    }
  }

  if (has('mf_holdings')) {
    const rows = db.prepare(`SELECT fund_name, invested_amt, current_value, xirr FROM mf_holdings ORDER BY current_value DESC`).all()
    if (crypto) crypto.decryptRows(rows, ['fund_name'])
    if (rows.length) {
      let inv = 0, cur = 0
      lines.push('--- MUTUAL FUNDS (fund | invested | value | P&L | XIRR) ---')
      for (const r of rows) {
        const i = r.invested_amt || 0, c = r.current_value ?? i
        inv += i; cur += c
        lines.push(`  ${r.fund_name} | ${inr(i)} | ${inr(c)} | ${inr(c - i)} (${pct(c, i)})${r.xirr != null ? ` | ${r.xirr.toFixed(1)}%` : ''}`)
      }
      classes.push(['Mutual funds', inv, cur])
    }
  }

  if (has('rsu_holdings')) {
    // One row per vest lot; grouped by symbol. Cost = vest price x vest-day USD/INR, value = live price x live USD/INR.
    const rows = db.prepare(`SELECT symbol, SUM(quantity) qty, SUM(quantity * vest_price * vest_fx) inv,
                                    SUM(quantity * COALESCE(current_price, vest_price) * COALESCE(fx_rate, vest_fx)) cur
                             FROM rsu_holdings GROUP BY symbol ORDER BY cur DESC`).all()
    if (rows.length) {
      let inv = 0, cur = 0
      lines.push('--- RSUs (symbol | shares | cost basis | value | P&L) ---')
      for (const r of rows) {
        inv += r.inv; cur += r.cur
        lines.push(`  ${r.symbol} | ${r.qty} | ${inr(r.inv)} | ${inr(r.cur)} | ${inr(r.cur - r.inv)} (${pct(r.cur, r.inv)})`)
      }
      classes.push(['RSUs', inv, cur])
    }
  }

  if (has('other_assets')) {
    const rows = db.prepare(`SELECT kind, name, invested, current_value, monthly_contribution, maturity_date FROM other_assets ORDER BY current_value DESC`).all()
    if (crypto) crypto.decryptRows(rows, ['name'])
    if (rows.length) {
      let inv = 0, cur = 0
      lines.push('--- OTHER ASSETS (kind | name | invested | value | monthly | matures) ---')
      for (const r of rows) {
        inv += r.invested ?? r.current_value; cur += r.current_value
        lines.push(`  ${r.kind} | ${r.name} | ${r.invested != null ? inr(r.invested) : '-'} | ${inr(r.current_value)} | ${r.monthly_contribution ? inr(r.monthly_contribution) : '-'} | ${r.maturity_date || '-'}`)
      }
      classes.push(['Other assets', inv, cur])
    }
  }

  if (!classes.length) return '\n=== HOLDINGS ===\n  (no investments recorded)\n'
  const total = classes.reduce((a, [, , c]) => a + c, 0)
  const alloc = classes.map(([n, i, c]) => `  ${n}: ${inr(c)} (${(c / total * 100).toFixed(1)}% of portfolio), invested ${inr(i)}, P&L ${pct(c, i)}`)
  return `
=== HOLDINGS (current snapshot, prices as last refreshed) ===
Portfolio value: ${inr(total)}
--- ALLOCATION ---
${alloc.join('\n')}
${lines.join('\n')}
`
}

const NOT_SPEND = ['Investments', 'Investment', 'Self Transfer', 'Credit Card Bill']
const thisMonth = () => new Date().toISOString().slice(0, 7)

/** Last 12 months: income, real spend (transfers and investments excluded), savings rate. */
export function buildTrendsContext(db) {
  const q = NOT_SPEND.map(() => '?').join(',')
  const spend = Object.fromEntries(db.prepare(`SELECT month_key m, SUM(amount) t FROM expenses WHERE category NOT IN (${q})
    GROUP BY month_key ORDER BY month_key DESC LIMIT 12`).all(...NOT_SPEND).map(r => [r.m, r.t]))
  const income = Object.fromEntries(db.prepare(`SELECT month_key m, SUM(amount) t FROM income GROUP BY month_key ORDER BY month_key DESC LIMIT 12`)
    .all().map(r => [r.m, r.t]))
  const months = [...new Set([...Object.keys(spend), ...Object.keys(income)])].sort().slice(-12)
  if (!months.length) return ''
  const rows = months.map(m => {
    const i = income[m] || 0, sp = spend[m] || 0
    return `  ${m}: income ${inr(i)} | spend ${inr(sp)} | saved ${inr(i - sp)}${i > 0 ? ` (${((i - sp) / i * 100).toFixed(0)}%)` : ''}`
  })
  return `
=== TRENDS (monthly; spend excludes ${NOT_SPEND.join(', ')}) ===
${rows.join('\n')}
`
}

/** Open loans (net per person) and unsettled split shares. */
export function buildPeopleContext(db, crypto) {
  const loans = db.prepare(`SELECT person, direction, amount, amount_paid, date FROM loans WHERE settled = 0`).all()
  if (crypto) crypto.decryptRows(loans, ['person'])
  const net = {}
  for (const l of loans) {
    const due = l.amount - (l.amount_paid || 0)
    if (due <= 0) continue
    const k = l.person
    net[k] = net[k] || { owes: 0, iOwe: 0, since: l.date }
    if (l.direction === 'lent') net[k].owes += due; else net[k].iOwe += due
    if (l.date < net[k].since) net[k].since = l.date
  }
  const splits = db.prepare(`SELECT p.name, s.description, s.paid_by, p.share - COALESCE(p.amount_paid, 0) due
    FROM split_participants p JOIN splits s ON s.id = p.split_id
    WHERE p.settled = 0 AND s.settled = 0 AND lower(p.name) != 'me'`).all().filter(r => r.due > 0)
  if (!Object.keys(net).length && !splits.length) return ''
  const loanLines = Object.entries(net).sort((a, b) => (b[1].owes + b[1].iOwe) - (a[1].owes + a[1].iOwe)).map(([p, v]) =>
    `  ${p}: ${v.owes ? `owes you ${inr(v.owes)}` : ''}${v.owes && v.iOwe ? ', ' : ''}${v.iOwe ? `you owe ${inr(v.iOwe)}` : ''} (oldest open since ${v.since})`)
  const splitLines = splits.map(r => `  ${r.name} owes ${inr(r.due)} for "${r.description}"${r.paid_by && r.paid_by !== 'me' ? ` (paid by ${r.paid_by})` : ''}`)
  return `
=== PEOPLE (open loans and splits) ===
${loanLines.length ? '--- LOANS ---\n' + loanLines.join('\n') : ''}
${splitLines.length ? '--- SPLITS ---\n' + splitLines.join('\n') : ''}
`
}

/** Budgets vs this month, recurring payments, wealth goal and net-worth history. */
/** Short facts for the chat's personal opening lines: this month so far, last month, cards. */
export function buildGreetingFacts(db, crypto) {
  const q = NOT_SPEND.map(() => '?').join(',')
  const now = new Date(), m = thisMonth()
  const prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7)
  const total = mk => db.prepare(`SELECT COALESCE(SUM(amount), 0) t FROM expenses WHERE month_key = ? AND category NOT IN (${q})`).get(mk, ...NOT_SPEND).t
  const cats = db.prepare(`SELECT category, SUM(amount) t FROM expenses WHERE month_key = ? AND category NOT IN (${q})
    GROUP BY category ORDER BY t DESC LIMIT 3`).all(m, ...NOT_SPEND)
  const big = db.prepare(`SELECT description, amount, category FROM expenses WHERE month_key = ? AND category NOT IN (${q})
    ORDER BY amount DESC LIMIT 1`).get(m, ...NOT_SPEND)
  if (big && crypto) crypto.decryptRows([big], ['description'])
  const out = [
    `Spend so far this month (day ${now.getUTCDate()}): ${inr(total(m))}`,
    `Last month's spend: ${inr(total(prev))}`,
  ]
  if (cats.length) out.push(`Top categories this month: ${cats.map(c => `${c.category} ${inr(c.t)}`).join(', ')}`)
  if (big) out.push(`Biggest single spend this month: ${inr(big.amount)} on "${String(big.description || big.category).slice(0, 40)}" (${big.category})`)
  try {
    const { cards } = cardStatus(db, crypto)
    if (cards.length) out.push(`Credit card outstanding: ${cards.map(c => `${c.label} ${inr(c.outstanding)}`).join(', ')}`)
  } catch {}
  return out.join('\n')
}

export function buildCardsContext(db, crypto) {
  const { cards } = cardStatus(db, crypto)
  if (!cards.length) return ''
  const total = cards.reduce((a, c) => a + c.outstanding, 0)
  return `
=== CREDIT CARD DUES (live; billed = last statement minus payments since, unbilled = spends since) ===
${cards.map(c => `  ${c.label}: outstanding ${inr(c.outstanding)} | billed due ${inr(c.billed_due)} by ${c.due_date} (${c.status.replace('_', ' ')}) | unbilled ${inr(c.unbilled)} | last statement ${c.last_statement_date} for ${inr(c.statement_amount)}, paid since ${inr(c.paid_since_statement)}`).join('\n')}
  Total outstanding across cards: ${inr(total)}
`
}

export function buildPlanningContext(db, crypto) {
  const m = thisMonth()
  const out = []
  const budgets = db.prepare(`SELECT b.category, b.monthly_limit lim,
      COALESCE((SELECT SUM(amount) FROM expenses e WHERE e.category = b.category AND e.month_key = ?), 0) spent
    FROM budgets b ORDER BY spent / b.monthly_limit DESC`).all(m)
  if (budgets.length) out.push(`--- BUDGETS (${m}) ---\n` + budgets.map(b =>
    `  ${b.category}: ${inr(b.spent)} of ${inr(b.lim)} (${(b.spent / b.lim * 100).toFixed(0)}%)`).join('\n'))

  const rec = db.prepare(`SELECT * FROM recurring_templates WHERE active = 1 ORDER BY amount DESC`).all()
  if (crypto) crypto.decryptRows(rec, ['name'])
  if (rec.length) out.push(`--- RECURRING (monthly, total ${inr(rec.reduce((a, r) => a + r.amount, 0))}) ---\n` + rec.map(r =>
    `  ${r.name}: ${inr(r.amount)} | ${r.category} | day ${r.day_of_month ?? '-'} | ${r.last_paid_month === m ? 'paid this month' : 'not yet paid this month'}`).join('\n'))

  const plan = db.prepare(`SELECT value FROM user_settings WHERE key = 'goal_plan'`).get()
  if (plan) {
    const g = JSON.parse(plan.value)
    out.push(`--- WEALTH GOAL ---\n  ${g.goal_name}: target ${inr(g.target_corpus)} by age ${g.goal_age} (now ${g.current_age}), plan started ${g.start_month} over ${g.months} months
  Monthly SIP: equity ${inr(g.sip_equity)}, debt ${inr(g.sip_debt)}, gold ${inr(g.sip_gold)}; step-up ${g.stepup_pct}%/yr
  Target allocation: equity ${g.target_equity_pct}%, debt ${g.target_debt_pct}%, gold ${g.target_gold_pct}%; assumed returns equity ${g.equity_return}%, debt ${g.debt_return}%, gold ${g.gold_return}%`)
  }

  const snaps = db.prepare(`SELECT date, total FROM networth_snapshots ORDER BY date DESC LIMIT 400`).all()
  if (snaps.length) {
    const byMonth = {}
    for (const s of snaps) byMonth[s.date.slice(0, 7)] ??= s   // latest snapshot per month
    out.push('--- NET WORTH HISTORY (latest per month) ---\n' + Object.values(byMonth).slice(0, 12).reverse()
      .map(s => `  ${s.date}: ${inr(s.total)}`).join('\n'))
  }
  return out.length ? `\n=== PLANNING ===\n${out.join('\n')}\n` : ''
}

export function buildChatContext(db, message, { crypto } = {}) {
  const dateRange  = extractDateRange(message)
  // We need the user's actual category vocabulary up front so the keyword
  // matcher can resolve synonyms like "food" → whatever categories the user
  // actually has (e.g. "Restaurants", "Groceries", etc).
  const allCategoriesEarly = db.prepare(
    `SELECT DISTINCT category FROM expenses ORDER BY category`,
  ).all().map(r => r.category)
  const catIntent  = extractCategories(message, allCategoriesEarly)
  const lower      = message.toLowerCase()

  // --- Exclusion handling -------------------------------------------------
  // Categories to omit from overview/top results. Two sources:
  //  (a) explicit user intent ("apart from Bills") resolved by extractCategories
  //  (b) auto-exclude of credit-card-bill / card-payment categories for
  //      "top / heaviest / most" style queries — those are pass-through bill
  //      payments, not real spend categories.
  const billCategories = allCategoriesEarly.filter(c =>
    /credit\s*card\s*bill|cc\s*bill|card\s*payment/i.test(c),
  )
  const wantsTop = /\b(heaviest|biggest|top|most|highest|largest|main)\b/i.test(lower)
  const explicitExclude = (!catIntent.categories && catIntent.excludeCategories)
    ? catIntent.excludeCategories : []
  const autoExclude = (!catIntent.categories && wantsTop && !explicitExclude.length)
    ? billCategories : []
  const excludeList   = [...new Set([...explicitExclude, ...autoExclude])]
  const excludeFilter = excludeList.length
    ? `AND category NOT IN (${excludeList.map(() => '?').join(',')})`
    : ''
  const excludeParams = excludeList

  // --- 1. Category spend breakdown ---
  let catRows
  const dateFilter = dateRange ? `AND month_key >= ? AND month_key <= ?` : ''
  const dateParams = dateRange ? [dateRange.from, dateRange.to] : []

  if (catIntent.categories) {
    const placeholders = catIntent.categories.map(() => '?').join(',')
    catRows = db.prepare(`
      SELECT category,
             SUM(amount) as total,
             COUNT(*) as txn_count,
             ROUND(AVG(amount), 0) as avg_amount,
             MAX(amount) as max_amount,
             month_key
      FROM expenses
      WHERE category IN (${placeholders}) ${dateFilter}
      GROUP BY category, month_key
      ORDER BY month_key ASC, total DESC
    `).all(...catIntent.categories, ...dateParams)
  } else {
    catRows = db.prepare(`
      SELECT category,
             SUM(amount) as total,
             COUNT(*) as txn_count,
             ROUND(AVG(amount), 0) as avg_amount,
             MAX(amount) as max_amount,
             month_key
      FROM expenses
      WHERE 1=1 ${dateFilter} ${excludeFilter}
      GROUP BY category, month_key
      ORDER BY month_key ASC, total DESC
    `).all(...dateParams, ...excludeParams)
  }

  // --- 2. Monthly totals for selected categories ---
  let monthlyTotals
  if (catIntent.categories) {
    const placeholders = catIntent.categories.map(() => '?').join(',')
    monthlyTotals = db.prepare(`
      SELECT month_key,
             SUM(amount) as total,
             COUNT(*) as txn_count
      FROM expenses
      WHERE category IN (${placeholders}) ${dateFilter}
      GROUP BY month_key
      ORDER BY month_key ASC
    `).all(...catIntent.categories, ...dateParams)
  } else {
    monthlyTotals = db.prepare(`
      SELECT month_key,
             SUM(amount) as total,
             COUNT(*) as txn_count
      FROM expenses
      WHERE 1=1 ${dateFilter} ${excludeFilter}
      GROUP BY month_key
      ORDER BY month_key ASC
    `).all(...dateParams, ...excludeParams)
  }

  // --- 3. Overall grand total for context ---
  const grandTotal = catRows.reduce((s, r) => s + r.total, 0)

  // --- 4. Top transactions (largest in the period/categories) ---
  let topTxns
  if (catIntent.categories) {
    const placeholders = catIntent.categories.map(() => '?').join(',')
    topTxns = db.prepare(`
      SELECT date, amount, description, category, month_key
      FROM expenses
      WHERE category IN (${placeholders}) ${dateFilter}
      ORDER BY amount DESC
      LIMIT 5
    `).all(...catIntent.categories, ...dateParams)
  } else {
    topTxns = db.prepare(`
      SELECT date, amount, description, category, month_key
      FROM expenses
      WHERE 1=1 ${dateFilter} ${excludeFilter}
      ORDER BY amount DESC
      LIMIT 5
    `).all(...dateParams, ...excludeParams)
  }
  // descriptions live encrypted at rest — decrypt before formatting context.
  if (crypto) crypto.decryptRows(topTxns, ['description'])

  // --- 5. Income in the same period (for savings context) ---
  const incomeTotal = db.prepare(`
    SELECT COALESCE(SUM(amount), 0) as total
    FROM income
    WHERE 1=1 ${dateFilter}
  `).get(...dateParams).total

  // --- 6. All distinct categories in DB (helps LLM know what exists) ---
  const allCategories = allCategoriesEarly

  // --- 6b. DAY-OF-WEEK + WEEKEND/WEEKDAY split ---
  // Triggered when the user mentions weekend, weekday, day-of-week, or a
  // specific day. SQLite's strftime('%w', date) returns 0=Sun…6=Sat. We
  // always compute this when the message hints at it, so the LLM never has
  // to say "no data" again.
  const wantsDayPattern = /\b(weekend|weekday|saturday|sunday|monday|tuesday|wednesday|thursday|friday|day[- ]of[- ]week|which day|what day|days?\b)/i.test(message)
  let dayBreakdown = null
  if (wantsDayPattern) {
    const dayRows = (catIntent.categories
      ? db.prepare(`
          SELECT strftime('%w', date) as dow,
                 SUM(amount) as total,
                 COUNT(*) as txn_count
          FROM expenses
          WHERE category IN (${catIntent.categories.map(() => '?').join(',')}) ${dateFilter}
            AND date IS NOT NULL
          GROUP BY dow ORDER BY dow
        `).all(...catIntent.categories, ...dateParams)
      : db.prepare(`
          SELECT strftime('%w', date) as dow,
                 SUM(amount) as total,
                 COUNT(*) as txn_count
          FROM expenses
          WHERE 1=1 ${dateFilter} ${excludeFilter} AND date IS NOT NULL
          GROUP BY dow ORDER BY dow
        `).all(...dateParams, ...excludeParams))

    const DAY_NAMES = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat']
    const byDay = DAY_NAMES.map((name, i) => {
      const row = dayRows.find(r => parseInt(r.dow) === i)
      return { day: name, dow: i, total: row?.total ?? 0, count: row?.txn_count ?? 0 }
    })
    const weekendTotal = byDay[0].total + byDay[6].total
    const weekdayTotal = byDay[1].total + byDay[2].total + byDay[3].total + byDay[4].total + byDay[5].total
    const weekendTxns  = byDay[0].count + byDay[6].count
    const weekdayTxns  = byDay[1].count + byDay[2].count + byDay[3].count + byDay[4].count + byDay[5].count
    const allTotal     = weekendTotal + weekdayTotal
    const heaviest     = byDay.reduce((m, d) => d.total > (m?.total ?? 0) ? d : m, null)
    dayBreakdown = {
      byDay, weekendTotal, weekdayTotal, weekendTxns, weekdayTxns, heaviest,
      weekendPct: allTotal > 0 ? (weekendTotal / allTotal) * 100 : 0,
      weekdayPct: allTotal > 0 ? (weekdayTotal / allTotal) * 100 : 0,
    }
  }

  // --- 7. TOP CATEGORIES (ranked, period-scoped) — pre-aggregated so the LLM
  // never has to derive ranking from the per-month grid (where it hallucinates).
  // Honours the unified excludeList (explicit "apart from X" + auto CC-bill
  // exclusion for top/heaviest queries) computed near the top of this function.
  const topCategories = catIntent.categories
    ? null   // user already picked specific categories; the per-cat breakdown above suffices
    : db.prepare(`
        SELECT category,
               SUM(amount) as total,
               COUNT(*) as txn_count
        FROM expenses
        WHERE 1=1 ${dateFilter} ${excludeFilter}
        GROUP BY category
        ORDER BY total DESC
        LIMIT 12
      `).all(...dateParams, ...excludeParams)

  // ---------------------------------------------------------------------------
  // Format context into a structured text block for the LLM
  // ---------------------------------------------------------------------------

  // Pivot catRows into: { category -> { month -> total, txn_count, avg, max } }
  const catPivot = {}
  for (const row of catRows) {
    catPivot[row.category] ??= {}
    catPivot[row.category][row.month_key] = { total: row.total, txn_count: row.txn_count, avg: row.avg_amount, max: row.max_amount }
  }

  const catSummaryLines = []
  for (const [cat, months] of Object.entries(catPivot)) {
    const catTotal    = Object.values(months).reduce((s, v) => s + v.total, 0)
    const catTxnCount = Object.values(months).reduce((s, v) => s + v.txn_count, 0)
    const catAvg      = catTxnCount > 0 ? Math.round(catTotal / catTxnCount) : 0
    // Cap to 6 most-recent months per category to keep context compact
    const monthEntries = Object.entries(months).sort(([a], [b]) => a.localeCompare(b)).slice(-6)
    const monthLines  = monthEntries
      .map(([m, v]) => `    ${m}: ₹${Math.round(v.total).toLocaleString('en-IN')} (${v.txn_count} txns)`)
      .join('\n')
    catSummaryLines.push(
      `  ${cat}: ₹${Math.round(catTotal).toLocaleString('en-IN')} total, ${catTxnCount} txns\n${monthLines}`
    )
  }

  const monthlyLines = monthlyTotals
    .map(r => `  ${r.month_key}: ₹${Math.round(r.total).toLocaleString('en-IN')} (${r.txn_count} txns)`)
    .join('\n')

  const topTxnLines = topTxns
    .map(t => `  ${t.date} | ₹${Math.round(t.amount).toLocaleString('en-IN')} | ${t.category} | ${t.description}`)
    .join('\n')

  const periodLabel = dateRange
    ? `${dateRange.label} (${dateRange.from} to ${dateRange.to})`
    : 'all time'

  const savingsNote = incomeTotal > 0
    ? `Total income in period: ₹${Math.round(incomeTotal).toLocaleString('en-IN')} | Net savings: ₹${Math.round(incomeTotal - grandTotal).toLocaleString('en-IN')}`
    : ''

  // Pre-formatted top-categories block — the LLM should copy these verbatim for
  // "heaviest / top / biggest spend" queries.
  const topCatLines = topCategories
    ? topCategories
        .map((r, i) => `  ${i + 1}. ${r.category}: ₹${Math.round(r.total).toLocaleString('en-IN')} (${r.txn_count} txns)`)
        .join('\n')
    : ''

  const contextBlock = `
=== LIVE TRANSACTION DATA FROM DATABASE ===
Query period  : ${periodLabel}
Category scope: ${catIntent.label} → ${catIntent.categories ? catIntent.categories.join(', ') : 'all'}${excludeList.length ? ` (EXCLUDED: ${excludeList.join(', ')})` : ''}
Grand total   : ₹${Math.round(grandTotal).toLocaleString('en-IN')}
${savingsNote}

VALID DB CATEGORIES (use ONLY these exact names — never invent others):
${allCategories.map(c => '  - ' + c).join('\n')}

${topCategories ? `--- TOP CATEGORIES (ranked${excludeList.length ? `, excluding ${excludeList.join(', ')}` : ', all included'}) ---
${topCatLines}

` : ''}${dayBreakdown ? `--- DAY-OF-WEEK PATTERN (computed from per-transaction dates) ---
  Weekend (Sat+Sun): ₹${Math.round(dayBreakdown.weekendTotal).toLocaleString('en-IN')} (${dayBreakdown.weekendTxns} txns, ${dayBreakdown.weekendPct.toFixed(1)}% of spend)
  Weekday (Mon-Fri): ₹${Math.round(dayBreakdown.weekdayTotal).toLocaleString('en-IN')} (${dayBreakdown.weekdayTxns} txns, ${dayBreakdown.weekdayPct.toFixed(1)}% of spend)
  Heaviest day: ${dayBreakdown.heaviest?.day ?? '—'} at ₹${Math.round(dayBreakdown.heaviest?.total ?? 0).toLocaleString('en-IN')}
  Per-day totals:
${dayBreakdown.byDay.map(d => `    ${d.day}: ₹${Math.round(d.total).toLocaleString('en-IN')} (${d.count} txns)`).join('\n')}

` : ''}--- PER-CATEGORY BREAKDOWN (by month) ---
${catSummaryLines.length ? catSummaryLines.join('\n\n') : '  (no matching transactions found)'}

--- MONTHLY TOTALS (selected categories combined) ---
${monthlyLines || '  (no data)'}

--- TOP 5 INDIVIDUAL TRANSACTIONS ---
${topTxnLines || '  (no data)'}
===========================================`

  // Each section is optional: one failing (old schema, bad row) never blocks the chat.
  const extra = [buildTrendsContext, buildCardsContext, buildHoldingsContext, buildPeopleContext, buildPlanningContext].map(f => {
    try { return f(db, crypto) } catch (e) { console.error(`[chat] ${f.name}:`, e.message); return '' }
  }).join('')

  return {
    contextBlock: contextBlock + extra,
    dateRange,
    catIntent,
    hasData: catRows.length > 0,
  }
}
