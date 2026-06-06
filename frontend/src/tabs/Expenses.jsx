import { useState, useEffect, useMemo } from 'react'
import { motion } from 'motion/react'
import { useExpenses } from '../hooks/useExpenses.js'
import { FilterBar } from '../components/expenses/FilterBar.jsx'
import { ExpenseTable } from '../components/expenses/ExpenseTable.jsx'
import { AddExpenseModal } from '../components/expenses/AddExpenseModal.jsx'
import { get } from '../api/client.js'
import { fmtINR, fmtINRCompact, monthKeyNow, fmtMonthKey } from '../utils/formatters.js'
import { Btn } from '../components/ui.jsx'
import { Icon } from '../components/icons.jsx'
import { PageHero, HeroStatStrip, SectionHeader } from '../components/PageHero.jsx'
import { getCategoryColor } from '../utils/categoryColors.js'

export default function Expenses() {
  const [filters, setFilters]   = useState({ month: monthKeyNow() })
  const [modalOpen, setModal]   = useState(false)
  const [editing, setEditing]   = useState(null)
  const [months, setMonths]     = useState([])
  const [summary, setSummary]   = useState(null)
  const [page, setPage]         = useState(1)

  const { rows, total, loading, addExpense, updateExpense, deleteExpense } = useExpenses({ ...filters, page, limit: 50 })

  useEffect(() => {
    get('/analytics/available-months').then(setMonths).catch(() => {})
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
