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
    const { date, amount, description, category, account = 'HDFC', emoji } = req.body
    const month_key = date.slice(0, 7)
    const info = req.db.prepare(
      `INSERT INTO income (date, amount, description, category, month_key, source, account, emoji)
       VALUES (@date, @amount, @description, @category, @month_key, 'manual', @account, @emoji)`,
    ).run({
      date, amount,
      description: req.crypto.encrypt(description),
      category, month_key, account, emoji: emoji || null,
    })
    res.status(201).json({ id: info.lastInsertRowid })
  })

  r.put('/:id', sanitizeBody, validate(incomeSchema), (req, res) => {
    const { date, amount, description, category, account = 'HDFC', emoji } = req.body
    const month_key = date.slice(0, 7)
    req.db.prepare(
      `UPDATE income SET date=@date, amount=@amount, description=@description,
       category=@category, month_key=@month_key, account=@account, emoji=@emoji WHERE id=@id`,
    ).run({
      date, amount,
      description: req.crypto.encrypt(description),
      category, month_key, account, emoji: emoji || null, id: req.params.id,
    })
    res.json({ ok: true })
  })

  r.delete('/:id', (req, res) => {
    req.db.prepare('DELETE FROM income WHERE id = ?').run(req.params.id)
    res.json({ ok: true })
  })

  return r
}
