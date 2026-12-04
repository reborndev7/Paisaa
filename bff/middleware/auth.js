/**
 * Session-based auth using opaque session ids stored in master.db.
 *
 * Cookie: `sid=<sessionId>; HttpOnly; Secure (prod); SameSite=Lax|None`.
 * The native app sends the same session id as `Authorization: Bearer <sid>`.
 * On every request, requireAuth():
 *   1. Reads the Bearer header, else the sid cookie.
 *   2. Looks up session in master.db; rejects if missing/expired.
 *   3. Loads user, unwraps DEK, attaches { user, db, crypto } to req.
 */
import { randomBytes, createHash } from 'crypto'
import { getMasterDb } from '../db/master.js'
import { getUserDb } from '../db/userDb.js'
import { makeUserCrypto, unwrapDek } from '../services/crypto.js'

const SESSION_DAYS = parseInt(process.env.SESSION_DAYS ?? '30', 10)
const COOKIE_NAME  = 'sid'

/**
 * LOCAL DEV ONLY — set AUTH_DISABLED=1 in .env to skip Google sign-in.
 * Every request is then served as the first user in master.db.
 *
 * Refuses to start under NODE_ENV=production, so this can never ship enabled.
 * `.env` is gitignored, so the flag itself cannot be committed.
 * Remove the flag (or set it to 0) to restore normal auth.
 */
// Read at call time, not module load: this module is imported before
// server.js runs dotenv's config(), so process.env is empty up here.
export function authDisabled() {
  if (process.env.AUTH_DISABLED !== '1') return false
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'AUTH_DISABLED=1 is a development-only switch and must never run in production. ' +
      'Unset AUTH_DISABLED or set NODE_ENV to something other than "production".',
    )
  }
  return true
}

function parseCookies(header) {
  if (!header) return {}
  const out = {}
  for (const part of header.split(';')) {
    const i = part.indexOf('=')
    if (i < 0) continue
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim())
  }
  return out
}

function isProd() {
  return process.env.NODE_ENV === 'production'
}

function cookieFlags() {
  // Cross-site cookies are needed when the frontend (vercel.app) and BFF
  // (railway.app) live on different sites. SameSite=None requires Secure.
  // In dev (same origin via Vite proxy), Lax is fine and avoids Secure.
  if (isProd()) return 'HttpOnly; Secure; SameSite=None; Path=/'
  return 'HttpOnly; SameSite=Lax; Path=/'
}

export function setSessionCookie(res, sessionId, maxAgeDays = SESSION_DAYS) {
  const maxAge = maxAgeDays * 24 * 60 * 60
  res.append(
    'Set-Cookie',
    `${COOKIE_NAME}=${encodeURIComponent(sessionId)}; ${cookieFlags()}; Max-Age=${maxAge}`,
  )
}

export function clearSessionCookie(res) {
  res.append(
    'Set-Cookie',
    `${COOKIE_NAME}=; ${cookieFlags()}; Max-Age=0`,
  )
}

export function readCookie(req, name) {
  return parseCookies(req.headers.cookie)[name] || null
}

export function readSessionCookie(req) {
  const cookies = parseCookies(req.headers.cookie)
  return cookies[COOKIE_NAME] || null
}

/** Session id from `Authorization: Bearer` (native app) or the sid cookie (web). */
export function readSessionId(req) {
  const m = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? '')
  return m ? m[1] : readSessionCookie(req)
}

/** Sessions are stored as sha256(sid): a leaked master.db doesn't hand out live logins. */
const sidHash = (sid) => createHash('sha256').update(String(sid)).digest('hex')

export function createSession({ userId, userAgent, ip }) {
  const master = getMasterDb()
  const sessionId = randomBytes(32).toString('base64url')
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000).toISOString()
  const ipHash = ip ? createHash('sha256').update(String(ip)).digest('hex').slice(0, 32) : null
  master.prepare(`
    INSERT INTO sessions (id, user_id, expires_at, user_agent, ip_hash)
    VALUES (?, ?, ?, ?, ?)
  `).run(sidHash(sessionId), userId, expiresAt, userAgent ?? null, ipHash)
  return sessionId
}

export function destroySession(sessionId) {
  const master = getMasterDb()
  master.prepare('DELETE FROM sessions WHERE id IN (?, ?)').run(sidHash(sessionId), sessionId)
}

/** user_id for a session id (hashed, or a not-yet-migrated plaintext row). */
export function sessionUserId(sessionId) {
  return getMasterDb().prepare('SELECT user_id FROM sessions WHERE id IN (?, ?)').get(sidHash(sessionId), sessionId)?.user_id ?? null
}

function loadSession(sessionId) {
  if (!sessionId) return null
  const master = getMasterDb()
  const q = master.prepare(`
    SELECT s.id, s.user_id, s.expires_at,
           u.id as u_id, u.email, u.name, u.picture_url, u.wrapped_dek
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.id = ?
  `)
  const hashed = sidHash(sessionId)
  let row = q.get(hashed)
  if (!row) {
    // Sessions created before hashing: upgrade in place so nobody is signed out.
    row = q.get(sessionId)
    if (row) { master.prepare('UPDATE sessions SET id = ? WHERE id = ?').run(hashed, sessionId); row.id = hashed }
  }
  if (!row) return null
  if (new Date(row.expires_at).getTime() < Date.now()) {
    master.prepare('DELETE FROM sessions WHERE id = ?').run(row.id)
    return null
  }
  return row
}

// Per-process cache of unwrapped DEKs so we don't AES-decrypt the wrapper on
// every request. Evicted on logout and during the nightly session purge.
// Each entry: { dek, lastUsed: Date.now() }
const _dekCache = new Map()

/** Dev bypass: serve every request as the first registered user. */
function devUserAuth(req, res, next) {
  const master = getMasterDb()
  const row = master.prepare(`
    SELECT id, email, name, picture_url, wrapped_dek
    FROM users ORDER BY created_at LIMIT 1
  `).get()
  if (!row) {
    return res.status(503).json({
      error: 'AUTH_DISABLED is on but no user exists yet. Sign in once to create one, then re-enable.',
    })
  }
  let entry = _dekCache.get(row.id)
  if (!entry) {
    entry = { dek: unwrapDek(row.wrapped_dek), lastUsed: Date.now() }
    _dekCache.set(row.id, entry)
  } else {
    entry.lastUsed = Date.now()
  }
  req.user = { id: row.id, email: row.email, name: row.name, picture_url: row.picture_url }
  req.db = getUserDb(row.id)
  req.crypto = makeUserCrypto(entry.dek)
  req.sessionId = 'dev-bypass'
  next()
}

export function requireAuth(req, res, next) {
  if (authDisabled()) return devUserAuth(req, res, next)
  const sid = readSessionId(req)
  const row = sid ? loadSession(sid) : null
  if (!row) {
    return res.status(401).json({ error: 'Not authenticated' })
  }
  const userId = row.u_id
  let entry = _dekCache.get(userId)
  if (!entry) {
    entry = { dek: unwrapDek(row.wrapped_dek), lastUsed: Date.now() }
    _dekCache.set(userId, entry)
  } else {
    entry.lastUsed = Date.now()
  }
  req.user = {
    id: userId, email: row.email, name: row.name, picture_url: row.picture_url,
  }
  req.db = getUserDb(userId)
  req.crypto = makeUserCrypto(entry.dek)
  req.sessionId = row.id
  next()
}

/**
 * Admins = verified emails listed in ADMIN_EMAILS (comma-separated). Unset = nobody is admin.
 * Checked against master.db on every call, so removing an email takes effect immediately.
 */
export function isAdmin(userId) {
  const allow = (process.env.ADMIN_EMAILS ?? '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
  if (!allow.length || !userId) return false
  const u = getMasterDb().prepare('SELECT email, email_verified FROM users WHERE id = ?').get(userId)
  return !!u && u.email_verified === 1 && allow.includes(u.email.toLowerCase())
}

/** After requireAuth. 404, not 403, so the admin API doesn't advertise itself. */
export function requireAdmin(req, res, next) {
  if (!isAdmin(req.user?.id)) return res.status(404).json({ error: 'Not found' })
  next()
}

export function invalidateDekCache(userId) {
  _dekCache.delete(userId)
}

/** Evict DEK cache entries for users with no active sessions (called by purge cron). */
function evictStaleDekCache() {
  if (_dekCache.size === 0) return
  try {
    const master = getMasterDb()
    const activeIds = new Set(
      master.prepare(`SELECT DISTINCT user_id FROM sessions WHERE expires_at > datetime('now')`).all().map(r => r.user_id)
    )
    for (const userId of _dekCache.keys()) {
      if (!activeIds.has(userId)) _dekCache.delete(userId)
    }
  } catch {}
}

/** Periodic cleanup of expired sessions. Call on a timer. */
export function purgeExpiredSessions() {
  try {
    const master = getMasterDb()
    master.prepare(`DELETE FROM sessions WHERE expires_at < datetime('now')`).run()
    evictStaleDekCache()
  } catch (e) {
    // master DB not yet initialised in some boot paths — skip silently.
  }
}
