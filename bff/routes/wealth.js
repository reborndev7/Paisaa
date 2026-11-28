import { Router } from 'express'
import { z } from 'zod'
import { sanitizeBody } from '../middleware/security.js'
import { validate } from '../middleware/validate.js'
import { fetchAllWithBalance } from '../services/runningBalance.js'

const KINDS = ['nps', 'fd', 'epf', 'ppf', 'esop', 'rsu', 'gold', 'silver', 'commodity', 'real_estate', 'cash', 'other']

const assetSchema = z.object({
  kind:                 z.enum(KINDS),
  name:                 z.string().min(1).max(120).trim(),
  invested:             z.number().nonnegative().nullable().optional(),
  current_value:        z.number().nonnegative(),
  monthly_contribution: z.number().nonnegative().nullable().optional(),
  expected_return:      z.number().min(-100).max(100).nullable().optional(),
  maturity_date:        z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  meta:                 z.record(z.string(), z.any()).nullable().optional(),
})

// FIRE inputs. Monthly expense defaults to the ledger's trailing average on the
// client when left null, so the forecast works with zero setup.
const fireSchema = z.object({
  age:             z.number().int().min(15).max(90),
  retire_age:      z.number().int().min(20).max(100),
  monthly_expense: z.number().nonnegative().nullable(),
  monthly_invest:  z.number().nonnegative().nullable(),
  return_pct:      z.number().min(0).max(30),
  inflation_pct:   z.number().min(0).max(20),
  swr_pct:         z.number().min(1).max(10),
})
const FIRE_DEFAULTS = { age: 30, retire_age: 50, monthly_expense: null, monthly_invest: null, return_pct: 11, inflation_pct: 6, swr_pct: 3.5 }

const snapshotSchema = z.object({
  total:     z.number(),
  breakdown: z.record(z.string(), z.number()),
})

// Goal plan: the "₹1 Cr by 35" style target + SIP split + return assumptions.
// Projections (roadmap, standings, allocation drift) are computed client-side
// from this config + the holdings list, so the server just stores the config.
const planSchema = z.object({
  goal_name:        z.string().min(1).max(120).trim(),
  target_corpus:    z.number().positive(),
  start_month:      z.string().regex(/^\d{4}-\d{2}$/),      // YYYY-MM, plan month 1
  months:           z.number().int().min(1).max(600),
  current_age:      z.number().int().min(10).max(90),
  goal_age:         z.number().int().min(11).max(100),
  stepup_pct:       z.number().min(0).max(100),
  inflation_pct:    z.number().min(0).max(20),
  equity_return:    z.number().min(-20).max(40),
  debt_return:      z.number().min(-20).max(40),
  gold_return:      z.number().min(-20).max(40),
  stress_equity:    z.number().min(-20).max(40),
  sip_equity:       z.number().nonnegative(),
  sip_debt:         z.number().nonnegative(),
  sip_gold:         z.number().nonnegative(),
  target_equity_pct: z.number().min(0).max(100),
  target_debt_pct:   z.number().min(0).max(100),
  target_gold_pct:   z.number().min(0).max(100),
})
// Neutral starter plan for new accounts. Nothing personal: this is served to
// anyone who signs up.
const PLAN_DEFAULTS = () => {
  const d = new Date()
  return {
    goal_name: 'My wealth goal', target_corpus: 10000000,
    start_month: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, months: 120,
    current_age: 30, goal_age: 40, stepup_pct: 10, inflation_pct: 5,
    equity_return: 11, debt_return: 6.5, gold_return: 8, stress_equity: 9,
    sip_equity: 15000, sip_debt: 5000, sip_gold: 2000,
    target_equity_pct: 60, target_debt_pct: 30, target_gold_pct: 10,
  }
}
// Accounts created before neutral defaults existed ran on this plan without
// ever saving it. Server-side only; persisted once for such an account so its
// numbers don't change under it.
const LEGACY_PLAN = {
  goal_name: '₹1 Crore by 35', target_corpus: 10000000, start_month: '2026-11', months: 96,
  current_age: 27, goal_age: 35, stepup_pct: 10, inflation_pct: 5.2,
  equity_return: 11, debt_return: 6.5, gold_return: 8, stress_equity: 9,
  sip_equity: 27000, sip_debt: 12000, sip_gold: 6000,
  target_equity_pct: 60, target_debt_pct: 30, target_gold_pct: 10,
}

const row = (req, r) => {
  req.crypto.decryptRows([r], ['name'])
  return { ...r, meta: r.meta ? JSON.parse(r.meta) : null }
}
const params = (req, b) => ({
  kind: b.kind,
  name: req.crypto.encrypt(b.name),
  invested: b.invested ?? null,
  current_value: b.current_value,
  monthly_contribution: b.monthly_contribution ?? null,
  expected_return: b.expected_return ?? null,
  maturity_date: b.maturity_date ?? null,
  meta: b.meta ? JSON.stringify(b.meta) : null,
})

export function wealthRouter() {
  const r = Router()

  r.get('/assets', (req, res) => {
    const rows = req.db.prepare('SELECT * FROM other_assets ORDER BY kind, current_value DESC').all()
    res.json(rows.map(x => row(req, x)))
  })

  r.post('/assets', sanitizeBody, validate(assetSchema), (req, res) => {
    const info = req.db.prepare(`
      INSERT INTO other_assets (kind, name, invested, current_value, monthly_contribution, expected_return, maturity_date, meta)
      VALUES (@kind, @name, @invested, @current_value, @monthly_contribution, @expected_return, @maturity_date, @meta)
    `).run(params(req, req.body))
    res.status(201).json({ id: info.lastInsertRowid })
  })

  r.put('/assets/:id', sanitizeBody, validate(assetSchema), (req, res) => {
    const info = req.db.prepare(`
      UPDATE other_assets SET kind=@kind, name=@name, invested=@invested, current_value=@current_value,
        monthly_contribution=@monthly_contribution, expected_return=@expected_return,
        maturity_date=@maturity_date, meta=@meta, updated_at=datetime('now')
      WHERE id=@id
    `).run({ ...params(req, req.body), id: req.params.id })
    if (!info.changes) return res.status(404).json({ error: 'asset not found' })
    res.json({ ok: true })
  })

  r.delete('/assets/:id', (req, res) => {
    req.db.prepare('DELETE FROM other_assets WHERE id = ?').run(req.params.id)
    res.json({ ok: true })
  })

  r.get('/fire', (req, res) => {
    const s = req.db.prepare(`SELECT value FROM user_settings WHERE key = 'fire'`).get()
    res.json({ ...FIRE_DEFAULTS, ...(s ? JSON.parse(s.value) : {}) })
  })

  r.put('/fire', sanitizeBody, validate(fireSchema), (req, res) => {
    req.db.prepare(`INSERT INTO user_settings (key, value) VALUES ('fire', ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(JSON.stringify(req.body))
    res.json({ ok: true })
  })

  r.get('/plan', (req, res) => {
    const saved = req.db.prepare(`SELECT value FROM user_settings WHERE key = 'goal_plan'`).get()
    if (saved) return res.json({ ...PLAN_DEFAULTS(), ...JSON.parse(saved.value) })
    // An account with ledger rows from before neutral defaults shipped was
    // running on the legacy plan — pin it so its numbers stay put. New sign-ups
    // can't satisfy this (created_at is set by the server, not the client).
    const existing = req.db.prepare(`SELECT 1 FROM expenses WHERE created_at < '2026-11-22' LIMIT 1`).get()
    if (existing) {
      req.db.prepare(`INSERT INTO user_settings (key, value) VALUES ('goal_plan', ?)
        ON CONFLICT(key) DO NOTHING`).run(JSON.stringify(LEGACY_PLAN))
      return res.json(LEGACY_PLAN)
    }
    res.json(PLAN_DEFAULTS())
  })

  r.put('/plan', sanitizeBody, validate(planSchema), (req, res) => {
    req.db.prepare(`INSERT INTO user_settings (key, value) VALUES ('goal_plan', ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(JSON.stringify(req.body))
    res.json({ ok: true })
  })

  // Client posts today's figure after computing it (it already has bank
  // balances + holdings loaded); one row per day, last write wins.
  r.post('/snapshot', sanitizeBody, validate(snapshotSchema), (req, res) => {
    req.db.prepare(`INSERT INTO networth_snapshots (date, total, breakdown) VALUES (date('now'), ?, ?)
      ON CONFLICT(date) DO UPDATE SET total = excluded.total, breakdown = excluded.breakdown`)
      .run(req.body.total, JSON.stringify(req.body.breakdown))
    res.json({ ok: true })
  })

  r.get('/history', (req, res) => {
    const rows = req.db.prepare('SELECT date, total, breakdown FROM networth_snapshots ORDER BY date').all()
    res.json(rows.map(x => ({ ...x, breakdown: JSON.parse(x.breakdown) })))
  })

  // What was actually invested each month, from Investments-category ledger
  // entries, split by the bucket each one was routed into. Entries logged
  // before routing existed land in 'unassigned' (still count toward the total).
  r.get('/actuals', (req, res) => {
    const rows = req.db.prepare(`
      SELECT month_key, amount, invest_target FROM expenses
      WHERE category LIKE 'Invest%' ORDER BY month_key
    `).all()
    const byMonth = {}
    for (const r of rows) {
      let bucket = 'unassigned'
      if (r.invest_target) { try { bucket = JSON.parse(r.invest_target).bucket || 'unassigned' } catch {} }
      const m = (byMonth[r.month_key] ??= { month_key: r.month_key, total: 0, buckets: {} })
      m.total += r.amount
      m.buckets[bucket] = (m.buckets[bucket] ?? 0) + r.amount
    }
    res.json(Object.values(byMonth))
  })

  // Current bank balance derived from the ledger (HDFC + SBI running balance),
  // so the Wealth tab's cash figure stays in sync without manual edits.
  r.get('/bank-balance', (req, res) => {
    let hdfc = 0, sbi = 0
    try {
      const { rows } = fetchAllWithBalance(req.db, { page: 1, limit: 1, crypto: req.crypto })
      const top = rows[0]
      hdfc = top?.account_bal ?? 0
      sbi  = top?.sbi_bal ?? 0
    } catch { /* no ledger data yet */ }
    res.json({ hdfc, sbi, total: Math.round((hdfc + sbi) * 100) / 100 })
  })


  return r
}
