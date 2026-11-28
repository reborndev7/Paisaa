/**
 * Email payment alerts (credit-card / bank mails) → the app's "add to ledger" popup.
 *
 * A Google Apps Script running in the user's own Gmail posts matching alert mails to
 * POST /api/alerts/ingest with a personal token (X-Paisaa-Token). Nothing is parsed here:
 * the text is stored encrypted with the user's DEK and the app runs the same parser it uses
 * for bank SMS, so there is one parser to tune.
 *
 *   POST /api/alerts/token     (session)  → { token }  new token, replaces the old one; shown once
 *   POST /api/alerts/ingest    (token)    { items: [{ id, date, from, subject, body }] } → { stored }
 *   GET  /api/alerts           (session)  → [{ id, receivedAt, text }] not yet handled, oldest first
 *   POST /api/alerts/:id/done  (session)  → { ok }
 */
import express from 'express'
import { randomBytes, createHash } from 'crypto'
import { getMasterDb } from '../db/master.js'
import { getUserDb } from '../db/userDb.js'
import { makeUserCrypto, unwrapDek } from '../services/crypto.js'

const MAX_ITEMS = 50
const MAX_TEXT  = 2000
const KEEP_DAYS = 30

const hash = (t) => createHash('sha256').update(t).digest('hex')

function ensureMaster() {
  getMasterDb().exec(`CREATE TABLE IF NOT EXISTS ingest_tokens (
    token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE, created_at TEXT DEFAULT (datetime('now')))`)
}

function ensureUser(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS inbox_alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT, msg_id TEXT UNIQUE, received_at TEXT NOT NULL,
    text_enc TEXT NOT NULL, done INTEGER DEFAULT 0)`)
}

/** Public: called by the Gmail Apps Script. Token auth only, no session or cookie. */
export function alertsIngestRouter() {
  const r = express.Router()
  r.post('/ingest', (req, res) => {
    const token = String(req.get('x-paisaa-token') ?? '')
    if (token.length < 20) return res.status(401).json({ error: 'token required' })
    ensureMaster()
    const row = getMasterDb().prepare(`
      SELECT u.id, u.wrapped_dek FROM ingest_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = ?`).get(hash(token))
    if (!row) return res.status(401).json({ error: 'invalid token' })

    const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, MAX_ITEMS) : []
    const db = getUserDb(row.id); ensureUser(db)
    const { encrypt } = makeUserCrypto(unwrapDek(row.wrapped_dek))
    const ins = db.prepare(`INSERT OR IGNORE INTO inbox_alerts (msg_id, received_at, text_enc) VALUES (?, ?, ?)`)
    let stored = 0
    for (const it of items) {
      const id = String(it?.id ?? '').slice(0, 100)
      const text = [it?.from, it?.subject, it?.body].filter(Boolean).map(String).join('\n').slice(0, MAX_TEXT)
      if (!id || !text) continue
      const when = isNaN(Date.parse(it?.date)) ? new Date().toISOString() : new Date(it.date).toISOString()
      stored += ins.run(id, when, encrypt(text)).changes
    }
    db.prepare(`DELETE FROM inbox_alerts WHERE received_at < datetime('now', ?)`).run(`-${KEEP_DAYS} days`)
    res.json({ stored })
  })
  return r
}

/** Session-authenticated routes, mounted on the existing user area. */
export function registerAlerts(userArea) {
  userArea.post('/alerts/token', (req, res) => {
    ensureMaster()
    const token = randomBytes(24).toString('base64url')
    getMasterDb().prepare(`INSERT INTO ingest_tokens (token_hash, user_id) VALUES (?, ?)
      ON CONFLICT(user_id) DO UPDATE SET token_hash = excluded.token_hash, created_at = datetime('now')`).run(hash(token), req.user.id)
    res.json({ token })
  })
  userArea.get('/alerts', (req, res) => {
    ensureUser(req.db)
    const rows = req.db.prepare(`SELECT id, received_at, text_enc FROM inbox_alerts WHERE done = 0 ORDER BY received_at LIMIT 50`).all()
    res.json(rows.map(r => ({ id: r.id, receivedAt: r.received_at, text: req.crypto.decrypt(r.text_enc) })))
  })
  userArea.post('/alerts/:id/done', (req, res) => {
    ensureUser(req.db)
    req.db.prepare(`UPDATE inbox_alerts SET done = 1 WHERE id = ?`).run(req.params.id)
    res.json({ ok: true })
  })
}
