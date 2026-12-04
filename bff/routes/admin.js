/**
 * Owner-only admin API (ADMIN_EMAILS). Mounted at /api/admin behind requireAuth + requireAdmin.
 *
 *   GET  /stats              users + usage counts. Never decrypts anything.
 *   POST /users/:id/data     { reason } → that user's data, decrypted, for a support ticket.
 *                            Writes admin_access_log BEFORE decrypting; the log has no delete route.
 */
import { Router } from 'express'
import { createHash } from 'crypto'
import { existsSync, statSync } from 'fs'
import Database from 'better-sqlite3'
import { getMasterDb, userDbPath } from '../db/master.js'
import { makeUserCrypto, unwrapDek } from '../services/crypto.js'
import { strictLimiter } from '../middleware/security.js'

const ROWS_PER_TABLE = 500

/** Read-only handle: admin views must never migrate, cache or write a user's database. */
function openReadOnly(userId) {
  const p = userDbPath(userId)
  return existsSync(p) ? new Database(p, { readonly: true, fileMustExist: true }) : null
}

function dbMb(userId) {
  const p = userDbPath(userId)
  let b = 0
  for (const f of [p, `${p}-wal`]) { try { b += statSync(f).size } catch {} }
  return +(b / 1048576).toFixed(2)
}

const one = (db, sql) => { try { return db.prepare(sql).get() } catch { return null } }

export function adminRouter() {
  const r = Router()
  const master = getMasterDb()

  r.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next() })

  // ponytail: opens every user DB per request; fine for hundreds of users, cache counts if it gets slow.
  r.get('/stats', (_req, res) => {
    const today = new Date().toISOString().slice(0, 10)
    const users = master.prepare(`
      SELECT u.id, u.email, u.name, u.created_at, u.last_login_at,
             (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.expires_at > datetime('now')) AS sessions
      FROM users u ORDER BY u.created_at DESC
    `).all()
    let aiToday = () => 0
    try {
      const q = master.prepare('SELECT n FROM ai_usage WHERE user_id = ? AND day = ?')
      aiToday = (id) => q.get(id, today)?.n ?? 0
    } catch {}  // ai_usage is created lazily on the first AI call

    for (const u of users) {
      u.ai_today = aiToday(u.id)
      u.db_mb = dbMb(u.id)
      const db = openReadOnly(u.id)
      if (!db) { u.expenses = u.income = 0; u.last_entry = null; continue }
      try {
        u.expenses = one(db, 'SELECT COUNT(*) n FROM expenses')?.n ?? 0
        u.income = one(db, 'SELECT COUNT(*) n FROM income')?.n ?? 0
        u.last_entry = one(db, 'SELECT MAX(created_at) d FROM expenses')?.d ?? null
      } finally { db.close() }
    }

    const weekAgo = Date.now() - 7 * 86400_000
    const t = (s) => (s ? new Date(s.replace(' ', 'T') + (s.endsWith('Z') ? '' : 'Z')).getTime() : 0)
    const log = master.prepare(`
      SELECT l.id, l.reason, l.created_at, a.email AS admin_email, u.email AS user_email, l.target_user_id
      FROM admin_access_log l
      LEFT JOIN users a ON a.id = l.admin_id
      LEFT JOIN users u ON u.id = l.target_user_id
      ORDER BY l.id DESC LIMIT 100
    `).all()

    res.json({
      totals: {
        users: users.length,
        new_7d: users.filter(u => t(u.created_at) > weekAgo).length,
        active_7d: users.filter(u => t(u.last_login_at) > weekAgo).length,
        entries: users.reduce((s, u) => s + u.expenses + u.income, 0),
      },
      users,
      log,
    })
  })

  r.post('/users/:id/data', strictLimiter, (req, res) => {
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : ''
    if (reason.length < 8 || reason.length > 300) {
      return res.status(400).json({ error: 'Give a reason of 8–300 characters (ticket id + why).' })
    }
    const target = master.prepare('SELECT id, email, name, created_at, wrapped_dek FROM users WHERE id = ?').get(req.params.id)
    if (!target) return res.status(404).json({ error: 'No such user' })

    const ipHash = req.ip ? createHash('sha256').update(String(req.ip)).digest('hex').slice(0, 32) : null
    master.prepare('INSERT INTO admin_access_log (admin_id, target_user_id, reason, ip_hash) VALUES (?, ?, ?, ?)')
      .run(req.user.id, target.id, reason, ipHash)

    const db = openReadOnly(target.id)
    const out = { user: { id: target.id, email: target.email, name: target.name, created_at: target.created_at }, tables: {} }
    if (!db) return res.json(out)
    try {
      const { decrypt } = makeUserCrypto(unwrapDek(target.wrapped_dek))
      const dec = (v) => {
        if (typeof v !== 'string' || !v.startsWith('enc:')) return v
        try { return decrypt(v) } catch { return '[decrypt failed]' }
      }
      const tables = db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`).all()
      for (const { name } of tables) {
        const q = `"${name.replace(/"/g, '""')}"`
        const count = db.prepare(`SELECT COUNT(*) n FROM ${q}`).get().n
        if (!count) continue
        const rows = db.prepare(`SELECT * FROM ${q} ORDER BY rowid DESC LIMIT ${ROWS_PER_TABLE}`).all()
        for (const row of rows) for (const k in row) row[k] = dec(row[k])
        out.tables[name] = { count, rows }
      }
    } finally { db.close() }
    res.json(out)
  })

  return r
}
