/**
 * Investment routing: an expense in the Investments category is cash leaving
 * the bank *into* a holding. applyInvest() books it into that holding and
 * returns a record of exactly what it changed; reverseInvest() undoes that
 * record, so editing or deleting the expense never leaves holdings drifted.
 *
 * Targets:
 *   mf     — units = amount / NAV on the expense date (mfapi.in history)
 *   stock  — BUY `quantity` at amount / quantity
 *   asset  — other_assets row (commodity, EPF, PPF, other): invested += amount
 *   fd     — creates a new FD holding with the amount as principal
 */

const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100
const norm = s => (s || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()

// ── mfapi.in: scheme code + NAV history (cached per process) ─────────────────
let _schemes = null          // [{ code, tokens: Set }]
const _history = new Map()   // code → [{ date: 'YYYY-MM-DD', nav }], newest first

// Names differ by source: Groww says "Bandhan Small Cap Fund Direct Growth",
// AMFI/mfapi says "Bandhan Small Cap Fund - Direct Plan - Growth". Compare
// meaningful words only; filler words carry no identity.
const FILLER = new Set(['fund', 'plan', 'option', 'scheme', 'the', 'and', 'of', 'an', 'a', 'mf', 'mutual'])
const tokens = (s) => new Set(norm(s).replace(/&/g, ' ').split(' ').filter(t => t && !FILLER.has(t)))

/** mfapi.in scheme list → matchable table. */
export const schemeTable = (list) => list.map(s => ({ code: s.schemeCode, tokens: tokens(s.schemeName) }))

/** Best scheme for a fund name: every meaningful word of the name must be in
 *  the scheme name (so Direct ≠ Regular, Growth ≠ IDCW); among those, the one
 *  with the fewest extra words wins. */
export function bestScheme(schemes, fundName) {
  const want = tokens(fundName)
  if (!want.size) return null
  let best = null, bestExtra = Infinity
  for (const s of schemes) {
    let ok = true
    for (const t of want) if (!s.tokens.has(t)) { ok = false; break }
    if (!ok) continue
    const extra = s.tokens.size - want.size
    if (extra < bestExtra) { best = s.code; bestExtra = extra }
  }
  return best
}

async function schemeCode(fundName) {
  if (!_schemes) {
    const r = await fetch('https://api.mfapi.in/mf', { signal: AbortSignal.timeout(15_000) })
    if (!r.ok) return null
    _schemes = schemeTable(await r.json())
  }
  return bestScheme(_schemes, fundName)
}

/** NAV on `date` (or the nearest earlier published NAV). null if unresolvable. */
export async function mfNavOnDate(fundName, date) {
  try {
    const code = await schemeCode(fundName)
    if (!code) return null
    if (!_history.has(code)) {
      const r = await fetch(`https://api.mfapi.in/mf/${code}`, { signal: AbortSignal.timeout(15_000) })
      if (!r.ok) return null
      const { data } = await r.json()
      // mfapi dates are dd-mm-yyyy, newest first.
      _history.set(code, (data || []).map(d => {
        const [dd, mm, yyyy] = d.date.split('-')
        return { date: `${yyyy}-${mm}-${dd}`, nav: parseFloat(d.nav) }
      }))
    }
    const hit = _history.get(code).find(h => h.date <= date)
    return hit ? hit.nav : null
  } catch {
    return null
  }
}

// ── apply ───────────────────────────────────────────────────────────────────
export async function applyInvest(db, crypto, target, amount, date) {
  if (!target) return null
  const bucket = target.bucket ?? null

  if (target.type === 'mf') {
    const row = db.prepare('SELECT * FROM mf_holdings WHERE id = ?').get(target.id)
    if (!row) throw new Error('Mutual fund not found')
    const nav = (await mfNavOnDate(crypto.decrypt(row.fund_name), date)) ?? row.nav
    if (!(nav > 0)) throw new Error('Could not find a NAV for that date')
    const units = amount / nav
    const newUnits = row.units + units
    const txnId = db.transaction(() => {
      const t = db.prepare(`INSERT INTO mf_transactions (folio_no, fund_name, txn_date, txn_type, units, nav, amount)
                            VALUES (?, ?, ?, 'Purchase', ?, ?, ?)`)
        .run(row.folio_no, row.fund_name, date, units, nav, amount)
      db.prepare(`UPDATE mf_holdings SET units = ?, invested_amt = ?, current_value = ?, last_synced = datetime('now') WHERE id = ?`)
        .run(newUnits, (row.invested_amt ?? 0) + amount, (row.nav ?? nav) * newUnits, row.id)
      return t.lastInsertRowid
    })()
    return { type: 'mf', id: row.id, bucket: bucket ?? 'equity', units, nav, amount, txnId }
  }

  if (target.type === 'stock') {
    const row = db.prepare('SELECT * FROM stock_holdings WHERE id = ?').get(target.id)
    if (!row) throw new Error('Stock not found')
    const qty = target.quantity
    if (!(qty > 0)) throw new Error('Quantity is required for a stock purchase')
    const price = amount / qty
    const newQty = row.quantity + qty
    const newAvg = (row.quantity * row.avg_buy_price + amount) / newQty
    const txnId = db.transaction(() => {
      const t = db.prepare(`INSERT INTO stock_transactions (symbol, txn_date, txn_type, quantity, price, amount, notes)
                            VALUES (?, ?, 'BUY', ?, ?, ?, 'ledger')`)
        .run(row.symbol, date, qty, price, amount)
      updateStock(db, row, newQty, newAvg)
      return t.lastInsertRowid
    })()
    return { type: 'stock', id: row.id, bucket: bucket ?? 'equity', quantity: qty, price, amount, txnId }
  }

  if (target.type === 'asset') {
    const row = db.prepare('SELECT * FROM other_assets WHERE id = ?').get(target.id)
    if (!row) throw new Error('Holding not found')
    db.prepare(`UPDATE other_assets SET invested = ?, current_value = ?, updated_at = datetime('now') WHERE id = ?`)
      .run(r2((row.invested ?? 0) + amount), r2((row.current_value ?? 0) + amount), row.id)
    return { type: 'asset', id: row.id, bucket, amount }
  }

  if (target.type === 'fd') {
    const fd = target.fd
    if (!fd) throw new Error('FD details are required')
    const meta = { bucket: 'debt', counts: true, bank: fd.bank || null, instrument: 'FD', compounding: fd.compounding, start_date: date }
    const info = db.prepare(`INSERT INTO other_assets (kind, name, invested, current_value, expected_return, maturity_date, meta)
                             VALUES ('fd', ?, ?, ?, ?, ?, ?)`)
      .run(crypto.encrypt(fd.name), amount, amount, fd.rate, fd.maturity_date ?? null, JSON.stringify(meta))
    return { type: 'fd', id: info.lastInsertRowid, bucket: 'debt', amount }
  }

  throw new Error(`Unknown investment target: ${target.type}`)
}

// ── reverse ─────────────────────────────────────────────────────────────────
export function reverseInvest(db, applied) {
  if (!applied) return

  if (applied.type === 'mf') {
    const row = db.prepare('SELECT * FROM mf_holdings WHERE id = ?').get(applied.id)
    db.transaction(() => {
      if (applied.txnId) db.prepare('DELETE FROM mf_transactions WHERE id = ?').run(applied.txnId)
      if (!row) return
      const units = Math.max(0, row.units - applied.units)
      db.prepare(`UPDATE mf_holdings SET units = ?, invested_amt = ?, current_value = ? WHERE id = ?`)
        .run(units, Math.max(0, (row.invested_amt ?? 0) - applied.amount), (row.nav ?? applied.nav) * units, row.id)
    })()
    return
  }

  if (applied.type === 'stock') {
    const row = db.prepare('SELECT * FROM stock_holdings WHERE id = ?').get(applied.id)
    db.transaction(() => {
      if (applied.txnId) db.prepare('DELETE FROM stock_transactions WHERE id = ?').run(applied.txnId)
      if (!row) return
      const newQty = row.quantity - applied.quantity
      if (newQty <= 0) { db.prepare('DELETE FROM stock_holdings WHERE id = ?').run(row.id); return }
      const newAvg = Math.max(0.01, (row.quantity * row.avg_buy_price - applied.amount) / newQty)
      updateStock(db, row, newQty, newAvg)
    })()
    return
  }

  if (applied.type === 'asset') {
    const row = db.prepare('SELECT * FROM other_assets WHERE id = ?').get(applied.id)
    if (!row) return
    db.prepare(`UPDATE other_assets SET invested = ?, current_value = ?, updated_at = datetime('now') WHERE id = ?`)
      .run(Math.max(0, r2((row.invested ?? 0) - applied.amount)), Math.max(0, r2((row.current_value ?? 0) - applied.amount)), row.id)
    return
  }

  if (applied.type === 'fd') {
    db.prepare('DELETE FROM other_assets WHERE id = ?').run(applied.id)
  }
}

function updateStock(db, row, qty, avg) {
  const inv = qty * avg
  db.prepare(`
    UPDATE stock_holdings
    SET quantity = @qty, avg_buy_price = @avg, invested_amt = @inv,
        current_value = CASE WHEN current_price IS NOT NULL THEN @qty * current_price ELSE current_value END,
        pnl           = CASE WHEN current_price IS NOT NULL THEN @qty * current_price - @inv ELSE pnl END,
        pnl_pct       = CASE WHEN current_price IS NOT NULL AND @inv > 0
                             THEN ROUND((@qty * current_price - @inv) / @inv * 100, 2) ELSE pnl_pct END
    WHERE id = @id
  `).run({ id: row.id, qty, avg, inv })
}
