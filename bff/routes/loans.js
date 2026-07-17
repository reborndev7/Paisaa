import { Router } from 'express'
import { sanitizeBody } from '../middleware/security.js'

const ENCRYPTED_FIELDS = ['person', 'description']

export function loansRouter() {
  const r = Router()

  r.get('/', (req, res) => {
    const { include_settled } = req.query
    const rows = req.db.prepare(
      include_settled === '1'
        ? 'SELECT * FROM loans ORDER BY date DESC'
        : 'SELECT * FROM loans WHERE settled = 0 ORDER BY date DESC',
    ).all()
    req.crypto.decryptRows(rows, ENCRYPTED_FIELDS)
    res.json(rows.map(row => ({
      ...row,
      settled: !!row.settled,
      amount_paid: row.amount_paid ?? 0,
      remaining: Math.max(0, row.amount - (row.amount_paid ?? 0)),
    })))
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
      `UPDATE loans SET settled = 1, settled_date = date('now'), amount_paid = amount WHERE id = ?`,
    ).run(req.params.id)
    res.json({ ok: true })
  })

  r.post('/:id/partial-settle', sanitizeBody, (req, res) => {
    const { amount } = req.body
    if (!(amount > 0)) return res.status(400).json({ error: 'amount must be positive' })
    const loan = req.db.prepare('SELECT amount, amount_paid FROM loans WHERE id = ?').get(req.params.id)
    if (!loan) return res.status(404).json({ error: 'not found' })
    const newPaid = Math.round(((loan.amount_paid ?? 0) + amount) * 100) / 100
    if (newPaid >= loan.amount - 0.001) {
      req.db.prepare(
        `UPDATE loans SET amount_paid = amount, settled = 1, settled_date = date('now') WHERE id = ?`,
      ).run(req.params.id)
    } else {
      req.db.prepare(
        `UPDATE loans SET amount_paid = ? WHERE id = ?`,
      ).run(newPaid, req.params.id)
    }
    res.json({ ok: true, amount_paid: newPaid, remaining: Math.max(0, loan.amount - newPaid) })
  })

  r.delete('/:id', (req, res) => {
    req.db.prepare('DELETE FROM loans WHERE id = ?').run(req.params.id)
    res.json({ ok: true })
  })

  r.get('/people-names', (req, res) => {
    const loanNames = req.db.prepare('SELECT DISTINCT person FROM loans').all()
      .map(r => { try { return req.crypto.decrypt(r.person) } catch { return null } })
      .filter(Boolean)
    const splitNames = req.db.prepare('SELECT DISTINCT name FROM split_participants').all()
      .map(r => r.name).filter(Boolean)
    const seen = new Set()
    const names = []
    for (const n of [...loanNames, ...splitNames]) {
      const key = n.toLowerCase().trim()
      if (!seen.has(key)) { seen.add(key); names.push(n.trim()) }
    }
    res.json(names.sort((a, b) => a.localeCompare(b)))
  })

  return r
}
