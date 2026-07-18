import { useState } from 'react'
import { fmtINR2 } from '../../utils/formatters.js'
import { SparkLine } from './SparkLine.jsx'
import { useBreakpoint } from '../ui.jsx'

export function StocksTable({ stocks = [] }) {
  const { isMobile } = useBreakpoint()
  if (!stocks.length) return (
    <div style={{ borderRadius: 20, border: '1px solid var(--border)', background: 'var(--surface)', padding: '56px 20px', textAlign: 'center', color: 'var(--text-3)', fontSize: 14 }}>
      No stocks yet — click + Add Stock or Import from Groww
    </div>
  )

  if (isMobile) {
    return (
      <div className="stagger-list" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {stocks.map(s => <StockCard key={s.id} s={s} />)}
      </div>
    )
  }

  return (
    <div style={{ borderRadius: 20, border: '1px solid var(--border)', background: 'var(--surface)', overflow: 'hidden', minWidth: 0 }}>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 880 }}>
          <thead>
            <tr style={{ background: 'var(--surface-2)', borderBottom: '1px solid var(--border)' }}>
              {['Stock', 'Qty', 'Avg Price', 'Current ₹', 'Invested', 'Value', 'P&L', 'P&L %', '3D'].map(h => (
                <th key={h || 'actions'} className="mono" style={{
                  padding: '13px 16px',
                  textAlign: ['Qty','Avg Price','Current ₹','Invested','Value','P&L','P&L %'].includes(h) ? 'right' : 'left',
                  width: h === '3D' ? 96 : undefined,
                  fontSize: 10.5, fontWeight: 700,
                  color: 'var(--text-2)', textTransform: 'uppercase', letterSpacing: '0.18em',
                  whiteSpace: 'nowrap',
                }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {stocks.map(s => <StockRow key={s.id} s={s} />)}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function StockRow({ s }) {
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
        <div className="mono" style={{ marginTop: 2, fontSize: 10.5, color: 'var(--text-3)', letterSpacing: '0.04em', display: 'flex', gap: 8 }}>
          {s.symbol && <span style={{ color: 'var(--accent)', fontWeight: 700 }}>{s.symbol}</span>}
          {s.isin && <span>{s.isin}</span>}
        </div>
      </td>
      <td className="mono" style={{ padding: '13px 16px', textAlign: 'right', fontSize: 13, color: 'var(--text)' }}>{s.quantity ?? '—'}</td>
      <td className="mono" style={{ padding: '13px 16px', textAlign: 'right', fontSize: 13, color: 'var(--text-2)' }}>{s.avg_buy_price != null ? fmtINR2(s.avg_buy_price) : '—'}</td>
      <td style={{ padding: '13px 16px', textAlign: 'right' }} className="font-display">
        <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.015em' }}>{s.current_price ? fmtINR2(s.current_price) : '—'}</span>
      </td>
      <td className="mono" style={{ padding: '13px 16px', textAlign: 'right', fontSize: 13, color: 'var(--text-2)' }}>{s.invested_amt != null ? fmtINR2(s.invested_amt) : '—'}</td>
      <td style={{ padding: '13px 16px', textAlign: 'right' }} className="font-display">
        <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.015em' }}>{s.current_value ? fmtINR2(s.current_value) : '—'}</span>
      </td>
      <td style={{ padding: '13px 16px', textAlign: 'right' }}>
        <div className="font-display" style={{ fontSize: 14, fontWeight: 800, color: isUp ? 'var(--success)' : 'var(--danger)', letterSpacing: '-0.015em' }}>
          {s.pnl != null ? `${isUp ? '+' : ''}${fmtINR2(s.pnl)}` : '—'}
        </div>
      </td>
      <td style={{ padding: '13px 16px', textAlign: 'right' }}>
        <span className="font-display" style={{ fontSize: 13, fontWeight: 700, color: isUp ? 'var(--success)' : 'var(--danger)' }}>
          {s.pnl_pct != null ? `${isUp ? '▲' : '▼'} ${Math.abs(s.pnl_pct).toFixed(1)}%` : '—'}
        </span>
      </td>
      <td style={{ padding: '8px 8px', textAlign: 'center' }}>
        <SparkLine
          url={`/investments/sparkline/stock/${encodeURIComponent(s.symbol)}`}
          detailUrl={`https://finance.yahoo.com/chart/${encodeURIComponent(s.symbol)}.NS`}
          isUp={(s.pnl ?? 0) >= 0}
          label={s.symbol}
        />
      </td>
    </tr>
  )
}

function StockCard({ s }) {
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
            {s.isin && <span>{s.isin}</span>}
          </div>
        </div>
        <SparkLine url={`/investments/sparkline/stock/${encodeURIComponent(s.symbol)}`} detailUrl={`https://finance.yahoo.com/chart/${encodeURIComponent(s.symbol)}.NS`} isUp={isUp} label={s.symbol} />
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
        {s.avg_buy_price != null && <span style={{ fontSize: 12, color: 'var(--text-2)' }}>Avg <b style={{ color: 'var(--text)' }}>{fmtINR2(s.avg_buy_price)}</b></span>}
        {s.current_price && <span style={{ fontSize: 12, color: 'var(--text-2)' }}>LTP <b style={{ color: 'var(--text)' }}>{fmtINR2(s.current_price)}</b></span>}
      </div>
    </div>
  )
}
