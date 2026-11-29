import { Router } from 'express'
import { z } from 'zod'
import { bestScheme, schemeTable } from '../services/investRouting.js'
import { validate, stockSchema } from '../middleware/validate.js'
import { sanitizeBody } from '../middleware/security.js'

export function investmentsRouter() {
  const r = Router()

  const PY = () => process.env.PYTHON_BACKEND_URL ?? 'http://localhost:8000'
  const internalHeaders = () => (
    process.env.INTERNAL_API_TOKEN ? { 'X-Internal-Token': process.env.INTERNAL_API_TOKEN } : {}
  )

  // MFCentral scraper was removed (mfcentral.com captcha + Angular DOM made
  // it unreliable). MF data lifecycle is now: Groww xlsx bulk import for
  // initial seed + buy/sell forms for ongoing trades + nightly NAV refresh
  // via mfapi.in (see /mf/refresh-nav below).

  // MF holdings
  r.get('/mf', (req, res) => {
    const rows = req.db.prepare('SELECT * FROM mf_holdings ORDER BY fund_name').all()
    if (req.crypto) req.crypto.decryptRows(rows, ['fund_name', 'amc'])
    res.json(rows)
  })

  // Add a single MF holding manually
  r.post('/mf', sanitizeBody, (req, res) => {
    const db = req.db
    const b = req.body || {}
    const units = parseFloat(b.units)
    if (!b.fund_name || !(units > 0)) {
      return res.status(400).json({ error: 'fund_name and units required' })
    }
    const inv = parseFloat(b.invested_amt)
    const nav = parseFloat(b.nav)
    const cur = parseFloat(b.current_value)
    const info = db.prepare(`
      INSERT INTO mf_holdings (folio_no, fund_name, amc, units, nav, invested_amt, current_value, xirr, last_synced, source)
      VALUES (@folio_no, @fund_name, @amc, @units, @nav, @invested_amt, @current_value, @xirr, datetime('now'), 'manual')
    `).run({
      folio_no:      b.folio_no?.toString().trim() || null,
      fund_name:     req.crypto.encrypt(b.fund_name.toString().trim()),
      amc:           req.crypto.encrypt(b.amc?.toString().trim() || null),
      units,
      nav:           isNaN(nav) ? null : nav,
      invested_amt:  isNaN(inv) ? null : inv,
      current_value: isNaN(cur) ? null : cur,
      xirr:          null,
    })
    res.status(201).json({ id: info.lastInsertRowid })
  })

  // Edit an existing MF holding (any subset of fields)
  r.put('/mf/:id', sanitizeBody, (req, res) => {
    const db = req.db
    const row = db.prepare('SELECT * FROM mf_holdings WHERE id = ?').get(req.params.id)
    if (!row) return res.status(404).json({ error: 'fund not found' })
    const p = req.body || {}
    // Existing row's fund_name/amc are stored encrypted; if the caller didn't
    // send a replacement, reuse the ciphertext as-is rather than re-encrypting.
    const u = {
      folio_no:      (p.folio_no ?? row.folio_no)?.toString().trim() || null,
      fund_name:     p.fund_name != null ? req.crypto.encrypt(p.fund_name.toString().trim()) : row.fund_name,
      amc:           p.amc       != null ? req.crypto.encrypt(p.amc) : row.amc,
      units:         p.units != null         ? parseFloat(p.units)         : row.units,
      nav:           p.nav != null           ? parseFloat(p.nav)           : row.nav,
      invested_amt:  p.invested_amt != null  ? parseFloat(p.invested_amt)  : row.invested_amt,
      current_value: p.current_value != null ? parseFloat(p.current_value) : row.current_value,
    }
    if (!(u.units > 0)) return res.status(400).json({ error: 'units must be positive' })
    db.prepare(`
      UPDATE mf_holdings SET folio_no=@folio_no, fund_name=@fund_name, amc=@amc,
        units=@units, nav=@nav, invested_amt=@invested_amt, current_value=@current_value,
        last_synced=datetime('now')
      WHERE id=@id
    `).run({ id: row.id, ...u })
    res.json({ ok: true })
  })

  r.delete('/mf/:id', (req, res) => {
    const db = req.db
    db.prepare('DELETE FROM mf_holdings WHERE id = ?').run(req.params.id)
    res.json({ ok: true })
  })

  /**
   * Record a buy or sell on an existing MF holding.
   * Buy:  new_units += delta;  invested += delta * nav;  nav unchanged
   * Sell: new_units -= delta;  invested reduced proportionally;  current_value reduced proportionally
   *       if new_units <= 0 → row deleted.
   */
  r.post('/mf/:id/trade', sanitizeBody, (req, res) => {
    const db = req.db
    const row = db.prepare('SELECT * FROM mf_holdings WHERE id = ?').get(req.params.id)
    if (!row) return res.status(404).json({ error: 'fund not found' })
    const type  = (req.body?.type || '').toUpperCase()
    const dU    = parseFloat(req.body?.units)
    const px    = parseFloat(req.body?.nav)
    if (!['BUY','SELL'].includes(type)) return res.status(400).json({ error: 'type must be BUY or SELL' })
    if (!(dU > 0) || !(px > 0))         return res.status(400).json({ error: 'units and nav must be positive' })

    let newUnits, newInvested, newCurrent
    if (type === 'BUY') {
      newUnits    = row.units + dU
      newInvested = (row.invested_amt ?? 0) + dU * px
      newCurrent  = (row.nav ?? px) * newUnits
    } else {
      newUnits    = row.units - dU
      if (newUnits < 0) return res.status(400).json({ error: 'cannot redeem more units than you hold' })
      const ratio = row.units > 0 ? newUnits / row.units : 0
      newInvested = (row.invested_amt ?? 0) * ratio
      newCurrent  = (row.current_value ?? row.units * (row.nav ?? 0)) * ratio
    }

    const date  = req.body?.date || new Date().toISOString().slice(0, 10)
    const notes = req.body?.notes ?? null

    const mfTxnType = type === 'BUY' ? 'Purchase' : 'Redemption'
    db.transaction(() => {
      // mf_transactions stores fund_name encrypted too, so the row's already-
      // encrypted ciphertext is what we want here (no re-encryption needed).
      db.prepare(`INSERT INTO mf_transactions (folio_no, fund_name, txn_date, txn_type, units, nav, amount)
                  VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .run(row.folio_no, row.fund_name, date, mfTxnType, dU, px, dU * px)

      if (newUnits <= 0) {
        db.prepare('DELETE FROM mf_holdings WHERE id = ?').run(row.id)
      } else {
        db.prepare(`
          UPDATE mf_holdings
          SET units = @units, invested_amt = @inv, current_value = @cur,
              last_synced = datetime('now')
          WHERE id = @id
        `).run({ id: row.id, units: newUnits, inv: newInvested, cur: newCurrent })
      }
    })()
    res.json({ ok: true, new_units: Math.max(newUnits, 0) })
  })


  // Stocks
  r.get('/stocks', (req, res) => {
    const rows = req.db.prepare('SELECT * FROM stock_holdings ORDER BY symbol').all()
    if (req.crypto) req.crypto.decryptRows(rows, ['company_name'])
    res.json(rows)
  })

  r.post('/stocks', sanitizeBody, validate(stockSchema), (req, res) => {
    const db = req.db
    const { symbol, quantity, avg_buy_price, buy_date, notes } = req.body
    const invested_amt = quantity * avg_buy_price
    const info = db.prepare(`
      INSERT INTO stock_holdings (symbol, quantity, avg_buy_price, invested_amt)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(symbol) DO UPDATE SET
        quantity = excluded.quantity, avg_buy_price = excluded.avg_buy_price,
        invested_amt = excluded.invested_amt
    `).run(symbol, quantity, avg_buy_price, invested_amt)

    if (buy_date) {
      db.prepare(`INSERT INTO stock_transactions (symbol, txn_date, txn_type, quantity, price, amount, notes)
                  VALUES (?, ?, 'BUY', ?, ?, ?, ?)`)
        .run(symbol, buy_date, quantity, avg_buy_price, invested_amt, notes ?? null)
    }
    res.status(201).json({ id: info.lastInsertRowid })
  })

  r.delete('/stocks/:id', (req, res) => {
    const db = req.db
    db.prepare('DELETE FROM stock_holdings WHERE id = ?').run(req.params.id)
    res.json({ ok: true })
  })

  // Edit an existing stock holding (any subset of fields)
  r.put('/stocks/:id', sanitizeBody, (req, res) => {
    const db = req.db
    const row = db.prepare('SELECT * FROM stock_holdings WHERE id = ?').get(req.params.id)
    if (!row) return res.status(404).json({ error: 'stock not found' })
    const patch = req.body || {}
    const updated = {
      symbol:        (patch.symbol ?? row.symbol).toString().toUpperCase().trim(),
      // company_name is encrypted at rest. Re-encrypt only when caller supplies a new value.
      company_name:  patch.company_name != null ? req.crypto.encrypt(patch.company_name) : row.company_name,
      isin:          (patch.isin ?? row.isin)?.toString().toUpperCase().trim() || null,
      quantity:      patch.quantity != null      ? parseFloat(patch.quantity)      : row.quantity,
      avg_buy_price: patch.avg_buy_price != null ? parseFloat(patch.avg_buy_price) : row.avg_buy_price,
    }
    if (!(updated.quantity > 0) || !(updated.avg_buy_price > 0)) {
      return res.status(400).json({ error: 'quantity and avg_buy_price must be positive' })
    }
    updated.invested_amt = updated.quantity * updated.avg_buy_price
    db.prepare(`
      UPDATE stock_holdings
      SET symbol = @symbol, company_name = @company_name, isin = @isin,
          quantity = @quantity, avg_buy_price = @avg_buy_price, invested_amt = @invested_amt,
          current_value = CASE WHEN current_price IS NOT NULL THEN @quantity * current_price ELSE current_value END,
          pnl           = CASE WHEN current_price IS NOT NULL THEN @quantity * current_price - @invested_amt ELSE pnl END,
          pnl_pct       = CASE WHEN current_price IS NOT NULL AND @invested_amt > 0
                               THEN ROUND((@quantity * current_price - @invested_amt) / @invested_amt * 100, 2)
                               ELSE pnl_pct END
      WHERE id = @id
    `).run({ id: row.id, ...updated })
    res.json({ ok: true })
  })

  /**
   * Record a buy or sell on an existing holding.
   *   Buy:  new_qty = old + delta_qty;  new_avg = (old_qty*old_avg + delta_qty*price) / new_qty
   *   Sell: new_qty = old - delta_qty;  avg unchanged; if new_qty <= 0 → row deleted.
   * Body: { type: 'BUY' | 'SELL', quantity, price, date?, notes? }
   */
  r.post('/stocks/:id/trade', sanitizeBody, (req, res) => {
    const db = req.db
    const row = db.prepare('SELECT * FROM stock_holdings WHERE id = ?').get(req.params.id)
    if (!row) return res.status(404).json({ error: 'stock not found' })
    const type = (req.body?.type || '').toUpperCase()
    const dq   = parseFloat(req.body?.quantity)
    const px   = parseFloat(req.body?.price)
    if (!['BUY','SELL'].includes(type)) return res.status(400).json({ error: 'type must be BUY or SELL' })
    if (!(dq > 0) || !(px > 0))         return res.status(400).json({ error: 'quantity and price must be positive' })

    let newQty, newAvg
    if (type === 'BUY') {
      newQty = row.quantity + dq
      newAvg = ((row.quantity * row.avg_buy_price) + (dq * px)) / newQty
    } else {
      newQty = row.quantity - dq
      newAvg = row.avg_buy_price
      if (newQty < 0) return res.status(400).json({ error: 'cannot sell more than you hold' })
    }
    const date = req.body?.date || new Date().toISOString().slice(0, 10)
    const notes = req.body?.notes ?? null

    db.transaction(() => {
      db.prepare(`INSERT INTO stock_transactions (symbol, txn_date, txn_type, quantity, price, amount, notes)
                  VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .run(row.symbol, date, type, dq, px, dq * px, notes)

      if (newQty <= 0) {
        db.prepare('DELETE FROM stock_holdings WHERE id = ?').run(row.id)
      } else {
        const invested = newQty * newAvg
        db.prepare(`
          UPDATE stock_holdings
          SET quantity = @qty, avg_buy_price = @avg, invested_amt = @inv,
              current_value = CASE WHEN current_price IS NOT NULL THEN @qty * current_price ELSE current_value END,
              pnl           = CASE WHEN current_price IS NOT NULL THEN @qty * current_price - @inv ELSE pnl END,
              pnl_pct       = CASE WHEN current_price IS NOT NULL AND @inv > 0
                                   THEN ROUND((@qty * current_price - @inv) / @inv * 100, 2)
                                   ELSE pnl_pct END
          WHERE id = @id
        `).run({ id: row.id, qty: newQty, avg: newAvg, inv: invested })
      }
    })()
    res.json({ ok: true, new_quantity: Math.max(newQty, 0), new_avg_price: newAvg })
  })

  r.post('/stocks/prices', (req, res) => {
    const db = req.db
    // Receives price updates from Python backend cron
    const { prices } = req.body
    const update = db.prepare(`
      UPDATE stock_holdings SET current_price = @price, last_price_fetched = datetime('now'),
        current_value = quantity * @price, pnl = quantity * @price - invested_amt,
        pnl_pct = ROUND((quantity * @price - invested_amt) / invested_amt * 100, 2)
      WHERE symbol = @symbol
    `)
    for (const [symbol, price] of Object.entries(prices ?? {})) {
      if (price !== null) update.run({ symbol, price })
    }
    res.json({ ok: true })
  })

  // Bulk upsert stocks imported from Groww CSV
  /**
   * Bulk import stock holdings. Accepts EITHER:
   *   - { symbol, quantity, avg_buy_price }   (legacy / manual entries)
   *   - { name, isin, quantity, avg_buy_price, current_price?, current_value? }
   *     (Groww holdings statement format: "ASIAN PAINTS LIMITED" + ISIN)
   *
   * When symbol isn't supplied we derive one from the name (first word, capped
   * at 16 chars). The (truly-unique) ISIN is stored separately so the price-
   * refresh job can later look up an NSE ticker via ISIN.
   */
  r.post('/stocks/bulk', sanitizeBody, (req, res) => {
    const db = req.db
    const { stocks } = req.body
    if (!Array.isArray(stocks) || !stocks.length)
      return res.status(400).json({ error: 'stocks array required' })

    const upsert = db.prepare(`
      INSERT INTO stock_holdings (symbol, company_name, isin, quantity, avg_buy_price, invested_amt, current_price, current_value, pnl, pnl_pct, last_price_fetched)
      VALUES (@symbol, @company_name, @isin, @quantity, @avg_buy_price, @invested_amt, @current_price, @current_value, @pnl, @pnl_pct, @last_price_fetched)
      ON CONFLICT(symbol) DO UPDATE SET
        company_name      = COALESCE(excluded.company_name, stock_holdings.company_name),
        isin              = COALESCE(excluded.isin, stock_holdings.isin),
        quantity          = excluded.quantity,
        avg_buy_price     = excluded.avg_buy_price,
        invested_amt      = excluded.invested_amt,
        current_price     = COALESCE(excluded.current_price, stock_holdings.current_price),
        current_value     = COALESCE(excluded.current_value, stock_holdings.current_value),
        pnl               = COALESCE(excluded.pnl, stock_holdings.pnl),
        pnl_pct           = COALESCE(excluded.pnl_pct, stock_holdings.pnl_pct),
        last_price_fetched = COALESCE(excluded.last_price_fetched, stock_holdings.last_price_fetched)
    `)

    // Build a guaranteed-unique display symbol. The DB has UNIQUE(symbol) so
    // first-word collisions (e.g. "TATA MOTORS" + "TATA STEEL" both → "TATA")
    // would silently overwrite each other via ON CONFLICT. We progressively try
    // first word → first two words → ... → first word + last 4 of ISIN → counter.
    const GENERIC_TOKENS = new Set([
      'LIMITED','LIMITED.','LTD','LTD.','LIMITED/','PVT','PRIVATE',
      'INC','CORP','CORPORATION','COMPANY','CO','CO.','LLC',
      'INDIA','INDIAN','OF','THE','AND','&',
    ])
    function deriveUniqueSymbol(name, isin, taken) {
      const cleaned = String(name || '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
      const allWords = cleaned.split(/\s+/).filter(Boolean)
      const words    = allWords.filter(w => !GENERIC_TOKENS.has(w))
      const w        = words.length ? words : allWords

      const candidates = []
      for (let i = 1; i <= Math.min(w.length, 4); i++) {
        candidates.push(w.slice(0, i).join('').slice(0, 18))
      }
      if (isin) {
        const tail = String(isin).toUpperCase().slice(-6)
        candidates.push(((w[0] || 'STK').slice(0, 10) + tail).slice(0, 18))
        candidates.push(String(isin).toUpperCase().slice(0, 18))
      }
      for (const c of candidates) if (c && !taken.has(c)) return c

      const base = candidates[0] || (isin ? String(isin).toUpperCase().slice(-8) : 'STK')
      for (let n = 2; n < 10000; n++) {
        const sym = `${base}${n}`.slice(0, 22)
        if (!taken.has(sym)) return sym
      }
      return null
    }

    // Pre-load: ISIN → existing symbol (so re-imports update the SAME row)
    // and the universe of symbols already taken (to avoid collisions on derive).
    const existingByIsin = new Map(
      db.prepare(`SELECT symbol, isin FROM stock_holdings WHERE isin IS NOT NULL AND isin != ''`).all()
        .map(r => [r.isin.toUpperCase(), r.symbol])
    )
    const taken = new Set(db.prepare('SELECT symbol FROM stock_holdings').all().map(r => r.symbol))

    let count = 0
    let skipped = 0
    db.transaction(() => {
      for (const s of stocks) {
        const q     = parseFloat(s.quantity)
        const p     = parseFloat(s.avg_buy_price)
        if (isNaN(q) || isNaN(p) || q <= 0 || p <= 0) { skipped++; continue }

        const isin     = (s.isin || '').toString().toUpperCase().trim() || null
        const explicit = String(s.symbol ?? '').toUpperCase().trim()

        let symbol
        if (explicit && (!isin || (existingByIsin.get(isin) ?? explicit) === explicit)) {
          // User-supplied symbol wins outright when there's no ISIN conflict.
          symbol = explicit
        } else if (isin && existingByIsin.has(isin)) {
          // We've seen this ISIN before — keep its existing symbol (preserves
          // user customisations and price-refresh continuity).
          symbol = existingByIsin.get(isin)
        } else {
          // Brand new row — derive a guaranteed-unique symbol.
          symbol = deriveUniqueSymbol(s.name || s.company_name, isin, taken)
        }
        if (!symbol) { skipped++; continue }

        // Reserve this symbol for the rest of the batch + record the ISIN mapping.
        taken.add(symbol)
        if (isin) existingByIsin.set(isin, symbol)

        const company   = (s.name || s.company_name || '').trim() || null
        const invested  = !isNaN(parseFloat(s.invested_amt)) ? parseFloat(s.invested_amt) : q * p
        const curPrice  = !isNaN(parseFloat(s.current_price)) ? parseFloat(s.current_price) : null
        let curValue    = !isNaN(parseFloat(s.current_value)) ? parseFloat(s.current_value) : (curPrice != null ? q * curPrice : null)
        const pnl       = curValue != null ? Math.round((curValue - invested) * 100) / 100 : null
        const pnlPct    = (pnl != null && invested > 0) ? Math.round((pnl / invested) * 10000) / 100 : null

        upsert.run({
          symbol,
          company_name: company ? req.crypto.encrypt(company) : null,
          isin,
          quantity: q,
          avg_buy_price: p,
          invested_amt: invested,
          current_price: curPrice,
          current_value: curValue,
          pnl,
          pnl_pct: pnlPct,
          last_price_fetched: curPrice != null ? new Date().toISOString() : null,
        })
        count++
      }
    })()
    res.json({ ok: true, count, skipped })
  })

  // Refresh live prices for all stock holdings via Python yfinance
  r.post('/stocks/refresh', async (req, res) => {
    const db = req.db
    const rows    = db.prepare('SELECT DISTINCT symbol FROM stock_holdings').all()
    const symbols = rows.map(r => r.symbol)
    if (!symbols.length) return res.json({ ok: true, updated: 0, market_open: null })
    try {
      const resp = await fetch(`${PY()}/investments/prices`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...internalHeaders() },
        body: JSON.stringify({ symbols }),
        signal: AbortSignal.timeout(45_000),
      })
      const data = await resp.json()
      if (data.market_open === false)
        return res.json({ ok: true, updated: 0, market_open: false })
      const prices = data.prices ?? {}
      const update = db.prepare(`
        UPDATE stock_holdings
        SET current_price       = @price,
            prev_close          = COALESCE(@prev_close, prev_close),
            last_price_fetched  = datetime('now'),
            current_value       = quantity * @price,
            pnl                 = quantity * @price - invested_amt,
            pnl_pct             = ROUND((quantity * @price - invested_amt) / invested_amt * 100, 2),
            day_change          = CASE WHEN @prev_close IS NOT NULL
                                       THEN ROUND(quantity * (@price - @prev_close), 2) END,
            day_change_pct      = CASE WHEN @prev_close IS NOT NULL AND @prev_close > 0
                                       THEN ROUND((@price - @prev_close) / @prev_close * 100, 2) END
        WHERE symbol = @symbol
      `)
      db.transaction(() => {
        for (const [symbol, info] of Object.entries(prices)) {
          // Tolerate both shapes: {price, prev_close} or legacy bare number.
          if (info == null) continue
          const price      = typeof info === 'number' ? info : info.price
          const prev_close = typeof info === 'object' ? (info.prev_close ?? null) : null
          if (price == null) continue
          update.run({ symbol, price, prev_close })
        }
      })()
      const updated = Object.values(prices).filter(Boolean).length
      res.json({ ok: true, updated, market_open: true, prices })
    } catch (e) { (console.error('[upstream]', req.originalUrl, e.message), res.status(502).json({ error: 'Upstream service unavailable' })) }
  })

  /**
   * Bulk import MF holdings = upsert of the funds the user ticked.
   *   holdings: ticked funds. Matched by folio_no (UNIQUE), else by fund name
   *             among earlier Groww rows without a folio; otherwise inserted.
   *   in_file:  optional [{folio_no, fund_name}] for EVERY fund in the file. Earlier
   *             Groww rows ('groww'/'groww-statement') absent from it were sold and
   *             are removed. Unticked funds (in file, not in holdings) are untouched.
   *             Missing in_file = upsert only, nothing deleted.
   * Manual / mfcentral rows are never deleted.
   */
  r.post('/mf/bulk', (req, res) => {
    const db = req.db
    const { holdings, in_file, source = 'groww' } = req.body || {}
    if (!Array.isArray(holdings) || !holdings.length || holdings.length > 1000)
      return res.status(400).json({ error: 'holdings array (1-1000) required' })
    if (in_file != null && (!Array.isArray(in_file) || in_file.length > 1000))
      return res.status(400).json({ error: 'in_file must be an array of at most 1000' })
    if (typeof source !== 'string' || source.length > 32)
      return res.status(400).json({ error: 'invalid source' })

    const folioOf = h => (h?.folio_no != null && String(h.folio_no).trim()) ? String(h.folio_no).trim().slice(0, 64) : null
    const nameKey = n => String(n ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
    const keyOf   = (folio, name) => folio ? `f:${folio}` : `n:${nameKey(name)}`

    const upsertByFolio = db.prepare(`
      INSERT INTO mf_holdings (folio_no, fund_name, amc, units, nav, invested_amt, current_value, xirr, last_synced, source)
      VALUES (@folio_no, @fund_name, @amc, @units, @nav, @invested_amt, @current_value, @xirr, datetime('now'), @source)
      ON CONFLICT(folio_no) DO UPDATE SET
        fund_name     = excluded.fund_name,
        amc           = COALESCE(excluded.amc,           mf_holdings.amc),
        units         = excluded.units,
        nav           = COALESCE(excluded.nav,           mf_holdings.nav),
        invested_amt  = COALESCE(excluded.invested_amt,  mf_holdings.invested_amt),
        current_value = COALESCE(excluded.current_value, mf_holdings.current_value),
        xirr          = COALESCE(excluded.xirr,          mf_holdings.xirr),
        last_synced   = datetime('now'),
        source        = excluded.source
    `)
    const insertPlain = db.prepare(`
      INSERT INTO mf_holdings (folio_no, fund_name, amc, units, nav, invested_amt, current_value, xirr, last_synced, source)
      VALUES (@folio_no, @fund_name, @amc, @units, @nav, @invested_amt, @current_value, @xirr, datetime('now'), @source)
    `)
    const updateById = db.prepare(`
      UPDATE mf_holdings SET fund_name=@fund_name, amc=COALESCE(@amc, amc), units=@units,
        nav=COALESCE(@nav, nav), invested_amt=COALESCE(@invested_amt, invested_amt),
        current_value=COALESCE(@current_value, current_value), xirr=COALESCE(@xirr, xirr),
        last_synced=datetime('now'), source=@source
      WHERE id=@id
    `)

    let count = 0, removed = 0
    db.transaction(() => {
      const grow = db.prepare(`SELECT id, folio_no, fund_name FROM mf_holdings WHERE source IN ('groww','groww-statement')`).all()
      if (req.crypto) req.crypto.decryptRows(grow, ['fund_name'])

      if (Array.isArray(in_file) && source === 'groww') {
        const keep = new Set([...in_file, ...holdings].map(h => keyOf(folioOf(h), h?.fund_name)))
        const del = db.prepare('DELETE FROM mf_holdings WHERE id = ?')
        for (const g of grow) if (!keep.has(keyOf(g.folio_no, g.fund_name))) { del.run(g.id); removed++ }
      }
      // Earlier Groww rows without a folio, by name — the only rows a folio-less fund can update.
      const byName = new Map(grow.filter(g => !g.folio_no).map(g => [nameKey(g.fund_name), g.id]))

      for (const h of holdings) {
        const units = parseFloat(h?.units)
        const inv   = parseFloat(h?.invested_amt)
        const name  = typeof h?.fund_name === 'string' ? h.fund_name.trim().slice(0, 300) : ''
        if (!name || isNaN(units) || units < 0) continue
        const folio = folioOf(h)
        const row = {
          folio_no:      folio,
          fund_name:     req.crypto.encrypt(name),
          amc:           h.amc != null ? req.crypto.encrypt(String(h.amc).slice(0, 200)) : null,
          units,
          nav:           parseFloat(h.nav) || null,
          invested_amt:  isNaN(inv) ? null : inv,
          current_value: parseFloat(h.current_value) || null,
          xirr:          parseFloat(h.xirr) || null,
          source:        folio ? (source === 'groww' ? 'groww-statement' : source) : source,
        }
        if (folio) {
          try { upsertByFolio.run(row) }
          catch { insertPlain.run(row) }   // folio_no not yet UNIQUE — graceful fallback
        } else if (byName.has(nameKey(name))) {
          updateById.run({ ...row, id: byName.get(nameKey(name)) })
        } else {
          byName.set(nameKey(name), insertPlain.run(row).lastInsertRowid)
        }
        count++
      }
    })()
    res.json({ ok: true, count, removed })
  })

  /**
   * Refresh MF NAVs from mfapi.in — a free, public NAV API maintained by
   * AMFI mirror. Matches our stored holdings by fund_name (fuzzy) and pulls
   * the latest NAV. Independent of MFCentral; works for manually-added funds.
   */
  r.post('/mf/refresh-nav', async (req, res) => {
    const db = req.db
    const holdings = db.prepare('SELECT id, fund_name FROM mf_holdings').all()
    if (req.crypto) req.crypto.decryptRows(holdings, ['fund_name'])
    if (!holdings.length) return res.json({ ok: true, updated: 0 })

    let schemeIndex
    try {
      const resp = await fetch('https://api.mfapi.in/mf', { signal: AbortSignal.timeout(15_000) })
      if (!resp.ok) throw new Error('mfapi.in unreachable')
      schemeIndex = await resp.json()
    } catch (e) {
      return res.status(502).json({ error: `mfapi.in fetch failed: ${e.message}` })
    }

    // Token-matched lookup (Groww vs AMFI naming differs; see bestScheme).
    const schemes = schemeTable(schemeIndex)

    const update = db.prepare(`
      UPDATE mf_holdings
      SET nav = @nav,
          current_value = units * @nav,
          last_synced = datetime('now')
      WHERE id = @id
    `)

    let updated = 0
    for (const h of holdings) {
      const code = bestScheme(schemes, h.fund_name)
      if (!code) continue
      try {
        const r2 = await fetch(`https://api.mfapi.in/mf/${code}/latest`, { signal: AbortSignal.timeout(8_000) })
        if (!r2.ok) continue
        const j = await r2.json()
        const nav = parseFloat(j?.data?.[0]?.nav)
        if (!isNaN(nav) && nav > 0) {
          update.run({ id: h.id, nav })
          updated++
        }
      } catch { /* skip this fund */ }
    }
    res.json({ ok: true, updated, total: holdings.length })
  })

  // ─── Sparklines ──────────────────────────────────────────────────────────────

  // In-memory cache: fund_name (normalised) → mfapi schemeCode

  let _mfSchemes = null
  async function resolveMfCode(fundName) {
    if (!_mfSchemes) {
      const resp = await fetch('https://api.mfapi.in/mf', { signal: AbortSignal.timeout(15_000) })
      if (!resp.ok) return null
      _mfSchemes = schemeTable(await resp.json())
    }
    return bestScheme(_mfSchemes, fundName)
  }


  // ─── RSUs (US-listed vest lots) ─────────────────────────────────────────────
  // Stored in USD; every ₹ figure is derived: invested = qty × vest price ×
  // USD/INR on the vest date, value = qty × live price × live USD/INR.
  const rsuSchema = z.object({
    symbol:     z.string().trim().toUpperCase().regex(/^[A-Z][A-Z.\-]{0,11}$/, 'ticker like ENPH'),
    quantity:   z.number().positive(),
    vest_price: z.number().positive(),
    vest_date:  z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    notes:      z.string().max(200).nullable().optional(),
  })

  const pyJson = async (path, init) => {
    const r = await fetch(`${PY()}${path}`, { ...init, headers: { 'Content-Type': 'application/json', ...internalHeaders(), ...(init?.headers || {}) }, signal: AbortSignal.timeout(30_000) })
    if (!r.ok) throw new Error(`price service ${r.status}`)
    return r.json()
  }
  const quotes = (symbols) => pyJson('/investments/us-quotes', { method: 'POST', body: JSON.stringify({ symbols }) })

  // USD/INR on the vest date; falls back to today's rate if history is missing.
  async function vestFx(date) {
    try { return (await pyJson(`/investments/fx/usdinr?date=${date}`)).rate }
    catch { return (await quotes([])).fx?.price }
  }

  const rsuView = (x) => {
    const invested = x.quantity * x.vest_price * x.vest_fx
    const value    = x.current_price != null && x.fx_rate ? x.quantity * x.current_price * x.fx_rate : null
    const prevVal  = x.prev_close != null && x.fx_rate ? x.quantity * x.prev_close * x.fx_rate : null
    return {
      ...x,
      notes: x.notes ? (x.__crypto?.decrypt(x.notes) ?? null) : null,
      __crypto: undefined,
      avg_buy_price: x.vest_price,
      invested_amt:  invested,
      current_value: value,
      pnl:     value != null ? value - invested : null,
      pnl_pct: value != null && invested > 0 ? Math.round((value - invested) / invested * 1000) / 10 : null,
      day_change: value != null && prevVal != null ? value - prevVal : null,
    }
  }
  const listRsu = (req) => req.db.prepare('SELECT * FROM rsu_holdings ORDER BY vest_date DESC, id DESC').all()
    .map(x => rsuView({ ...x, __crypto: req.crypto }))

  // Pull live prices + FX for every RSU ticker and stamp all lots.
  async function refreshRsu(db, symbols) {
    if (!symbols.length) return { updated: 0 }
    const q = await quotes(symbols)
    const fx = q.fx?.price ?? null
    const upd = db.prepare(`UPDATE rsu_holdings SET current_price = @price, prev_close = @prev,
      fx_rate = COALESCE(@fx, fx_rate), last_price_fetched = datetime('now') WHERE symbol = @symbol`)
    let updated = 0
    db.transaction(() => {
      for (const [symbol, info] of Object.entries(q.prices || {})) {
        if (!info?.price) continue
        upd.run({ symbol, price: info.price, prev: info.prev_close ?? null, fx }); updated++
      }
    })()
    return { updated, fx }
  }

  r.get('/rsu', (req, res) => res.json(listRsu(req)))

  r.post('/rsu', sanitizeBody, validate(rsuSchema), async (req, res) => {
    const b = req.body
    try {
      const fx = await vestFx(b.vest_date)
      if (!fx) return res.status(502).json({ error: 'Could not get the USD/INR rate for that date' })
      const info = req.db.prepare(`INSERT INTO rsu_holdings (symbol, quantity, vest_price, vest_date, vest_fx, notes)
        VALUES (?, ?, ?, ?, ?, ?)`).run(b.symbol, b.quantity, b.vest_price, b.vest_date, fx, b.notes ? req.crypto.encrypt(b.notes) : null)
      await refreshRsu(req.db, [b.symbol]).catch(() => {})
      res.status(201).json({ id: info.lastInsertRowid, vest_fx: fx })
    } catch (e) { (console.error('[upstream]', req.originalUrl, e.message), res.status(502).json({ error: 'Upstream service unavailable' })) }
  })

  r.put('/rsu/:id', sanitizeBody, validate(rsuSchema), async (req, res) => {
    const b = req.body
    const row = req.db.prepare('SELECT * FROM rsu_holdings WHERE id = ?').get(req.params.id)
    if (!row) return res.status(404).json({ error: 'RSU lot not found' })
    try {
      // Re-price the cost basis only when the vest date changes.
      const fx = b.vest_date === row.vest_date ? row.vest_fx : await vestFx(b.vest_date)
      req.db.prepare(`UPDATE rsu_holdings SET symbol=?, quantity=?, vest_price=?, vest_date=?, vest_fx=?, notes=? WHERE id=?`)
        .run(b.symbol, b.quantity, b.vest_price, b.vest_date, fx, b.notes ? req.crypto.encrypt(b.notes) : null, row.id)
      if (b.symbol !== row.symbol) await refreshRsu(req.db, [b.symbol]).catch(() => {})
      res.json({ ok: true })
    } catch (e) { (console.error('[upstream]', req.originalUrl, e.message), res.status(502).json({ error: 'Upstream service unavailable' })) }
  })

  r.delete('/rsu/:id', (req, res) => {
    req.db.prepare('DELETE FROM rsu_holdings WHERE id = ?').run(req.params.id)
    res.json({ ok: true })
  })

  r.post('/rsu/refresh', async (req, res) => {
    const symbols = req.db.prepare('SELECT DISTINCT symbol FROM rsu_holdings').all().map(x => x.symbol)
    try { res.json({ ok: true, ...(await refreshRsu(req.db, symbols)) }) }
    catch (e) { (console.error('[upstream]', req.originalUrl, e.message), res.status(502).json({ error: 'Upstream service unavailable' })) }
  })

  r.get('/sparkline/rsu/:symbol', async (req, res) => {
    const days = Math.min(Math.max(parseInt(req.query.days) || 3, 1), 14)
    try { res.json(await pyJson(`/investments/sparkline/us/${encodeURIComponent(req.params.symbol)}?days=${days}`)) }
    catch (e) { (console.error('[upstream]', req.originalUrl, e.message), res.status(502).json({ error: 'Upstream service unavailable' })) }
  })

  // Stock sparkline — proxied through Python/yfinance
  r.get('/sparkline/stock/:symbol', async (req, res) => {
    const db = req.db
    const { symbol } = req.params
    const days = Math.min(Math.max(parseInt(req.query.days) || 3, 1), 14)
    try {
      const row = db.prepare('SELECT company_name FROM stock_holdings WHERE symbol = ?').get(symbol)
      const companyName = row?.company_name ? (req.crypto.decrypt(row.company_name) ?? '') : ''
      const url = `${PY()}/investments/sparkline/stock/${encodeURIComponent(symbol)}?days=${days}&company=${encodeURIComponent(companyName)}`
      const resp = await fetch(url, { signal: AbortSignal.timeout(20_000), headers: { ...internalHeaders() } })
      if (!resp.ok) return res.status(resp.status).json({ error: 'price history unavailable' })
      res.json(await resp.json())
    } catch (e) {
      (console.error('[upstream]', req.originalUrl, e.message), res.status(502).json({ error: 'Upstream service unavailable' }))
    }
  })

  // MF sparkline — fetched directly from mfapi.in (public, no auth)
  r.get('/sparkline/mf/:id', async (req, res) => {
    const db = req.db
    const row = db.prepare('SELECT fund_name FROM mf_holdings WHERE id = ?').get(req.params.id)
    if (!row) return res.status(404).json({ error: 'fund not found' })
    const fundName = req.crypto.decrypt(row.fund_name) ?? ''
    const days = Math.min(Math.max(parseInt(req.query.days) || 7, 1), 30)
    try {
      const code = await resolveMfCode(fundName)
      if (!code) return res.status(404).json({ error: 'scheme not found in mfapi.in' })
      const resp = await fetch(`https://api.mfapi.in/mf/${code}`, { signal: AbortSignal.timeout(10_000) })
      if (!resp.ok) return res.status(502).json({ error: 'mfapi.in unavailable' })
      const j = await resp.json()
      // mfapi returns [{date, nav}] newest-first; take last `days` points and reverse to chronological
      const navPoints = (j.data || []).slice(0, days).reverse()
      const prices = navPoints.map(p => parseFloat(p.nav)).filter(n => !isNaN(n))
      const detailUrl = `https://groww.in/mutual-funds/search?q=${encodeURIComponent(fundName)}`
      res.json({ fund_name: fundName, prices, detail_url: detailUrl })
    } catch (e) {
      (console.error('[upstream]', req.originalUrl, e.message), res.status(502).json({ error: 'Upstream service unavailable' }))
    }
  })

  return r
}
