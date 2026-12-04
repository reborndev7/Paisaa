/**
 * Google OAuth 2.0 (Authorization Code flow).
 *
 *   GET  /api/auth/google         → redirect user to Google with state+PKCE
 *   GET  /api/auth/google/callback → exchange code, create user if first time,
 *                                    set session cookie, redirect to frontend
 *   GET  /api/auth/me             → current user (or 401)
 *   POST /api/auth/logout         → destroy session
 *
 * Native app (Android): GET /api/auth/google?app=1&challenge=<b64url sha256(verifier)>
 * ends at paisaa://auth?code=<one-time code> instead of a cookie; the app then
 * POSTs /api/auth/app/exchange { code, verifier } and gets { sid } back, which
 * it sends as `Authorization: Bearer <sid>`.
 */
import { Router } from 'express'
import { randomBytes, randomUUID, createHash, timingSafeEqual } from 'crypto'
import { OAuth2Client } from 'google-auth-library'
import { getMasterDb } from '../db/master.js'
import { getUserDb } from '../db/userDb.js'
import {
  createSession, setSessionCookie, clearSessionCookie,
  readSessionId, destroySession, requireAuth, invalidateDekCache, sessionUserId, readCookie, isAdmin,
} from '../middleware/auth.js'
import { strictLimiter } from '../middleware/security.js'
import { generateDek, wrapDek } from '../services/crypto.js'

const STATE_TTL_MIN = 10
const APP_CODE_TTL_MIN = 2
const APP_REDIRECT = 'paisaa://auth'
const B64URL_SHA256 = /^[A-Za-z0-9_-]{43}$/

function getOAuthClient() {
  const clientId     = process.env.GOOGLE_CLIENT_ID
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET
  const redirectUri  = process.env.GOOGLE_REDIRECT_URI
  if (!clientId || !clientSecret || !redirectUri) {
    throw Object.assign(
      new Error('Google OAuth env vars missing: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI'),
      { status: 500 },
    )
  }
  return new OAuth2Client({ clientId, clientSecret, redirectUri })
}

function frontendUrl() {
  return process.env.FRONTEND_URL || 'http://localhost:5173'
}

/**
 * Who may create a NEW account (existing users always sign in). Open to anyone. Optional knobs, off unless set:
 * ALLOWED_EMAILS (comma-separated) restricts sign-up to a list; MAX_USERS caps the number of accounts.
 */
function signupAllowed(email) {
  const list = (process.env.ALLOWED_EMAILS ?? '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
  if (list.length) return list.includes(String(email).toLowerCase())
  const max = parseInt(process.env.MAX_USERS ?? '', 10)
  return !(max > 0) || getMasterDb().prepare('SELECT COUNT(*) AS n FROM users').get().n < max
}

// The OAuth state is also set as a cookie on this browser and must match in the callback, so a callback URL
// minted by someone else can't sign this browser into their account (login CSRF).
const STATE_COOKIE = 'oauth_state'
function stateCookie(value, maxAge) {
  const secure = process.env.NODE_ENV === 'production' ? 'Secure; ' : ''
  return `${STATE_COOKIE}=${value}; HttpOnly; ${secure}SameSite=Lax; Path=/api/auth; Max-Age=${maxAge}`
}

function safeRedirect(target) {
  // Only allow redirecting to our configured frontend origin.
  try {
    const base = new URL(frontendUrl())
    const url  = new URL(target, base)
    if (url.origin !== base.origin) return frontendUrl()
    return url.toString()
  } catch {
    return frontendUrl()
  }
}

export function authRouter() {
  const r = Router()
  const master = getMasterDb()

  r.get('/google', (req, res) => {
    let client
    try { client = getOAuthClient() } catch (e) {
      return res.status(e.status ?? 500).json({ error: e.message })
    }
    master.prepare(`DELETE FROM oauth_states WHERE (julianday('now') - julianday(created_at)) * 24 * 60 > ?`).run(STATE_TTL_MIN)
    master.prepare(`DELETE FROM app_logins WHERE (julianday('now') - julianday(created_at)) * 24 * 60 > ?`).run(STATE_TTL_MIN)
    const state = randomBytes(24).toString('base64url')
    res.append('Set-Cookie', stateCookie(state, STATE_TTL_MIN * 60))
    const rawRedirect = req.query.redirect_to ?? null
    const safeRedirectTo = rawRedirect && /^\/[^/\\]/.test(rawRedirect) ? rawRedirect : null
    master.prepare(
      'INSERT INTO oauth_states (state, redirect_to) VALUES (?, ?)',
    ).run(state, safeRedirectTo)
    if (req.query.app === '1') {
      const challenge = String(req.query.challenge ?? '')
      if (!B64URL_SHA256.test(challenge)) return res.status(400).json({ error: 'Invalid challenge' })
      master.prepare('INSERT INTO app_logins (state, challenge) VALUES (?, ?)').run(state, challenge)
    }

    const url = client.generateAuthUrl({
      access_type: 'online',
      scope: ['openid', 'email', 'profile'],
      state,
      include_granted_scopes: true,
      prompt: 'select_account',
    })
    res.redirect(url)
  })

  r.get('/google/callback', async (req, res) => {
    const { code, state } = req.query
    if (!code || !state) return res.status(400).send('Missing code or state')
    const bound = readCookie(req, STATE_COOKIE)
    res.append('Set-Cookie', stateCookie('', 0))
    if (!bound || bound !== state) return res.status(400).send('Sign-in expired or started in another browser. Please try again.')

    // Verify + consume the state token (anti-CSRF). One-time use, with TTL.
    const stRow = master.prepare(
      `SELECT redirect_to,
              (julianday('now') - julianday(created_at)) * 24 * 60 as age_min
       FROM oauth_states WHERE state = ?`,
    ).get(state)
    master.prepare('DELETE FROM oauth_states WHERE state = ?').run(state)
    if (!stRow || stRow.age_min > STATE_TTL_MIN) {
      return res.status(400).send('Invalid or expired auth state')
    }
    // Garbage-collect old states opportunistically.
    master.prepare(
      `DELETE FROM oauth_states WHERE (julianday('now') - julianday(created_at)) * 24 * 60 > ?`,
    ).run(STATE_TTL_MIN)

    let client
    try { client = getOAuthClient() } catch (e) {
      return res.status(500).send(e.message)
    }

    let tokens
    try {
      const { tokens: t } = await client.getToken(code)
      tokens = t
    } catch (e) {
      return res.status(400).send(`Token exchange failed: ${e.message}`)
    }
    if (!tokens.id_token) return res.status(400).send('No id_token in response')

    let payload
    try {
      const ticket = await client.verifyIdToken({
        idToken: tokens.id_token,
        audience: process.env.GOOGLE_CLIENT_ID,
      })
      payload = ticket.getPayload()
    } catch (e) {
      return res.status(400).send(`ID token verification failed: ${e.message}`)
    }
    if (!payload?.sub || !payload?.email) {
      return res.status(400).send('Missing sub/email in Google profile')
    }
    if (!payload.email_verified) {
      return res.status(403).send('Google email is not verified')
    }

    // Fallback to verified email: the OAuth client was recreated in a new GCP
    // project (old one purged 2026-10-09), which may issue a different `sub`
    // for the same person. Relinking keeps their row, DEK and data.
    const existing = master.prepare(
      'SELECT id FROM users WHERE google_sub = ?',
    ).get(payload.sub) ?? master.prepare(`
      SELECT id FROM users
      WHERE lower(email) = lower(?) AND email_verified = 1
      ORDER BY last_login_at DESC LIMIT 1
    `).get(payload.email)

    let userId
    if (existing) {
      userId = existing.id
      master.prepare(`
        UPDATE users SET
          google_sub = ?, email = ?, name = ?, picture_url = ?, email_verified = ?,
          last_login_at = datetime('now')
        WHERE id = ?
      `).run(
        payload.sub, payload.email, payload.name ?? null, payload.picture ?? null,
        payload.email_verified ? 1 : 0, userId,
      )
    } else {
      if (!signupAllowed(payload.email)) return res.status(403).send('PAISAA is not accepting new accounts right now.')
      userId = randomUUID().replace(/-/g, '')
      const dek = generateDek()
      const wrapped = wrapDek(dek)
      master.prepare(`
        INSERT INTO users (id, google_sub, email, email_verified, name, picture_url, wrapped_dek, last_login_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
      `).run(
        userId, payload.sub, payload.email, payload.email_verified ? 1 : 0,
        payload.name ?? null, payload.picture ?? null, wrapped,
      )
      // Eagerly create the user's DB file so future requests don't race.
      getUserDb(userId)
    }

    // Other devices stay signed in (phone app + desktop web side by side);
    // sessions still expire after SESSION_DAYS and logout ends its own session.

    // Native app: hand over a one-time code instead of a cookie.
    const appLogin = master.prepare('SELECT state FROM app_logins WHERE state = ?').get(state)
    if (appLogin) {
      const appCode = randomBytes(32).toString('base64url')
      master.prepare("UPDATE app_logins SET code = ?, user_id = ?, created_at = datetime('now') WHERE state = ?").run(appCode, userId, state)
      return res.redirect(`${APP_REDIRECT}?code=${appCode}`)
    }

    const sid = createSession({
      userId,
      userAgent: req.headers['user-agent'] ?? null,
      ip: req.ip ?? req.socket?.remoteAddress ?? null,
    })
    setSessionCookie(res, sid)
    res.redirect(safeRedirect(stRow.redirect_to ?? '/'))
  })

  r.get('/me', requireAuth, (req, res) => {
    res.json({
      id: req.user.id,
      email: req.user.email,
      name: req.user.name,
      picture_url: req.user.picture_url,
      is_admin: isAdmin(req.user.id),
    })
  })

  r.post('/app/exchange', strictLimiter, (req, res) => {
    const { code, verifier } = req.body ?? {}
    if (typeof code !== 'string' || typeof verifier !== 'string' || verifier.length < 43 || verifier.length > 128) {
      return res.status(400).json({ error: 'Missing code or verifier' })
    }
    const row = master.prepare(`
      SELECT state, challenge, user_id,
             (julianday('now') - julianday(created_at)) * 24 * 60 as age_min
      FROM app_logins WHERE code = ?
    `).get(code)
    if (row) master.prepare('DELETE FROM app_logins WHERE state = ?').run(row.state) // one-time use
    master.prepare(
      `DELETE FROM app_logins WHERE (julianday('now') - julianday(created_at)) * 24 * 60 > ?`,
    ).run(STATE_TTL_MIN)
    // created_at is reset when the code is issued, so this is the code's own age.
    if (!row || !row.user_id || row.age_min > APP_CODE_TTL_MIN) {
      return res.status(400).json({ error: 'Invalid or expired code' })
    }
    const got = createHash('sha256').update(verifier).digest()
    const want = Buffer.from(row.challenge, 'base64url')
    if (want.length !== got.length || !timingSafeEqual(got, want)) {
      return res.status(400).json({ error: 'Invalid or expired code' })
    }
    const sid = createSession({
      userId: row.user_id,
      userAgent: req.headers['user-agent'] ?? null,
      ip: req.ip ?? req.socket?.remoteAddress ?? null,
    })
    res.json({ sid })
  })

  r.post('/logout', (req, res) => {
    const sid = readSessionId(req)
    if (sid) {
      try {
        const userId = sessionUserId(sid)
        destroySession(sid)
        if (userId) invalidateDekCache(userId)
      } catch {}
    }
    clearSessionCookie(res)
    res.json({ ok: true })
  })

  return r
}
