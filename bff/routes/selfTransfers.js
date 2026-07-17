import { Router } from 'express'
import { sanitizeBody } from '../middleware/security.js'
import { z } from 'zod'

const selfTransferSchema = z.object({
  date:        z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amount:      z.number().positive().max(10_000_000),
  description: z.string().min(1).max(200).trim().default('HDFC to SBI Transfer'),
})

export function selfTransfersRouter() {
  const r = Router()

  r.get('/', (req, res) => {
    const db = req.db
    const { month } = req.query
    let sql = 'SELECT * FROM self_transfers WHERE 1=1'
    const params = []
    if (month) { sql += ' AND month_key = ?'; params.push(month) }
    sql += ' ORDER BY date DESC, id DESC'
    const rows = db.prepare(sql).all(...params)
    res.json({ rows })
  })

  r.get('/sbi-balance', (req, res) => {
    const db = req.db
    const { as_of_date } = req.query

    const row = db.prepare(`SELECT initial_bal FROM account_balances WHERE account = 'SBI'`).get()
    const initialBal = row?.initial_bal ?? 5065

    const dateFilter = as_of_date ? ` WHERE date <= ?` : ''
    const p = as_of_date ? [as_of_date] : []

    const { total: transfersIn } = db.prepare(
      `SELECT COALESCE(SUM(amount), 0) as total FROM self_transfers${dateFilter}`,
    ).get(...p)

    // Expenses logged with category='Self Transfer' are HDFC→SBI transfers (inflows to SBI).
    const { total: expenseTransfersIn } = db.prepare(
      `SELECT COALESCE(SUM(amount), 0) as total FROM expenses WHERE category = 'Self Transfer'${as_of_date ? ' AND date <= ?' : ''}`,
    ).get(...p)

    const { total: incomeIn } = db.prepare(
      `SELECT COALESCE(SUM(amount), 0) as total FROM income WHERE account = 'SBI'${as_of_date ? ' AND date <= ?' : ''}`,
    ).get(...p)

    const { total: expensesOut } = db.prepare(
      `SELECT COALESCE(SUM(amount), 0) as total FROM expenses WHERE payment_mode LIKE 'SBI%'${as_of_date ? ' AND date <= ?' : ''}`,
    ).get(...p)

    const totalTransfersIn = Math.round((transfersIn + expenseTransfersIn) * 100) / 100
    const current_balance = Math.round((initialBal + totalTransfersIn + incomeIn - expensesOut) * 100) / 100

    res.json({
      account:          'SBI',
      initial_balance:  initialBal,
      transfers_in:     totalTransfersIn,
      income_in:        incomeIn,
      expenses_out:     expensesOut,
      total_received:   Math.round((totalTransfersIn + incomeIn) * 100) / 100,
      current_balance,
    })
  })

  r.post('/', sanitizeBody, (req, res) => {
    const result = selfTransferSchema.safeParse(req.body)
    if (!result.success) return res.status(400).json({ error: result.error.flatten() })
    const { date, amount, description } = result.data
    const month_key = date.slice(0, 7)
    const db = req.db
    const info = db.prepare(`
      INSERT INTO self_transfers (date, amount, description, month_key, from_account, to_account)
      VALUES (?, ?, ?, ?, 'HDFC', 'SBI')
    `).run(date, amount, description, month_key)
    res.status(201).json({ id: info.lastInsertRowid })
  })

  r.put('/sbi-initial-balance', sanitizeBody, (req, res) => {
    const { initial_bal } = req.body
    if (typeof initial_bal !== 'number' || initial_bal < 0) {
      return res.status(400).json({ error: 'initial_bal must be a non-negative number' })
    }
    req.db.prepare(`
      INSERT INTO account_balances (account, initial_bal) VALUES ('SBI', ?)
      ON CONFLICT(account) DO UPDATE SET initial_bal = excluded.initial_bal, updated_at = datetime('now')
    `).run(initial_bal)
    res.json({ ok: true })
  })

  r.put('/:id', sanitizeBody, (req, res) => {
    const result = selfTransferSchema.safeParse(req.body)
    if (!result.success) return res.status(400).json({ error: result.error.flatten() })
    const { date, amount, description } = result.data
    const month_key = date.slice(0, 7)
    req.db.prepare(`
      UPDATE self_transfers SET date=?, amount=?, description=?, month_key=?, updated_at=datetime('now')
      WHERE id=?
    `).run(date, amount, description, month_key, req.params.id)
    res.json({ ok: true })
  })

  r.delete('/:id', (req, res) => {
    req.db.prepare('DELETE FROM self_transfers WHERE id = ?').run(req.params.id)
    res.json({ ok: true })
  })

  return r
}
