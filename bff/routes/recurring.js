import { Router } from 'express'
import { validate, recurringSchema } from '../middleware/validate.js'
import { sanitizeBody } from '../middleware/security.js'

export function recurringRouter() {
  const r = Router()

  r.get('/', (req, res) => {
    const rows = req.db.prepare(
      'SELECT * FROM recurring_templates WHERE active = 1 ORDER BY name',
    ).all()
    req.crypto.decryptRows(rows, ['name'])
    res.json(rows)
  })

  r.post('/', sanitizeBody, validate(recurringSchema), (req, res) => {
    const { name, amount, category, payment_mode, day_of_month } = req.body
    const info = req.db.prepare(
      `INSERT INTO recurring_templates (name, amount, category, payment_mode, day_of_month)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(req.crypto.encrypt(name), amount, category, payment_mode, day_of_month ?? null)
    res.status(201).json({ id: info.lastInsertRowid })
  })

  r.post('/:id/post', (req, res) => {
    const tpl = req.db.prepare(
      'SELECT * FROM recurring_templates WHERE id = ?',
    ).get(req.params.id)
    if (!tpl) return res.status(404).json({ error: 'Not found' })
    const today     = new Date().toISOString().slice(0, 10)
    const month_key = today.slice(0, 7)
    // tpl.name is encrypted at rest — decrypt before posting then re-encrypt
    // as the new expense's description.
    const plainName = req.crypto.decrypt(tpl.name)
    const info = req.db.prepare(
      `INSERT INTO expenses (date, amount, description, category, payment_mode, is_credit, month_key, source)
       VALUES (?, ?, ?, ?, ?, 0, ?, 'recurring')`,
    ).run(today, tpl.amount, req.crypto.encrypt(plainName), tpl.category, tpl.payment_mode, month_key)
    res.status(201).json({ id: info.lastInsertRowid })
  })

  r.delete('/:id', (req, res) => {
    req.db.prepare('UPDATE recurring_templates SET active = 0 WHERE id = ?').run(req.params.id)
    res.json({ ok: true })
  })

  return r
}
