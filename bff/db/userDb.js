/**
 * Per-user SQLite factory.
 *
 * Each authenticated user gets an isolated SQLite database file at
 *   <DATA_DIR>/users/<userId>.db
 *
 * Open handles are cached in-process; an LRU cap keeps memory bounded under
 * high concurrent user counts. Closing is best-effort during eviction —
 * better-sqlite3 has no async close, so we just call .close() on the evicted db.
 */
import Database from 'better-sqlite3'
import { readFileSync, existsSync, mkdirSync } from 'fs'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'
import { userDbPath } from './master.js'

const here = dirname(fileURLToPath(import.meta.url))
const schemaSql = readFileSync(join(here, 'schema.sql'), 'utf8')

const MAX_OPEN = parseInt(process.env.MAX_OPEN_USER_DBS ?? '128', 10)
const _cache = new Map() // userId → { db, lastUsed }

// Category-alias map (env-driven). Applied as a one-shot UPDATE the first time
// each user DB is opened in this process so existing rows pick up the rename
// without forcing a full re-import.
let CATEGORY_ALIASES = {}
try {
  if (process.env.CATEGORY_ALIASES) {
    const parsed = JSON.parse(process.env.CATEGORY_ALIASES)
    if (parsed && typeof parsed === 'object') CATEGORY_ALIASES = parsed
  }
} catch { /* malformed env — skip aliasing */ }
const _aliasMigrated = new Set() // userIds we've already applied aliases to in this process

function evictIfNeeded() {
  if (_cache.size <= MAX_OPEN) return
  let oldestKey = null, oldestTs = Infinity
  for (const [k, v] of _cache) {
    if (v.lastUsed < oldestTs) { oldestTs = v.lastUsed; oldestKey = k }
  }
  if (oldestKey) {
    try { _cache.get(oldestKey).db.close() } catch {}
    _cache.delete(oldestKey)
  }
}

function initUserSchema(db) {
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  db.exec(schemaSql)
  // Column-level migrations.
  const ensure = (table, column, def) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all()
    if (!cols.some(c => c.name === column)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${def}`)
    }
  }
  ensure('stock_holdings', 'isin',           'TEXT')
  ensure('stock_holdings', 'prev_close',     'REAL')
  ensure('stock_holdings', 'day_change',     'REAL')
  ensure('stock_holdings', 'day_change_pct', 'REAL')
  ensure('mf_holdings',    'source',         "TEXT DEFAULT 'manual'")
  db.exec(`DROP INDEX IF EXISTS uq_mf_folio`)
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS uq_mf_folio ON mf_holdings(folio_no)`)
  // Seed SBI initial balance if not already present.
  db.prepare(`
    INSERT OR IGNORE INTO account_balances (account, initial_bal) VALUES ('SBI', 5065)
  `).run()
  ensure('income', 'account', "TEXT NOT NULL DEFAULT 'HDFC'")
  ensure('split_participants', 'amount_paid', 'REAL NOT NULL DEFAULT 0')
  ensure('loans', 'amount_paid', 'REAL NOT NULL DEFAULT 0')
  // 'YYYY-MM' of the last month this recurring item was marked paid. Comparing
  // it to the current month is what makes the reminder reappear each month.
  ensure('recurring_templates', 'last_paid_month', 'TEXT')
  db.exec(`
    CREATE TABLE IF NOT EXISTS user_settings (
      key        TEXT PRIMARY KEY,
      value      TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `)
  // Seed defaults for first-time users (INSERT OR IGNORE so existing values are preserved).
  const seedSetting = (k, v) => db.prepare(`INSERT OR IGNORE INTO user_settings (key, value) VALUES (?, ?)`).run(k, v)
  // One-time migration: synthesise `banks` from legacy flat keys if needed.
  const hasBanks = db.prepare(`SELECT 1 FROM user_settings WHERE key = 'banks'`).get()
  if (!hasBanks) {
    const priRow = db.prepare(`SELECT value FROM user_settings WHERE key = 'primary_bank'`).get()
    const secRow = db.prepare(`SELECT value FROM user_settings WHERE key = 'secondary_bank'`).get()
    const priName = priRow?.value || 'HDFC'
    const secName = secRow?.value || 'SBI'
    db.prepare(`INSERT OR IGNORE INTO user_settings (key, value) VALUES ('banks', ?)`).run(
      JSON.stringify([
        { id: priName.toLowerCase(), name: priName, role: 'primary' },
        { id: secName.toLowerCase(), name: secName, role: 'secondary' },
      ])
    )
  }
  seedSetting('credit_groups', JSON.stringify([
    { key: 'scapia',  label: 'Scapia',  pattern: 'scapia' },
    { key: 'jupiter', label: 'Jupiter', pattern: 'jupiter' },
    { key: 'hdfc',    label: 'HDFC CC', pattern: 'credit|rupay' },
  ]))

  // One-time cleanup (v2 migration flag): delete the current month's
  // monthly_balance row if it was auto-written before self-transfers were
  // included in the carry-forward logic. We detect this by checking for a
  // 'migrated_carryforward_v2' row in a simple kv table.
  // After first run the flag is set and this block is skipped forever.
  db.exec(`CREATE TABLE IF NOT EXISTS _migrations (key TEXT PRIMARY KEY)`)
  const alreadyRan = db.prepare(`SELECT 1 FROM _migrations WHERE key = 'carryforward_v3'`).get()
  if (!alreadyRan) {
    const currentMonth = new Date().toISOString().slice(0, 7)
    db.prepare(`DELETE FROM monthly_balance WHERE month_key = ?`).run(currentMonth)
    db.prepare(`INSERT OR IGNORE INTO _migrations (key) VALUES ('carryforward_v3')`).run()
  }
}

function applyCategoryAliases(db, userId) {
  if (_aliasMigrated.has(userId)) return
  _aliasMigrated.add(userId)
  const entries = Object.entries(CATEGORY_ALIASES)
  if (!entries.length) return
  const tx = db.transaction(() => {
    const expU = db.prepare('UPDATE expenses SET category = ? WHERE category = ?')
    const incU = db.prepare('UPDATE income   SET category = ? WHERE category = ?')
    for (const [from, to] of entries) {
      const target = String(to ?? '').trim()
      if (!from || !target || from === target) continue
      expU.run(target, from)
      incU.run(target, from)
    }
  })
  try { tx() } catch (e) { console.error('[userDb] alias migration failed:', e.message) }
}

export function getUserDb(userId) {
  if (!userId || typeof userId !== 'string' || !/^[A-Za-z0-9_-]{6,64}$/.test(userId)) {
    throw new Error('Invalid userId')
  }
  const cached = _cache.get(userId)
  if (cached) {
    cached.lastUsed = Date.now()
    return cached.db
  }
  const path = userDbPath(userId)
  // Defensive: ensure parent directory exists even when callers skip
  // getMasterDb() bootstrapping (e.g. a unit test that only wants a user db).
  mkdirSync(dirname(path), { recursive: true })
  const isNew = !existsSync(path)
  const db = new Database(path)
  initUserSchema(db)
  applyCategoryAliases(db, userId)
  _cache.set(userId, { db, lastUsed: Date.now() })
  evictIfNeeded()
  return db
}

export function closeUserDb(userId) {
  const entry = _cache.get(userId)
  if (!entry) return
  try { entry.db.close() } catch {}
  _cache.delete(userId)
}

export function closeAllUserDbs() {
  for (const { db } of _cache.values()) {
    try { db.close() } catch {}
  }
  _cache.clear()
}
