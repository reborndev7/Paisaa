import { useState } from 'react'
import { fmtINR2, fmtPct } from '../../utils/formatters.js'
import { SparkLine } from './SparkLine.jsx'
import { useBreakpoint } from '../ui.jsx'

function safeNum(v, digits = 0) {
  if (v == null || isNaN(v)) return '—'
  return Number(v).toFixed(digits)
}

export function MFHoldingsTable({ holdings = [] }) {
  const { isMobile } = useBreakpoint()
  if (!holdings.length) return (
    <div style={{ borderRadius: 20, border: '1px solid var(--border)', background: 'var(--surface)', padding: '56px 20px', textAlign: 'center', color: 'var(--text-3)', fontSize: 14 }}>
      No MF holdings — Add fund manually or Import from Groww
    </div>
  )

  if (isMobile) {
    return (
      <div className="stagger-list" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {holdings.map(h => <MFCard key={h.id} h={h} />)}
      </div>
    )
  }

  return (
    <div style={{ borderRadius: 20, border: '1px solid var(--border)', background: 'var(--surface)', overflow: 'hidden', minWidth: 0 }}>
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

function MFCard({ h }) {
  const pnl = (h.current_value ?? 0) - (h.invested_amt ?? 0)
  const pnlPct = h.invested_amt ? ((pnl / h.invested_amt) * 100) : null
  const isUp = pnl >= 0
  return (
    <div style={{
      background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16,
      boxShadow: 'var(--shadow-xs)', padding: '14px 16px',
      display: 'flex', flexDirection: 'column', gap: 10,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text)', letterSpacing: '-0.005em', lineHeight: 1.35 }}>{h.fund_name || '—'}</div>
          <div style={{ display: 'flex', gap: 8, marginTop: 3, flexWrap: 'wrap' }}>
            {h.amc && <span style={{ fontSize: 11, color: 'var(--text-3)' }}>{h.amc}</span>}
            {h.folio_no && <span className="mono" style={{ fontSize: 11, color: 'var(--text-3)' }}>Folio {h.folio_no}</span>}
          </div>
        </div>
        <SparkLine url={`/investments/sparkline/mf/${h.id}`} detailUrl={`https://groww.in/mutual-funds/search?q=${encodeURIComponent(h.fund_name)}`} isUp={isUp} label={h.fund_name} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, paddingTop: 10, borderTop: '1px solid var(--border-soft)' }}>
        <div>
          <div style={{ fontSize: 10, color: 'var(--text-3)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Invested</div>
          <div className="mono" style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-2)', marginTop: 2 }}>{h.invested_amt != null ? fmtINR2(h.invested_amt) : '—'}</div>
        </div>
        <div>
          <div style={{ fontSize: 10, color: 'var(--text-3)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Current</div>
          <div className="font-display" style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)', marginTop: 2 }}>{h.current_value != null ? fmtINR2(h.current_value) : '—'}</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 10, color: 'var(--text-3)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em' }}>P&amp;L</div>
          <div className="font-display" style={{ fontSize: 14, fontWeight: 800, color: isUp ? 'var(--success)' : 'var(--danger)', marginTop: 2 }}>
            {isUp ? '+' : ''}{fmtINR2(pnl)}
          </div>
          {pnlPct != null && <div style={{ fontSize: 11, color: isUp ? 'var(--success)' : 'var(--danger)', fontWeight: 600 }}>{isUp ? '▲' : '▼'} {Math.abs(pnlPct).toFixed(1)}%</div>}
        </div>
      </div>
      {h.xirr != null && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 11, color: 'var(--text-3)', fontWeight: 600 }}>XIRR</span>
          <span className="font-display" style={{ fontSize: 14, fontWeight: 800, color: h.xirr * 100 >= 12 ? 'var(--success)' : h.xirr * 100 >= 8 ? 'var(--warning)' : 'var(--danger)' }}>{fmtPct(h.xirr * 100)}</span>
        </div>
      )}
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
      style={{ borderBottom: '1px solid var(--border-soft)', background: hov ? 'var(--surface-2)' : 'transparent', transition: 'background 0.18s var(--ease-liquid)' }}>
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
