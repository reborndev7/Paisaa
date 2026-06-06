import { useState } from 'react'
import { fmtINR2 } from '../../utils/formatters.js'
import { SparkLine } from './SparkLine.jsx'

export function StocksTable({ stocks = [] }) {
  if (!stocks.length) return (
    <div style={{ borderRadius: 20, border: '1px solid var(--border)', background: '#fff', padding: '56px 20px', textAlign: 'center', color: 'var(--text-3)', fontSize: 14 }}>
      No stocks yet — click + Add Stock or Import from Groww
    </div>
  )

  return (
    <div style={{ borderRadius: 20, border: '1px solid var(--border)', background: '#fff', overflow: 'hidden', minWidth: 0 }}>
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
        background: hov ? 'var(--surface-2)' : '#fff',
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
