/**
 * Google OAuth 2.0 (Authorization Code flow).
 *
 *   GET  /api/auth/google         → redirect user to Google with state+PKCE
 *   GET  /api/auth/google/callback → exchange code, create user if first time,
 *                                    set session cookie, redirect to frontend
 *   GET  /api/auth/me             → current user (or 401)
 *   POST /api/auth/logout         → destroy session
 */
import { Router } from 'express'
import { randomBytes, randomUUID } from 'crypto'
import { OAuth2Client } from 'google-auth-library'
import { getMasterDb } from '../db/master.js'
import { getUserDb } from '../db/userDb.js'
import {
  createSession, setSessionCookie, clearSessionCookie,
  readSessionCookie, destroySession, requireAuth, invalidateDekCache,
} from '../middleware/auth.js'
import { generateDek, wrapDek } from '../services/crypto.js'

const STATE_TTL_MIN = 10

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
    const state = randomBytes(24).toString('base64url')
    const rawRedirect = req.query.redirect_to ?? null
    const safeRedirectTo = rawRedirect && /^\/[^/\\]/.test(rawRedirect) ? rawRedirect : null
    master.prepare(
      'INSERT INTO oauth_states (state, redirect_to) VALUES (?, ?)',
    ).run(state, safeRedirectTo)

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

    // Invalidate all prior sessions for this user so old tokens can't linger.
    master.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId)
    invalidateDekCache(userId)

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
    })
  })

  r.post('/logout', (req, res) => {
    const sid = readSessionCookie(req)
    if (sid) {
      try {
        const row = master.prepare('SELECT user_id FROM sessions WHERE id = ?').get(sid)
        destroySession(sid)
        if (row) invalidateDekCache(row.user_id)
      } catch {}
    }
    clearSessionCookie(res)
    res.json({ ok: true })
  })

  return r
}
