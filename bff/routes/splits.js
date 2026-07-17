import { Router } from 'express'
import { sanitizeBody } from '../middleware/security.js'

export function splitsRouter() {
  const r = Router()

  r.get('/', (req, res) => {
    const db = req.db
    const splits = db.prepare(
      'SELECT * FROM splits ORDER BY date DESC, id DESC'
    ).all()
    const parts = db.prepare(
      'SELECT * FROM split_participants ORDER BY split_id, id'
    ).all()
    const partsMap = {}
    for (const p of parts) {
      if (!partsMap[p.split_id]) partsMap[p.split_id] = []
      partsMap[p.split_id].push({
        id: p.id, name: p.name, share: p.share,
        amount_paid: p.amount_paid ?? 0,
        settled: !!p.settled, settled_date: p.settled_date,
      })
    }
    res.json(splits.map(s => ({
      ...s, settled: !!s.settled,
      participants: partsMap[s.id] ?? [],
    })))
  })

  r.post('/', sanitizeBody, (req, res) => {
    const { description, total_amount, date, paid_by = 'me', participants } = req.body
    if (!description || !(total_amount > 0) || !date) {
      return res.status(400).json({ error: 'description, total_amount and date are required' })
    }
    if (!Array.isArray(participants) || participants.length === 0) {
      return res.status(400).json({ error: 'participants array is required' })
    }
    const db = req.db
    const info = db.prepare(
      `INSERT INTO splits (description, total_amount, date, paid_by) VALUES (?, ?, ?, ?)`
    ).run(description, total_amount, date, paid_by)
    const splitId = info.lastInsertRowid
    const insertPart = db.prepare(
      `INSERT INTO split_participants (split_id, name, share) VALUES (?, ?, ?)`
    )
    for (const p of participants) {
      if (!p.name || !(p.share > 0)) continue
      insertPart.run(splitId, p.name, p.share)
    }
    res.status(201).json({ id: splitId })
  })

  // Settle a person across all their unsettled rows (full or partial amount)
  r.post('/person-settle', sanitizeBody, (req, res) => {
    const { name, amount } = req.body
    if (!name || !(amount > 0)) {
      return res.status(400).json({ error: 'name and amount are required' })
    }
    const db = req.db
    // All unsettled rows for this person, oldest split first
    const rows = db.prepare(`
      SELECT sp.id, sp.split_id, sp.share, sp.amount_paid
      FROM split_participants sp
      JOIN splits s ON s.id = sp.split_id
      WHERE sp.name = ? AND sp.settled = 0
      ORDER BY s.date ASC, sp.id ASC
    `).all(name)

    let remaining = amount
    const updatePart = db.prepare(
      `UPDATE split_participants SET amount_paid = ?, settled = ?, settled_date = ? WHERE id = ?`
    )
    const updateSplit = db.prepare(
      `UPDATE splits SET settled = 1 WHERE id = ?`
    )
    const checkSplit = db.prepare(
      `SELECT COUNT(*) as c FROM split_participants WHERE split_id = ? AND settled = 0`
    )

    for (const row of rows) {
      if (remaining <= 0) break
      const due = row.share - (row.amount_paid ?? 0)
      if (due <= 0) continue
      if (remaining >= due) {
        // Fully settle this participant row
        updatePart.run(row.share, 1, new Date().toISOString().slice(0, 10), row.id)
        remaining = Math.round((remaining - due) * 100) / 100
        // Auto-settle parent split if all participants done
        const unsettled = checkSplit.get(row.split_id)
        if (unsettled.c === 0) updateSplit.run(row.split_id)
      } else {
        // Partial payment on this row
        const newPaid = Math.round(((row.amount_paid ?? 0) + remaining) * 100) / 100
        updatePart.run(newPaid, 0, null, row.id)
        remaining = 0
      }
    }

    res.json({ ok: true, applied: Math.round((amount - remaining) * 100) / 100 })
  })

  r.post('/:id/participants/:pid/settle', (req, res) => {
    req.db.prepare(
      `UPDATE split_participants SET settled = 1, settled_date = date('now') WHERE id = ? AND split_id = ?`
    ).run(req.params.pid, req.params.id)
    // Auto-settle the parent split if all participants are settled
    const unsettled = req.db.prepare(
      `SELECT COUNT(*) as c FROM split_participants WHERE split_id = ? AND settled = 0`
    ).get(req.params.id)
    if (unsettled.c === 0) {
      req.db.prepare(`UPDATE splits SET settled = 1 WHERE id = ?`).run(req.params.id)
    }
    res.json({ ok: true })
  })

  r.post('/:id/settle', (req, res) => {
    req.db.prepare(`UPDATE splits SET settled = 1 WHERE id = ?`).run(req.params.id)
    req.db.prepare(
      `UPDATE split_participants SET settled = 1, settled_date = date('now') WHERE split_id = ? AND settled = 0`
    ).run(req.params.id)
    res.json({ ok: true })
  })

  r.delete('/:id', (req, res) => {
    req.db.prepare(`DELETE FROM split_participants WHERE split_id = ?`).run(req.params.id)
    req.db.prepare(`DELETE FROM splits WHERE id = ?`).run(req.params.id)
    res.json({ ok: true })
  })

  return r
}
