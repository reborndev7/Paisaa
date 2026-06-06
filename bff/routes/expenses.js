import { Router } from 'express'
import { validate, expenseSchema } from '../middleware/validate.js'
import { sanitizeBody } from '../middleware/security.js'
import { fetchExpensesWithBalance, fetchAllWithBalance } from '../services/runningBalance.js'

const ENCRYPTED_FIELDS = ['description']

export function expensesRouter() {
  const r = Router()

  r.get('/', (req, res) => {
    const db = req.db
    const { month, category, mode, q, page = 1, limit = 50, with_balance } = req.query

    if (with_balance === '1' && month) {
      try {
        const data = fetchExpensesWithBalance(db, {
          monthKey: month,
          category, mode, q,
          page: parseInt(page),
          limit: parseInt(limit),
          crypto: req.crypto,
        })
        return res.json(data)
      } catch (e) {
        return res.status(400).json({ error: e.message })
      }
    }

    if (with_balance === '1' && !month) {
      try {
        const data = fetchAllWithBalance(db, {
          category, mode, q,
          page: parseInt(page),
          limit: parseInt(limit),
          crypto: req.crypto,
        })
        return res.json(data)
      } catch (e) {
        return res.status(400).json({ error: e.message })
      }
    }

    let sql = 'SELECT * FROM expenses WHERE 1=1'
    const params = []
    if (month)    { sql += ' AND month_key = ?';    params.push(month) }
    if (category) { sql += ' AND category = ?';     params.push(category) }
    if (mode)     { sql += ' AND payment_mode = ?'; params.push(mode) }
    // NB: description is encrypted at rest, so server-side LIKE filtering must
    // happen post-decrypt in JS (small datasets per user — acceptable).
    sql += ' ORDER BY date DESC, id DESC LIMIT ? OFFSET ?'
    params.push(parseInt(limit), (parseInt(page) - 1) * parseInt(limit))

    let rows = db.prepare(sql).all(...params)
    req.crypto.decryptRows(rows, ENCRYPTED_FIELDS)
    if (q) {
      const needle = String(q).toLowerCase()
      rows = rows.filter(r => (r.description || '').toLowerCase().includes(needle))
    }
    const countSql = 'SELECT COUNT(*) as n FROM expenses WHERE 1=1'
      + (month    ? ' AND month_key = ?'    : '')
      + (category ? ' AND category = ?'     : '')
      + (mode     ? ' AND payment_mode = ?' : '')
    const countParams = []
    if (month)    countParams.push(month)
    if (category) countParams.push(category)
    if (mode)     countParams.push(mode)
    const total = db.prepare(countSql).get(...countParams).n
    res.json({ rows, total, page: parseInt(page), limit: parseInt(limit) })
  })

  r.post('/', sanitizeBody, validate(expenseSchema), (req, res) => {
    const db = req.db
    const { date, amount, description, category, payment_mode, is_credit, is_loan, loan_person } = req.body
    const month_key = date.slice(0, 7)
    const encDesc = req.crypto.encrypt(description)
    const stmt = db.prepare(`
      INSERT INTO expenses (date, amount, description, category, payment_mode, is_credit, month_key, source)
      VALUES (@date, @amount, @description, @category, @payment_mode, @is_credit, @month_key, 'manual')
    `)
    const info = stmt.run({ date, amount, description: encDesc, category, payment_mode, is_credit: is_credit ? 1 : 0, month_key })

    if (is_loan && loan_person) {
      const encPerson = req.crypto.encrypt(loan_person)
      db.prepare(`INSERT INTO loans (person, direction, amount, description, date, linked_expense_id)
                  VALUES (?, 'lent', ?, ?, ?, ?)`)
        .run(encPerson, amount, encDesc, date, info.lastInsertRowid)
    }
    res.status(201).json({ id: info.lastInsertRowid })
  })

  r.put('/:id', sanitizeBody, validate(expenseSchema), (req, res) => {
    const db = req.db
    const { date, amount, description, category, payment_mode, is_credit } = req.body
    const month_key = date.slice(0, 7)
    db.prepare(`UPDATE expenses SET date=@date, amount=@amount, description=@description,
      category=@category, payment_mode=@payment_mode, is_credit=@is_credit,
      month_key=@month_key, updated_at=datetime('now') WHERE id=@id`)
      .run({
        date, amount,
        description: req.crypto.encrypt(description),
        category, payment_mode,
        is_credit: is_credit ? 1 : 0,
        month_key, id: req.params.id,
      })
    res.json({ ok: true })
  })

  r.delete('/:id', (req, res) => {
    req.db.prepare('DELETE FROM expenses WHERE id = ?').run(req.params.id)
    res.json({ ok: true })
  })

  r.get('/autocomplete', (req, res) => {
    const { q } = req.query
    if (!q) return res.json([])
    const rows = req.db.prepare(
      `SELECT description FROM expenses ORDER BY created_at DESC LIMIT 200`,
    ).all()
    const needle = String(q).toLowerCase()
    const seen = new Set()
    const out  = []
    for (const r of rows) {
      const plain = req.crypto.decrypt(r.description) || ''
      if (plain.toLowerCase().includes(needle) && !seen.has(plain)) {
        seen.add(plain); out.push(plain)
        if (out.length >= 10) break
      }
    }
    res.json(out)
  })

  return r
}
