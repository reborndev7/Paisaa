import { useState, useEffect, useMemo, useRef } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { useExpenses } from '../hooks/useExpenses.js'
import { ExpenseTable } from '../components/expenses/ExpenseTable.jsx'
import { AddExpenseModal } from '../components/expenses/AddExpenseModal.jsx'
import { get, post, put, del } from '../api/client.js'
import { fmtINR, fmtINRCompact, fmtDate, fmtMonthKey, monthKeyNow } from '../utils/formatters.js'
import {
  Modal, Badge, DataTable,
  FormField, PInput, PSelect, Btn, useBreakpoint, IconBtn, WideActionBtn,
} from '../components/ui.jsx'
import { Icon } from '../components/icons.jsx'
import { getCategoryColor } from '../utils/categoryColors.js'
import { catEmoji } from '../components/paisaa.jsx'
import { useVocabulary } from '../hooks/useVocabulary.js'
import { ACCOUNTS } from '../utils/constants.js'
import { useUserSettings, getPrimaryBank, getSecondaryBank } from '../hooks/useUserSettings.js'
import { TransactionIncomeSkeleton } from '../components/Skeletons.jsx'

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
  const { incomeCategories, incomeCategoryObjects } = useVocabulary()
  const empty = { date: new Date().toISOString().slice(0, 10), description: '', category: incomeCategories[0] ?? '', amount: '', account: 'HDFC' }
  const [form, setForm] = useState(empty)
  useEffect(() => { setForm(initial ? { ...initial, amount: String(initial.amount), account: initial.account ?? 'HDFC' } : empty) }, [open, initial])
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const valid = form.date && form.description.trim() && +form.amount > 0
  const noCategories = incomeCategories.length === 0
  return (
    <Modal open={open} onClose={onClose} title={initial ? 'Edit income' : 'Add income'}>
      {noCategories && !initial ? (
        <div style={{ padding: '24px 20px', textAlign: 'center' }}>
          <div style={{ fontSize: 36, marginBottom: 12 }}>⚙️</div>
          <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--text)', marginBottom: 6 }}>Set up income categories first</div>
          <div style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.6, marginBottom: 20 }}>Add income categories in Settings before recording income.</div>
          <Btn onClick={onClose}>Go to Settings</Btn>
        </div>
      ) : (
        <>
          <FormField label="Date"><PInput type="date" value={form.date} onChange={e => set('date', e.target.value)} /></FormField>
          <FormField label="Description"><PInput value={form.description} onChange={e => set('description', e.target.value)} placeholder="e.g. Monthly Salary" /></FormField>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <FormField label="Category">
              <PSelect value={form.category} onChange={e => set('category', e.target.value)}
                options={[{ value: '', label: 'Select…' }, ...incomeCategoryObjects.map(c => ({ value: c.label ?? c, label: `${c.emoji ?? ''} ${c.label ?? c}`.trim() }))]} />
            </FormField>
            <FormField label="Amount (₹)"><PInput type="number" value={form.amount} onChange={e => set('amount', e.target.value)} placeholder="0" /></FormField>
          </div>
          <FormField label="Income Destination"><PSelect value={form.account} onChange={e => set('account', e.target.value)} options={ACCOUNTS} /></FormField>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 6 }}>
            <Btn variant="ghost2" onClick={onClose}>Cancel</Btn>
            <Btn onClick={() => { if (valid) { onSave({ ...form, amount: +form.amount }); onClose() } }} disabled={!valid}>
              {initial ? 'Update' : 'Add income'}
            </Btn>
          </div>
        </>
      )}
    </Modal>
  )
}

// ─── Mode pill — colored like Figma, works in light + dark mode ────────────
function FigmaModePill({ mode }) {
  if (!mode) return null
  const lower = mode.toLowerCase()
  let cls = ''
  if (lower.includes('upi')) cls = 'pill-upi'
  else if (lower.includes('credit') || lower.includes('cc') || lower.includes('jupiter') || lower.includes('scapia') || lower.includes('rupay')) cls = 'pill-credit'
  else if (lower.includes('atm')) cls = 'pill-atm'
  else if (lower.includes('cash') || lower.includes('deposit') || lower.includes('neft') || lower.includes('imps')) cls = 'pill-bank'
  return <span className={`mode-pill ${cls}`}>{mode}</span>
}

// ─── Annual income view ────────────────────────────────────────────────────
function AnnualView({ income, fy, setFy }) {
  const months = fyMonths(fy)
  const byMonth = months.map(mk => ({ mk, total: income.filter(i => i.date?.startsWith(mk)).reduce((s, i) => s + i.amount, 0) }))
  const fyTotal = byMonth.reduce((s, m) => s + m.total, 0)
  const maxMonth = Math.max(...byMonth.map(m => m.total), 1)
  const activeMonths = byMonth.filter(m => m.total > 0).length
  const fyIncome = income.filter(i => months.includes(i.date?.slice(0, 7)))
  const byCat = Object.entries(
    fyIncome.reduce((acc, i) => { acc[i.category] = (acc[i.category] ?? 0) + i.amount; return acc }, {}),
  ).map(([cat, total]) => ({ cat, total })).filter(c => c.total > 0).sort((a, b) => b.total - a.total)
  const availableFYs = [...new Set(income.map(i => getFY(i.date)))].sort((a, b) => b - a)
  const fyOptions = availableFYs.length
    ? availableFYs.map(f => ({ value: String(f), label: fyLabel(f) }))
    : [{ value: String(fy), label: fyLabel(fy) }]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* FY selector + stats */}
      <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 20, padding: '18px 20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 600, color: '#6c6e6d', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: 4 }}>
              {fyLabel(fy)} · Apr {fy} – Mar {fy + 1}
            </div>
            <div className="font-display" style={{ fontSize: 28, fontWeight: 800, color: '#2a2c2b', letterSpacing: '-0.03em' }}>
              {fmtINRCompact(fyTotal)}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 11, color: '#6c6e6d', fontWeight: 500 }}>Monthly avg</div>
              <div className="mono" style={{ fontSize: 15, fontWeight: 700, color: '#2a2c2b' }}>{fmtINRCompact(activeMonths ? fyTotal / activeMonths : 0)}</div>
            </div>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 11, color: '#6c6e6d', fontWeight: 500 }}>Sources</div>
              <div className="mono" style={{ fontSize: 15, fontWeight: 700, color: '#2a2c2b' }}>{byCat.length}</div>
            </div>
            <PSelect value={String(fy)} onChange={e => setFy(parseInt(e.target.value))} options={fyOptions} />
          </div>
        </div>
        {/* Monthly bar chart */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {byMonth.map(m => {
            const pct = (m.total / maxMonth) * 100
            return (
              <div key={m.mk} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span style={{ width: 72, fontSize: 12, color: '#6c6e6d', fontWeight: 500, flexShrink: 0 }}>{fmtMonthKey(m.mk)}</span>
                <div style={{ flex: 1, height: 24, background: 'var(--surface-2)', borderRadius: 8, overflow: 'hidden', position: 'relative' }}>
                  {m.total > 0 && (
                    <motion.div initial={{ width: 0 }} animate={{ width: `${Math.max(pct, 2)}%` }}
                      transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                      style={{ position: 'absolute', inset: '0 auto 0 0', background: 'linear-gradient(90deg, #8fa89b, #5BAFC4)', borderRadius: 8 }} />
                  )}
                  <span className="mono" style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', fontSize: 11.5, fontWeight: 700, color: m.total > 0 ? (pct > 60 ? '#fff' : '#2a2c2b') : '#6c6e6d' }}>
                    {m.total > 0 ? fmtINRCompact(m.total) : '—'}
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      </div>
      {/* By source */}
      {byCat.length > 0 && (
        <div style={{ display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 4, scrollbarWidth: 'none' }}>
          {byCat.map(c => {
            const color = getCategoryColor(c.cat)
            return (
              <div key={c.cat} style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderRadius: 16, background: 'var(--surface)', border: '1px solid var(--border)' }}>
                <span style={{ width: 32, height: 32, borderRadius: 10, background: `${color}18`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 16 }}>{catEmoji(c.cat)}</span>
                <div>
                  <div style={{ fontSize: 11, color: '#6c6e6d', fontWeight: 500, whiteSpace: 'nowrap' }}>{c.cat}</div>
                  <div className="mono" style={{ fontSize: 13.5, fontWeight: 700, color: '#607469', whiteSpace: 'nowrap' }}>{fmtINR(c.total)}</div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ─── Category chip strip (horizontal scroll) ───────────────────────────────
function CategoryChips({ breakdown, total, activeCat, onSelect }) {
  if (!breakdown.length) return null
  return (
    <div style={{ display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 4, scrollbarWidth: 'none' }}>
      {breakdown.slice(0, 8).map(c => {
        const amt = c.total ?? c.amount ?? 0
        const color = getCategoryColor(c.category)
        const isActive = activeCat === c.category
        return (
          <button key={c.category} onClick={() => onSelect(c.category)} type="button"
            style={{
              flexShrink: 0, display: 'flex', alignItems: 'center', gap: 10,
              padding: '10px 14px', borderRadius: 16, border: 'none', cursor: 'pointer',
              background: isActive ? `${color}22` : 'var(--surface)',
              outline: isActive ? `1.5px solid ${color}` : '1px solid var(--border)',
              outlineOffset: -1, transition: 'all 0.2s',
            }}>
            <span style={{
              width: 32, height: 32, borderRadius: 10, background: `${color}18`,
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 16, flexShrink: 0,
            }}>{catEmoji(c.category)}</span>
            <div style={{ textAlign: 'left' }}>
              <div style={{ fontSize: 11, color: 'var(--text-2)', fontWeight: 500, whiteSpace: 'nowrap' }}>{c.category}</div>
              <div className="mono" style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text)', whiteSpace: 'nowrap', letterSpacing: '-0.01em' }}>{fmtINR(amt)}</div>
            </div>
          </button>
        )
      })}
    </div>
  )
}

// ─── Current bank balance chip (live: reflects income + expenses) ──────────
function BankChip({ label, value }) {
  return (
    <div style={{
      flex: '1 1 150px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3,
      padding: '11px 14px', borderRadius: 12,
      background: 'var(--surface-2)', border: '1px solid var(--border)',
    }}>
      <span style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--text-2)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
        {label} balance
      </span>
      <span className="mono" style={{ fontSize: 17, fontWeight: 800, letterSpacing: '-0.01em', whiteSpace: 'nowrap', color: value < 0 ? 'var(--danger)' : 'var(--text)' }}>
        {fmtINR(value)}
      </span>
    </div>
  )
}

// ─── Inline filter bar (search + month + category + mode) ─────────────────
function InlineFilters({ months, filters, onChange, categories, paymentModes }) {
  const [open, setOpen] = useState(false)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {/* Search always visible */}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <div style={{ flex: 1, position: 'relative' }}>
          <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-3)', pointerEvents: 'none', display: 'inline-flex' }}>
            <Icon.search size={15} strokeWidth={2} />
          </span>
          <PInput value={filters.q ?? ''} onChange={e => onChange({ ...filters, q: e.target.value || undefined })}
            placeholder="Search transactions…" style={{ paddingLeft: 36 }} />
        </div>
        <button onClick={() => setOpen(o => !o)} type="button"
          style={{
            padding: '0 14px', height: 38, borderRadius: 12, border: '1px solid var(--border)',
            background: open ? 'var(--accent-light)' : 'var(--surface)',
            color: open ? 'var(--accent-deep)' : 'var(--text-2)',
            cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6,
            fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', transition: 'all 0.2s',
          }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="4" y1="6" x2="20" y2="6"/><line x1="8" y1="12" x2="16" y2="12"/><line x1="10" y1="18" x2="14" y2="18"/></svg> Filters
          {(filters.month || filters.category || filters.mode) && (
            <span style={{ width: 6, height: 6, borderRadius: 999, background: 'var(--accent-deep)', flexShrink: 0 }} />
          )}
        </button>
      </div>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
            style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <PSelect value={filters.month ?? ''} onChange={e => onChange({ ...filters, month: e.target.value || undefined })}
              style={{ flex: '1 1 140px' }}
              options={[{ value: '', label: 'All months' }, ...months.map(m => ({ value: m, label: fmtMonthKey(m) }))]} />
            <PSelect value={filters.category ?? ''} onChange={e => onChange({ ...filters, category: e.target.value || undefined })}
              style={{ flex: '1 1 140px' }}
              options={[{ value: '', label: 'All categories' }, ...categories.map(c => ({ value: c, label: c }))]} />
            <PSelect value={filters.mode ?? ''} onChange={e => onChange({ ...filters, mode: e.target.value || undefined })}
              style={{ flex: '1 1 130px' }}
              options={[{ value: '', label: 'All modes' }, ...paymentModes.map(m => ({ value: m, label: m }))]} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ─── Income cards (mobile) + rows (desktop) ────────────────────────────────
function IncomeRow({ row, onEdit, onDelete }) {
  const [hov, setHov] = useState(false)
  return (
    <tr onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{ borderBottom: '1px solid var(--border-soft)', background: hov ? 'var(--surface-2)' : 'var(--surface)', transition: 'background 0.18s' }}>
      <td className="mono" style={{ padding: '12px 14px', fontSize: 12, color: 'var(--text-2)', whiteSpace: 'nowrap' }}>{fmtDate(row.date)}</td>
      <td style={{ padding: '12px 12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ width: 26, height: 26, borderRadius: 8, background: `${getCategoryColor(row.category)}18`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, flexShrink: 0 }}>
            {catEmoji(row.category)}
          </span>
          <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--text)' }}>{row.description}</span>
        </div>
      </td>
      <td style={{ padding: '12px 14px' }}><Badge category={row.category} /></td>
      <td style={{ padding: '12px 14px', fontSize: 12.5, color: 'var(--text-2)', fontWeight: 500 }}>{row.account ?? 'HDFC'}</td>
      <td className="mono" style={{ padding: '12px 14px', textAlign: 'right', fontSize: 13, fontWeight: 700, color: 'var(--accent-deep)', whiteSpace: 'nowrap' }}>+{fmtINR(row.amount)}</td>
      <td style={{ padding: '10px 10px', minWidth: 72 }}>
        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', opacity: hov ? 1 : 0, transition: 'opacity 0.18s' }}>
          <IconBtn tone="ghost" label="Edit" onClick={onEdit}><Icon.edit size={15} strokeWidth={2} /></IconBtn>
          <IconBtn tone="danger" label="Delete" onClick={onDelete}><Icon.trash size={15} strokeWidth={2} /></IconBtn>
        </div>
      </td>
    </tr>
  )
}

function IncomeCard({ row, onEdit, onDelete }) {
  const color = getCategoryColor(row.category)
  return (
    <div style={{
      background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16,
      padding: '13px 15px', display: 'flex', flexDirection: 'column', gap: 10,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ width: 38, height: 38, borderRadius: 12, background: `${color}18`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, flexShrink: 0 }}>
          {catEmoji(row.category)}
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--text)', letterSpacing: '-0.01em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{row.description}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 3, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11.5, color: 'var(--text-2)' }}>{fmtDate(row.date)}</span>
            <Badge category={row.category} />
            <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--accent-deep)', background: 'var(--accent-light)', padding: '1px 8px', borderRadius: 6 }}>{row.account ?? 'HDFC'}</span>
          </div>
        </div>
        <span className="mono" style={{ fontSize: 15, fontWeight: 700, color: 'var(--accent-deep)', whiteSpace: 'nowrap', flexShrink: 0 }}>+{fmtINR(row.amount)}</span>
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <WideActionBtn tone="ghost" icon={<Icon.edit size={15} strokeWidth={2} />} onClick={onEdit}>Edit</WideActionBtn>
        <WideActionBtn tone="danger" icon={<Icon.trash size={15} strokeWidth={2} />} onClick={onDelete}>Delete</WideActionBtn>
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
  const { categories, paymentModes } = useVocabulary()
  const { settings } = useUserSettings()
  const primaryBank = getPrimaryBank(settings)
  const secondaryBank = getSecondaryBank(settings)

  // Current (live) balance of every bank, from the latest ledger row — which
  // carries the running balance after all income + expenses, not month-scoped.
  const [bankBal, setBankBal] = useState({ primary: null, secondary: null })
  const loadBankBalances = () => {
    get('/expenses', { with_balance: 1, page: 1, limit: 1 }).then(d => {
      const row = (d?.rows ?? [])[0] ?? {}
      setBankBal({ primary: row.account_bal ?? null, secondary: row.sbi_bal ?? null })
    }).catch(() => {})
  }

  const loadIncome = () => {
    setIncLoading(true)
    get('/income').then(setIncome).catch(() => {}).finally(() => setIncLoading(false))
  }

  useEffect(() => {
    get('/analytics/available-months').then(setMonths).catch(() => {})
    loadIncome()
  }, [])

  // Refresh bank balances whenever the expense set changes (add / edit / delete
  // / income change all reload `rows`), so the figures stay live.
  useEffect(loadBankBalances, [rows])

  const loadSummary = () => {
    if (expFilters.month) get(`/analytics/summary/${expFilters.month}`).then(setSummary).catch(() => {})
    else setSummary(null)
  }
  useEffect(loadSummary, [expFilters.month])

  const refreshAfterIncomeChange = () => { loadIncome(); reloadExpenses(); loadSummary() }

  // ── Expenses derived ──
  const totalPages = Math.ceil(expTotal / 50)
  const rowsTotal  = rows.reduce((s, r) => s + r.amount, 0)
  const avgTxn     = rows.length ? rowsTotal / rows.length : 0
  const breakdown  = summary?.category_breakdown ?? []
  const monthTotal = summary?.total_expense ?? rowsTotal

  // ── Income derived ──
  const availableIncomeMonths = useMemo(
    () => [...new Set(income.map(i => i.date?.slice(0, 7)).filter(Boolean))].sort().reverse(),
    [income]
  )
  const filteredIncome = income.filter(i =>
    (!monthFilter || i.date?.startsWith(monthFilter)) && (!catFilter || i.category === catFilter)
  )
  const filteredTotal = filteredIncome.reduce((s, i) => s + i.amount, 0)
  const byCategory = Object.entries(
    filteredIncome.reduce((acc, i) => { acc[i.category] = (acc[i.category] ?? 0) + i.amount; return acc }, {}),
  ).map(([cat, total]) => ({ cat, total })).filter(c => c.total > 0).sort((a, b) => b.total - a.total)

  const addIncome    = async (form) => { await post('/income', form); refreshAfterIncomeChange() }
  const deleteIncome = async (id)   => { await del(`/income/${id}`); refreshAfterIncomeChange() }

  const openExpAdd    = () => { setEditing(null); setExpModal(true) }
  const openExpEdit   = (row) => { setEditing(row); setExpModal(true) }
  const handleExpSave = async (body) => {
    if (editing) await updateExpense(editing.id, body)
    else await addExpense(body)
  }

  // ─── Toggle pill ────────────────────────────────────────────────────────
  const TabToggle = () => (
    <div style={{
      display: 'inline-flex', background: 'var(--surface-2)', borderRadius: 12,
      padding: 3, gap: 2, border: '1px solid var(--border)',
    }}>
      {['Expenses', 'Income'].map(t => (
        <button key={t} onClick={() => { setTab(t); setPage(1) }} type="button"
          style={{
            padding: '7px 18px', borderRadius: 9, border: 'none', cursor: 'pointer',
            fontSize: 13.5, fontWeight: 600, letterSpacing: '-0.01em',
            background: tab === t ? '#8fa89b' : 'transparent',
            color: tab === t ? '#fff' : 'var(--text-2)',
            transition: 'all 0.2s',
          }}>{t}</button>
      ))}
    </div>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, minWidth: 0 }}>

      {/* ── Page header ── */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: 14 }}>
        <div>
          <h1 className="font-display" style={{
            fontSize: 'clamp(24px, 4vw, 36px)', fontWeight: 800,
            color: 'var(--text)', letterSpacing: '-0.03em', lineHeight: 1.1, margin: 0,
          }}>
            {tab === 'Expenses' ? 'Transactions, all in one place.' : 'Income, all in one place.'}
          </h1>
          <p style={{ fontSize: 14, color: 'var(--text-2)', marginTop: 5, fontWeight: 400 }}>
            {tab === 'Expenses'
              ? 'A beautifully parsed ledger of all your monetary flows.'
              : 'Every credit, salary, refund and dividend — tracked.'}
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {!bp.isMobile && (
            <button
              onClick={tab === 'Expenses' ? openExpAdd : () => { setIncEditing(null); setIncModal(true) }}
              type="button"
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 7,
                padding: '9px 18px', borderRadius: 12, border: 'none', cursor: 'pointer',
                background: 'var(--accent)', color: '#fff',
                fontSize: 13.5, fontWeight: 700, letterSpacing: '-0.01em',
                boxShadow: '0 2px 8px rgba(125,149,133,0.25)',
                transition: 'opacity 0.15s',
              }}
              onMouseEnter={e => e.currentTarget.style.opacity = '0.88'}
              onMouseLeave={e => e.currentTarget.style.opacity = '1'}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
              Add {tab === 'Expenses' ? 'Expense' : 'Income'}
            </button>
          )}
          <TabToggle />
        </div>
      </div>

      {/* ════════════════ EXPENSES TAB ════════════════ */}
      <AnimatePresence mode="wait">
        {tab === 'Expenses' && (
          <motion.div key="exp" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

            {/* Category chips */}
            {breakdown.length > 0 && (
              <CategoryChips breakdown={breakdown} total={monthTotal}
                activeCat={expFilters.category}
                onSelect={cat => setExpFilters(f => ({ ...f, category: f.category === cat ? undefined : cat }))} />
            )}

            {/* Ledger card */}
            <div style={{
              background: 'var(--surface)', border: '1px solid var(--border)',
              borderRadius: 20, overflow: 'hidden',
            }}>
              {/* Ledger header */}
              <div style={{
                padding: bp.isMobile ? '16px 16px 12px' : '18px 24px 14px',
                display: 'flex', flexWrap: 'wrap', alignItems: 'center',
                justifyContent: 'space-between', gap: 12,
                borderBottom: '1px solid var(--border)',
              }}>
                <span className="font-display" style={{ fontSize: 18, fontWeight: 700, color: 'var(--text)', letterSpacing: '-0.02em' }}>
                  Ledger Statement
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 12.5, color: 'var(--text-2)' }}>
                    Total Spent: <strong style={{ color: 'var(--text)' }}>{fmtINR(rowsTotal)}</strong>
                  </span>
                  {rows.length > 0 && (
                    <span style={{ fontSize: 12.5, color: 'var(--text-2)' }}>
                      Avg Transaction: <strong style={{ color: 'var(--text)' }}>{fmtINR(avgTxn)}</strong>
                    </span>
                  )}
                </div>
              </div>

              {/* Current bank balances — live across income + expenses */}
              {(bankBal.primary != null || bankBal.secondary != null) && (
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', padding: bp.isMobile ? '12px 14px' : '14px 24px', borderBottom: '1px solid var(--border)' }}>
                  {bankBal.primary != null && <BankChip label={primaryBank} value={bankBal.primary} />}
                  {bankBal.secondary != null && <BankChip label={secondaryBank} value={bankBal.secondary} />}
                </div>
              )}

              {/* Filters inside card */}
              <div style={{ padding: bp.isMobile ? '12px 14px' : '12px 20px', borderBottom: '1px solid var(--border)' }}>
                <InlineFilters months={months} filters={expFilters}
                  onChange={f => { setExpFilters(f); setPage(1) }}
                  categories={categories} paymentModes={paymentModes} />
              </div>

              {/* Table / cards */}
              <div style={{ padding: bp.isMobile ? '12px 14px' : '0 0 4px' }}>
                <ExpenseTable rows={rows} loading={expLoading} onEdit={openExpEdit} onDelete={deleteExpense} primaryBank={primaryBank} secondaryBank={secondaryBank} creditGroups={settings.credit_groups || []} />
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div style={{ display: 'flex', gap: 8, justifyContent: 'center', padding: '14px 20px', borderTop: '1px solid var(--border)', alignItems: 'center' }}>
                  <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}
                    style={{ padding: '6px 14px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface-2)', color: 'var(--text-2)', cursor: page === 1 ? 'not-allowed' : 'pointer', fontSize: 13, fontWeight: 600, opacity: page === 1 ? 0.4 : 1 }}>
                    ← Prev
                  </button>
                  <span style={{ fontSize: 12.5, color: 'var(--text-2)', padding: '0 8px' }}>{page} / {totalPages}</span>
                  <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page >= totalPages}
                    style={{ padding: '6px 14px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface-2)', color: 'var(--text-2)', cursor: page >= totalPages ? 'not-allowed' : 'pointer', fontSize: 13, fontWeight: 600, opacity: page >= totalPages ? 0.4 : 1 }}>
                    Next →
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        )}

        {/* ════════════════ INCOME TAB ════════════════ */}
        {tab === 'Income' && (
          <motion.div key="inc" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

            {/* Income sub-tabs */}
            <div style={{ display: 'inline-flex', background: 'var(--surface-2)', borderRadius: 12, padding: 3, gap: 2, border: '1px solid var(--border)', alignSelf: 'flex-start' }}>
              {['Monthly', 'Annual (FY)'].map(t => (
                <button key={t} onClick={() => setIncomeTab(t)} type="button"
                  style={{
                    padding: '7px 18px', borderRadius: 9, border: 'none', cursor: 'pointer',
                    fontSize: 13, fontWeight: 600,
                    background: incomeTab === t ? '#8fa89b' : 'transparent',
                    color: incomeTab === t ? '#fff' : 'var(--text-2)',
                    transition: 'all 0.2s',
                  }}>{t}</button>
              ))}
            </div>

            {incomeTab === 'Annual (FY)' ? (
              <AnnualView income={income} fy={fy} setFy={setFy} />
            ) : (
              <>
                {/* By source chips */}
                {byCategory.length > 0 && (
                  <div style={{ display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 4, scrollbarWidth: 'none' }}>
                    {byCategory.map(c => {
                      const color = getCategoryColor(c.cat)
                      return (
                        <button key={c.cat} onClick={() => setCatFilter(f => f === c.cat ? '' : c.cat)} type="button"
                          style={{
                            flexShrink: 0, display: 'flex', alignItems: 'center', gap: 10,
                            padding: '10px 14px', borderRadius: 16, border: 'none', cursor: 'pointer',
                            background: catFilter === c.cat ? `${color}22` : 'var(--surface)',
                            outline: catFilter === c.cat ? `1.5px solid ${color}` : '1px solid var(--border)',
                            outlineOffset: -1, transition: 'all 0.2s',
                          }}>
                          <span style={{ width: 32, height: 32, borderRadius: 10, background: `${color}18`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, flexShrink: 0 }}>
                            {catEmoji(c.cat)}
                          </span>
                          <div style={{ textAlign: 'left' }}>
                            <div style={{ fontSize: 11, color: 'var(--text-2)', fontWeight: 500, whiteSpace: 'nowrap' }}>{c.cat}</div>
                            <div className="mono" style={{ fontSize: 13.5, fontWeight: 700, color: '#607469', whiteSpace: 'nowrap' }}>{fmtINR(c.total)}</div>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )}

                {/* Income ledger card */}
                <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 20, overflow: 'hidden' }}>
                  <div style={{ padding: bp.isMobile ? '16px 16px 12px' : '18px 24px 14px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderBottom: '1px solid var(--border)' }}>
                    <span className="font-display" style={{ fontSize: 18, fontWeight: 700, color: 'var(--text)', letterSpacing: '-0.02em' }}>Income Entries</span>
                    <span style={{ fontSize: 12.5, color: 'var(--text-2)' }}>
                      Total: <strong style={{ color: '#607469' }}>{fmtINR(filteredTotal)}</strong>
                    </span>
                  </div>

                  {/* Income filters */}
                  <div style={{ padding: bp.isMobile ? '12px 14px' : '12px 20px', borderBottom: '1px solid var(--border)', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <PSelect value={monthFilter} onChange={e => setMonthFilter(e.target.value)} style={{ flex: '1 1 140px' }}
                      options={[{ value: '', label: 'All months' }, ...availableIncomeMonths.map(m => ({ value: m, label: fmtMonthKey(m) }))]} />
                    <PSelect value={catFilter} onChange={e => setCatFilter(e.target.value)} style={{ flex: '1 1 140px' }}
                      options={[{ value: '', label: 'All sources' }, ...[...new Set(income.map(i => i.category).filter(Boolean))].sort().map(c => ({ value: c, label: c }))]} />
                  </div>

                  <div style={{ padding: bp.isMobile ? '12px 14px' : 0 }}>
                    {incLoading ? <TransactionIncomeSkeleton rows={5} /> : (filteredIncome.length === 0 ? (
                      <div style={{ padding: '48px 20px', textAlign: 'center', color: 'var(--text-3)', fontSize: 14 }}>No income entries match these filters</div>
                    ) : bp.isMobile ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {filteredIncome.map(row => (
                          <IncomeCard key={row.id} row={row}
                            onEdit={() => { setIncEditing(row); setIncModal(true) }}
                            onDelete={() => deleteIncome(row.id)} />
                        ))}
                      </div>
                    ) : (
                      <DataTable isEmpty={false} columns={[
                        { label: 'Date' }, { label: 'Description' }, { label: 'Category' },
                        { label: 'Account' }, { label: 'Amount', align: 'right' }, { label: '' },
                      ]}>
                        {filteredIncome.map(row => (
                          <IncomeRow key={row.id} row={row}
                            onEdit={() => { setIncEditing(row); setIncModal(true) }}
                            onDelete={() => deleteIncome(row.id)} />
                        ))}
                      </DataTable>
                    ))}
                  </div>
                </div>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── FAB (mobile) ── */}
      {bp.isMobile && (
        <button
          onClick={tab === 'Expenses' ? openExpAdd : () => { setIncEditing(null); setIncModal(true) }}
          style={{
            position: 'fixed', bottom: 'calc(80px + var(--safe-bottom))', left: '50%',
            transform: 'translateX(-50%)',
            display: 'flex', alignItems: 'center', gap: 8,
            padding: '13px 24px', borderRadius: 999, border: 'none', cursor: 'pointer',
            background: '#8fa89b', color: '#fff',
            fontSize: 14, fontWeight: 700, letterSpacing: '-0.01em',
            boxShadow: '0 8px 24px rgba(143,168,155,0.45)',
            zIndex: 150, whiteSpace: 'nowrap',
          }}>
          <Icon.plus size={15} strokeWidth={2.5} />
          {tab === 'Expenses' ? 'Add Transaction' : 'Add Income'}
        </button>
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
