import { Router } from 'express'
import { validate, incomeSchema } from '../middleware/validate.js'
import { sanitizeBody } from '../middleware/security.js'

const ENCRYPTED_FIELDS = ['description']

// ── NPS auto-accrual ─────────────────────────────────────────────────────────
// NPS is deducted from salary by payroll, so it never shows up as a bank
// expense. Each Salary income row adds the configured monthly NPS amount to
// the NPS holding; the amount is stored on the row so deletes/edits reverse it.
const isSalary = (cat) => /^salary$/i.test((cat || '').trim())

function npsMonthly(db) {
  const s = db.prepare(`SELECT value FROM user_settings WHERE key = 'nps_monthly'`).get()
  const n = s ? Number(JSON.parse(s.value)) : 0
  return n > 0 ? n : 0
}

function npsAssetId(req) {
  const row = req.db.prepare(`SELECT id FROM other_assets WHERE kind = 'nps' ORDER BY id LIMIT 1`).get()
  if (row) return row.id
  const meta = JSON.stringify({ bucket: 'retirement', counts: false })
  return req.db.prepare(`INSERT INTO other_assets (kind, name, invested, current_value, meta) VALUES ('nps', ?, 0, 0, ?)`)
    .run(req.crypto.encrypt('NPS'), meta).lastInsertRowid
}

function npsAdjust(req, delta) {
  if (!delta) return
  const id = npsAssetId(req)
  req.db.prepare(`UPDATE other_assets SET invested = MAX(0, COALESCE(invested,0) + ?),
                  current_value = MAX(0, current_value + ?), updated_at = datetime('now') WHERE id = ?`)
    .run(delta, delta, id)
}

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
    const nps = isSalary(category) ? npsMonthly(req.db) : 0
    const id = req.db.transaction(() => {
      const info = req.db.prepare(
        `INSERT INTO income (date, amount, description, category, month_key, source, account, emoji, nps_added)
         VALUES (@date, @amount, @description, @category, @month_key, 'manual', @account, @emoji, @nps)`,
      ).run({
        date, amount,
        description: req.crypto.encrypt(description),
        category, month_key, account, emoji: emoji || null, nps: nps || null,
      })
      npsAdjust(req, nps)
      return info.lastInsertRowid
    })()
    res.status(201).json({ id, nps_added: nps })
  })

  r.put('/:id', sanitizeBody, validate(incomeSchema), (req, res) => {
    const { date, amount, description, category, account = 'HDFC', emoji } = req.body
    const month_key = date.slice(0, 7)
    const prev = req.db.prepare('SELECT nps_added FROM income WHERE id = ?').get(req.params.id)
    // Keep an existing accrual if it's still a salary row; drop it otherwise.
    const nps = isSalary(category) ? (prev?.nps_added || npsMonthly(req.db)) : 0
    req.db.transaction(() => {
      req.db.prepare(
        `UPDATE income SET date=@date, amount=@amount, description=@description,
         category=@category, month_key=@month_key, account=@account, emoji=@emoji, nps_added=@nps WHERE id=@id`,
      ).run({
        date, amount,
        description: req.crypto.encrypt(description),
        category, month_key, account, emoji: emoji || null, nps: nps || null, id: req.params.id,
      })
      npsAdjust(req, nps - (prev?.nps_added || 0))
    })()
    res.json({ ok: true })
  })

  r.delete('/:id', (req, res) => {
    const prev = req.db.prepare('SELECT nps_added FROM income WHERE id = ?').get(req.params.id)
    req.db.transaction(() => {
      npsAdjust(req, -(prev?.nps_added || 0))
      req.db.prepare('DELETE FROM income WHERE id = ?').run(req.params.id)
    })()
    res.json({ ok: true })
  })

  return r
}
