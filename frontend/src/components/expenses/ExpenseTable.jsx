import { useState, useRef, useEffect } from 'react'
import { CategoryIcon } from '../Icon3D.jsx'
import { fmtDate, fmtINR } from '../../utils/formatters.js'
import { Badge, ModePill, useBreakpoint, IconBtn, WideActionBtn } from '../ui.jsx'
import { ExpenseTableSkeleton } from '../Skeletons.jsx'
import { Icon } from '../icons.jsx'
import { DateGroupHeader, catEmoji } from '../paisaa.jsx'
import { getCategoryColor } from '../../utils/categoryColors.js'

// "Today, 14 October" / "Yesterday, 13 October" / "12 October 2025"
function dateGroupLabel(iso) {
  if (!iso) return ''
  const d = new Date(iso + 'T00:00:00')
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const diff = Math.round((today - d) / 86400000)
  const long = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })
  if (diff === 0) return `Today, ${long}`
  if (diff === 1) return `Yesterday, ${long}`
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
}

// Group consecutive rows by date, preserving order.
function groupByDate(rows) {
  const out = []
  let cur = null
  for (const r of rows) {
    if (!cur || cur.date !== r.date) { cur = { date: r.date, label: dateGroupLabel(r.date), rows: [] }; out.push(cur) }
    cur.rows.push(r)
  }
  return out
}

// Figma-style colored mode pill
function FigmaModePill({ mode }) {
  if (!mode) return null
  const lower = mode.toLowerCase()
  let cls = 'pill-default'
  if (lower.includes('upi')) cls = 'pill-upi'
  else if (lower.includes('credit') || lower.includes('cc') || lower.includes('jupiter') || lower.includes('scapia') || lower.includes('rupay')) cls = 'pill-credit'
  else if (lower.includes('atm')) cls = 'pill-atm'
  else if (lower.includes('cash') || lower.includes('deposit') || lower.includes('neft') || lower.includes('imps')) cls = 'pill-bank'
  return <span className={`mode-pill ${cls}`}>{mode}</span>
}

const BASE_COLS = ['Date', 'Description', 'Category', 'Mode', 'Amount', '__PRI__', '__SEC__', 'Credit Dues', '']

// Format INR with exactly 2 decimal places — matches the xlsx sheet's precision.
function fmtINR2(n) {
  if (n == null || isNaN(n)) return '—'
  return '₹' + new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  }).format(n)
}

export function ExpenseTable({ rows = [], onEdit, onDelete, loading, hasSbi: hasSbiProp, primaryBank = 'HDFC', secondaryBank = 'SBI', creditGroups = [] }) {
  const { isMobile } = useBreakpoint()
  // Columns follow the space the table actually has: below ~1040px the Category column goes (each row's
  // 3D icon already shows the category), so the description keeps room and nothing scrolls sideways.
  const boxRef = useRef(null)
  const [narrow, setNarrow] = useState(false)
  useEffect(() => {
    const el = boxRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([e]) => setNarrow(e.contentRect.width < 1040))
    ro.observe(el)
    return () => ro.disconnect()
  }, [isMobile, loading])

  if (loading) return <ExpenseTableSkeleton rows={6} isMobile={isMobile} />

  // Detect whether the rows carry the enriched fields (when a month filter is active)
  const hasBalance = rows.some(r => r.account_bal != null || r.credit_dues_total != null)
  const hasSbi     = rows.some(r => r.sbi_bal != null)

  // Mobile: a wide multi-column ledger is unreadable on a phone. Render each
  // transaction as a self-contained card with the same data, thumb-tappable.
  if (isMobile) {
    if (rows.length === 0) {
      return (
        <div style={{
          borderRadius: 18, border: '1px solid var(--border)', background: 'var(--surface)',
          padding: '48px 20px', textAlign: 'center', color: 'var(--text-3)', fontSize: 14,
        }}>Nothing matches these filters. Try loosening up a little.</div>
      )
    }
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {groupByDate(rows).map(group => (
          <div key={group.date} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <DateGroupHeader label={group.label} />
            <div className="stagger-list" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {group.rows.map(row => (
                <ExpCard key={`${row.row_type ?? 'expense'}-${row.id}`} row={row} showBalance={hasBalance}
                  onEdit={() => onEdit(row)} onDelete={() => onDelete(row.id, row)} />
              ))}
            </div>
          </div>
        ))}
      </div>
    )
  }

  const COLS = BASE_COLS.map(c => c === '__PRI__' ? primaryBank : c === '__SEC__' ? secondaryBank : c)
  const allCols = hasBalance
    ? (hasSbi ? COLS : COLS.filter(c => c !== secondaryBank))
    : COLS.filter(c => c !== primaryBank && c !== secondaryBank && c !== 'Credit Dues')
  const cols = narrow ? allCols.filter(c => c !== 'Category') : allCols

  return (
    <div ref={boxRef} style={{ minWidth: 0, overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'auto' }}>
          <thead>
            <tr style={{ background: 'var(--surface-2)', borderBottom: '1px solid var(--border)' }}>
              {cols.map((h, i) => (
                <th key={h || `c-${i}`} className="mono" style={{
                  padding: '11px 12px',
                  textAlign: ['Amount', primaryBank, secondaryBank, 'Credit Dues'].includes(h) ? 'right' : 'left',
                  fontSize: 10, fontWeight: 700,
                  color: '#6c6e6d', textTransform: 'uppercase', letterSpacing: '0.14em',
                  whiteSpace: 'nowrap',
                }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={cols.length} style={{ padding: '56px', textAlign: 'center', color: 'var(--text-3)', fontSize: 14 }}>Nothing matches these filters. Try loosening up a little.</td></tr>
            ) : (
              rows.map(row => (
                <ExpRow key={`${row.row_type ?? 'expense'}-${row.id}`} row={row} showCategory={!narrow} showBalance={hasBalance} showSbi={hasSbi} creditGroups={creditGroups}
                  onEdit={() => onEdit(row)} onDelete={() => onDelete(row.id, row)} />
              ))
            )}
          </tbody>
        </table>
    </div>
  )
}

function ExpRow({ row, showCategory = true, showBalance, showSbi, onEdit, onDelete, creditGroups = [] }) {
  const [hov, setHov] = useState(false)
  const isSelfTransfer = row.row_type === 'self_transfer'
  const isIncome = row.row_type === 'income'
  const accountColor = row.account_bal == null ? 'var(--text-3)'
    : isSelfTransfer ? 'var(--dot-blue)'
    : row.account_bal < 0 ? 'var(--danger)' : 'var(--text)'
  const creditDues   = row.credit_dues_total ?? 0
  const creditColor  = creditDues === 0 ? 'var(--text-3)' : creditDues > 50000 ? 'var(--danger)' : creditDues > 20000 ? 'var(--warning)' : 'var(--accent)'

  return (
    <tr onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{
        borderBottom: '1px solid var(--border-soft)',
        background: hov ? 'var(--surface-2)' : 'transparent',
        transition: 'background 0.18s var(--ease-liquid)',
      }}>
      <td className="mono" style={{ padding: '12px 12px', fontSize: 12, color: 'var(--text-2)', whiteSpace: 'nowrap', letterSpacing: '0.02em' }}>{fmtDate(row.date)}</td>
      {/* Description is the elastic column: it takes whatever width is left and truncates, so the table
          fits its container instead of scrolling sideways. Full text is in the title tooltip. */}
      <td style={{ padding: '12px 12px', width: '100%', maxWidth: 0 }} title={row.description}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <CategoryIcon category={row.category} emoji={row.emoji} size={26} />
          <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', letterSpacing: '-0.005em' }}>{row.description}</span>
        </div>
      </td>
      {showCategory && <td style={{ padding: '12px 12px' }}><Badge category={row.category} /></td>}
      <td style={{ padding: '12px 12px' }}>
        {isSelfTransfer
          ? <span className="mode-pill pill-upi" style={{ whiteSpace: 'nowrap' }}>HDFC → SBI</span>
          : <FigmaModePill mode={row.payment_mode} />}
      </td>
      <td className="mono" style={{ padding: '12px 12px', textAlign: 'right', fontSize: 13, fontWeight: 700, color: isSelfTransfer ? 'var(--dot-blue)' : isIncome ? 'var(--success)' : 'var(--text)', whiteSpace: 'nowrap', letterSpacing: '-0.005em', fontVariantNumeric: 'tabular-nums' }}>
        {isIncome ? '+' : ''}{fmtINR2(row.amount)}
      </td>

      {showBalance && (
        <>
          <td className="mono" style={{ padding: '12px 12px', textAlign: 'right', fontSize: 12.5, fontWeight: 600, color: accountColor, whiteSpace: 'nowrap', letterSpacing: '-0.003em', fontVariantNumeric: 'tabular-nums' }}>
            {row.account_bal == null ? '—' : fmtINR2(row.account_bal)}
          </td>
          {showSbi && (
            <td className="mono" style={{ padding: '12px 12px', textAlign: 'right', fontSize: 12.5, fontWeight: 600, color: row.sbi_bal == null ? 'var(--text-3)' : 'var(--dot-blue)', whiteSpace: 'nowrap', letterSpacing: '-0.003em', fontVariantNumeric: 'tabular-nums' }}>
              {row.sbi_bal == null ? '—' : fmtINR2(row.sbi_bal)}
            </td>
          )}
          <td style={{ padding: '12px 12px', textAlign: 'right', whiteSpace: 'nowrap' }}
              title={creditGroups.map(g => `${g.label}: ${fmtINR2(row[`credit_dues_${g.key}`] || 0)}`).join('  ·  ')}>
            <span className="mono" style={{
              fontSize: 13.5, fontWeight: 600, color: creditColor,
              letterSpacing: '-0.003em', fontVariantNumeric: 'tabular-nums',
            }}>
              {creditDues === 0 ? '—' : fmtINR2(creditDues)}
            </span>
          </td>
        </>
      )}

      <td style={{ padding: '10px 10px', textAlign: 'right', minWidth: 72 }}>
        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', opacity: hov ? 1 : 0, transition: 'opacity 0.18s' }}>
          <IconBtn tone="ghost" label="Edit" onClick={onEdit}><Icon.edit size={15} strokeWidth={2} /></IconBtn>
          <IconBtn tone="danger" label="Delete" onClick={onDelete}><Icon.trash size={15} strokeWidth={2} /></IconBtn>
        </div>
      </td>
    </tr>
  )
}

// Mobile card equivalent of one ledger row.
function ExpCard({ row, showBalance, onEdit, onDelete }) {
  const isSelfTransfer = row.row_type === 'self_transfer'
  const isIncome = row.row_type === 'income'
  const creditDues = row.credit_dues_total ?? 0
  const showBalStrip = showBalance && (row.account_bal != null || row.sbi_bal != null || creditDues > 0)

  return (
    <div style={{
      background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16,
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
          color: isSelfTransfer ? '#1a7bbf' : isIncome ? 'var(--success)' : 'var(--text)',
          fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.01em',
        }}>{isIncome ? '+' : ''}{fmtINR2(row.amount)}</span>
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

      {/* Actions — always visible (no hover on touch), full-width + labelled */}
      <div style={{ display: 'flex', gap: 8, marginTop: 2 }}>
        <WideActionBtn tone="ghost" icon={<Icon.edit size={16} strokeWidth={2} />} onClick={onEdit}>Edit</WideActionBtn>
        <WideActionBtn tone="danger" icon={<Icon.trash size={16} strokeWidth={2} />} onClick={onDelete}>Delete</WideActionBtn>
      </div>
    </div>
  )
}

