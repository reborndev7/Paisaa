import { Router } from 'express'
import { strictLimiter } from '../middleware/security.js'
import { buildChatContext } from '../services/chatContext.js'

const PY = () => process.env.PYTHON_BACKEND_URL ?? 'http://localhost:8000'
const internalHeaders = () => (
  process.env.INTERNAL_API_TOKEN ? { 'X-Internal-Token': process.env.INTERNAL_API_TOKEN } : {}
)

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

  r.post('/monthly-report', strictLimiter, async (req, res) => {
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
      res.status(502).json({ error: e.message })
    }
  })

  r.post('/chat', strictLimiter, async (req, res) => {
    const { message, session_id, month_key } = req.body
    if (!message || !session_id) return res.status(400).json({ error: 'message and session_id required' })

    res.setHeader('Content-Type', 'text/event-stream')
    res.setHeader('Cache-Control', 'no-cache')
    res.setHeader('Connection', 'keep-alive')
    res.setHeader('X-Accel-Buffering', 'no')
    res.flushHeaders()

    try {
      let contextBlock = 'No pre-queried data available.'
      try {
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

  r.get('/anomalies/:month', strictLimiter, async (req, res) => {
    try {
      const resp = await fetch(`${PY()}/ai/anomalies/${req.params.month}`, {
        signal: AbortSignal.timeout(60_000),
        headers: { ...internalHeaders() },
      })
      const data = await resp.json()
      res.json(data)
    } catch (e) {
      res.status(502).json({ error: e.message })
    }
  })

  r.post('/roast', strictLimiter, async (req, res) => {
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

  r.post('/investment-analysis', strictLimiter, async (req, res) => {
    try {
      const resp = await fetch(`${PY()}/ai/investment-analysis`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', ...internalHeaders() },
        body:    JSON.stringify(req.body),
        signal:  AbortSignal.timeout(120_000),
      })
      res.json(await resp.json())
    } catch (e) {
      res.status(502).json({ error: e.message })
    }
  })

  return r
}
