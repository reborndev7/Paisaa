import { useState } from 'react'
import { fmtDate, fmtINR } from '../../utils/formatters.js'
import { Badge, ModePill, Btn, useBreakpoint } from '../ui.jsx'

const COLS = ['Date', 'Description', 'Category', 'Mode', 'Amount', 'Account', 'SBI', 'Credit Dues', '']

// Format INR with exactly 2 decimal places — matches the xlsx sheet's precision.
function fmtINR2(n) {
  if (n == null || isNaN(n)) return '—'
  return '₹' + new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  }).format(n)
}

export function ExpenseTable({ rows = [], onEdit, onDelete, loading, hasSbi: hasSbiProp }) {
  const { isMobile } = useBreakpoint()

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="skeleton" style={{ height: isMobile ? 92 : 56, borderRadius: 14 }} />
        ))}
      </div>
    )
  }

  // Detect whether the rows carry the enriched fields (when a month filter is active)
  const hasBalance = rows.some(r => r.account_bal != null || r.credit_dues_total != null)
  const hasSbi     = rows.some(r => r.sbi_bal != null)

  // Mobile: a wide multi-column ledger is unreadable on a phone. Render each
  // transaction as a self-contained card with the same data, thumb-tappable.
  if (isMobile) {
    if (rows.length === 0) {
      return (
        <div style={{
          borderRadius: 18, border: '1px solid var(--border)', background: '#fff',
          padding: '48px 20px', textAlign: 'center', color: 'var(--text-3)', fontSize: 14,
        }}>No expenses match these filters</div>
      )
    }
    return (
      <div className="stagger-list" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {rows.map(row => (
          <ExpCard key={row.id} row={row} showBalance={hasBalance}
            onEdit={() => onEdit(row)} onDelete={() => onDelete(row.id)} />
        ))}
      </div>
    )
  }

  const cols = hasBalance
    ? (hasSbi ? COLS : COLS.filter(c => c !== 'SBI'))
    : COLS.filter(c => c !== 'Account' && c !== 'SBI' && c !== 'Credit Dues')

  return (
    <div style={{
      borderRadius: 20, border: '1px solid var(--border)', overflow: 'hidden',
      background: '#fff', minWidth: 0, boxShadow: 'var(--shadow-xs)',
    }}>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: hasBalance ? (hasSbi ? 1060 : 920) : 700 }}>
          <thead>
            <tr style={{ background: 'var(--surface-2)', borderBottom: '1px solid var(--border)' }}>
              {cols.map((h, i) => (
                <th key={h || `c-${i}`} className="mono" style={{
                  padding: '14px 18px',
                  textAlign: ['Amount', 'Account', 'SBI', 'Credit Dues'].includes(h) ? 'right' : 'left',
                  fontSize: 10.5, fontWeight: 700,
                  color: 'var(--text-2)', textTransform: 'uppercase', letterSpacing: '0.18em',
                  whiteSpace: 'nowrap',
                }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={cols.length} style={{ padding: '56px', textAlign: 'center', color: 'var(--text-3)', fontSize: 14 }}>No expenses match these filters</td></tr>
            ) : (
              rows.map(row => (
                <ExpRow key={row.id} row={row} showBalance={hasBalance} showSbi={hasSbi}
                  onEdit={() => onEdit(row)} onDelete={() => onDelete(row.id)} />
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function ExpRow({ row, showBalance, showSbi, onEdit, onDelete }) {
  const [hov, setHov] = useState(false)
  const isSelfTransfer = row.row_type === 'self_transfer'
  const accountColor = row.account_bal == null ? 'var(--text-3)'
    : isSelfTransfer ? '#1a7bbf'
    : row.account_bal < 0 ? 'var(--danger)' : 'var(--text)'
  const creditDues   = row.credit_dues_total ?? 0
  const creditColor  = creditDues === 0 ? 'var(--text-3)' : creditDues > 50000 ? 'var(--danger)' : creditDues > 20000 ? 'var(--warning)' : 'var(--accent)'

  return (
    <tr onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{
        borderBottom: '1px solid var(--border-soft)',
        background: hov ? 'var(--surface-2)' : '#fff',
        transition: 'background 0.18s var(--ease-liquid)',
      }}>
      <td className="mono" style={{ padding: '13px 18px', fontSize: 12, color: 'var(--text-2)', whiteSpace: 'nowrap', letterSpacing: '0.02em' }}>{fmtDate(row.date)}</td>
      <td style={{ padding: '13px 18px', fontSize: 14, color: 'var(--text)', fontWeight: 500, maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', letterSpacing: '-0.005em' }}>{row.description}</td>
      <td style={{ padding: '13px 18px' }}><Badge category={row.category} /></td>
      <td style={{ padding: '13px 18px' }}>
        {isSelfTransfer
          ? <span style={{ padding: '2px 9px', borderRadius: 999, fontSize: 11, fontWeight: 600, background: '#e8f4fd', color: '#1a5c8a', whiteSpace: 'nowrap' }}>HDFC → SBI</span>
          : <ModePill mode={row.payment_mode} />}
      </td>
      <td className="mono" style={{ padding: '13px 18px', textAlign: 'right', fontSize: 14.5, fontWeight: 700, color: isSelfTransfer ? '#1a7bbf' : 'var(--text)', whiteSpace: 'nowrap', letterSpacing: '-0.005em', fontVariantNumeric: 'tabular-nums' }}>
        {fmtINR2(row.amount)}
      </td>

      {showBalance && (
        <>
          <td className="mono" style={{ padding: '13px 18px', textAlign: 'right', fontSize: 13.5, fontWeight: 600, color: accountColor, whiteSpace: 'nowrap', letterSpacing: '-0.003em', fontVariantNumeric: 'tabular-nums' }}>
            {row.account_bal == null ? '—' : fmtINR2(row.account_bal)}
          </td>
          {showSbi && (
            <td className="mono" style={{ padding: '13px 18px', textAlign: 'right', fontSize: 13.5, fontWeight: 600, color: row.sbi_bal == null ? 'var(--text-3)' : '#1a5c8a', whiteSpace: 'nowrap', letterSpacing: '-0.003em', fontVariantNumeric: 'tabular-nums' }}>
              {row.sbi_bal == null ? '—' : fmtINR2(row.sbi_bal)}
            </td>
          )}
          <td style={{ padding: '13px 18px', textAlign: 'right', whiteSpace: 'nowrap' }}
              title={`HDFC: ${fmtINR2(row.credit_dues_hdfc || 0)}  ·  Scapia: ${fmtINR2(row.credit_dues_scapia || 0)}`}>
            <span className="mono" style={{
              fontSize: 13.5, fontWeight: 600, color: creditColor,
              letterSpacing: '-0.003em', fontVariantNumeric: 'tabular-nums',
            }}>
              {creditDues === 0 ? '—' : fmtINR2(creditDues)}
            </span>
            {creditDues > 0 && (
              <div className="mono" style={{ marginTop: 2, fontSize: 9.5, fontWeight: 500, color: 'var(--text-3)', letterSpacing: '0.04em' }}>
                {(row.credit_dues_hdfc ?? 0) > 0 && <span>H {fmtCompact(row.credit_dues_hdfc)}</span>}
                {(row.credit_dues_hdfc ?? 0) > 0 && (row.credit_dues_scapia ?? 0) > 0 && <span> · </span>}
                {(row.credit_dues_scapia ?? 0) > 0 && <span>S {fmtCompact(row.credit_dues_scapia)}</span>}
              </div>
            )}
          </td>
        </>
      )}

      <td style={{ padding: '11px 14px', textAlign: 'right', minWidth: 130 }}>
        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', opacity: hov ? 1 : 0, transition: 'opacity 0.18s' }}>
          <Btn size="sm" variant="ghost" onClick={onEdit}>Edit</Btn>
          <Btn size="sm" variant="danger" onClick={onDelete}>Del</Btn>
        </div>
      </td>
    </tr>
  )
}

// Mobile card equivalent of one ledger row.
function ExpCard({ row, showBalance, onEdit, onDelete }) {
  const isSelfTransfer = row.row_type === 'self_transfer'
  const creditDues = row.credit_dues_total ?? 0
  const showBalStrip = showBalance && (row.account_bal != null || row.sbi_bal != null || creditDues > 0)

  return (
    <div style={{
      background: '#fff', border: '1px solid var(--border)', borderRadius: 16,
      boxShadow: 'var(--shadow-xs)', padding: '13px 15px',
      display: 'flex', flexDirection: 'column', gap: 9,
    }}>
      {/* Description + amount */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <span style={{
          fontSize: 15, fontWeight: 600, color: 'var(--text)', lineHeight: 1.32,
          letterSpacing: '-0.005em', overflow: 'hidden', textOverflow: 'ellipsis',
          display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
        }}>{row.description}</span>
        <span className="mono" style={{
          fontSize: 16, fontWeight: 700, whiteSpace: 'nowrap', flexShrink: 0,
          color: isSelfTransfer ? '#1a7bbf' : 'var(--text)',
          fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.01em',
        }}>{fmtINR2(row.amount)}</span>
      </div>

      {/* Meta: date · category · mode */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-2)', whiteSpace: 'nowrap', letterSpacing: '0.02em' }}>{fmtDate(row.date)}</span>
        <Badge category={row.category} />
        {isSelfTransfer
          ? <span style={{ padding: '2px 9px', borderRadius: 999, fontSize: 11, fontWeight: 600, background: '#e8f4fd', color: '#1a5c8a', whiteSpace: 'nowrap' }}>HDFC → SBI</span>
          : <ModePill mode={row.payment_mode} />}
      </div>

      {/* Running balance / dues strip (only when a month is filtered) */}
      {showBalStrip && (
        <div style={{
          display: 'flex', gap: 16, flexWrap: 'wrap', paddingTop: 9,
          borderTop: '1px solid var(--border-soft)',
        }}>
          {row.account_bal != null && (
            <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-2)', letterSpacing: '0.01em' }}>
              Bal <b style={{ color: row.account_bal < 0 ? 'var(--danger)' : 'var(--text)', fontWeight: 700 }}>{fmtINR2(row.account_bal)}</b>
            </span>
          )}
          {row.sbi_bal != null && (
            <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-2)', letterSpacing: '0.01em' }}>
              SBI <b style={{ color: '#1a5c8a', fontWeight: 700 }}>{fmtINR2(row.sbi_bal)}</b>
            </span>
          )}
          {creditDues > 0 && (
            <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-2)', letterSpacing: '0.01em' }}>
              Dues <b style={{ color: creditDues > 50000 ? 'var(--danger)' : 'var(--warning)', fontWeight: 700 }}>{fmtINR2(creditDues)}</b>
            </span>
          )}
        </div>
      )}

      {/* Actions — always visible (no hover on touch) */}
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <Btn size="sm" variant="ghost" onClick={onEdit}>Edit</Btn>
        <Btn size="sm" variant="danger" onClick={onDelete}>Del</Btn>
      </div>
    </div>
  )
}

function fmtCompact(n) {
  const v = Math.abs(n ?? 0)
  if (v >= 100000) return `₹${(n / 100000).toFixed(1)}L`
  if (v >= 1000)   return `₹${(n / 1000).toFixed(1)}K`
  return `₹${Math.round(n ?? 0)}`
}
