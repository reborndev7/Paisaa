import { useState } from 'react'
import { fmtINR2, fmtPct } from '../../utils/formatters.js'
import { SparkLine } from './SparkLine.jsx'

function safeNum(v, digits = 0) {
  if (v == null || isNaN(v)) return '—'
  return Number(v).toFixed(digits)
}

export function MFHoldingsTable({ holdings = [] }) {
  if (!holdings.length) return (
    <div style={{ borderRadius: 20, border: '1px solid var(--border)', background: '#fff', padding: '56px 20px', textAlign: 'center', color: 'var(--text-3)', fontSize: 14 }}>
      No MF holdings — Add fund manually or Import from Groww
    </div>
  )

  return (
    <div style={{ borderRadius: 20, border: '1px solid var(--border)', background: '#fff', overflow: 'hidden', minWidth: 0 }}>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 920 }}>
          <thead>
            <tr style={{ background: 'var(--surface-2)', borderBottom: '1px solid var(--border)' }}>
              {['Fund', 'AMC', 'Units', 'NAV', 'Invested', 'Current Value', 'P&L', 'XIRR', '7D'].map((h, i) => (
                <th key={h || `c-${i}`} style={{
                  padding: '13px 16px',
                  textAlign: ['Units','NAV','Invested','Current Value','P&L','XIRR'].includes(h) ? 'right' : 'left',
                  width: h === '7D' ? 96 : undefined,
                  fontSize: 11, fontWeight: 700, color: 'var(--text-2)', textTransform: 'uppercase',
                  letterSpacing: '0.06em', whiteSpace: 'nowrap',
                }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {holdings.map(h => (
              <MFRow key={h.id} h={h} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function MFRow({ h }) {
  const [hov, setHov] = useState(false)
  const pnl = (h.current_value ?? 0) - (h.invested_amt ?? 0)
  const pnlPct = h.invested_amt ? ((pnl / h.invested_amt) * 100) : null
  const isUp = pnl >= 0
  return (
    <tr onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{ borderBottom: '1px solid var(--border-soft)', background: hov ? 'var(--surface-2)' : '#fff', transition: 'background 0.18s var(--ease-liquid)' }}>
      <td style={{ padding: '13px 16px', maxWidth: 280 }}>
        <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', letterSpacing: '-0.005em' }}>{h.fund_name || '—'}</div>
        {h.folio_no && (
          <div className="mono" style={{ marginTop: 2, fontSize: 10.5, color: 'var(--text-3)', letterSpacing: '0.04em' }}>
            Folio {h.folio_no}
          </div>
        )}
      </td>
      <td style={{ padding: '13px 16px', fontSize: 12, color: 'var(--text-2)' }}>{h.amc ?? '—'}</td>
      <td className="mono" style={{ padding: '13px 16px', textAlign: 'right', fontSize: 13, color: 'var(--text)' }}>{safeNum(h.units, 3)}</td>
      <td className="mono" style={{ padding: '13px 16px', textAlign: 'right', fontSize: 13, color: 'var(--text-2)' }}>{h.nav != null ? fmtINR2(h.nav) : '—'}</td>
      <td className="mono" style={{ padding: '13px 16px', textAlign: 'right', fontSize: 13, color: 'var(--text-2)' }}>{h.invested_amt != null ? fmtINR2(h.invested_amt) : '—'}</td>
      <td style={{ padding: '13px 16px', textAlign: 'right' }} className="font-display">
        <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.015em' }}>{h.current_value != null ? fmtINR2(h.current_value) : '—'}</span>
      </td>
      <td style={{ padding: '13px 16px', textAlign: 'right' }}>
        <div className="font-display" style={{ fontSize: 14, fontWeight: 800, color: isUp ? 'var(--success)' : 'var(--danger)', letterSpacing: '-0.015em' }}>
          {isUp ? '+' : ''}{fmtINR2(pnl)}
        </div>
        {pnlPct != null && (
          <div style={{ fontSize: 11, color: isUp ? 'var(--success)' : 'var(--danger)', fontWeight: 600 }}>
            {isUp ? '▲' : '▼'} {Math.abs(pnlPct).toFixed(1)}%
          </div>
        )}
      </td>
      <td style={{ padding: '13px 16px', textAlign: 'right' }}>
        {h.xirr != null ? (
          <span className="font-display" style={{ fontSize: 14, fontWeight: 800, letterSpacing: '-0.015em',
            color: h.xirr * 100 >= 12 ? 'var(--success)' : h.xirr * 100 >= 8 ? 'var(--warning)' : 'var(--danger)' }}>
            {fmtPct(h.xirr * 100)}
          </span>
        ) : '—'}
      </td>
      <td style={{ padding: '8px 8px', textAlign: 'center' }}>
        <SparkLine
          url={`/investments/sparkline/mf/${h.id}`}
          detailUrl={`https://groww.in/mutual-funds/search?q=${encodeURIComponent(h.fund_name)}`}
          isUp={(h.current_value ?? 0) >= (h.invested_amt ?? 0)}
          label={h.fund_name}
        />
      </td>
    </tr>
  )
}
