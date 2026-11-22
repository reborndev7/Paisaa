import helmet         from 'helmet'
import rateLimit      from 'express-rate-limit'
import createDOMPurify from 'dompurify'
import { JSDOM }      from 'jsdom'

const purify = createDOMPurify(new JSDOM('').window)

// connectSrc must include the BFF's own origin AND any backend origins it
// proxies to. In production set EXTRA_CSP_CONNECT to a space-separated list
// (e.g. "https://api.example.com https://otherservice.com").
const extraConnect = (process.env.EXTRA_CSP_CONNECT ?? '').split(/\s+/).filter(Boolean)
const devConnect   = process.env.NODE_ENV === 'production'
  ? []
  : ['http://localhost:8000', 'http://localhost:11434', 'ws://localhost:*']

export const helmetConfig = helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc:  ["'self'"],
      scriptSrc:   ["'self'"],
      styleSrc:    ["'self'", "'unsafe-inline'"],
      imgSrc:      ["'self'", 'data:', 'blob:', 'https:'],
      connectSrc:  ["'self'", ...devConnect, ...extraConnect],
      fontSrc:     ["'self'", 'data:'],
      objectSrc:   ["'none'"],
      frameAncestors: ["'none'"],
      upgradeInsecureRequests: process.env.NODE_ENV === 'production' ? [] : null,
    },
  },
  hsts:           { maxAge: 31536000, includeSubDomains: true },
  frameguard:     { action: 'deny' },
  noSniff:        true,
  referrerPolicy: { policy: 'no-referrer' },
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: { policy: 'cross-origin' },
})

export const apiLimiter = rateLimit({
  windowMs:        15 * 60 * 1000,
  max:             parseInt(process.env.RATE_LIMIT_MAX ?? '3000', 10),
  standardHeaders: true,
  legacyHeaders:   false,
  message:         { error: 'Too many requests' },
})

export const strictLimiter = rateLimit({
  windowMs: 60 * 1000,
  max:      parseInt(process.env.STRICT_RATE_LIMIT_MAX ?? '20', 10),
  message:  { error: 'Slow down' },
})

// Recursively sanitize strings; preserve arrays (Object.fromEntries would
// silently coerce them into plain objects keyed by "0","1",… which then makes
// downstream Array.isArray() checks fail and bulk uploads 400 out).
const sanitizeValue = (v) => {
  if (typeof v === 'string') return purify.sanitize(v)
  if (Array.isArray(v))      return v.map(sanitizeValue)
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.entries(v).map(([k, val]) => [k, sanitizeValue(val)]))
  }
  return v
}

export const sanitizeBody = (req, _res, next) => {
  req.body = sanitizeValue(req.body)
  next()
}
