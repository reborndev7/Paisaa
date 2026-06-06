/**
 * Session-based auth using opaque session ids stored in master.db.
 *
 * Cookie: `sid=<sessionId>; HttpOnly; Secure (prod); SameSite=Lax|None`.
 * On every request, requireAuth():
 *   1. Reads sid cookie.
 *   2. Looks up session in master.db; rejects if missing/expired.
 *   3. Loads user, unwraps DEK, attaches { user, db, crypto } to req.
 */
import { randomBytes, createHash } from 'crypto'
import { getMasterDb } from '../db/master.js'
import { getUserDb } from '../db/userDb.js'
import { makeUserCrypto, unwrapDek } from '../services/crypto.js'

const SESSION_DAYS = parseInt(process.env.SESSION_DAYS ?? '30', 10)
const COOKIE_NAME  = 'sid'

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
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${encodeURIComponent(sessionId)}; ${cookieFlags()}; Max-Age=${maxAge}`,
  )
}

export function clearSessionCookie(res) {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=; ${cookieFlags()}; Max-Age=0`,
  )
}

export function readSessionCookie(req) {
  const cookies = parseCookies(req.headers.cookie)
  return cookies[COOKIE_NAME] || null
}

export function createSession({ userId, userAgent, ip }) {
  const master = getMasterDb()
  const sessionId = randomBytes(32).toString('base64url')
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000).toISOString()
  const ipHash = ip ? createHash('sha256').update(String(ip)).digest('hex').slice(0, 32) : null
  master.prepare(`
    INSERT INTO sessions (id, user_id, expires_at, user_agent, ip_hash)
    VALUES (?, ?, ?, ?, ?)
  `).run(sessionId, userId, expiresAt, userAgent ?? null, ipHash)
  return sessionId
}

export function destroySession(sessionId) {
  const master = getMasterDb()
  master.prepare('DELETE FROM sessions WHERE id = ?').run(sessionId)
}

function loadSession(sessionId) {
  if (!sessionId) return null
  const master = getMasterDb()
  const row = master.prepare(`
    SELECT s.id, s.user_id, s.expires_at,
           u.id as u_id, u.email, u.name, u.picture_url, u.wrapped_dek
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.id = ?
  `).get(sessionId)
  if (!row) return null
  if (new Date(row.expires_at).getTime() < Date.now()) {
    master.prepare('DELETE FROM sessions WHERE id = ?').run(sessionId)
    return null
  }
  return row
}

// Per-process cache of unwrapped DEKs so we don't AES-decrypt the wrapper on
// every request. Bounded by user count in the process; cleared on logout.
const _dekCache = new Map()

export function requireAuth(req, res, next) {
  const sid = readSessionCookie(req)
  const row = sid ? loadSession(sid) : null
  if (!row) {
    return res.status(401).json({ error: 'Not authenticated' })
  }
  const userId = row.u_id
  let dek = _dekCache.get(userId)
  if (!dek) {
    dek = unwrapDek(row.wrapped_dek)
    _dekCache.set(userId, dek)
  }
  req.user = {
    id: userId, email: row.email, name: row.name, picture_url: row.picture_url,
  }
  req.db = getUserDb(userId)
  req.crypto = makeUserCrypto(dek)
  req.sessionId = row.id
  next()
}

export function invalidateDekCache(userId) {
  _dekCache.delete(userId)
}

/** Periodic cleanup of expired sessions. Call on a timer. */
export function purgeExpiredSessions() {
  try {
    const master = getMasterDb()
    master.prepare(`DELETE FROM sessions WHERE expires_at < datetime('now')`).run()
  } catch (e) {
    // master DB not yet initialised in some boot paths — skip silently.
  }
}
