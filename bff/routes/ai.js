import { Router } from 'express'
import { strictLimiter } from '../middleware/security.js'
import { userAiLimiter, aiDailyQuota } from '../middleware/quotas.js'
import { buildChatContext, buildGreetingFacts } from '../services/chatContext.js'

const PY = () => process.env.PYTHON_BACKEND_URL ?? 'http://localhost:8000'
const internalHeaders = () => (
  process.env.INTERNAL_API_TOKEN ? { 'X-Internal-Token': process.env.INTERNAL_API_TOKEN } : {}
)

const PRIVATE_CONTEXT = 'PRIVACY MODE: the user has hidden their amounts, so none of their data was shared with you. ' +
  'Do not state, guess or estimate any of their figures. Answer in general terms, and say that turning off ' +
  '"hide amounts" (the eye icon) lets you answer from their own data.'

export function aiRouter() {
  const r = Router()

  r.get('/ping', async (_req, res) => {
    try {
      const resp = await fetch(`${PY()}/health`, {
        signal: AbortSignal.timeout(3000),
        headers: { ...internalHeaders() },
      })
      res.json({ ok: resp.ok })
    } catch {
      res.json({ ok: false })
    }
  })

  // Personal opening lines: one LLM call per user per day writes five, each chat open picks one.
  // The first open of the day waits up to ~3.5s; if generation runs longer it still fills the cache.
  // ponytail: in-memory cache, lost on restart (just regenerates); move to the DB if that matters.
  const greetCache = new Map()   // `${userId}:${day}` -> lines[]
  const greetPending = new Map() // same key -> Promise<lines[]>
  r.post('/greeting', strictLimiter, userAiLimiter, async (req, res) => {
    if (req.body?.private) return res.json({ line: null })   // hide amounts on: nothing leaves the server
    const key = `${req.user.id}:${new Date().toISOString().slice(0, 10)}`
    const pick = lines => (lines?.length ? lines[Math.floor(Math.random() * lines.length)] : null)
    if (greetCache.has(key)) return res.json({ line: pick(greetCache.get(key)) })
    if (!greetPending.has(key)) {
      let facts = ''
      try { facts = buildGreetingFacts(req.db, req.crypto) } catch (e) { console.error('[greeting] facts:', e.message) }
      const p = fetch(`${PY()}/ai/greetings`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...internalHeaders() },
        body: JSON.stringify({ facts }), signal: AbortSignal.timeout(90_000),
      }).then(r => (r.ok ? r.json() : { lines: [] })).then(d => d.lines || []).catch(() => [])
        .then(lines => { if (lines.length) greetCache.set(key, lines); greetPending.delete(key); return lines })
      greetPending.set(key, p)
    }
    const lines = await Promise.race([greetPending.get(key), new Promise(r => setTimeout(() => r(null), 3500))])
    res.json({ line: pick(lines) })
  })

  r.post('/monthly-report', strictLimiter, userAiLimiter, aiDailyQuota, async (req, res) => {
    const db = req.db
    const { month_key } = req.body
    if (!month_key) return res.status(400).json({ error: 'month_key required' })

    const cached = db.prepare(
      `SELECT content FROM ai_reports WHERE month_key = ? AND report_type = 'monthly' ORDER BY generated_at DESC LIMIT 1`,
    ).get(month_key)
    if (cached && !req.query.force) {
      return res.json({ content: req.crypto.decrypt(cached.content), cached: true })
    }

    try {
      const resp  = await fetch(`${PY()}/ai/monthly-report`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', ...internalHeaders() },
        body:    JSON.stringify({ month_key }),
        signal:  AbortSignal.timeout(120_000),
      })
      const data = await resp.json()
      db.prepare(
        `INSERT INTO ai_reports (month_key, report_type, content) VALUES (?, 'monthly', ?)`,
      ).run(month_key, req.crypto.encrypt(data.content))
      res.json(data)
    } catch (e) {
      (console.error('[upstream]', req.originalUrl, e.message), res.status(502).json({ error: 'Upstream service unavailable' }))
    }
  })

  r.post('/chat', strictLimiter, userAiLimiter, aiDailyQuota, async (req, res) => {
    const { message, session_id, month_key, private: hideAmounts } = req.body
    if (!message || !session_id) return res.status(400).json({ error: 'message and session_id required' })

    res.setHeader('Content-Type', 'text/event-stream')
    res.setHeader('Cache-Control', 'no-cache')
    res.setHeader('Connection', 'keep-alive')
    res.setHeader('X-Accel-Buffering', 'no')
    res.flushHeaders()

    try {
      let contextBlock = 'No pre-queried data available.'
      // "Hide amounts" is on: the model gets none of the user's data, so it can't repeat it.
      if (hideAmounts) contextBlock = PRIVATE_CONTEXT
      else try {
        const ctx = buildChatContext(req.db, message, { crypto: req.crypto })
        contextBlock = ctx.contextBlock
      } catch (ctxErr) {
        console.error('[chat] buildChatContext error:', ctxErr.message)
      }

      const pyResp = await fetch(`${PY()}/ai/chat`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', ...internalHeaders() },
        body:    JSON.stringify({ message, session_id, month_key, context_block: contextBlock }),
        signal:  AbortSignal.timeout(180_000),
      })

      if (!pyResp.ok) {
        res.write(`data: ${JSON.stringify({ content: `[AI error: HTTP ${pyResp.status}]` })}\n\n`)
        res.write('data: [DONE]\n\n')
        return res.end()
      }

      const reader = pyResp.body.getReader()
      const decoder = new TextDecoder()
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        res.write(decoder.decode(value, { stream: true }))
      }
      res.write('data: [DONE]\n\n')
    } catch (e) {
      console.error('[chat] proxy error:', e.message)
      res.write(`data: ${JSON.stringify({ content: '[AI unavailable: ' + e.message + ']' })}\n\n`)
      res.write('data: [DONE]\n\n')
    } finally {
      res.end()
    }
  })

  r.get('/anomalies/:month', strictLimiter, userAiLimiter, aiDailyQuota, async (req, res) => {
    // Goes into an internal URL that carries the internal token: never let it be a path.
    if (!/^\d{4}-\d{2}$/.test(req.params.month)) return res.status(400).json({ error: 'month must be YYYY-MM' })
    try {
      const resp = await fetch(`${PY()}/ai/anomalies/${req.params.month}`, {
        signal: AbortSignal.timeout(60_000),
        headers: { ...internalHeaders() },
      })
      const data = await resp.json()
      res.json(data)
    } catch (e) {
      (console.error('[upstream]', req.originalUrl, e.message), res.status(502).json({ error: 'Upstream service unavailable' }))
    }
  })

  r.post('/roast', strictLimiter, userAiLimiter, aiDailyQuota, async (req, res) => {
    try {
      const resp = await fetch(`${PY()}/ai/roast`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', ...internalHeaders() },
        body:    JSON.stringify(req.body),
        signal:  AbortSignal.timeout(20_000),
      })
      const data = await resp.json()
      res.status(resp.status).json(data)
    } catch (e) {
      res.status(503).json({ error: e.message })
    }
  })

  // Called after Excel import: takes {labels:[...], type:'expense'|'income'} and
  // asks the AI to assign an emoji to each. Seeds results into custom_categories.
  r.post('/suggest-category-emojis', strictLimiter, userAiLimiter, aiDailyQuota, async (req, res) => {
    const db = req.db
    const { labels = [], type = 'expense' } = req.body
    if (!Array.isArray(labels) || labels.length === 0) return res.status(400).json({ error: 'labels array required' })
    if (!['expense','income'].includes(type)) return res.status(400).json({ error: 'type must be expense or income' })

    let suggestions = []
    try {
      const resp = await fetch(`${PY()}/ai/suggest-emojis`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', ...internalHeaders() },
        body:    JSON.stringify({ labels, type }),
        signal:  AbortSignal.timeout(30_000),
      })
      suggestions = await resp.json()  // [{label, emoji}, ...]
    } catch {
      // AI unavailable — assign generic emojis by keyword matching
      const KEYWORD_MAP = [
        [/food|eat|restaur|swiggy|zomato|lunch|dinner|breakfast/i,'🍔'],
        [/grocer|kirana|vegeta|fruit|market/i,'🛒'],
        [/travel|flight|hotel|trip|tour/i,'✈️'],
        [/transport|cab|uber|ola|auto|metro|bus|fuel|petrol/i,'🚗'],
        [/shop|cloth|fashion|amazon|flipkart/i,'🛍️'],
        [/health|medic|doctor|pharma|hospital/i,'💊'],
        [/bill|electric|water|gas|internet|mobile/i,'💡'],
        [/rent|house|home/i,'🏠'],
        [/invest|mutual|stock|sip/i,'📈'],
        [/entertain|movie|netflix|stream|game/i,'🎬'],
        [/salary|wage/i,'💼'],
        [/freelance|consult/i,'💻'],
        [/loan|emi|borrow/i,'🏦'],
        [/credit card|cc bill/i,'💳'],
        [/education|school|college|course/i,'📚'],
      ]
      suggestions = labels.map(label => {
        const match = KEYWORD_MAP.find(([re]) => re.test(label))
        return { label, emoji: match ? match[1] : '📦' }
      })
    }

    // Seed into custom_categories (INSERT OR IGNORE — don't overwrite user edits)
    const insert = db.prepare(`INSERT OR IGNORE INTO custom_categories (type, label, emoji, sort_order) VALUES (?,?,?,?)`)
    const maxRow = db.prepare(`SELECT COALESCE(MAX(sort_order),0) as m FROM custom_categories WHERE type=?`).get(type)
    let order = (maxRow?.m ?? 0)
    const tx = db.transaction(() => {
      for (const { label, emoji } of suggestions) {
        insert.run(type, String(label).trim(), emoji ?? '📦', ++order)
      }
    })
    tx()

    res.json({ ok: true, seeded: suggestions })
  })

  r.post('/investment-analysis', strictLimiter, userAiLimiter, aiDailyQuota, async (req, res) => {
    try {
      const resp = await fetch(`${PY()}/ai/investment-analysis`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', ...internalHeaders() },
        body:    JSON.stringify(req.body),
        signal:  AbortSignal.timeout(120_000),
      })
      res.json(await resp.json())
    } catch (e) {
      (console.error('[upstream]', req.originalUrl, e.message), res.status(502).json({ error: 'Upstream service unavailable' }))
    }
  })

  return r
}
