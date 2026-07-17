import { useState, useEffect, useMemo } from 'react'
import { motion } from 'motion/react'
import { useExpenses } from '../hooks/useExpenses.js'
import { FilterBar } from '../components/expenses/FilterBar.jsx'
import { ExpenseTable } from '../components/expenses/ExpenseTable.jsx'
import { AddExpenseModal } from '../components/expenses/AddExpenseModal.jsx'
import { get, post, put, del } from '../api/client.js'
import { fmtINR, fmtINRCompact, fmtDate, fmtMonthKey, monthKeyNow } from '../utils/formatters.js'
import {
  Card, CardTitle, Modal, Badge, DataTable,
  FormField, PInput, PSelect, Btn, SubTabs, useBreakpoint,
} from '../components/ui.jsx'
import { Icon } from '../components/icons.jsx'
import { PageHero, HeroStatStrip, SectionHeader } from '../components/PageHero.jsx'
import { getCategoryColor } from '../utils/categoryColors.js'
import { BarChart } from '../components/charts.jsx'
import { useVocabulary } from '../hooks/useVocabulary.js'
import { ACCOUNTS } from '../utils/constants.js'

// Fallback seeds used only when the user has no income rows yet (so the form
// has *something* in its dropdown for the very first add).
const INCOME_CATEGORY_FALLBACK = ['Salary', 'Refund', 'Cashback', 'Dividend', 'Gift', 'Other Income']

function getFY(date) {
  const d = new Date(date)
  const y = d.getFullYear(), m = d.getMonth() + 1
  return m >= 4 ? y : y - 1
}
function fyLabel(fy) { return `FY ${String(fy).slice(2)}–${String(fy + 1).slice(2)}` }
function fyMonths(fy) {
  const out = []
  for (let i = 0; i < 12; i++) {
    const month = ((3 + i) % 12) + 1
    const year  = i < 9 ? fy : fy + 1
    out.push(`${year}-${String(month).padStart(2, '0')}`)
  }
  return out
}

// ─── Income modal ─────────────────────────────────────────────────────────
function IncomeModal({ open, onClose, onSave, initial }) {
  const { incomeCategories } = useVocabulary()
  const sourceList = incomeCategories.length ? incomeCategories : INCOME_CATEGORY_FALLBACK
  const empty = { date: new Date().toISOString().slice(0, 10), description: '', category: sourceList[0] ?? '', amount: '', account: 'HDFC' }
  const [form, setForm] = useState(empty)
  useEffect(() => { setForm(initial ? { ...initial, amount: String(initial.amount), account: initial.account ?? 'HDFC' } : empty) }, [open, initial])
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const valid = form.date && form.description.trim() && +form.amount > 0
  return (
    <Modal open={open} onClose={onClose} title={initial ? 'Edit income' : 'Add income'}>
      <FormField label="Date"><PInput type="date" value={form.date} onChange={e => set('date', e.target.value)} /></FormField>
      <FormField label="Description"><PInput value={form.description} onChange={e => set('description', e.target.value)} placeholder="e.g. Monthly Salary" /></FormField>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <FormField label="Category"><PSelect value={form.category} onChange={e => set('category', e.target.value)} options={sourceList} /></FormField>
        <FormField label="Amount (₹)"><PInput type="number" value={form.amount} onChange={e => set('amount', e.target.value)} placeholder="0" /></FormField>
      </div>
      <FormField label="Income Destination"><PSelect value={form.account} onChange={e => set('account', e.target.value)} options={ACCOUNTS} /></FormField>
      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 6 }}>
        <Btn variant="ghost2" onClick={onClose}>Cancel</Btn>
        <Btn onClick={() => { if (valid) { onSave({ ...form, amount: +form.amount }); onClose() } }} disabled={!valid}>
          {initial ? 'Update' : 'Add income'}
        </Btn>
      </div>
    </Modal>
  )
}

// ─── Income source ticker ──────────────────────────────────────────────────
function SourceTicker({ items }) {
  if (!items.length) return null
  const total = items.reduce((s, x) => s + x.total, 0)
  return (
    <div style={{ borderRadius: 20, border: '1px solid var(--border)', background: '#fff', overflow: 'hidden', boxShadow: 'var(--shadow-xs)' }}>
      <div style={{ padding: '14px 22px', borderBottom: '1px solid var(--border-soft)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <span className="mono" style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.24em', color: 'var(--text-2)', textTransform: 'uppercase' }}>Active Sources</span>
        <span className="font-display" style={{ fontSize: 18, fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.022em' }}>{fmtINR(total)} total</span>
      </div>
      <div style={{ display: 'flex', overflowX: 'auto' }}>
        {items.map((c, i) => {
          const pct = total > 0 ? (c.total / total) * 100 : 0
          return (
            <div key={c.cat} style={{ padding: '18px 22px', borderRight: i < items.length - 1 ? '1px solid var(--border-soft)' : 'none', minWidth: 180, flexShrink: 0, position: 'relative' }}>
              <Badge category={c.cat} />
              <div className="font-display" style={{ marginTop: 10, fontSize: 22, fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.025em', lineHeight: 1.05 }}>{fmtINRCompact(c.total)}</div>
              <div className="mono" style={{ marginTop: 4, fontSize: 11, fontWeight: 600, color: 'var(--text-2)', letterSpacing: '0.06em' }}>{pct.toFixed(1)}% share</div>
              <div style={{ position: 'absolute', left: 22, right: 22, bottom: 12, height: 3, borderRadius: 999, background: 'var(--surface-3)', overflow: 'hidden' }}>
                <div style={{ width: `${pct}%`, height: '100%', borderRadius: 999, background: 'linear-gradient(90deg, var(--accent), var(--success))' }} />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ─── Annual income view ────────────────────────────────────────────────────
function AnnualView({ income, fy, setFy }) {
  const months = fyMonths(fy)
  const byMonth = months.map(mk => ({ mk, total: income.filter(i => i.date?.startsWith(mk)).reduce((s, i) => s + i.amount, 0) }))
  const fyTotal = byMonth.reduce((s, m) => s + m.total, 0)
  const maxMonth = Math.max(...byMonth.map(m => m.total), 1)
  const activeMonths = byMonth.filter(m => m.total > 0).length

  const fyIncome = income.filter(i => months.includes(i.date?.slice(0, 7)))
  // Aggregate by whatever categories actually appear in the user's data,
  // not a hardcoded vocabulary.
  const byCat = Object.entries(
    fyIncome.reduce((acc, i) => { acc[i.category] = (acc[i.category] ?? 0) + i.amount; return acc }, {}),
  ).map(([cat, total]) => ({ cat, total }))
    .filter(c => c.total > 0).sort((a, b) => b.total - a.total)

  const availableFYs = [...new Set(income.map(i => getFY(i.date)))].sort((a, b) => b - a)
  const fyOptions = availableFYs.length
    ? availableFYs.map(f => ({ value: String(f), label: fyLabel(f) }))
    : [{ value: String(fy), label: fyLabel(fy) }]

  return (
    <>
      <div style={{ marginBottom: 24, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div className="mono" style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.24em', color: 'var(--text-2)', textTransform: 'uppercase', marginBottom: 6 }}>
            {fyLabel(fy)} · Apr {fy} – Mar {fy + 1}
          </div>
          <HeroStatStrip items={[
            { label: 'FY total', value: fmtINRCompact(fyTotal), accent: 'var(--success)' },
            { label: 'Monthly avg', value: fmtINRCompact(activeMonths ? fyTotal / activeMonths : 0), accent: 'var(--accent)' },
            { label: 'Sources', value: String(byCat.length), accent: 'var(--text)' },
          ]} />
        </div>
        <div style={{ minWidth: 200 }}>
          <PSelect value={String(fy)} onChange={e => setFy(parseInt(e.target.value))} options={fyOptions} />
        </div>
      </div>

      <section>
        <SectionHeader eyebrow="Pace through the year" title={`Monthly breakdown · ${fyLabel(fy)}`} />
        <Card>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {byMonth.map(m => {
              const pct = (m.total / maxMonth) * 100
              return (
                <div key={m.mk} style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <span style={{ width: 90, fontSize: 12.5, color: 'var(--text-2)', fontWeight: 600 }}>{fmtMonthKey(m.mk)}</span>
                  <div style={{ flex: 1, position: 'relative', height: 26, background: 'var(--surface-2)', borderRadius: 8, overflow: 'hidden' }}>
                    {m.total > 0 && (
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${Math.max(pct, 2)}%` }}
                        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                        style={{ position: 'absolute', left: 0, top: 0, bottom: 0, background: 'linear-gradient(90deg, var(--success), #5BAFC4)', borderRadius: 8 }}
                      />
                    )}
                    <span className="mono" style={{
                      position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)',
                      fontSize: 12, fontWeight: 700,
                      color: m.total > 0 ? (pct > 60 ? '#fff' : 'var(--text)') : 'var(--text-3)',
                    }}>
                      {m.total > 0 ? fmtINRCompact(m.total) : '—'}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        </Card>
      </section>

      {byCat.length > 0 && (
        <section style={{ marginTop: 32 }}>
          <SectionHeader eyebrow="Where it came from" title={`${fyLabel(fy)} by source`} />
          <SourceTicker items={byCat} />
        </section>
      )}
    </>
  )
}

// ─── Category accordion for expenses ──────────────────────────────────────
function CategoryAccordion({ breakdown, total, activeCat, onSelect }) {
  const [hov, setHov] = useState(null)
  const { isMobile } = useBreakpoint()
  const top = breakdown.slice(0, 7)

  // Mobile: the horizontal expand-on-hover accordion has no hover and scrolls
  // sideways. Render a tappable vertical list with the same data instead.
  if (isMobile) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {top.map((c, i) => {
          const amt = c.total ?? c.amount ?? 0
          const pct = total > 0 ? (amt / total) * 100 : 0
          const color = getCategoryColor(c.category)
          const isActive = activeCat === c.category
          return (
            <button key={c.category} type="button" onClick={() => onSelect(c.category)}
              style={{
                width: '100%', textAlign: 'left', border: 'none', cursor: 'pointer',
                borderRadius: 14, padding: '12px 14px',
                background: isActive ? `${color}1e` : 'var(--surface-2)',
                outline: isActive ? `1.5px solid ${color}` : '1px solid var(--border-soft)',
                outlineOffset: -1,
                display: 'flex', flexDirection: 'column', gap: 8,
              }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ width: 9, height: 9, borderRadius: 3, background: color, flexShrink: 0 }} />
                <span className="font-display" style={{ flex: 1, minWidth: 0, fontSize: 14.5, fontWeight: 700, color: 'var(--text)', letterSpacing: '-0.02em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.category}</span>
                <span className="mono" style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)', flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>{fmtINR(amt)}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ flex: 1, height: 5, borderRadius: 999, background: 'var(--surface-3)', overflow: 'hidden' }}>
                  <div style={{ width: `${Math.min(pct, 100)}%`, height: '100%', background: color, borderRadius: 999 }} />
                </div>
                <span className="mono" style={{ fontSize: 10.5, color: 'var(--text-2)', fontWeight: 700, flexShrink: 0 }}>{pct.toFixed(1)}%</span>
              </div>
            </button>
          )
        })}
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', gap: 6, minHeight: 180, width: '100%' }}>
      {top.map((c, i) => {
        const amt = c.total ?? c.amount ?? 0
        const pct = total > 0 ? (amt / total) * 100 : 0
        const color = getCategoryColor(c.category)
        const isActive = activeCat === c.category
        const isHov = hov === c.category
        const expanded = isActive || isHov
        return (
          <motion.button key={c.category} type="button"
            onMouseEnter={() => setHov(c.category)} onMouseLeave={() => setHov(null)}
            onClick={() => onSelect(c.category)} initial={false}
            animate={{ flex: expanded ? 3.4 : 1 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            style={{
              position: 'relative', flex: 1, minWidth: 60, borderRadius: 18, border: 'none',
              cursor: 'pointer', padding: 0, overflow: 'hidden',
              background: `linear-gradient(180deg, ${color}24 0%, ${color}10 100%)`,
              outline: isActive ? `2px solid ${color}` : 'none', outlineOffset: -2, textAlign: 'left',
            }}>
            <div aria-hidden style={{ position: 'absolute', inset: 0, background: `radial-gradient(140% 80% at 50% 100%, ${color}30 0%, transparent 60%)`, opacity: expanded ? 1 : 0.4, transition: 'opacity 0.45s' }} />
            <div style={{ position: 'relative', height: '100%', display: 'flex', flexDirection: 'column', padding: '18px 18px', justifyContent: 'space-between' }}>
              <div>
                <div className="mono" style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.18em', color, opacity: 0.85 }}>{String(i + 1).padStart(2, '0')}</div>
                <div className="font-display" style={{ marginTop: 8, fontSize: expanded ? 22 : 14, fontWeight: 800, letterSpacing: '-0.025em', color: 'var(--text)', lineHeight: 1.05, writingMode: expanded ? 'horizontal-tb' : 'vertical-rl', transform: expanded ? 'none' : 'rotate(180deg)', whiteSpace: 'nowrap', transition: 'font-size 0.4s var(--ease-liquid)', maxHeight: '100%', overflow: 'hidden' }}>
                  {c.category}
                </div>
              </div>
              {expanded && (
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, delay: 0.15 }} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div className="font-display" style={{ fontSize: 26, fontWeight: 800, letterSpacing: '-0.03em', color: 'var(--text)', lineHeight: 1 }}>{fmtINRCompact(amt)}</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ flex: 1, height: 4, borderRadius: 999, background: 'rgba(255,255,255,0.6)', overflow: 'hidden' }}>
                      <div style={{ width: `${Math.min(pct, 100)}%`, height: '100%', background: color, borderRadius: 999 }} />
                    </div>
                    <span className="mono" style={{ fontSize: 11, color: 'var(--text-2)', fontWeight: 700, letterSpacing: '0.04em' }}>{pct.toFixed(1)}%</span>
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

// ─── Income row ────────────────────────────────────────────────────────────
function IncomeRow({ row, onEdit, onDelete }) {
  const [hov, setHov] = useState(false)
  return (
    <tr onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{ borderBottom: '1px solid var(--border-soft)', background: hov ? 'var(--surface-2)' : '#fff', transition: 'background 0.18s var(--ease-liquid)' }}>
      <td className="mono" style={{ padding: '12px 18px', fontSize: 12, color: 'var(--text-2)', whiteSpace: 'nowrap' }}>{fmtDate(row.date)}</td>
      <td style={{ padding: '12px 18px', fontSize: 14, color: 'var(--text)', fontWeight: 500 }}>{row.description}</td>
      <td style={{ padding: '12px 18px' }}><Badge category={row.category} /></td>
      <td style={{ padding: '12px 18px', fontSize: 12.5, color: 'var(--text-2)', fontWeight: 600 }}>{row.account ?? 'HDFC'}</td>
      <td className="mono" style={{ padding: '12px 18px', textAlign: 'right', fontSize: 15, fontWeight: 700, color: 'var(--success)', whiteSpace: 'nowrap' }}>+{fmtINR(row.amount)}</td>
      <td style={{ padding: '11px 14px', minWidth: 120 }}>
        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', opacity: hov ? 1 : 0, transition: 'opacity 0.18s' }}>
          <Btn size="sm" variant="ghost" onClick={onEdit}>Edit</Btn>
          <Btn size="sm" variant="danger" onClick={onDelete}>Del</Btn>
        </div>
      </td>
    </tr>
  )
}

// Mobile card equivalent of an income row (touch-friendly, actions always shown).
function IncomeCard({ row, onEdit, onDelete }) {
  return (
    <div style={{
      background: '#fff', border: '1px solid var(--border)', borderRadius: 16,
      boxShadow: 'var(--shadow-xs)', padding: '13px 15px',
      display: 'flex', flexDirection: 'column', gap: 9,
    }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <span style={{
          fontSize: 15, fontWeight: 600, color: 'var(--text)', lineHeight: 1.32, letterSpacing: '-0.005em',
          overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
        }}>{row.description}</span>
        <span className="mono" style={{ fontSize: 16, fontWeight: 700, color: 'var(--success)', whiteSpace: 'nowrap', flexShrink: 0, fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.01em' }}>+{fmtINR(row.amount)}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-2)', whiteSpace: 'nowrap', letterSpacing: '0.02em' }}>{fmtDate(row.date)}</span>
        <Badge category={row.category} />
        <span style={{ padding: '2px 9px', borderRadius: 999, fontSize: 11, fontWeight: 600, background: 'var(--accent-light)', color: 'var(--accent)', whiteSpace: 'nowrap' }}>{row.account ?? 'HDFC'}</span>
      </div>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <Btn size="sm" variant="ghost" onClick={onEdit}>Edit</Btn>
        <Btn size="sm" variant="danger" onClick={onDelete}>Del</Btn>
      </div>
    </div>
  )
}

// ─── Main ──────────────────────────────────────────────────────────────────
export default function Transactions() {
  const [tab, setTab] = useState('Expenses')

  // ── Expenses state ──
  const [expFilters, setExpFilters] = useState({ month: monthKeyNow() })
  const [expModalOpen, setExpModal] = useState(false)
  const [editing, setEditing]       = useState(null)
  const [months, setMonths]         = useState([])
  const [summary, setSummary]       = useState(null)
  const [page, setPage]             = useState(1)
  const { rows, total: expTotal, loading: expLoading, addExpense, updateExpense, deleteExpense, reload: reloadExpenses } =
    useExpenses({ ...expFilters, page, limit: 50 })

  // ── Income state ──
  const [income, setIncome]         = useState([])
  const [incLoading, setIncLoading] = useState(true)
  const [incModal, setIncModal]     = useState(false)
  const [incEditing, setIncEditing] = useState(null)
  const [monthFilter, setMonthFilter] = useState(monthKeyNow())
  const [catFilter, setCatFilter]   = useState('')
  const [fy, setFy]                 = useState(getFY(new Date()))
  const [incomeTab, setIncomeTab]   = useState('Monthly')

  const bp = useBreakpoint()

  const loadIncome = () => {
    setIncLoading(true)
    get('/income').then(setIncome).catch(() => {}).finally(() => setIncLoading(false))
  }

  useEffect(() => {
    get('/analytics/available-months').then(setMonths).catch(() => {})
    loadIncome()
  }, [])

  const loadSummary = () => {
    if (expFilters.month) get(`/analytics/summary/${expFilters.month}`).then(setSummary).catch(() => {})
    else setSummary(null)
  }
  useEffect(loadSummary, [expFilters.month])

  // Income changes shift the running bank/credit-dues balance shown on the
  // Expenses tab, so any income mutation must also refresh expenses + summary.
  const refreshAfterIncomeChange = () => { loadIncome(); reloadExpenses(); loadSummary() }

  // ── Expenses derived ──
  const totalPages = Math.ceil(expTotal / 50)
  const monthLabel = expFilters.month ? fmtMonthKey(expFilters.month) : 'All time'
  const rowsTotal  = rows.reduce((s, r) => s + r.amount, 0)
  const largest    = rows.reduce((max, r) => r.amount > (max?.amount ?? 0) ? r : max, null)
  const breakdown  = summary?.category_breakdown ?? []
  const monthTotal = summary?.total_expense ?? rowsTotal
  // Live account balance — taken from the enriched expense rows (first row, newest)
  const accountBal = rows.find(r => r.account_bal != null)?.account_bal ?? summary?.balance?.closing_bal ?? null
  const creditDues = rows.find(r => r.credit_dues_total != null)?.credit_dues_total ?? summary?.balance?.credit_dues ?? null

  // ── Income derived ──
  const availableIncomeMonths = useMemo(
    () => [...new Set(income.map(i => i.date?.slice(0, 7)).filter(Boolean))].sort().reverse(),
    [income]
  )
  const filteredIncome = income.filter(i =>
    (!monthFilter || i.date?.startsWith(monthFilter)) && (!catFilter || i.category === catFilter)
  )
  const filteredTotal    = filteredIncome.reduce((s, i) => s + i.amount, 0)
  const thisMonthKey     = monthKeyNow()
  const thisMonthIncome  = income.filter(i => i.date?.startsWith(thisMonthKey)).reduce((s, i) => s + i.amount, 0)
  const byCategory       = Object.entries(
    filteredIncome.reduce((acc, i) => { acc[i.category] = (acc[i.category] ?? 0) + i.amount; return acc }, {}),
  ).map(([cat, total]) => ({ cat, total }))
    .filter(c => c.total > 0).sort((a, b) => b.total - a.total)

  const addIncome    = async (form) => { await post('/income', form); refreshAfterIncomeChange() }
  const deleteIncome = async (id)   => { await del(`/income/${id}`); refreshAfterIncomeChange() }

  const openExpAdd  = () => { setEditing(null); setExpModal(true) }
  const openExpEdit = (row) => { setEditing(row); setExpModal(true) }
  const handleExpSave = async (body) => {
    if (editing) await updateExpense(editing.id, body)
    else await addExpense(body)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 40, minWidth: 0 }}>

      {/* ──────── Hero ──────── */}
      <PageHero
        eyebrow={tab === 'Expenses'
          ? `${monthLabel} · ${expTotal} transactions`
          : `${fmtMonthKey(monthFilter || monthKeyNow())} · ${filteredIncome.length} entries`}
        title={<>Transactions,<br />all in one place.</>}
        subtitle={tab === 'Expenses'
          ? 'Every expense, searchable. Slice by month, category, or payment mode.'
          : 'Every credit, salary, refund and dividend — tracked alongside your spend.'}
        pod={tab === 'Expenses'
          ? <HeroStatStrip items={[
              { label: 'Account',     value: accountBal != null ? fmtINRCompact(accountBal) : '—',  accent: 'var(--accent)' },
              { label: 'Spent',       value: fmtINRCompact(monthTotal),                             accent: 'var(--danger)' },
              { label: 'Credit dues', value: creditDues != null ? fmtINRCompact(creditDues) : '—',  accent: creditDues > 0 ? 'var(--warning)' : 'var(--text)' },
            ]}/>
          : <HeroStatStrip items={[
              { label: 'Account',    value: accountBal != null ? fmtINRCompact(accountBal) : '—', accent: 'var(--accent)' },
              { label: 'This month', value: fmtINRCompact(thisMonthIncome),                       accent: 'var(--success)' },
              { label: 'Sources',    value: String(byCategory.length),                            accent: 'var(--text)' },
            ]}/>
        }
        chips={
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <SubTabs tabs={['Expenses', 'Income']} active={tab} onChange={t => { setTab(t); setPage(1) }} />
            {tab === 'Expenses' && (
              <Btn onClick={openExpAdd}><Icon.plus size={14} strokeWidth={2.4} /> Add expense</Btn>
            )}
            {tab === 'Income' && (
              <Btn onClick={() => { setIncEditing(null); setIncModal(true) }}>
                <Icon.plus size={14} strokeWidth={2.4} /> Add income
              </Btn>
            )}
          </div>
        }
      />

      {/* ════════════════════════════════ EXPENSES TAB ════════════════════════════ */}
      {tab === 'Expenses' && (
        <>
          {/* Category accordion */}
          {breakdown.length > 0 && (
            <section>
              <SectionHeader eyebrow="What it broke down into" title="Categories — this month" />
              <CategoryAccordion breakdown={breakdown} total={monthTotal}
                activeCat={expFilters.category}
                onSelect={(cat) => setExpFilters(f => ({ ...f, category: f.category === cat ? undefined : cat }))} />
            </section>
          )}

          {/* Ledger */}
          <section>
            <SectionHeader eyebrow="Filter, find, fix" title="Ledger"
              action={
                <span className="mono" style={{ fontSize: 12, color: 'var(--text-2)', letterSpacing: '0.06em' }}>
                  <strong style={{ color: 'var(--text)', fontWeight: 700 }}>{fmtINR(rowsTotal)}</strong> visible
                </span>
              }
            />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <FilterBar months={months} filters={expFilters}
                onChange={f => { setExpFilters(f); setPage(1) }} onAdd={openExpAdd} />
              <ExpenseTable rows={rows} loading={expLoading} onEdit={openExpEdit} onDelete={deleteExpense} />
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
        </>
      )}

      {/* ════════════════════════════════ INCOME TAB ══════════════════════════════ */}
      {tab === 'Income' && (
        <>
          {/* Sub-tab for Annual view */}
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <SubTabs tabs={['Monthly', 'Annual (FY)']} active={incomeTab} onChange={setIncomeTab} />
          </div>

          {incomeTab === 'Annual (FY)' ? (
            <AnnualView income={income} fy={fy} setFy={setFy} />
          ) : (
            <>
              {/* By source */}
              {byCategory.length > 0 && (
                <section>
                  <SectionHeader eyebrow="By source" title="What's earning, where" />
                  <SourceTicker items={byCategory} />
                </section>
              )}

              {/* Entries table */}
              <section>
                <SectionHeader eyebrow="Filter the ledger" title="Entries"
                  action={
                    <span className="mono" style={{ fontSize: 12, color: 'var(--text-2)', letterSpacing: '0.06em' }}>
                      <strong style={{ color: 'var(--text)', fontWeight: 700 }}>{fmtINR(filteredTotal)}</strong> visible
                    </span>
                  }
                />
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 16 }}>
                  <div style={{ minWidth: 180 }}>
                    <PSelect value={monthFilter} onChange={e => setMonthFilter(e.target.value)}
                      options={[{ value: '', label: 'All months' }, ...availableIncomeMonths.map(m => ({ value: m, label: fmtMonthKey(m) }))]} />
                  </div>
                  <div style={{ minWidth: 180 }}>
                    <PSelect value={catFilter} onChange={e => setCatFilter(e.target.value)}
                      options={[
                        { value: '', label: 'All sources' },
                        ...[...new Set(income.map(i => i.category).filter(Boolean))]
                          .sort()
                          .map(c => ({ value: c, label: c })),
                      ]} />
                  </div>
                </div>
                {incLoading ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {[1, 2, 3].map(i => <div key={i} className="skeleton" style={{ height: bp.isMobile ? 92 : 56, borderRadius: 14 }} />)}
                  </div>
                ) : bp.isMobile ? (
                  filteredIncome.length === 0 ? (
                    <div style={{ borderRadius: 18, border: '1px solid var(--border)', background: '#fff', padding: '48px 20px', textAlign: 'center', color: 'var(--text-3)', fontSize: 14 }}>No income entries match these filters</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {filteredIncome.map(row => (
                        <IncomeCard key={row.id} row={row}
                          onEdit={() => { setIncEditing(row); setIncModal(true) }}
                          onDelete={() => deleteIncome(row.id)} />
                      ))}
                    </div>
                  )
                ) : (
                  <DataTable isEmpty={filteredIncome.length === 0} emptyMsg="No income entries match these filters"
                    columns={[
                      { label: 'Date' }, { label: 'Description' }, { label: 'Category' },
                      { label: 'Account' }, { label: 'Amount', align: 'right' }, { label: '' },
                    ]}>
                    {filteredIncome.map(row => (
                      <IncomeRow key={row.id} row={row}
                        onEdit={() => { setIncEditing(row); setIncModal(true) }}
                        onDelete={() => deleteIncome(row.id)} />
                    ))}
                  </DataTable>
                )}
              </section>
            </>
          )}
        </>
      )}

      {/* Modals */}
      <AddExpenseModal open={expModalOpen} onClose={() => setExpModal(false)} onSave={handleExpSave} initial={editing} />
      <IncomeModal open={incModal} onClose={() => setIncModal(false)}
        onSave={incEditing
          ? async (form) => { await put(`/income/${incEditing.id}`, form); refreshAfterIncomeChange() }
          : addIncome}
        initial={incEditing} />
    </div>
  )
}
