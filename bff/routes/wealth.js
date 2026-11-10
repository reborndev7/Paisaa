import { Router } from 'express'
import { z } from 'zod'
import { sanitizeBody } from '../middleware/security.js'
import { validate } from '../middleware/validate.js'

const KINDS = ['nps', 'fd', 'epf', 'ppf', 'esop', 'rsu', 'gold', 'silver', 'commodity', 'real_estate', 'cash', 'other']

const assetSchema = z.object({
  kind:                 z.enum(KINDS),
  name:                 z.string().min(1).max(120).trim(),
  invested:             z.number().nonnegative().nullable().optional(),
  current_value:        z.number().nonnegative(),
  monthly_contribution: z.number().nonnegative().nullable().optional(),
  expected_return:      z.number().min(-100).max(100).nullable().optional(),
  maturity_date:        z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  meta:                 z.record(z.any()).nullable().optional(),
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
  breakdown: z.record(z.number()),
})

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

  return r
}
