import { Router } from 'express'
import { validate, expenseSchema } from '../middleware/validate.js'
import { sanitizeBody } from '../middleware/security.js'
import { fetchExpensesWithBalance, fetchAllWithBalance, filterList } from '../services/runningBalance.js'
import { applyInvest, reverseInvest } from '../services/investRouting.js'

const ENCRYPTED_FIELDS = ['description']

export function expensesRouter() {
  const r = Router()

  r.get('/', (req, res) => {
    const db = req.db
    const { q, page = 1, limit = 50, with_balance, include_income } = req.query
    // Each filter may hold several values joined by "|" (multi-select in the ledger).
    const months = filterList(req.query.month), cats = filterList(req.query.category), modes = filterList(req.query.mode)
    const month = months.length === 1 ? months[0] : undefined
    const category = cats.length ? cats : undefined, mode = modes.length ? modes : undefined
    const includeIncome = include_income === '1'

    if (with_balance === '1' && month) {
      try {
        const data = fetchExpensesWithBalance(db, {
          monthKey: month,
          category, mode, q,
          page: parseInt(page),
          limit: parseInt(limit),
          crypto: req.crypto,
          includeIncome,
        })
        return res.json(data)
      } catch (e) {
        return res.status(400).json({ error: e.message })
      }
    }

    if (with_balance === '1' && !month) {
      try {
        const data = fetchAllWithBalance(db, {
          months, category, mode, q,
          page: parseInt(page),
          limit: parseInt(limit),
          crypto: req.crypto,
          includeIncome,
        })
        return res.json(data)
      } catch (e) {
        return res.status(400).json({ error: e.message })
      }
    }

    let sql = `SELECT e.*,
      CASE WHEN l.id IS NOT NULL AND l.settled = 0 THEN 1 ELSE 0 END AS is_loan,
      l.person AS loan_person_enc
      FROM expenses e
      LEFT JOIN loans l ON l.linked_expense_id = e.id AND l.settled = 0
      WHERE 1=1`
    const params = []
    const inList = (col, vals) => vals.length ? ` AND ${col} IN (${vals.map(() => '?').join(',')})` : ''
    const where = inList('month_key', months) + inList('category', cats) + inList('payment_mode', modes)
    const whereParams = [...months, ...cats, ...modes]
    sql += where.replaceAll(' AND ', ' AND e.')
    params.push(...whereParams)
    sql += ' ORDER BY e.date DESC, e.id DESC LIMIT ? OFFSET ?'
    params.push(parseInt(limit), (parseInt(page) - 1) * parseInt(limit))

    let rows = db.prepare(sql).all(...params)
    req.crypto.decryptRows(rows, ENCRYPTED_FIELDS)
    rows = rows.map(r => ({
      ...r,
      is_loan: !!r.is_loan,
      loan_person: r.loan_person_enc ? (req.crypto.decrypt(r.loan_person_enc) ?? '') : '',
      loan_person_enc: undefined,
    }))
    if (q) {
      const needle = String(q).toLowerCase()
      rows = rows.filter(r => (r.description || '').toLowerCase().includes(needle))
    }
    let total
    if (q) {
      // q is filtered in-memory (encrypted descriptions); count = filtered results
      total = rows.length
    } else {
      total = db.prepare('SELECT COUNT(*) as n FROM expenses WHERE 1=1' + where).get(...whereParams).n
    }
    res.json({ rows, total, page: parseInt(page), limit: parseInt(limit) })
  })

  r.post('/', sanitizeBody, validate(expenseSchema), async (req, res) => {
    const db = req.db
    const { date, amount, description, category, payment_mode, is_credit, is_loan, loan_person, emoji, invest_target, card_key } = req.body
    const month_key = date.slice(0, 7)
    const encDesc = req.crypto.encrypt(description)

    // Book the investment into its holding first: if the NAV can't be found
    // nothing is written. The returned record is stored so it can be reversed.
    let applied = null
    try { applied = await applyInvest(db, req.crypto, invest_target, amount, date) }
    catch (e) { return res.status(400).json({ error: e.message }) }

    const stmt = db.prepare(`
      INSERT INTO expenses (date, amount, description, category, payment_mode, is_credit, emoji, month_key, source, invest_target, card_key)
      VALUES (@date, @amount, @description, @category, @payment_mode, @is_credit, @emoji, @month_key, 'manual', @invest_target, @card_key)
    `)
    let info
    try {
      info = stmt.run({ date, amount, description: encDesc, category, payment_mode, is_credit: is_credit ? 1 : 0, emoji: emoji || null, month_key, invest_target: applied ? JSON.stringify(applied) : null, card_key: card_key ?? null })
    } catch (e) {
      reverseInvest(db, applied)
      return res.status(500).json({ error: e.message })
    }

    if (is_loan && loan_person) {
      const encPerson = req.crypto.encrypt(loan_person)
      db.prepare(`INSERT INTO loans (person, direction, amount, description, date, linked_expense_id)
                  VALUES (?, 'lent', ?, ?, ?, ?)`)
        .run(encPerson, amount, encDesc, date, info.lastInsertRowid)
    }
    res.status(201).json({ id: info.lastInsertRowid })
  })

  r.put('/:id', sanitizeBody, validate(expenseSchema), async (req, res) => {
    const db = req.db
    const { date, amount, description, category, payment_mode, is_credit, is_loan, loan_person, emoji, invest_target, card_key } = req.body
    const month_key = date.slice(0, 7)
    const encDesc = req.crypto.encrypt(description)

    // Re-book the investment. Every booking is an additive delta, so apply the
    // new one first (a failure leaves everything untouched), then undo the old.
    // `invest_target` undefined = client didn't touch it → keep the old booking.
    const prev = db.prepare('SELECT invest_target, card_key FROM expenses WHERE id = ?').get(req.params.id)
    const prevApplied = prev?.invest_target ? JSON.parse(prev.invest_target) : null
    let applied = prevApplied
    if (invest_target !== undefined) {
      try { applied = await applyInvest(db, req.crypto, invest_target, amount, date) }
      catch (e) { return res.status(400).json({ error: e.message }) }
      reverseInvest(db, prevApplied)
    }

    db.prepare(`UPDATE expenses SET date=@date, amount=@amount, description=@description,
      category=@category, payment_mode=@payment_mode, is_credit=@is_credit, emoji=@emoji,
      month_key=@month_key, invest_target=@invest_target, card_key=@card_key, updated_at=datetime('now') WHERE id=@id`)
      .run({
        date, amount,
        description: encDesc,
        category, payment_mode,
        is_credit: is_credit ? 1 : 0,
        emoji: emoji || null,
        month_key, id: req.params.id,
        invest_target: applied ? JSON.stringify(applied) : null,
        // Older app builds don't send card_key: keep what was stored.
        card_key: card_key === undefined ? (prev?.card_key ?? null) : card_key,
      })
    if (is_loan && loan_person) {
      const existing = db.prepare(`SELECT id FROM loans WHERE linked_expense_id = ?`).get(req.params.id)
      const encPerson = req.crypto.encrypt(loan_person)
      if (existing) {
        db.prepare(`UPDATE loans SET person=?, amount=?, description=?, date=? WHERE id=?`)
          .run(encPerson, amount, encDesc, date, existing.id)
      } else {
        db.prepare(`INSERT INTO loans (person, direction, amount, description, date, linked_expense_id)
                    VALUES (?, 'lent', ?, ?, ?, ?)`)
          .run(encPerson, amount, encDesc, date, req.params.id)
      }
    }
    res.json({ ok: true })
  })

  r.delete('/:id', (req, res) => {
    const db = req.db
    const row = db.prepare('SELECT invest_target FROM expenses WHERE id = ?').get(req.params.id)
    db.transaction(() => {
      if (row?.invest_target) reverseInvest(db, JSON.parse(row.invest_target))
      db.prepare('DELETE FROM expenses WHERE id = ?').run(req.params.id)
    })()
    res.json({ ok: true })
  })

  // Last-used amount/category/payment_mode for a given description, so the
  // add-expense form can prefill when the user picks a suggestion.
  r.get('/last', (req, res) => {
    const { description } = req.query
    if (!description) return res.json(null)
    const needle = String(description).trim().toLowerCase()
    const rows = req.db.prepare(
      `SELECT amount, category, payment_mode, description FROM expenses ORDER BY date DESC, id DESC LIMIT 400`,
    ).all()
    for (const row of rows) {
      const plain = (req.crypto.decrypt(row.description) || '').trim().toLowerCase()
      if (plain === needle) {
        return res.json({ amount: row.amount, category: row.category, payment_mode: row.payment_mode })
      }
    }
    res.json(null)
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
