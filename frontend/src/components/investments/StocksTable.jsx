import { useState } from 'react'
import { fmtINR2 } from '../../utils/formatters.js'
import { SparkLine } from './SparkLine.jsx'
import { useBreakpoint } from '../ui.jsx'

// Defaults describe NSE stocks. RSUs (US-listed) pass their own per-share
// currency formatter, sparkline source and chart link; ₹ totals stay ₹.
const NSE = {
  unitFmt:  fmtINR2,
  unitHead: 'Current ₹',
  sparkUrl: (s) => `/investments/sparkline/stock/${encodeURIComponent(s.symbol)}`,
  chartUrl: (s) => `https://finance.yahoo.com/chart/${encodeURIComponent(s.symbol)}.NS`,
  empty:    'No stocks yet. Add one, or import from Groww and face the truth.',
}

export function StocksTable({ stocks = [], onEdit, onDelete, ...overrides }) {
  const { isMobile } = useBreakpoint()
  const cfg = { ...NSE, ...overrides, onEdit, onDelete }
  const actions = !!(onEdit || onDelete)
  if (!stocks.length) return (
    <div style={{ borderRadius: 20, border: '1px solid var(--border)', background: 'var(--surface)', padding: '56px 20px', textAlign: 'center', color: 'var(--text-3)', fontSize: 14 }}>
      {cfg.empty}
    </div>
  )

  if (isMobile) {
    return (
      <div className="stagger-list" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {stocks.map(s => <StockCard key={s.id} s={s} cfg={cfg} />)}
      </div>
    )
  }

  return (
    <div style={{ borderRadius: 20, border: '1px solid var(--border)', background: 'var(--surface)', overflow: 'hidden', minWidth: 0 }}>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 880 }}>
          <thead>
            <tr style={{ background: 'var(--surface-2)', borderBottom: '1px solid var(--border)' }}>
              {['Stock', 'Qty', 'Avg Price', cfg.unitHead, 'Invested', 'Value', 'P&L', 'P&L %', '3D', ...(actions ? [''] : [])].map(h => (
                <th key={h || 'actions'} className="mono" style={{
                  padding: '13px 16px',
                  textAlign: ['Qty','Avg Price',cfg.unitHead,'Invested','Value','P&L','P&L %'].includes(h) ? 'right' : 'left',
                  width: h === '3D' ? 96 : undefined,
                  fontSize: 10.5, fontWeight: 700,
                  color: 'var(--text-2)', textTransform: 'uppercase', letterSpacing: '0.18em',
                  whiteSpace: 'nowrap',
                }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {stocks.map(s => <StockRow key={s.id} s={s} cfg={cfg} />)}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function StockRow({ s, cfg }) {
  const [hov, setHov] = useState(false)
  const isUp = (s.pnl ?? 0) >= 0
  const displayName = s.company_name || s.symbol || s.isin || '—'

  return (
    <tr onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{
        borderBottom: '1px solid var(--border-soft)',
        background: hov ? 'var(--surface-2)' : 'transparent',
        transition: 'background 0.18s var(--ease-liquid)',
      }}>
      <td style={{ padding: '13px 16px', maxWidth: 280 }}>
        <div className="font-display" style={{
          fontWeight: 800, fontSize: 14, color: 'var(--text)',
          letterSpacing: '-0.018em',
          whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
        }} title={displayName}>
          {displayName}
        </div>
        <div className="mono" style={{ marginTop: 2, fontSize: 10.5, color: 'var(--text-3)', letterSpacing: '0.04em', display: 'flex', gap: 8, whiteSpace: 'nowrap' }}>
          {s.symbol && <span style={{ color: 'var(--accent)', fontWeight: 700 }}>{s.symbol}</span>}
          {(s.subline || s.isin) && <span>{s.subline || s.isin}</span>}
        </div>
      </td>
      <td className="mono" style={{ padding: '13px 16px', textAlign: 'right', fontSize: 13, color: 'var(--text)' }}>{s.quantity ?? '—'}</td>
      <td className="mono" style={{ padding: '13px 16px', textAlign: 'right', fontSize: 13, color: 'var(--text-2)' }}>{s.avg_buy_price != null ? cfg.unitFmt(s.avg_buy_price) : '—'}</td>
      <td style={{ padding: '13px 16px', textAlign: 'right' }} className="font-display">
        <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.015em' }}>{s.current_price ? cfg.unitFmt(s.current_price) : '—'}</span>
      </td>
      <td className="mono" style={{ padding: '13px 16px', textAlign: 'right', fontSize: 13, color: 'var(--text-2)' }}>{s.invested_amt != null ? fmtINR2(s.invested_amt) : '—'}</td>
      <td style={{ padding: '13px 16px', textAlign: 'right' }} className="font-display">
        <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.015em' }}>{s.current_value ? fmtINR2(s.current_value) : '—'}</span>
      </td>
      <td style={{ padding: '13px 16px', textAlign: 'right' }}>
        <div className="font-display" style={{ fontSize: 14, fontWeight: 800, color: isUp ? 'var(--success)' : 'var(--danger)', letterSpacing: '-0.015em', whiteSpace: 'nowrap' }}>
          {s.pnl != null ? `${isUp ? '+' : ''}${fmtINR2(s.pnl)}` : '—'}
        </div>
      </td>
      <td style={{ padding: '13px 16px', textAlign: 'right' }}>
        <span className="font-display" style={{ fontSize: 13, fontWeight: 700, color: isUp ? 'var(--success)' : 'var(--danger)', whiteSpace: 'nowrap' }}>
          {s.pnl_pct != null ? `${isUp ? '▲' : '▼'} ${Math.abs(s.pnl_pct).toFixed(1)}%` : '—'}
        </span>
      </td>
      <td style={{ padding: '8px 8px', textAlign: 'center' }}>
        <SparkLine url={cfg.sparkUrl(s)} detailUrl={cfg.chartUrl(s)} isUp={(s.pnl ?? 0) >= 0} label={s.symbol} />
      </td>
      {(cfg.onEdit || cfg.onDelete) && (
        <td style={{ padding: '8px 12px', textAlign: 'right', whiteSpace: 'nowrap' }}>
          <RowActions s={s} cfg={cfg} visible={hov} />
        </td>
      )}
    </tr>
  )
}

function StockCard({ s, cfg }) {
  const isUp = (s.pnl ?? 0) >= 0
  const displayName = s.company_name || s.symbol || s.isin || '—'
  return (
    <div style={{
      background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16,
      boxShadow: 'var(--shadow-xs)', padding: '14px 16px',
      display: 'flex', flexDirection: 'column', gap: 10,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="font-display" style={{ fontWeight: 800, fontSize: 14, color: 'var(--text)', letterSpacing: '-0.018em', lineHeight: 1.3 }}>{displayName}</div>
          <div className="mono" style={{ marginTop: 3, fontSize: 11, color: 'var(--text-3)', display: 'flex', gap: 8 }}>
            {s.symbol && <span style={{ color: 'var(--accent)', fontWeight: 700 }}>{s.symbol}</span>}
            {(s.subline || s.isin) && <span>{s.subline || s.isin}</span>}
          </div>
        </div>
        <SparkLine url={cfg.sparkUrl(s)} detailUrl={cfg.chartUrl(s)} isUp={isUp} label={s.symbol} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, paddingTop: 10, borderTop: '1px solid var(--border-soft)' }}>
        <div>
          <div style={{ fontSize: 10, color: 'var(--text-3)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Invested</div>
          <div className="mono" style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-2)', marginTop: 2 }}>{s.invested_amt != null ? fmtINR2(s.invested_amt) : '—'}</div>
        </div>
        <div>
          <div style={{ fontSize: 10, color: 'var(--text-3)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Value</div>
          <div className="font-display" style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)', marginTop: 2 }}>{s.current_value ? fmtINR2(s.current_value) : '—'}</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 10, color: 'var(--text-3)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em' }}>P&amp;L</div>
          <div className="font-display" style={{ fontSize: 14, fontWeight: 800, color: isUp ? 'var(--success)' : 'var(--danger)', marginTop: 2 }}>
            {s.pnl != null ? `${isUp ? '+' : ''}${fmtINR2(s.pnl)}` : '—'}
          </div>
          {s.pnl_pct != null && <div style={{ fontSize: 11, color: isUp ? 'var(--success)' : 'var(--danger)', fontWeight: 600 }}>{isUp ? '▲' : '▼'} {Math.abs(s.pnl_pct).toFixed(1)}%</div>}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        {s.quantity != null && <span style={{ fontSize: 12, color: 'var(--text-2)' }}><b style={{ color: 'var(--text)' }}>{s.quantity}</b> units</span>}
        {s.avg_buy_price != null && <span style={{ fontSize: 12, color: 'var(--text-2)' }}>Avg <b style={{ color: 'var(--text)' }}>{cfg.unitFmt(s.avg_buy_price)}</b></span>}
        {s.current_price && <span style={{ fontSize: 12, color: 'var(--text-2)' }}>LTP <b style={{ color: 'var(--text)' }}>{cfg.unitFmt(s.current_price)}</b></span>}
      </div>
      {(cfg.onEdit || cfg.onDelete) && <RowActions s={s} cfg={cfg} visible />}
    </div>
  )
}

// Edit / delete for editable rows (RSU vest lots). Hover-revealed on desktop.
function RowActions({ s, cfg, visible }) {
  const btn = (danger) => ({
    fontSize: 12, fontWeight: 600, padding: '5px 10px', borderRadius: 8, cursor: 'pointer',
    border: danger ? 'none' : '1px solid var(--border)',
    background: danger ? 'var(--danger)' : 'var(--surface)', color: danger ? 'var(--on-accent)' : 'var(--text-2)',
  })
  return (
    <div style={{ display: 'inline-flex', gap: 6, opacity: visible ? 1 : 0, transition: 'opacity 0.15s' }}>
      {cfg.onEdit && <button type="button" style={btn(false)} onClick={() => cfg.onEdit(s)}>Edit</button>}
      {cfg.onDelete && <button type="button" style={btn(true)} onClick={() => cfg.onDelete(s)}>Del</button>}
    </div>
  )
}
