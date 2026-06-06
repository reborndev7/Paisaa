import { Router } from 'express'
import { sanitizeBody } from '../middleware/security.js'

const ENCRYPTED_FIELDS = ['person', 'description']

export function loansRouter() {
  const r = Router()

  r.get('/', (req, res) => {
    const rows = req.db.prepare(
      'SELECT * FROM loans WHERE settled = 0 ORDER BY date DESC',
    ).all()
    req.crypto.decryptRows(rows, ENCRYPTED_FIELDS)
    res.json(rows)
  })

  r.post('/', sanitizeBody, (req, res) => {
    const { person, direction, amount, description, date } = req.body
    if (!person || !direction || !(amount > 0) || !date) {
      return res.status(400).json({ error: 'person, direction, amount and date are required' })
    }
    if (!['lent', 'borrowed'].includes(direction)) {
      return res.status(400).json({ error: 'direction must be "lent" or "borrowed"' })
    }
    const info = req.db.prepare(
      `INSERT INTO loans (person, direction, amount, description, date)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(
      req.crypto.encrypt(person), direction, amount,
      description ? req.crypto.encrypt(description) : null, date,
    )
    res.status(201).json({ id: info.lastInsertRowid })
  })

  r.post('/:id/settle', (req, res) => {
    req.db.prepare(
      `UPDATE loans SET settled = 1, settled_date = date('now') WHERE id = ?`,
    ).run(req.params.id)
    res.json({ ok: true })
  })

  return r
}
