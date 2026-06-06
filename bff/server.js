import { config } from 'dotenv'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
config({ path: resolve(dirname(fileURLToPath(import.meta.url)), '../.env') })

import express from 'express'
import cors    from 'cors'
import pino    from 'pino'
import cron    from 'node-cron'

import { getMasterDb }                              from './db/master.js'
import { helmetConfig, apiLimiter, sanitizeBody }   from './middleware/security.js'
import { errorHandler }                             from './middleware/errorHandler.js'
import { requireAuth, purgeExpiredSessions }        from './middleware/auth.js'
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
const devOrigins = [/^http:\/\/(localhost|127\.0\.0\.1):\d+$/]

app.use(helmetConfig)
app.use(cors({
  origin: (origin, cb) => {
    if (!origin) return cb(null, true)  // curl / same-origin
    if (ALLOWED_ORIGINS.includes(origin)) return cb(null, true)
    if (devOrigins.some(re => re.test(origin))) return cb(null, true)
    return cb(new Error(`Origin ${origin} not allowed`), false)
  },
  credentials: true,
}))
app.use(express.json({ limit: '1mb' }))
app.use(apiLimiter)

// ── Public routes ───────────────────────────────────────────────────────────
app.get('/api/health', (_req, res) => res.json({ ok: true, ts: new Date().toISOString() }))
app.use('/api/auth', authRouter())

// ── Authenticated routes ────────────────────────────────────────────────────
const userArea = express.Router()
userArea.use(requireAuth)

userArea.use('/expenses',    expensesRouter())
userArea.use('/income',      incomeRouter())
userArea.use('/loans',       loansRouter())
userArea.use('/recurring',   recurringRouter())
userArea.use('/investments', investmentsRouter())
userArea.use('/analytics',   analyticsRouter())
userArea.use('/ai',          aiRouter())
userArea.use('/export',      exportRouter())
userArea.use('/import',      importRouter())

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

app.use('/api', userArea)

// ── Periodic jobs ───────────────────────────────────────────────────────────
// Stock-price cron is per-user data now, so we'd need to iterate every user's
// DB to refresh. Disabled here — users can hit the on-demand refresh endpoint
// (POST /api/investments/stocks/refresh) when they open the Investments tab.
// To re-enable system-wide refresh, walk master.db users and call getUserDb()
// for each — wire it up in a follow-up if cost/latency justifies it.

cron.schedule('0 3 * * *', () => {
  try { purgeExpiredSessions() } catch (e) { logger.error({ err: e.message }, 'session purge failed') }
})

app.use(errorHandler)

app.listen(PORT, () => logger.info(`BFF running on http://localhost:${PORT}`))
