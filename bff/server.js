import { config } from 'dotenv'
import { cardStatus, billDues, sanitizeCards } from './services/cards.js'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { existsSync } from 'fs'
config({ path: resolve(dirname(fileURLToPath(import.meta.url)), '../.env') })

import express from 'express'
import cors    from 'cors'
import pino    from 'pino'
import cron    from 'node-cron'

import { getMasterDb }                              from './db/master.js'
import { helmetConfig, apiLimiter, sanitizeBody }   from './middleware/security.js'
import { errorHandler }                             from './middleware/errorHandler.js'
import { requireAuth, requireAdmin, purgeExpiredSessions, authDisabled } from './middleware/auth.js'
import { storageGuard, purgeAiUsage } from './middleware/quotas.js'
import { appReleaseRouter } from './routes/appRelease.js'
import { alertsIngestRouter, registerAlerts } from './routes/alerts.js'
import { authRouter }                               from './routes/auth.js'
import { expensesRouter }                           from './routes/expenses.js'
import { incomeRouter }                             from './routes/income.js'
import { loansRouter }                              from './routes/loans.js'
import { recurringRouter }                          from './routes/recurring.js'
import { investmentsRouter }                        from './routes/investments.js'
import { analyticsRouter }                          from './routes/analytics.js'
import { aiRouter }                                 from './routes/ai.js'
import { exportRouter }                             from './routes/export.js'
import { importRouter }                             from './routes/import.js'
import { statementsRouter }                         from './routes/statements.js'
import { selfTransfersRouter }                      from './routes/selfTransfers.js'
import { splitsRouter }                             from './routes/splits.js'
import { wealthRouter } from './routes/wealth.js'
import { adminRouter } from './routes/admin.js'

const logger = pino({ transport: { target: 'pino-pretty' } })

// Initialise master DB (sessions + users) before anything else.
getMasterDb()

const app  = express()
const PORT = process.env.PORT ?? 3001

// ── Trust proxy & CORS ──────────────────────────────────────────────────────
// On Railway / Vercel / Render the BFF sits behind a load balancer, so the
// rate limiter and req.ip need TRUST_PROXY. Default to 1 hop in production.
if (process.env.TRUST_PROXY) {
  app.set('trust proxy', isNaN(parseInt(process.env.TRUST_PROXY)) ? process.env.TRUST_PROXY : parseInt(process.env.TRUST_PROXY))
} else if (process.env.NODE_ENV === 'production') {
  app.set('trust proxy', 1)
}

// Comma-separated list of origins permitted to call this BFF (cookies + CORS).
// Defaults cover local dev (Vite at 5173, BFF own origin at 3001).
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS ?? '')
  .split(',').map(s => s.trim()).filter(Boolean)
// Localhost origins only outside production: in prod they would let any page on the user's machine read their
// data with their (SameSite=None) cookie.
const devOrigins = process.env.NODE_ENV === 'production' ? [] : [/^http:\/\/(localhost|127\.0\.0\.1):\d+$/]

app.use(helmetConfig)
app.use(cors({
  origin: (origin, cb) => {
    if (!origin) return cb(null, true)  // curl / same-origin
    if (ALLOWED_ORIGINS.includes(origin)) return cb(null, true)
    if (devOrigins.some(re => re.test(origin))) return cb(null, true)
    return cb(Object.assign(new Error('Origin not allowed'), { status: 403 }), false)
  },
  credentials: true,
}))
app.use(express.json({ limit: '1mb' }))
// Rate-limit only the API — static frontend assets must not consume the budget.
app.use('/api', apiLimiter)

// ── Public routes ───────────────────────────────────────────────────────────
app.get('/api/health', (_req, res) => res.json({ ok: true, ts: new Date().toISOString() }))
app.use('/api/auth', authRouter())
app.use('/api/alerts', alertsIngestRouter())   // Gmail Apps Script, token auth
app.use('/api/app', appReleaseRouter())         // Android update feed + APK; upload needs RELEASE_TOKEN

// ── Admin (ADMIN_EMAILS only) ───────────────────────────────────────────────
app.use('/api/admin', requireAuth, requireAdmin, adminRouter())

// ── Authenticated routes ────────────────────────────────────────────────────
const userArea = express.Router()
userArea.use(requireAuth)
userArea.use(storageGuard)
registerAlerts(userArea)

userArea.use('/expenses',    expensesRouter())
userArea.use('/income',      incomeRouter())
userArea.use('/loans',       loansRouter())
userArea.use('/recurring',   recurringRouter())
userArea.use('/investments', investmentsRouter())
userArea.use('/analytics',   analyticsRouter())
userArea.use('/ai',          aiRouter())
userArea.use('/export',         exportRouter())
userArea.use('/import',         importRouter())
userArea.use('/statements',     statementsRouter())
userArea.use('/self-transfers', selfTransfersRouter())
userArea.use('/splits',        splitsRouter())
userArea.use('/wealth',        wealthRouter())

// ── User settings (key-value store) ────────────────────────────────────────
userArea.get('/settings', (req, res) => {
  const rows = req.db.prepare('SELECT key, value FROM user_settings').all()
  const out = {}
  for (const r of rows) {
    try { out[r.key] = JSON.parse(r.value) } catch { out[r.key] = r.value }
  }
  res.json(out)
})

userArea.put('/settings', sanitizeBody, (req, res) => {
  const allowed = ['banks', 'credit_groups', 'nps_monthly']
  const upsert = req.db.prepare(`
    INSERT INTO user_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `)
  if ('credit_groups' in req.body) {
    try { req.body.credit_groups = sanitizeCards(req.body.credit_groups) }
    catch (e) { return res.status(400).json({ error: e.message }) }
  }
  const tx = req.db.transaction(() => {
    for (const key of allowed) {
      if (key in req.body) {
        const val = typeof req.body[key] === 'string' ? req.body[key] : JSON.stringify(req.body[key])
        upsert.run(key, val)
      }
    }
  })
  tx()
  res.json({ ok: true })
})

// Upcoming dues: each credit card's billing cycle (statement, unbilled, due date) and recurring bills' due dates.
userArea.get('/dues', (req, res) => res.json({ ...cardStatus(req.db, req.crypto), bills: billDues(req.db, req.crypto) }))

userArea.get('/budgets', (req, res) => {
  res.json(req.db.prepare('SELECT * FROM budgets ORDER BY category').all())
})
userArea.post('/budgets', sanitizeBody, (req, res) => {
  const { category, monthly_limit, alert_pct = 80 } = req.body
  if (!category || !(monthly_limit > 0)) {
    return res.status(400).json({ error: 'category and positive monthly_limit are required' })
  }
  req.db.prepare(`
    INSERT INTO budgets (category, monthly_limit, alert_pct) VALUES (?, ?, ?)
    ON CONFLICT(category) DO UPDATE SET monthly_limit = excluded.monthly_limit, alert_pct = excluded.alert_pct
  `).run(category, monthly_limit, alert_pct)
  res.json({ ok: true })
})
userArea.delete('/budgets/:id', (req, res) => {
  req.db.prepare('DELETE FROM budgets WHERE id = ?').run(req.params.id)
  res.json({ ok: true })
})

// ── Custom categories ────────────────────────────────────────────────────────
userArea.get('/settings/categories', (req, res) => {
  res.json(req.db.prepare(`SELECT * FROM custom_categories ORDER BY type, sort_order, id`).all())
})
userArea.post('/settings/categories', sanitizeBody, (req, res) => {
  const { type, label, emoji = '📦' } = req.body
  if (!type || !label?.trim()) return res.status(400).json({ error: 'type and label required' })
  if (!['expense','income'].includes(type)) return res.status(400).json({ error: 'type must be expense or income' })
  const maxOrder = req.db.prepare(`SELECT COALESCE(MAX(sort_order),0) as m FROM custom_categories WHERE type=?`).get(type).m
  const row = req.db.prepare(`INSERT OR IGNORE INTO custom_categories (type, label, emoji, sort_order) VALUES (?,?,?,?) RETURNING *`).get(type, label.trim(), emoji, maxOrder + 1)
  res.json(row ?? { error: 'duplicate' })
})
userArea.patch('/settings/categories/:id', sanitizeBody, (req, res) => {
  const { label, emoji } = req.body
  if (!label?.trim()) return res.status(400).json({ error: 'label required' })
  req.db.prepare(`UPDATE custom_categories SET label=?, emoji=? WHERE id=?`).run(label.trim(), emoji ?? '📦', req.params.id)
  res.json({ ok: true })
})
userArea.delete('/settings/categories/:id', (req, res) => {
  req.db.prepare(`DELETE FROM custom_categories WHERE id=?`).run(req.params.id)
  res.json({ ok: true })
})

// ── Custom payment modes ─────────────────────────────────────────────────────
userArea.get('/settings/payment-modes', (req, res) => {
  res.json(req.db.prepare(`SELECT * FROM custom_payment_modes ORDER BY sort_order, id`).all())
})
userArea.post('/settings/payment-modes', sanitizeBody, (req, res) => {
  const { label, emoji = '💳' } = req.body
  if (!label?.trim()) return res.status(400).json({ error: 'label required' })
  const maxOrder = req.db.prepare(`SELECT COALESCE(MAX(sort_order),0) as m FROM custom_payment_modes`).get().m
  const row = req.db.prepare(`INSERT OR IGNORE INTO custom_payment_modes (label, emoji, sort_order) VALUES (?,?,?) RETURNING *`).get(label.trim(), emoji, maxOrder + 1)
  res.json(row ?? { error: 'duplicate' })
})
userArea.patch('/settings/payment-modes/:id', sanitizeBody, (req, res) => {
  const { label, emoji } = req.body
  if (!label?.trim()) return res.status(400).json({ error: 'label required' })
  req.db.prepare(`UPDATE custom_payment_modes SET label=?, emoji=? WHERE id=?`).run(label.trim(), emoji ?? '💳', req.params.id)
  res.json({ ok: true })
})
userArea.delete('/settings/payment-modes/:id', (req, res) => {
  req.db.prepare(`DELETE FROM custom_payment_modes WHERE id=?`).run(req.params.id)
  res.json({ ok: true })
})

app.use('/api', userArea)

// ── Periodic jobs ───────────────────────────────────────────────────────────
// Stock-price cron is per-user data now, so we'd need to iterate every user's
// DB to refresh. Disabled here — users can hit the on-demand refresh endpoint
// (POST /api/investments/stocks/refresh) when they open the Investments tab.
// To re-enable system-wide refresh, walk master.db users and call getUserDb()
// for each — wire it up in a follow-up if cost/latency justifies it.

cron.schedule('0 3 * * *', () => {
  try { purgeExpiredSessions() } catch (e) { logger.error({ err: e.message }, 'session purge failed') }
  try { purgeAiUsage() } catch (e) { logger.error({ err: e.message }, 'ai usage purge failed') }
})

// ── Single-port mode: serve the built frontend from this same server ────────
// When the frontend has been built (frontend/dist exists), the BFF serves the
// SPA on the SAME port as the API — no separate frontend port needed. The API
// stays under /api; everything else falls back to index.html for the SPA
// router. Disable explicitly with SERVE_FRONTEND=0, or point FRONTEND_DIST
// elsewhere. In local dev with HMR you'd instead run Vite (see npm run dev),
// which proxies /api here so the browser still only ever uses one origin.
const FRONTEND_DIST = process.env.FRONTEND_DIST
  ?? resolve(dirname(fileURLToPath(import.meta.url)), '../frontend/dist')
if (process.env.SERVE_FRONTEND !== '0' && existsSync(FRONTEND_DIST)) {
  app.use(express.static(FRONTEND_DIST))
  // SPA fallback for any non-/api GET that didn't match a real static file.
  app.get(/^\/(?!api(?:\/|$)).*/, (_req, res) => {
    res.sendFile(resolve(FRONTEND_DIST, 'index.html'))
  })
  logger.info(`Serving frontend (single-port mode) from ${FRONTEND_DIST}`)
} else {
  logger.info('Frontend not bundled — API-only mode (run the frontend separately).')
}

app.use(errorHandler)

app.listen(PORT, () => {
  logger.info(`BFF running on http://localhost:${PORT}`)
  if (authDisabled()) {
    console.warn(
      '\n' +
      '  ############################################################\n' +
      '  #  AUTH IS DISABLED — every request runs as the first user #\n' +
      '  #  Local development only. Unset AUTH_DISABLED in .env      #\n' +
      '  #  before you push or deploy.                               #\n' +
      '  ############################################################\n',
    )
  }
})
