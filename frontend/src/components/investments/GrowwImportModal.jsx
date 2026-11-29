import { useState, useRef } from 'react'
import * as XLSX from 'xlsx'
import { post } from '../../api/client.js'
import { Modal, Btn, SubTabs } from '../ui.jsx'
import { Icon, CoinSpinner } from '../icons.jsx'
import { fmtINR } from '../../utils/formatters.js'

// ─── Helpers ─────────────────────────────────────────────────────────────────
function cleanNum(v) {
  if (v == null) return NaN
  return parseFloat(String(v).replace(/[₹,%\s]/g, '').replace(/,/g, ''))
}

function parseCSV(text) {
  const lines = text.trim().split(/\r?\n/).filter(Boolean)
  if (lines.length < 2) return []
  const headers = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g, ''))
  return lines.slice(1).map(line => {
    const cols = []
    let cur = '', inQ = false
    for (const ch of line) {
      if (ch === '"') { inQ = !inQ }
      else if (ch === ',' && !inQ) { cols.push(cur.trim()); cur = '' }
      else { cur += ch }
    }
    cols.push(cur.trim())
    return Object.fromEntries(headers.map((h, i) => [h, cols[i] ?? '']))
  }).filter(r => Object.values(r).some(v => v))
}

/**
 * Parse XLSX → array of row objects. Picks the FIRST sheet by default but if
 * any sheet matches the expected shape (has Symbol/Fund Name columns) it wins.
 * Header detection: scans the first 6 rows for one that contains at least 2
 * known column tokens, so Groww-style preamble rows are handled.
 */
function parseXLSX(arrayBuffer, expectedTokens = []) {
  const wb = XLSX.read(arrayBuffer, { type: 'array', cellDates: false, raw: true })
  let bestRows = []
  let bestScore = -1

  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName]
    const grid  = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null })
    if (!grid.length) continue

    // Find the header row: scan up to the first 25 rows for the row with the
    // best token-match score. Groww's "Holdings Statement" exports start with
    // ~10 rows of summary blocks before the actual column header.
    let headerIdx = 0
    let headerScore = 0
    for (let i = 0; i < Math.min(grid.length, 25); i++) {
      const cells = (grid[i] || []).map(c => String(c ?? '').toLowerCase().trim())
      const score = cells.filter(c => expectedTokens.some(t => c.includes(t))).length
      if (score > headerScore) { headerScore = score; headerIdx = i }
    }

    if (headerScore < 2) continue

    const headers = (grid[headerIdx] || []).map(h => String(h ?? '').trim())
    // Skip blank rows AND rows that look like summary lines (very few non-empty
    // cells while we expect many filled columns).
    const expectedCols = headers.filter(Boolean).length
    const rows = grid.slice(headerIdx + 1)
      .filter(r => {
        if (!r) return false
        const filled = r.filter(c => c != null && c !== '').length
        return filled >= Math.max(2, Math.floor(expectedCols * 0.4))
      })
      .map(r => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? ''])))

    if (rows.length > bestScore) { bestRows = rows; bestScore = rows.length }
  }
  return bestRows
}

// ─── Column maps — cover Groww app exports AND statement xlsx exports ───────
const STOCK_COL = {
  symbol:        ['Symbol', 'NSE Symbol', 'BSE Symbol', 'Instrument', 'Stock', 'Ticker', 'Script'],
  name:          ['Stock Name', 'Company Name', 'Name', 'Scrip Name', 'Security Name'],
  isin:          ['ISIN', 'ISIN Code', 'ISIN No', 'ISIN Number'],
  quantity:      ['Quantity', 'Qty', 'Qty.', 'Net Qty.', 'Shares', 'No. of Shares'],
  avg_buy_price: ['Average buy price', 'Avg. Cost', 'Avg Cost', 'Avg. Cost Price', 'Average Price', 'Avg Buy Price', 'Buy Price', 'Purchase Price'],
  invested_amt:  ['Buy value', 'Invested Value', 'Invested Amount', 'Investment', 'Cost Value'],
  current_price: ['Closing price', 'Current Price', 'Market Price', 'LTP', 'Last Traded Price'],
  current_value: ['Closing value', 'Current Value', 'Market Value', 'Present Value', 'Portfolio Value'],
}
const MF_COL = {
  fund_name:     ['Scheme Name', 'Fund Name', 'Fund', 'Scheme', 'Name'],
  amc:           ['AMC', 'Fund House', 'Mutual Fund', 'Asset Management Company'],
  folio_no:      ['Folio No.', 'Folio Number', 'Folio No', 'Folio'],
  units:         ['Units', 'No. of Units', 'Balance Units', 'Current Units'],
  nav:           ['NAV', 'Current NAV', 'NAV (₹)', 'Latest NAV'],
  invested_amt:  ['Invested Value', 'Invested Amount', 'Investment', 'Cost Value', 'Purchase Value', 'Total Invested'],
  current_value: ['Current Value', 'Present Value', 'Market Value', 'Current Amount', 'Portfolio Value'],
  xirr:          ['XIRR', 'XIRR (%)', 'XIRR%', 'Absolute XIRR'],
}
const STOCK_TOKENS = ['symbol', 'qty', 'quantity', 'avg', 'price', 'instrument', 'stock name', 'isin', 'closing']
const MF_TOKENS    = ['fund', 'scheme', 'units', 'nav', 'invested', 'value', 'folio', 'amc']

// "4.53%" / "N/A" / "" → 0.0453 / null / null
function parsePctOrNull(v) {
  if (v == null || v === '' || /^n\/?a$/i.test(String(v))) return null
  const num = parseFloat(String(v).replace(/[%\s,]/g, ''))
  if (isNaN(num)) return null
  // Convention: store XIRR as decimal (4.53 → 0.0453)
  return num / 100
}

function matchCol(row, candidates) {
  for (const c of candidates) {
    const key = Object.keys(row).find(k => String(k).toLowerCase() === c.toLowerCase())
    if (key && row[key] !== '' && row[key] != null) return row[key]
  }
  return null
}

function parseStocksRows(rows) {
  return rows.map(r => {
    const symbol = String(matchCol(r, STOCK_COL.symbol) ?? '').toUpperCase().trim()
    const name   = String(matchCol(r, STOCK_COL.name) ?? '').trim()
    return {
      symbol,                                                 // may be empty — backend derives it
      name,                                                   // display label, e.g. "ASIAN PAINTS LIMITED"
      isin:          String(matchCol(r, STOCK_COL.isin) ?? '').toUpperCase().trim(),
      quantity:      cleanNum(matchCol(r, STOCK_COL.quantity)),
      avg_buy_price: cleanNum(matchCol(r, STOCK_COL.avg_buy_price)),
      invested_amt:  cleanNum(matchCol(r, STOCK_COL.invested_amt)),
      current_price: cleanNum(matchCol(r, STOCK_COL.current_price)),
      current_value: cleanNum(matchCol(r, STOCK_COL.current_value)),
    }
  }).filter(s =>
    (s.symbol || s.name || s.isin) &&
    !isNaN(s.quantity) && s.quantity > 0 &&
    !isNaN(s.avg_buy_price) && s.avg_buy_price > 0
  )
}

function parseMFRows(rows) {
  return rows.map(r => ({
    fund_name:     String(matchCol(r, MF_COL.fund_name) ?? '').trim(),
    amc:           String(matchCol(r, MF_COL.amc) ?? '').trim() || null,
    folio_no:      String(matchCol(r, MF_COL.folio_no) ?? '').trim() || null,
    units:         cleanNum(matchCol(r, MF_COL.units)),
    nav:           cleanNum(matchCol(r, MF_COL.nav)),
    invested_amt:  cleanNum(matchCol(r, MF_COL.invested_amt)),
    current_value: cleanNum(matchCol(r, MF_COL.current_value)),
    xirr:          parsePctOrNull(matchCol(r, MF_COL.xirr)),
  })).filter(h => h.fund_name && !isNaN(h.units) && h.units > 0)
}

// ─── DropZone — accepts .csv and .xlsx ───────────────────────────────────────
function DropZone({ onFile }) {
  const ref = useRef(null)
  const [drag, setDrag] = useState(false)
  const handle = (f) => { if (f && /\.(csv|xlsx|xls)$/i.test(f.name)) onFile(f) }
  return (
    <div
      onDragOver={e => { e.preventDefault(); setDrag(true) }}
      onDragLeave={() => setDrag(false)}
      onDrop={e => { e.preventDefault(); setDrag(false); handle(e.dataTransfer.files[0]) }}
      onClick={() => ref.current?.click()}
      style={{
        border: `2px dashed ${drag ? 'var(--accent)' : 'rgba(26,58,58,0.30)'}`,
        borderRadius: 18, padding: '32px 22px', textAlign: 'center',
        cursor: 'pointer',
        background: drag ? 'var(--accent-light)' : 'var(--surface-2)',
        transition: 'all 0.25s var(--ease-liquid)', marginBottom: 16,
      }}
    >
      <input ref={ref} type="file" accept=".csv,.xlsx,.xls" style={{ display: 'none' }}
        onChange={e => handle(e.target.files[0])} />
      <div style={{
        width: 50, height: 50, borderRadius: 16,
        background: 'var(--accent-light)', color: 'var(--accent)',
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        marginBottom: 12, boxShadow: 'inset 0 0 0 1.5px rgba(26,58,58,0.18)',
      }}>
        <Icon.arrowUp size={24} strokeWidth={2.1} />
      </div>
      <div className="font-display" style={{ fontWeight: 800, fontSize: 16, color: 'var(--text)', letterSpacing: '-0.022em' }}>
        Drop your Groww export here
      </div>
      <div style={{ fontSize: 12.5, color: 'var(--text-2)', marginTop: 5 }}>
        or click to browse · .xlsx, .xls, or .csv supported
      </div>
    </div>
  )
}

// ─── Preview tables ──────────────────────────────────────────────────────────
function StockPreview({ rows }) {
  return (
    <div style={{ overflowX: 'auto', borderRadius: 12, border: '1px solid var(--border)', marginBottom: 14 }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
        <thead>
          <tr style={{ background: 'var(--surface-2)', borderBottom: '1px solid var(--border)' }}>
            {['Stock', 'Qty', 'Avg Price', 'Invested', 'Current'].map(h => (
              <th key={h} className="mono" style={{ padding: '10px 14px', textAlign: h === 'Stock' ? 'left' : 'right', fontSize: 10.5, fontWeight: 700, color: 'var(--text-2)', textTransform: 'uppercase', letterSpacing: '0.16em' }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((s, i) => {
            const display = s.name || s.symbol || s.isin
            const invested = !isNaN(s.invested_amt) ? s.invested_amt : s.quantity * s.avg_buy_price
            return (
              <tr key={i} style={{ borderBottom: '1px solid var(--border-soft)' }}>
                <td style={{ padding: '9px 14px', maxWidth: 220 }}>
                  <div className="font-display" style={{ fontWeight: 700, color: 'var(--text)', letterSpacing: '-0.01em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{display}</div>
                  {s.isin && (
                    <div className="mono" style={{ fontSize: 10, color: 'var(--text-3)', letterSpacing: '0.04em', marginTop: 1 }}>{s.isin}</div>
                  )}
                </td>
                <td className="mono" style={{ padding: '9px 14px', textAlign: 'right', color: 'var(--text)' }}>{s.quantity}</td>
                <td className="mono" style={{ padding: '9px 14px', textAlign: 'right', color: 'var(--text-2)' }}>{fmtINR(s.avg_buy_price)}</td>
                <td className="mono" style={{ padding: '9px 14px', textAlign: 'right', color: 'var(--text-2)' }}>{fmtINR(invested)}</td>
                <td className="mono" style={{ padding: '9px 14px', textAlign: 'right', color: 'var(--text)' }}>{!isNaN(s.current_value) && s.current_value > 0 ? fmtINR(s.current_value) : '—'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function MFPreview({ rows }) {
  return (
    <div style={{ overflowX: 'auto', borderRadius: 12, border: '1px solid var(--border)', marginBottom: 14 }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
        <thead>
          <tr style={{ background: 'var(--surface-2)', borderBottom: '1px solid var(--border)' }}>
            {['Fund Name', 'Units', 'NAV', 'Invested', 'Current Value'].map(h => (
              <th key={h} className="mono" style={{ padding: '10px 14px', textAlign: h === 'Fund Name' ? 'left' : 'right', fontSize: 10.5, fontWeight: 700, color: 'var(--text-2)', textTransform: 'uppercase', letterSpacing: '0.16em', whiteSpace: 'nowrap' }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((h, i) => (
            <tr key={i} style={{ borderBottom: '1px solid var(--border-soft)' }}>
              <td style={{ padding: '9px 14px', fontWeight: 600, color: 'var(--text)', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h.fund_name}</td>
              <td className="mono" style={{ padding: '9px 14px', textAlign: 'right', color: 'var(--text)' }}>{isNaN(h.units) ? '—' : h.units.toFixed(3)}</td>
              <td className="mono" style={{ padding: '9px 14px', textAlign: 'right', color: 'var(--text-2)' }}>{isNaN(h.nav) ? '—' : fmtINR(h.nav)}</td>
              <td className="mono" style={{ padding: '9px 14px', textAlign: 'right', color: 'var(--text-2)' }}>{isNaN(h.invested_amt) ? '—' : fmtINR(h.invested_amt)}</td>
              <td className="font-display" style={{ padding: '9px 14px', textAlign: 'right', fontWeight: 800, color: 'var(--text)' }}>{isNaN(h.current_value) ? '—' : fmtINR(h.current_value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ─── How-to guide (no emojis) ────────────────────────────────────────────────
function HowTo({ type }) {
  const steps = type === 'stocks'
    ? [
        'Open Groww app → Portfolio tab',
        'Tap Stocks → top-right menu',
        'Choose "Download as XLSX" or "Export"',
        'Drop the file in the zone above',
      ]
    : [
        'Open Groww app → Portfolio tab',
        'Tap Mutual Funds → top-right menu',
        'Choose "Download as XLSX" or "Export"',
        'Drop the file in the zone above',
      ]
  return (
    <div style={{
      background: 'var(--surface-2)', borderRadius: 14, padding: '14px 16px',
      marginBottom: 14, border: '1px solid var(--border-soft)',
    }}>
      <div className="mono" style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-2)', letterSpacing: '0.18em', marginBottom: 10, textTransform: 'uppercase' }}>
        How to export from Groww
      </div>
      {steps.map((s, i) => (
        <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginBottom: 6 }}>
          <span className="mono" style={{
            background: 'var(--accent)', color: 'var(--on-accent)',
            borderRadius: 7, minWidth: 22, height: 22, fontSize: 10.5,
            fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            flexShrink: 0, letterSpacing: '0.04em',
          }}>{String(i + 1).padStart(2,'0')}</span>
          <span style={{ fontSize: 13, color: 'var(--text)', lineHeight: 1.5 }}>{s}</span>
        </div>
      ))}
      <div style={{ marginTop: 10, fontSize: 11.5, color: 'var(--text-2)', lineHeight: 1.5 }}>
        Any spreadsheet with <strong>Symbol / Qty / Avg Price</strong> columns (for stocks) or
        {' '}<strong>Fund Name / Units / NAV</strong> columns (for MF) will work — CSV or XLSX.
      </div>
    </div>
  )
}

// ─── Main modal ──────────────────────────────────────────────────────────────
export function GrowwImportModal({ open, onClose, onSync }) {
  const [tab, setTab]         = useState('Stocks')
  const [preview, setPreview] = useState(null)
  const [status, setStatus]   = useState(null)   // null | 'importing' | 'done' | 'error'
  const [msg, setMsg]         = useState('')
  const [refreshing, setRefreshing] = useState(false)

  const handleClose = () => { setPreview(null); setStatus(null); setMsg(''); onClose() }
  const reset = () => { setPreview(null); setStatus(null); setMsg('') }

  const handleFile = async (file) => {
    setStatus(null); setMsg('')
    try {
      const isXLSX = /\.(xlsx|xls)$/i.test(file.name)
      let rawRows
      if (isXLSX) {
        const buf = await file.arrayBuffer()
        rawRows = parseXLSX(buf, tab === 'Stocks' ? STOCK_TOKENS : MF_TOKENS)
      } else {
        const text = await file.text()
        rawRows = parseCSV(text)
      }
      const rows = tab === 'Stocks' ? parseStocksRows(rawRows) : parseMFRows(rawRows)
      if (!rows.length) {
        setStatus('error')
        setMsg(tab === 'Stocks'
          ? 'Could not find valid rows. Your file needs columns like Symbol / Qty / Avg Cost.'
          : 'Could not find valid rows. Your file needs columns like Fund Name / Units / NAV.')
        return
      }
      setPreview({ type: tab, rows })
    } catch (e) {
      setStatus('error')
      setMsg(e.message || 'Could not parse the file. Make sure it is a valid CSV or XLSX.')
    }
  }

  const handleImport = async () => {
    if (!preview?.rows.length) return
    setStatus('importing')
    try {
      if (preview.type === 'Stocks') {
        const res = await post('/investments/stocks/bulk', { stocks: preview.rows })
        setMsg(`${res.count} stock${res.count !== 1 ? 's' : ''} imported.`)
      } else {
        const res = await post('/investments/mf/bulk', {
          holdings: preview.rows, source: 'groww',
          in_file: preview.rows.map(r => ({ folio_no: r.folio_no, fund_name: r.fund_name })),
        })
        setMsg(`${res.count} fund${res.count !== 1 ? 's' : ''} imported.`)
      }
      setStatus('done')
      onSync?.()
    } catch (e) {
      setStatus('error')
      setMsg(e.message || 'Import failed. Please try again.')
    }
  }

  const handleRefresh = async () => {
    setRefreshing(true)
    try {
      const res = await post('/investments/stocks/refresh', {})
      if (res.market_open === false) {
        setMsg('NSE market is currently closed. Prices not updated.')
      } else {
        setMsg(`Live prices refreshed for ${res.updated} stock${res.updated !== 1 ? 's' : ''} via NSE.`)
        onSync?.()
      }
      setStatus('done')
    } catch (e) {
      setStatus('error')
      setMsg(e.message || 'Failed to fetch prices.')
    } finally {
      setRefreshing(false)
    }
  }

  const isStatusBanner = (status === 'done' || status === 'error') && msg

  return (
    <Modal open={open} onClose={handleClose} title="Import holdings" width={580}>
      <SubTabs tabs={['Stocks', 'Mutual Funds']} active={tab} onChange={t => { setTab(t); reset() }} />

      <div style={{ marginTop: 18 }}>
        {isStatusBanner && (
          <div style={{
            background: status === 'done' ? 'var(--success-light)' : 'var(--danger-light)',
            border: `1px solid ${status === 'done' ? 'rgba(45,139,112,0.30)' : 'rgba(224,77,107,0.30)'}`,
            borderRadius: 12, padding: '11px 15px', marginBottom: 16,
            fontSize: 13, color: status === 'done' ? 'var(--success)' : 'var(--danger)', fontWeight: 600,
            display: 'flex', alignItems: 'center', gap: 10,
          }}>
            <span style={{ display: 'inline-flex', flexShrink: 0 }}>
              {status === 'done'
                ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12l5 5 11-12"/></svg>
                : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/></svg>
              }
            </span>
            <span>{msg}</span>
          </div>
        )}

        {!preview ? (
          <>
            <HowTo type={tab === 'Stocks' ? 'stocks' : 'mf'} />
            <DropZone onFile={handleFile} />
          </>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <span className="font-display" style={{ fontWeight: 800, fontSize: 15, color: 'var(--text)', letterSpacing: '-0.02em' }}>
                {preview.rows.length} row{preview.rows.length !== 1 ? 's' : ''} ready to import
              </span>
              <button onClick={reset} style={{
                background: 'none', border: 'none', cursor: 'pointer',
                fontSize: 12, color: 'var(--text-2)', textDecoration: 'underline', padding: 0,
              }}>
                Upload different file
              </button>
            </div>
            {tab === 'Stocks' ? <StockPreview rows={preview.rows} /> : <MFPreview rows={preview.rows} />}
          </>
        )}

        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          {tab === 'Stocks' && (
            <Btn variant="ghost" onClick={handleRefresh} disabled={refreshing}>
              {refreshing
                ? <><CoinSpinner size={14} /> Fetching…</>
                : <>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M3 21v-5h5"/>
                    </svg>
                    Refresh live prices
                  </>
              }
            </Btn>
          )}
          {preview && status !== 'done' && (
            <Btn onClick={handleImport} disabled={status === 'importing'}>
              {status === 'importing' ? <><CoinSpinner size={14} /> Importing…</> : `Import ${preview.rows.length} ${tab === 'Stocks' ? 'stocks' : 'funds'}`}
            </Btn>
          )}
          {status === 'done' && <Btn onClick={handleClose}>Done</Btn>}
          {!preview && status !== 'done' && (
            <Btn variant="ghost2" onClick={handleClose}>Cancel</Btn>
          )}
        </div>
      </div>
    </Modal>
  )
}
