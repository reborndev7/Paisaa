// Self-check for the native-app sign-in handoff: node scripts/check-app-auth.mjs
// Runs against a throwaway DATA_DIR; exits non-zero on the first failure.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash, randomBytes } from 'node:crypto'

const dir = mkdtempSync(join(tmpdir(), 'paisaa-auth-'))
process.env.DATA_DIR = dir
process.env.GOOGLE_CLIENT_ID = 'x'; process.env.GOOGLE_CLIENT_SECRET = 'x'
process.env.GOOGLE_REDIRECT_URI = 'http://localhost/cb'
process.env.KEY_ENCRYPTION_KEY = randomBytes(32).toString('hex')

const { default: express } = await import('express')
const { authRouter } = await import('../routes/auth.js')
const { getMasterDb } = await import('../db/master.js')
const { readSessionId } = await import('../middleware/auth.js')
const { generateDek, wrapDek } = await import('../services/crypto.js')

const app = express()
app.use(express.json())
app.use('/api/auth', authRouter())
app.use((e, _q, res, _n) => { console.error('route error:', e.message); res.status(500).json({}) })
const server = app.listen(0)
const base = `http://127.0.0.1:${server.address().port}/api/auth`
const db = getMasterDb()
db.prepare("INSERT INTO users (id, google_sub, email, wrapped_dek) VALUES ('0123456789abcdef0123456789abcdef','g1','a@b.c',?)").run(wrapDek(generateDek()))

const verifier = randomBytes(32).toString('base64url')
const challenge = createHash('sha256').update(verifier).digest('base64url')
const exchange = (body) => fetch(`${base}/app/exchange`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
}).then(async (r) => ({ status: r.status, body: await r.json() }))

try {
  // /google?app=1 rejects a malformed challenge, records a valid one.
  let r = await fetch(`${base}/google?app=1&challenge=short`, { redirect: 'manual' })
  assert.equal(r.status, 400)
  r = await fetch(`${base}/google?app=1&challenge=${challenge}`, { redirect: 'manual' })
  assert.equal(r.status, 302)
  const state = new URL(r.headers.get('location')).searchParams.get('state')
  assert.equal(db.prepare('SELECT challenge FROM app_logins WHERE state = ?').get(state).challenge, challenge)

  // Simulate the callback issuing a code.
  const code = 'c'.repeat(43)
  db.prepare("UPDATE app_logins SET code = ?, user_id = '0123456789abcdef0123456789abcdef', created_at = datetime('now') WHERE state = ?").run(code, state)

  // Wrong verifier fails AND burns the code (one-time use).
  assert.equal((await exchange({ code, verifier: 'v'.repeat(43) })).status, 400)
  assert.equal((await exchange({ code, verifier })).status, 400)

  // Fresh code + right verifier -> session; reuse fails.
  db.prepare("INSERT INTO app_logins (state, challenge, code, user_id) VALUES ('s2', ?, 'k2', '0123456789abcdef0123456789abcdef')").run(challenge)
  const ok = await exchange({ code: 'k2', verifier })
  assert.equal(ok.status, 200)
  assert.ok(db.prepare('SELECT 1 FROM sessions WHERE id = ? AND user_id = ?').get(ok.body.sid, '0123456789abcdef0123456789abcdef'))
  assert.equal((await exchange({ code: 'k2', verifier })).status, 400)

  // Expired code is rejected.
  db.prepare("INSERT INTO app_logins (state, challenge, code, user_id, created_at) VALUES ('s3', ?, 'k3', '0123456789abcdef0123456789abcdef', datetime('now','-5 minutes'))").run(challenge)
  assert.equal((await exchange({ code: 'k3', verifier })).status, 400)

  // Bearer header wins over cookie; cookie still works alone.
  assert.equal(readSessionId({ headers: { authorization: 'Bearer abc', cookie: 'sid=zzz' } }), 'abc')
  assert.equal(readSessionId({ headers: { cookie: 'sid=zzz' } }), 'zzz')

  // /me accepts the Bearer session.
  r = await fetch(`${base}/me`, { headers: { authorization: `Bearer ${ok.body.sid}` } })
  assert.equal(r.status, 200)
  assert.equal((await r.json()).email, 'a@b.c')
  console.log('app auth: all checks passed')
} finally {
  server.close()
  rmSync(dir, { recursive: true, force: true })
}
