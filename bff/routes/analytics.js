import { Router } from 'express'
import { calcMonthClosingFull, getCarriedOpeningBal } from '../services/runningBalance.js'

const PY = () => process.env.PYTHON_BACKEND_URL ?? 'http://localhost:8000'

export function analyticsRouter() {
  const r = Router()

  // Summary for a given month
  r.get('/summary/:month', (req, res) => {
    const db = req.db
    const mk = req.params.month
    const bal = db.prepare('SELECT * FROM monthly_balance WHERE month_key = ?').get(mk)
    const catBreakdown = db.prepare(
      `SELECT category, SUM(amount) as total FROM expenses WHERE month_key = ? GROUP BY category ORDER BY total DESC`,
    ).all(mk)
    const prevMk = getPrevMonth(mk)
    const prevBal = db.prepare('SELECT * FROM monthly_balance WHERE month_key = ?').get(prevMk)

    // Exclude Self Transfer from displayed expense total (it's an inter-account move)
    const totalExp = catBreakdown.filter(c => c.category !== 'Self Transfer').reduce((s, c) => s + c.total, 0)
    const totalInc = db.prepare('SELECT COALESCE(SUM(amount),0) as t FROM income WHERE month_key = ?').get(mk).t
    const savings  = totalInc > 0 ? Math.round((1 - totalExp / totalInc) * 1000) / 10 : 0

    // Use full-walk carry-forward so closing balance matches the ledger exactly.
    const openingBal = getCarriedOpeningBal(db, mk)
    const dynamicClosing = calcMonthClosingFull(db, mk, openingBal)
    const liveBal = bal
      ? { ...bal, opening_bal: openingBal, closing_bal: dynamicClosing, total_income: totalInc, total_expense: totalExp }
      : { month_key: mk, opening_bal: openingBal, closing_bal: dynamicClosing, total_income: totalInc, total_expense: totalExp, credit_dues: 0 }

    res.json({
      month_key: mk, balance: liveBal, prev_balance: prevBal,
      category_breakdown: catBreakdown, total_income: totalInc,
      total_expense: totalExp, savings_rate: savings,
    })
  })

  r.get('/monthly-trend', (req, res) => {
    const n = parseInt(req.query.months ?? 6)
    const rows = req.db.prepare(`
      SELECT month_key,
        (SELECT COALESCE(SUM(amount),0) FROM income   WHERE month_key = m.month_key) as income,
        (SELECT COALESCE(SUM(amount),0) FROM expenses WHERE month_key = m.month_key) as expenses
      FROM (
        SELECT month_key FROM monthly_balance
        UNION
        SELECT DISTINCT month_key FROM expenses
        UNION
        SELECT DISTINCT month_key FROM income
      ) m
      ORDER BY month_key DESC
      LIMIT ?
    `).all(n).reverse()
    res.json(rows)
  })

  r.get('/category-trend', (req, res) => {
    const db = req.db
    const n = parseInt(req.query.months ?? 12)
    const granularity = ['day', 'week', 'month'].includes(req.query.granularity)
      ? req.query.granularity
      : 'month'
    const months = db.prepare(`
      SELECT DISTINCT month_key FROM expenses ORDER BY month_key DESC LIMIT ?
    `).all(n).map(r => r.month_key).reverse()
    if (!months.length) return res.json({ months: [], series: [] })

    const rows = db.prepare(`
      SELECT month_key, date, category, amount
      FROM expenses
      WHERE month_key IN (${months.map(() => '?').join(',')})
    `).all(...months)

    const startOfWeek = (dateStr) => {
      const d = new Date(`${dateStr}T00:00:00`)
      const dow = (d.getDay() + 6) % 7
      d.setDate(d.getDate() - dow)
      return d.toISOString().slice(0, 10)
    }

    const labelSet = new Set()
    const catMap = {}
    for (const r of rows) {
      const key = granularity === 'day'
        ? r.date
        : granularity === 'week'
          ? startOfWeek(r.date)
          : r.month_key
      if (!key) continue
      labelSet.add(key)
      catMap[r.category] ??= {}
      catMap[r.category][key] = (catMap[r.category][key] ?? 0) + Number(r.amount ?? 0)
    }

    let labels = [...labelSet].sort()
    if (granularity === 'month') labels = months

    if (!labels.length) {
      return res.json({ months: [], labels: [], granularity, series: [] })
    }

    for (const category of Object.keys(catMap)) {
      for (const k of labels) {
        if (catMap[category][k] == null) catMap[category][k] = 0
      }
    }

    const series = Object.entries(catMap)
      .map(([category, byMonth]) => ({
        category,
        values: labels.map(m => byMonth[m] ?? 0),
        total: labels.reduce((s, m) => s + (byMonth[m] ?? 0), 0),
      }))
      .sort((a, b) => b.total - a.total)
      // Every category: the website folds the tail into "Other", so stacked totals match real spend.
      .map(({ category, values }) => ({ category, values }))
    res.json({ months: labels, labels, granularity, series })
  })

  // Months come from the ledger itself (not monthly_balance, which only has
  // rows for months where an opening balance was set — any other month used
  // to vanish from every chart built on this).
  r.get('/savings-rate', (req, res) => {
    const n = parseInt(req.query.months ?? 12)
    const months = req.db.prepare(`
      SELECT month_key FROM (SELECT month_key FROM expenses UNION SELECT month_key FROM income)
      ORDER BY month_key DESC LIMIT ?
    `).all(n).map(r => r.month_key).reverse()
    if (!months.length) return res.json([])
    const ph = months.map(() => '?').join(',')

    // Descriptions are encrypted, so the synthetic carry-forward row is
    // filtered after decrypting — it isn't real income.
    const inc = req.db.prepare(`SELECT month_key, amount, description FROM income WHERE month_key IN (${ph})`).all(...months)
    req.crypto.decryptRows(inc, ['description'])
    const incBy = {}
    for (const r of inc) if (r.description !== 'Last Month Rollover') incBy[r.month_key] = (incBy[r.month_key] ?? 0) + r.amount
    const expBy = Object.fromEntries(
      req.db.prepare(`SELECT month_key, SUM(amount) AS t FROM expenses WHERE month_key IN (${ph}) GROUP BY month_key`).all(...months)
        .map(r => [r.month_key, r.t]))

    res.json(months.map(mk => {
      const income = incBy[mk] ?? 0, expenses = expBy[mk] ?? 0
      return { month_key: mk, savings_rate: income > 0 ? Math.round((1 - expenses / income) * 1000) / 10 : 0, income, expenses }
    }))
  })

  r.get('/heatmap/:month', (req, res) => {
    const rows = req.db.prepare(
      `SELECT date, SUM(amount) as total FROM expenses WHERE month_key = ? GROUP BY date ORDER BY date`,
    ).all(req.params.month)
    res.json(rows)
  })

  r.get('/mom', (req, res) => {
    const n = parseInt(req.query.months ?? 12)
    const rows = req.db.prepare(`
      SELECT month_key, category, SUM(amount) as total
      FROM expenses
      GROUP BY month_key, category
      ORDER BY month_key DESC
    `).all()
    const months = [...new Set(rows.map(r => r.month_key))].sort().slice(-n)
    const cats   = [...new Set(rows.map(r => r.category))]
    const matrix = {}
    for (const cat of cats) {
      matrix[cat] = {}
      for (const m of months) matrix[cat][m] = 0
    }
    for (const row of rows) {
      if (matrix[row.category] && months.includes(row.month_key)) {
        matrix[row.category][row.month_key] = row.total
      }
    }
    res.json({ months, categories: cats, matrix })
  })

  // Budget status for a month. The frontend owns category→color mapping now;
  // the BFF just returns spent + pct so it's category-agnostic.
  r.get('/budgets/:month', (req, res) => {
    const db = req.db
    const mk = req.params.month
    const budgets = db.prepare('SELECT * FROM budgets').all()
    const spent   = db.prepare(
      `SELECT category, SUM(amount) as total FROM expenses WHERE month_key = ? GROUP BY category`,
    ).all(mk)
    const spentMap = Object.fromEntries(spent.map(s => [s.category, s.total]))
    const result = budgets.map(b => ({
      ...b,
      spent: spentMap[b.category] ?? 0,
      pct:   Math.round((spentMap[b.category] ?? 0) / b.monthly_limit * 100),
    }))
    res.json(result)
  })

  r.post('/anomalies', async (req, res) => {
    try {
      const resp = await fetch(`${PY()}/analytics/anomalies`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(process.env.INTERNAL_API_TOKEN ? { 'X-Internal-Token': process.env.INTERNAL_API_TOKEN } : {}),
        },
        body: JSON.stringify(req.body),
        signal: AbortSignal.timeout(60_000),
      })
      res.json(await resp.json())
    } catch (e) { (console.error('[upstream]', req.originalUrl, e.message), res.status(502).json({ error: 'Upstream service unavailable' })) }
  })

  r.get('/monthly-balance', (req, res) => {
    const rows = req.db.prepare('SELECT * FROM monthly_balance ORDER BY month_key DESC').all()
    res.json(rows)
  })

  r.put('/monthly-balance/:month', (req, res) => {
    const { opening_bal } = req.body
    if (opening_bal == null || isNaN(parseFloat(opening_bal))) {
      return res.status(400).json({ error: 'opening_bal required' })
    }
    req.db.prepare(`
      INSERT INTO monthly_balance (month_key, opening_bal, closing_bal, total_expense, total_income, credit_dues)
      VALUES (@month_key, @opening_bal, 0, 0, 0, 0)
      ON CONFLICT(month_key) DO UPDATE SET opening_bal = excluded.opening_bal
    `).run({ month_key: req.params.month, opening_bal: parseFloat(opening_bal) })
    res.json({ ok: true })
  })

  r.get('/available-months', (req, res) => {
    const currentMonth = new Date().toISOString().slice(0, 7)
    const rows = req.db.prepare(`
      SELECT DISTINCT month_key FROM (
        SELECT month_key FROM expenses
        UNION SELECT month_key FROM income
        UNION SELECT month_key FROM self_transfers
        UNION SELECT month_key FROM monthly_balance
        UNION SELECT ? AS month_key
      ) ORDER BY month_key DESC
    `).all(currentMonth)
    res.json(rows.map(r => r.month_key))
  })

  // Distinct categories + payment-modes actually in use by this user. Returned
  // sorted by frequency so the most-used values surface first in dropdowns.
  // Useful for filter UIs and add-expense forms.
  r.get('/vocabulary', (req, res) => {
    const db = req.db

    // Custom tables are the source of truth; usage-derived values fill any gaps
    const customExpCats  = db.prepare(`SELECT label, emoji FROM custom_categories WHERE type='expense' ORDER BY sort_order, id`).all()
    const customIncCats  = db.prepare(`SELECT label, emoji FROM custom_categories WHERE type='income'  ORDER BY sort_order, id`).all()
    const customModes    = db.prepare(`SELECT label, emoji FROM custom_payment_modes ORDER BY sort_order, id`).all()

    const usedExpCats    = db.prepare(`SELECT DISTINCT category FROM expenses  WHERE category IS NOT NULL AND category != ''`).all().map(r => r.category)
    const usedIncCats    = db.prepare(`SELECT DISTINCT category FROM income    WHERE category IS NOT NULL AND category != ''`).all().map(r => r.category)
    const usedModes      = db.prepare(`SELECT DISTINCT payment_mode FROM expenses WHERE payment_mode IS NOT NULL AND payment_mode != ''`).all().map(r => r.payment_mode)

    // If the user has configured custom categories/modes, use only those.
    // Fall back to usage-derived values only when no custom entries exist yet.
    const expenseCategories = customExpCats.length
      ? customExpCats
      : usedExpCats.map(l => ({ label: l, emoji: '📦' }))
    const incomeCategories = customIncCats.length
      ? customIncCats
      : usedIncCats.map(l => ({ label: l, emoji: '💰' }))
    const paymentModes = customModes.length
      ? customModes
      : usedModes.map(l => ({ label: l, emoji: '💳' }))

    res.json({ expenseCategories, incomeCategories, paymentModes })
  })

  return r
}

function getPrevMonth(mk) {
  const [y, m] = mk.split('-').map(Number)
  if (m === 1) return `${y - 1}-12`
  return `${y}-${String(m - 1).padStart(2, '0')}`
}
