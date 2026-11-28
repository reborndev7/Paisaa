/**
 * Android release channel, served by this server instead of the website's static files (Vercel's Hobby plan won't
 * deploy commits made by CI, so a committed APK never went live).
 *
 *   GET /api/app/version.json   public  → { versionCode, versionName, url }
 *   GET /api/app/paisaa.apk     public  → the latest APK
 *   PUT /api/app/release?versionCode=N   X-Release-Token  body: raw APK bytes → { ok, versionCode, bytes }
 *
 * The website forwards /app/version.json and /app/paisaa.apk here (frontend/vercel.json), so the feed URL baked into
 * installed apps and the shareable link keep working. Files live in DATA_DIR/app (persistent volume).
 */
import express from 'express'
import { timingSafeEqual } from 'crypto'
import { mkdirSync, writeFileSync, renameSync, existsSync, readFileSync } from 'fs'
import { join, resolve } from 'path'

const MAX_APK = 80 * 1024 * 1024
const PUBLIC_API = 'https://paisaa-api.duckdns.org/api'

const dir = () => {
  const d = join(resolve(process.env.DATA_DIR ?? '../data'), 'app')
  mkdirSync(d, { recursive: true })
  return d
}

function tokenOk(given) {
  const want = process.env.RELEASE_TOKEN ?? ''
  if (want.length < 24 || typeof given !== 'string') return false
  const a = Buffer.from(given), b = Buffer.from(want)
  return a.length === b.length && timingSafeEqual(a, b)
}

export function appReleaseRouter() {
  const r = express.Router()

  r.get('/version.json', (_req, res) => {
    const f = join(dir(), 'version.json')
    if (!existsSync(f)) return res.status(404).json({ error: 'no release yet' })
    res.set('Cache-Control', 'no-store').type('application/json').send(readFileSync(f))
  })

  r.get('/paisaa.apk', (_req, res) => {
    const f = join(dir(), 'paisaa.apk')
    if (!existsSync(f)) return res.status(404).json({ error: 'no release yet' })
    res.set('Cache-Control', 'no-store')
    res.type('application/vnd.android.package-archive')
    res.set('Content-Disposition', 'attachment; filename="paisaa.apk"')
    res.sendFile(f)
  })

  r.put('/release', express.raw({ type: '*/*', limit: MAX_APK }), (req, res) => {
    if (!tokenOk(req.get('x-release-token'))) return res.status(401).json({ error: 'invalid release token' })
    const versionCode = parseInt(req.query.versionCode, 10)
    const body = req.body
    if (!Number.isInteger(versionCode) || versionCode <= 0) return res.status(400).json({ error: 'versionCode required' })
    // An APK is a zip: refuse anything else so a bad upload can never reach phones.
    if (!Buffer.isBuffer(body) || body.length < 500_000 || body[0] !== 0x50 || body[1] !== 0x4b) {
      return res.status(400).json({ error: 'body is not an APK' })
    }
    const d = dir()
    // Write-then-rename so a phone never downloads a half-written file.
    writeFileSync(join(d, 'paisaa.apk.tmp'), body)
    renameSync(join(d, 'paisaa.apk.tmp'), join(d, 'paisaa.apk'))
    const feed = { versionCode, versionName: `2.0.${versionCode}`, url: `${PUBLIC_API}/app/paisaa.apk?v=${versionCode}` }
    writeFileSync(join(d, 'version.json.tmp'), JSON.stringify(feed))
    renameSync(join(d, 'version.json.tmp'), join(d, 'version.json'))
    res.json({ ok: true, versionCode, bytes: body.length })
  })

  return r
}
