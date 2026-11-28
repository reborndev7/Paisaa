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

// First match wins, so specific rules sit above broad ones
// (e.g. "Credit Card Bill" before "bill", "House Building" before "house").
const MODE_EMOJI_MAP = [
  [/\bupi\b|gpay|phonepe|paytm/i, '📱'],
  [/atm|withdraw/i, '🏧'],
  [/cash/i, '💵'],
  [/net.?bank|neft|rtgs|imps/i, '🌐'],
  [/wallet/i, '👛'],
  [/credit|debit|card|\bcc\b|visa|rupay|master|amex/i, '💳'],
]

const EMOJI_KEYWORD_MAP = [
  [/atm|withdraw/i, '🏧'],
  [/credit.?card|cc.?bill/i, '💳'],
  [/transfer/i, '🔁'],
  [/loan|emi|borrow|repay|lend/i, '🤝'],
  [/invest|mutual|stock|sip|equity|fund/i, '📈'],
  [/lunch|dinner|breakfast|meal/i, '🍱'],
  [/snack/i, '🍿'],
  [/cafe|coffee|\btea\b|chai/i, '☕'],
  [/food|eat|restaur|swiggy|zomato/i, '🍔'],
  [/grocer|kirana|vegeta|fruit|supermarket/i, '🛒'],
  [/petrol|diesel|fuel|cng/i, '⛽'],
  [/bike|scooter/i, '🏍️'],
  [/trip|flight|vacation|holiday/i, '✈️'],
  [/travel|hotel|tour/i, '🧳'],
  [/transport|cab|uber|ola|auto|metro|bus|commute|train/i, '🚌'],
  [/house.?build|construct|renovat/i, '🏗️'],
  [/rent|\bpg\b|flat|apartment|house|home/i, '🏠'],
  [/bill|electric|water|gas|internet|mobile|recharge|utility/i, '🧾'],
  [/\bdate\b|partner|romance/i, '💑'],
  [/family|parent|kids|child/i, '👨\u200d👩\u200d👧'],
  [/for.?others|gift|present|donation|charity/i, '🎁'],
  [/for.?me|self.?care|personal|grooming|salon|spa/i, '🧘'],
  [/shop|cloth|fashion|amazon|flipkart|mall|apparel/i, '🛍️'],
  [/health|medic|doctor|pharma|hospital|clinic/i, '💊'],
  [/entertain|movie|netflix|stream|game|sport|ott|concert/i, '🎬'],
  [/salary|wage|payroll/i, '💼'],
  [/freelance|consult|gig|contract/i, '💻'],
  [/education|school|college|course|tuition|book/i, '📚'],
  [/refund|cashback/i, '↩️'],
  [/income|earning|revenue|return|dividend|interest/i, '💰'],
  [/misc|other|general|uncategori/i, '📦'],
]

export function guessEmoji(label, type) {
  const maps = type === 'mode' ? [MODE_EMOJI_MAP, EMOJI_KEYWORD_MAP] : [EMOJI_KEYWORD_MAP, MODE_EMOJI_MAP]
  for (const map of maps) {
    const match = map.find(([re]) => re.test(label))
    if (match) return match[1]
  }
  return '📦'
}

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
  ensure('expenses',       'emoji',          'TEXT')  // per-transaction emoji override (falls back to category emoji)
  ensure('income',         'emoji',          'TEXT')
  ensure('stock_holdings', 'day_change_pct', 'REAL')
  ensure('mf_holdings',    'source',         "TEXT DEFAULT 'manual'")
  db.exec(`DROP INDEX IF EXISTS uq_mf_folio`)
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS uq_mf_folio ON mf_holdings(folio_no)`)
  // Seed SBI initial balance if not already present.
  db.prepare(`
    INSERT OR IGNORE INTO account_balances (account, initial_bal) VALUES ('SBI', 5065)
  `).run()
  ensure('income', 'account', "TEXT NOT NULL DEFAULT 'HDFC'")
  // Investment routing: JSON of what an investment expense bought (fund/stock/
  // asset + units/qty applied) so edits/deletes can reverse it exactly.
  ensure('expenses', 'invest_target', 'TEXT')
  // Which card a "Credit Card Bill" payment paid (key from user_settings.credit_groups).
  ensure('expenses', 'card_key', 'TEXT')
  // NPS amount auto-added to the NPS holding when this salary row was logged.
  ensure('income', 'nps_added', 'REAL')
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
    // Only migrate if legacy flat keys existed — don't seed defaults for new users
    if (priRow || secRow) {
      const banks = []
      if (priRow?.value) banks.push({ id: 'primary',   name: priRow.value, role: 'primary' })
      if (secRow?.value) banks.push({ id: 'secondary', name: secRow.value, role: 'secondary' })
      db.prepare(`INSERT OR IGNORE INTO user_settings (key, value) VALUES ('banks', ?)`).run(JSON.stringify(banks))
    } else {
      db.prepare(`INSERT OR IGNORE INTO user_settings (key, value) VALUES ('banks', ?)`).run(JSON.stringify([]))
    }
  }
  seedSetting('credit_groups', JSON.stringify([]))

  db.exec(`CREATE TABLE IF NOT EXISTS _migrations (key TEXT PRIMARY KEY)`)

  // Remove placeholder bank entries seeded by earlier versions (name was literally
  // 'Primary Bank' or 'Secondary Bank'). Real user-configured banks are kept.
  const bankPlaceholderCleaned = db.prepare(`SELECT 1 FROM _migrations WHERE key = 'clear_placeholder_banks_v1'`).get()
  if (!bankPlaceholderCleaned) {
    const row = db.prepare(`SELECT value FROM user_settings WHERE key = 'banks'`).get()
    if (row) {
      try {
        const banks = JSON.parse(row.value)
        const cleaned = banks.filter(b => b.name && b.name !== 'Primary Bank' && b.name !== 'Secondary Bank')
        db.prepare(`UPDATE user_settings SET value=? WHERE key='banks'`).run(JSON.stringify(cleaned))
      } catch {}
    }
    db.prepare(`INSERT OR IGNORE INTO _migrations (key) VALUES ('clear_placeholder_banks_v1')`).run()
  }

  // Seed custom categories/modes from the user's own transaction data.
  // Also clears any old hardcoded defaults seeded by earlier versions.
  // Runs once; afterwards users manage these via Settings.
  const txSeedDone = db.prepare(`SELECT 1 FROM _migrations WHERE key = 'seed_cats_from_tx_v2'`).get()
  if (!txSeedDone) {
    const HARDCODED_EXP  = ['Food & Dining','Groceries','Transport','Travel','Shopping','Entertainment','Health','Utilities','Rent','Investments','Education','Personal Care','Credit Card Bill','Loan','Misc']
    const HARDCODED_INC  = ['Salary','Freelance','Investment Returns','Rental Income','Gift','Other Income']
    const HARDCODED_MODE = ['UPI','Credit Card','Debit Card','Cash','Net Banking']
    const usedExpCats = db.prepare(`SELECT DISTINCT category     FROM expenses WHERE category     IS NOT NULL AND category     != ''`).all().map(r => r.category)
    const usedIncCats = db.prepare(`SELECT DISTINCT category     FROM income   WHERE category     IS NOT NULL AND category     != ''`).all().map(r => r.category)
    const usedModes   = db.prepare(`SELECT DISTINCT payment_mode FROM expenses WHERE payment_mode IS NOT NULL AND payment_mode != ''`).all().map(r => r.payment_mode)
    const delCat  = db.prepare(`DELETE FROM custom_categories    WHERE label = ? AND type = ?`)
    const delMode = db.prepare(`DELETE FROM custom_payment_modes WHERE label = ?`)
    const iCat    = db.prepare(`INSERT OR IGNORE INTO custom_categories    (type, label, emoji, sort_order) VALUES (?, ?, ?, ?)`)
    const iMode   = db.prepare(`INSERT OR IGNORE INTO custom_payment_modes (label, emoji, sort_order) VALUES (?, ?, ?)`)
    db.transaction(() => {
      // 1. Remove old hardcoded defaults
      HARDCODED_EXP.forEach(l  => delCat.run(l, 'expense'))
      HARDCODED_INC.forEach(l  => delCat.run(l, 'income'))
      HARDCODED_MODE.forEach(l => delMode.run(l))
      // 2. Seed from actual transaction data with keyword-matched emoji
      usedExpCats.forEach((l, i) => iCat.run('expense', l, guessEmoji(l, 'expense'), i))
      usedIncCats.forEach((l, i) => iCat.run('income',  l, guessEmoji(l, 'income'),  i))
      usedModes.forEach((l, i)   => iMode.run(l, guessEmoji(l, 'mode'), i))
      db.prepare(`INSERT OR IGNORE INTO _migrations (key) VALUES ('seed_cats_from_tx_v2')`).run()
    })()
  }

  // Backfill emoji on rows that still carry the generic placeholder set by earlier migrations.
  const emojiBackfillDone = db.prepare(`SELECT 1 FROM _migrations WHERE key = 'emoji_backfill_v1'`).get()
  if (!emojiBackfillDone) {
    const expRows  = db.prepare(`SELECT id, label FROM custom_categories    WHERE emoji IN ('📦','💳')`).all()
    const incRows  = db.prepare(`SELECT id, label FROM custom_categories    WHERE emoji IN ('📦','💰') AND type='income'`).all()
    const modeRows = db.prepare(`SELECT id, label FROM custom_payment_modes WHERE emoji IN ('💳','📦')`).all()
    const updCat  = db.prepare(`UPDATE custom_categories    SET emoji=? WHERE id=?`)
    const updMode = db.prepare(`UPDATE custom_payment_modes SET emoji=? WHERE id=?`)
    db.transaction(() => {
      expRows.forEach(r  => updCat.run(guessEmoji(r.label, 'expense'), r.id))
      incRows.forEach(r  => updCat.run(guessEmoji(r.label, 'income'),  r.id))
      modeRows.forEach(r => updMode.run(guessEmoji(r.label, 'mode'),   r.id))
      db.prepare(`INSERT OR IGNORE INTO _migrations (key) VALUES ('emoji_backfill_v1')`).run()
    })()
  }

  // One-time cleanup (v2 migration flag): delete the current month's
  // monthly_balance row if it was auto-written before self-transfers were
  // included in the carry-forward logic. We detect this by checking for a
  // 'migrated_carryforward_v2' row in a simple kv table.
  // After first run the flag is set and this block is skipped forever.
  const alreadyRan = db.prepare(`SELECT 1 FROM _migrations WHERE key = 'carryforward_v3'`).get()
  if (!alreadyRan) {
    const currentMonth = new Date().toISOString().slice(0, 7)
    db.prepare(`DELETE FROM monthly_balance WHERE month_key = ?`).run(currentMonth)
    db.prepare(`INSERT OR IGNORE INTO _migrations (key) VALUES ('carryforward_v3')`).run()
  }

  // First-run defaults: a brand-new user (no transactions, no configured
  // categories) gets a sensible, fully-editable starter set so the app is
  // usable and the "add categories first" gate passes. Runs once.
  const defaultsSeeded = db.prepare(`SELECT 1 FROM _migrations WHERE key = 'seed_default_cats_v1'`).get()
  if (!defaultsSeeded) {
    const catCount = db.prepare(`SELECT COUNT(*) c FROM custom_categories`).get().c
    const expCount = db.prepare(`SELECT COUNT(*) c FROM expenses`).get().c
    const incCount = db.prepare(`SELECT COUNT(*) c FROM income`).get().c
    if (catCount === 0 && expCount === 0 && incCount === 0) {
      const DEF_EXP  = ['Food', 'Groceries', 'Transport', 'Travel', 'Shopping', 'Bills', 'Health', 'Entertainment', 'Rent', 'Misc']
      const DEF_INC  = ['Salary', 'Investment', 'Freelance', 'Gift', 'Refund', 'Other Income']
      const DEF_MODE = ['UPI', 'Cash', 'Credit Card', 'Debit Card']
      const iCat  = db.prepare(`INSERT OR IGNORE INTO custom_categories    (type, label, emoji, sort_order) VALUES (?, ?, ?, ?)`)
      const iMode = db.prepare(`INSERT OR IGNORE INTO custom_payment_modes (label, emoji, sort_order) VALUES (?, ?, ?)`)
      db.transaction(() => {
        DEF_EXP.forEach((l, i)  => iCat.run('expense', l, guessEmoji(l, 'expense'), i))
        DEF_INC.forEach((l, i)  => iCat.run('income',  l, guessEmoji(l, 'income'),  i))
        DEF_MODE.forEach((l, i) => iMode.run(l, guessEmoji(l, 'mode'), i))
      })()
    }
    db.prepare(`INSERT OR IGNORE INTO _migrations (key) VALUES ('seed_default_cats_v1')`).run()
  }

  // Re-apply the improved emoji map once. Labels the map doesn't recognise
  // keep whatever emoji they already have (likely a manual pick).
  if (!db.prepare(`SELECT 1 FROM _migrations WHERE key = 'emoji_refresh_v2'`).get()) {
    const recognised = (label, type) => {
      const e = guessEmoji(label, type)
      return e !== '📦' || /misc|other|general|uncategori/i.test(label) ? e : null
    }
    const updCat  = db.prepare(`UPDATE custom_categories    SET emoji=? WHERE id=?`)
    const updMode = db.prepare(`UPDATE custom_payment_modes SET emoji=? WHERE id=?`)
    db.transaction(() => {
      for (const r of db.prepare(`SELECT id, label, type FROM custom_categories`).all()) {
        const e = recognised(r.label, r.type); if (e) updCat.run(e, r.id)
      }
      for (const r of db.prepare(`SELECT id, label FROM custom_payment_modes`).all()) {
        const e = recognised(r.label, 'mode'); if (e) updMode.run(e, r.id)
      }
      db.prepare(`INSERT OR IGNORE INTO _migrations (key) VALUES ('emoji_refresh_v2')`).run()
    })()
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
