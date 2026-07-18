import { useState, useEffect, useMemo } from 'react'
import { motion } from 'motion/react'
import { useExpenses } from '../hooks/useExpenses.js'
import { FilterBar } from '../components/expenses/FilterBar.jsx'
import { ExpenseTable } from '../components/expenses/ExpenseTable.jsx'
import { AddExpenseModal } from '../components/expenses/AddExpenseModal.jsx'
import { SelfTransferModal, useSelfTransfers } from '../components/expenses/SelfTransferModal.jsx'
import { get } from '../api/client.js'
import { fmtINR, fmtINRCompact, monthKeyNow, fmtMonthKey, fmtDate } from '../utils/formatters.js'
import { Btn } from '../components/ui.jsx'
import { Icon } from '../components/icons.jsx'
import { PageHero, HeroStatStrip, SectionHeader } from '../components/PageHero.jsx'
import { getCategoryColor } from '../utils/categoryColors.js'

export default function Expenses() {
  const [filters, setFilters]         = useState({ month: monthKeyNow() })
  const [modalOpen, setModal]          = useState(false)
  const [editing, setEditing]          = useState(null)
  const [months, setMonths]            = useState([])
  const [summary, setSummary]          = useState(null)
  const [page, setPage]                = useState(1)
  const [stModalOpen, setStModal]      = useState(false)
  const [editingTransfer, setEditingTransfer] = useState(null)
  const { rows: stRows, sbiBal, refresh: refreshSt, deleteTransfer } = useSelfTransfers()

  const { rows, total, loading, addExpense, updateExpense, deleteExpense } = useExpenses({ ...filters, page, limit: 50 })

  useEffect(() => {
    get('/analytics/available-months').then(data => {
      const now = monthKeyNow()
      const merged = data.includes(now) ? data : [now, ...data]
      setMonths(merged)
    }).catch(() => {
      setMonths([monthKeyNow()])
    })
  }, [])

  useEffect(() => {
    if (filters.month) {
      get(`/analytics/summary/${filters.month}`).then(setSummary).catch(() => {})
    } else {
      setSummary(null)
    }
  }, [filters.month])

  const openAdd  = () => { setEditing(null); setModal(true) }
  const openEdit = (row) => { setEditing(row); setModal(true) }

  const openAddTransfer  = () => { setEditingTransfer(null); setStModal(true) }
  const openEditTransfer = (row) => { setEditingTransfer(row); setStModal(true) }

  const handleSave = async (body) => {
    if (editing) await updateExpense(editing.id, body)
    else await addExpense(body)
  }

  const totalPages = Math.ceil(total / 50)
  const monthLabel = filters.month ? fmtMonthKey(filters.month) : 'All time'

  const rowsTotal = rows.reduce((s, r) => s + r.amount, 0)
  const largest = rows.reduce((max, r) => r.amount > (max?.amount ?? 0) ? r : max, null)

  const breakdown = summary?.category_breakdown ?? []
  const monthTotal = summary?.total_expense ?? rowsTotal

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 40, minWidth: 0 }}>

      {/* ──────── Hero ──────── */}
      <PageHero
        eyebrow={`${monthLabel} · ${total} transactions`}
        title={<>Where the<br />money went.</>}
        subtitle="Every expense, searchable. Slice by month, category, or payment mode — and stay one row away from understanding any number."
        pod={
          <HeroStatStrip items={[
            { label: 'Spent',    value: fmtINRCompact(monthTotal),                accent: 'var(--danger)' },
            { label: 'Largest',  value: largest ? fmtINRCompact(largest.amount) : '—', accent: 'var(--text)' },
            { label: 'Visible',  value: fmtINRCompact(rowsTotal),                 accent: 'var(--accent)' },
            { label: 'SBI Bal',  value: sbiBal ? fmtINRCompact(sbiBal.current_balance) : '—', accent: '#1a7bbf' },
          ]} />
        }
      />

      {/* ──────── Category accordion ──────── */}
      {breakdown.length > 0 && (
        <section>
          <SectionHeader
            eyebrow="What it broke down into"
            title="Categories — this month"
          />
          <CategoryAccordion breakdown={breakdown} total={monthTotal}
            activeCat={filters.category}
            onSelect={(cat) => setFilters(f => ({ ...f, category: f.category === cat ? undefined : cat }))} />
        </section>
      )}

      {/* ──────── Ledger ──────── */}
      <section>
        <SectionHeader
          eyebrow="Filter, find, fix"
          title="Ledger"
          action={
            <span className="mono" style={{ fontSize: 12, color: 'var(--text-2)', letterSpacing: '0.06em' }}>
              <strong style={{ color: 'var(--text)', fontWeight: 700 }}>{fmtINR(rowsTotal)}</strong> visible
            </span>
          }
        />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <FilterBar months={months} filters={filters} onChange={f => { setFilters(f); setPage(1) }} onAdd={openAdd} />
          <ExpenseTable rows={rows} loading={loading} onEdit={openEdit} onDelete={deleteExpense} />

          {totalPages > 1 && (
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 4, alignItems: 'center' }}>
              <Btn variant="ghost2" size="sm" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}>
                <Icon.arrowLeft size={14} strokeWidth={2.2} /> Prev
              </Btn>
              <span className="mono" style={{ fontSize: 12, color: 'var(--text-2)', padding: '0 14px', letterSpacing: '0.06em' }}>
                {page} / {totalPages}
              </span>
              <Btn variant="ghost2" size="sm" onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page >= totalPages}>
                Next <Icon.arrowRight size={14} strokeWidth={2.2} />
              </Btn>
            </div>
          )}
        </div>
      </section>

      <AddExpenseModal open={modalOpen} onClose={() => setModal(false)} onSave={handleSave} initial={editing} />
      <SelfTransferModal
        open={stModalOpen}
        onClose={() => setStModal(false)}
        onSaved={refreshSt}
        initial={editingTransfer}
      />

      {/* ──────── Self Transfers Log ──────── */}
      <section>
        <SectionHeader
          eyebrow="HDFC → SBI"
          title="Self Transfers"
          action={
            <Btn onClick={openAddTransfer} style={{ background: 'linear-gradient(135deg,#1a7bbf 0%,#2496d8 100%)', color: 'var(--on-accent)', border: 'none' }}>
              <Icon.plus size={14} strokeWidth={2.4} /> Transfer
            </Btn>
          }
        />
        {sbiBal && (
          <div style={{ display: 'flex', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
            <div style={{
              background: 'linear-gradient(135deg,#e8f4fd 0%,#dff0fb 100%)',
              border: '1px solid #b3d9f5', borderRadius: 14, padding: '14px 20px',
              minWidth: 160,
            }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#3a7ca5', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 4 }}>SBI Balance</div>
              <div style={{ fontSize: 24, fontWeight: 800, color: '#1a5c8a', letterSpacing: '-0.02em' }}>{fmtINR(sbiBal.current_balance)}</div>
              <div style={{ fontSize: 11, color: '#6b9ab8', marginTop: 2 }}>
                Initial: {fmtINR(sbiBal.initial_balance)}
                {sbiBal.transfers_in > 0 && ` · Transfers: +${fmtINR(sbiBal.transfers_in)}`}
                {sbiBal.income_in > 0 && ` · Income: +${fmtINR(sbiBal.income_in)}`}
                {sbiBal.expenses_out > 0 && ` · Spent: −${fmtINR(sbiBal.expenses_out)}`}
              </div>
            </div>
          </div>
        )}
        <SelfTransferTable rows={stRows} onEdit={openEditTransfer} onDelete={deleteTransfer} />
      </section>
    </div>
  )
}

/**
 * Horizontal accordion — vertical slices that expand horizontally on hover/select
 * to reveal the category total + share. Clicking sets the filter.
 * Spec inspired by the gpt-taste "Horizontal Accordions" component.
 */
function CategoryAccordion({ breakdown, total, activeCat, onSelect }) {
  const [hov, setHov] = useState(null)
  const top = breakdown.slice(0, 7)
  return (
    <div style={{
      display: 'flex',
      gap: 6,
      minHeight: 180,
      width: '100%',
    }}>
      {top.map((c, i) => {
        const amt = c.total ?? c.amount ?? 0
        const pct = total > 0 ? (amt / total) * 100 : 0
        const color = getCategoryColor(c.category)
        const isActive = activeCat === c.category
        const isHov = hov === c.category
        const expanded = isActive || isHov
        return (
          <motion.button
            key={c.category}
            type="button"
            onMouseEnter={() => setHov(c.category)}
            onMouseLeave={() => setHov(null)}
            onClick={() => onSelect(c.category)}
            initial={false}
            animate={{ flex: expanded ? 3.4 : 1 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            style={{
              position: 'relative',
              flex: 1, minWidth: 60,
              borderRadius: 18,
              border: 'none',
              cursor: 'pointer',
              padding: 0,
              overflow: 'hidden',
              background: `linear-gradient(180deg, ${color}24 0%, ${color}10 100%)`,
              outline: isActive ? `2px solid ${color}` : 'none',
              outlineOffset: -2,
              textAlign: 'left',
              transition: 'background 0.4s var(--ease-liquid)',
            }}
          >
            {/* Liquid wash */}
            <div aria-hidden style={{
              position: 'absolute', inset: 0,
              background: `radial-gradient(140% 80% at 50% 100%, ${color}30 0%, transparent 60%)`,
              opacity: expanded ? 1 : 0.4,
              transition: 'opacity 0.45s',
            }} />

            <div style={{
              position: 'relative', height: '100%',
              display: 'flex', flexDirection: 'column',
              padding: '18px 18px',
              justifyContent: 'space-between',
            }}>
              {/* Top: index + name */}
              <div>
                <div className="mono" style={{
                  fontSize: 10, fontWeight: 700, letterSpacing: '0.18em',
                  color: color, opacity: 0.85,
                }}>
                  {String(i + 1).padStart(2, '0')}
                </div>
                <div className="font-display" style={{
                  marginTop: 8,
                  fontSize: expanded ? 22 : 14,
                  fontWeight: 800,
                  letterSpacing: '-0.025em',
                  color: 'var(--text)',
                  lineHeight: 1.05,
                  writingMode: expanded ? 'horizontal-tb' : 'vertical-rl',
                  transform: expanded ? 'none' : 'rotate(180deg)',
                  whiteSpace: 'nowrap',
                  transition: 'font-size 0.4s var(--ease-liquid)',
                  maxHeight: '100%',
                  overflow: 'hidden',
                }}>
                  {c.category}
                </div>
              </div>

              {/* Bottom: number + bar */}
              {expanded && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, delay: 0.15 }}
                  style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
                >
                  <div className="font-display" style={{
                    fontSize: 26, fontWeight: 800, letterSpacing: '-0.03em',
                    color: 'var(--text)', lineHeight: 1,
                  }}>
                    {fmtINRCompact(amt)}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{
                      flex: 1, height: 4, borderRadius: 999, background: 'rgba(255,255,255,0.6)', overflow: 'hidden',
                    }}>
                      <div style={{ width: `${Math.min(pct, 100)}%`, height: '100%', background: color, borderRadius: 999 }} />
                    </div>
                    <span className="mono" style={{ fontSize: 11, color: 'var(--text-2)', fontWeight: 700, letterSpacing: '0.04em' }}>
                      {pct.toFixed(1)}%
                    </span>
                  </div>
                </motion.div>
              )}
            </div>
          </motion.button>
        )
      })}
    </div>
  )
}

function SelfTransferTable({ rows = [], onEdit, onDelete }) {
  const [hovId, setHovId] = useState(null)
  if (rows.length === 0) {
    return (
      <div style={{
        borderRadius: 20, border: '1px solid var(--border)',
        background: 'var(--surface)', padding: '40px 24px',
        textAlign: 'center', color: 'var(--text-3)', fontSize: 14,
        boxShadow: 'var(--shadow-xs)',
      }}>
        No self transfers yet — click <strong>Transfer</strong> to log one.
      </div>
    )
  }
  return (
    <div style={{ borderRadius: 20, border: '1px solid var(--border)', overflow: 'hidden', background: 'var(--surface)', boxShadow: 'var(--shadow-xs)' }}>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 560 }}>
          <thead>
            <tr style={{ background: 'var(--surface-2)', borderBottom: '1px solid var(--border)' }}>
              {['Date', 'Description', 'Amount', 'From', 'To', ''].map((h, i) => (
                <th key={h || `h${i}`} className="mono" style={{
                  padding: '14px 18px', textAlign: h === 'Amount' ? 'right' : 'left',
                  fontSize: 10.5, fontWeight: 700, color: 'var(--text-2)',
                  textTransform: 'uppercase', letterSpacing: '0.18em', whiteSpace: 'nowrap',
                }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.id}
                onMouseEnter={() => setHovId(row.id)}
                onMouseLeave={() => setHovId(null)}
                style={{
                  borderBottom: '1px solid var(--border-soft)',
                  background: hovId === row.id ? 'var(--surface-2)' : 'var(--on-accent)',
                  transition: 'background 0.18s var(--ease-liquid)',
                }}>
                <td className="mono" style={{ padding: '13px 18px', fontSize: 12, color: 'var(--text-2)', whiteSpace: 'nowrap' }}>{fmtDate(row.date)}</td>
                <td style={{ padding: '13px 18px', fontSize: 14, color: 'var(--text)', fontWeight: 500 }}>{row.description}</td>
                <td className="mono" style={{ padding: '13px 18px', textAlign: 'right', fontSize: 14.5, fontWeight: 700, color: '#1a5c8a', whiteSpace: 'nowrap' }}>
                  {fmtINR(row.amount)}
                </td>
                <td style={{ padding: '13px 18px' }}>
                  <span style={{ background: '#fde8e8', color: '#b33', borderRadius: 8, padding: '3px 10px', fontSize: 12, fontWeight: 600 }}>HDFC</span>
                </td>
                <td style={{ padding: '13px 18px' }}>
                  <span style={{ background: '#e8f4fd', color: '#1a5c8a', borderRadius: 8, padding: '3px 10px', fontSize: 12, fontWeight: 600 }}>SBI</span>
                </td>
                <td style={{ padding: '11px 14px', textAlign: 'right', minWidth: 130 }}>
                  <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', opacity: hovId === row.id ? 1 : 0, transition: 'opacity 0.18s' }}>
                    <Btn size="sm" variant="ghost" onClick={() => onEdit(row)}>Edit</Btn>
                    <Btn size="sm" variant="danger" onClick={() => onDelete(row.id)}>Del</Btn>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
