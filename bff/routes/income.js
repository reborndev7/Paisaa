import { Router } from 'express'
import { validate, incomeSchema } from '../middleware/validate.js'
import { sanitizeBody } from '../middleware/security.js'

const ENCRYPTED_FIELDS = ['description']

export function incomeRouter() {
  const r = Router()

  r.get('/', (req, res) => {
    const { month } = req.query
    const rows = month
      ? req.db.prepare('SELECT * FROM income WHERE month_key = ? ORDER BY date DESC').all(month)
      : req.db.prepare('SELECT * FROM income ORDER BY date DESC').all()
    req.crypto.decryptRows(rows, ENCRYPTED_FIELDS)
    res.json(rows)
  })

  r.post('/', sanitizeBody, validate(incomeSchema), (req, res) => {
    const { date, amount, description, category } = req.body
    const month_key = date.slice(0, 7)
    const info = req.db.prepare(
      `INSERT INTO income (date, amount, description, category, month_key, source)
       VALUES (@date, @amount, @description, @category, @month_key, 'manual')`,
    ).run({
      date, amount,
      description: req.crypto.encrypt(description),
      category, month_key,
    })
    res.status(201).json({ id: info.lastInsertRowid })
  })

  r.delete('/:id', (req, res) => {
    req.db.prepare('DELETE FROM income WHERE id = ?').run(req.params.id)
    res.json({ ok: true })
  })

  return r
}
