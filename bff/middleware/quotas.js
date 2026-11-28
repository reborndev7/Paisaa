/**
 * Guardrails that make public sign-up safe: one account can't drain the AI key, flood uploads or fill the disk.
 * Every limit is per signed-in user (IP limits alone are easy to spread out) and tunable from env.
 *
 *   AI_DAILY_LIMIT      LLM calls per user per UTC day (chat, meme roast, reports…)   default 60
 *   AI_PER_MIN          LLM calls per user per minute                                default 10
 *   UPLOADS_PER_HOUR    imports per user per hour                                    default 10
 *   USER_STORAGE_MB     max size of one user's database                              default 50
 */
import rateLimit from 'express-rate-limit'
import { statSync } from 'fs'
import { getMasterDb, userDbPath } from '../db/master.js'

const env = (k, d) => {
  const n = parseInt(process.env[k] ?? '', 10)
  return Number.isFinite(n) && n > 0 ? n : d
}

const perUser = (windowMs, max, error) => rateLimit({
  windowMs, max, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => req.user.id,
  message: { error, code: 'rate_limited' },
})

export const userAiLimiter = perUser(60_000, env('AI_PER_MIN', 10), 'Too many AI requests. Try again in a minute.')
export const userUploadLimiter = perUser(60 * 60_000, env('UPLOADS_PER_HOUR', 10), 'Too many imports. Try again in an hour.')

let usageReady = false
function usageTable() {
  if (usageReady) return getMasterDb()
  const db = getMasterDb()
  db.exec(`CREATE TABLE IF NOT EXISTS ai_usage (
    user_id TEXT NOT NULL, day TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, day))`)
  usageReady = true
  return db
}

/** Counts one LLM call against today's quota (UTC); refuses once the quota is used up. Kept in master.db so restarts don't reset it. */
export function aiDailyQuota(req, res, next) {
  const limit = env('AI_DAILY_LIMIT', 60)
  const db = usageTable()
  const day = new Date().toISOString().slice(0, 10)
  const used = db.prepare(`INSERT INTO ai_usage (user_id, day, n) VALUES (?, ?, 1)
    ON CONFLICT(user_id, day) DO UPDATE SET n = n + 1 RETURNING n`).get(req.user.id, day).n
  if (used > limit) {
    db.prepare('UPDATE ai_usage SET n = ? WHERE user_id = ? AND day = ?').run(limit, req.user.id, day)  // don't keep counting refusals
    return res.status(429).json({ error: `Daily AI limit reached (${limit} requests). It resets at 5:30 AM IST.`, code: 'ai_quota' })
  }
  res.setHeader('X-AI-Quota-Remaining', String(limit - used))
  next()
}

/** Old usage rows are only needed for today; called from the nightly cron. */
export function purgeAiUsage() {
  usageTable().prepare(`DELETE FROM ai_usage WHERE day < date('now', '-2 days')`).run()
}

function dbBytes(userId) {
  const p = userDbPath(userId)
  let total = 0
  for (const f of [p, `${p}-wal`]) { try { total += statSync(f).size } catch {} }
  return total
}

/** Refuses writes once a user's database passes USER_STORAGE_MB. Reads and deletes still work, so they can free space. */
export function storageGuard(req, res, next) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS' || req.method === 'DELETE') return next()
  const mb = env('USER_STORAGE_MB', 50)
  if (dbBytes(req.user.id) > mb * 1024 * 1024) {
    return res.status(413).json({ error: `Storage limit reached (${mb} MB). Delete old data to add more.`, code: 'storage_quota' })
  }
  next()
}

/** Upload size for imports, in bytes. */
export const maxUploadBytes = () => env('MAX_UPLOAD_MB', 10) * 1024 * 1024
