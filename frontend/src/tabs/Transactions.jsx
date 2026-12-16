import { useState, useEffect, useMemo, useRef } from 'react'
import { Icon3D } from '../components/Icon3D.jsx'
import { CategoryIcon } from '../components/Icon3D.jsx'
import { motion, AnimatePresence } from 'motion/react'
import { useExpenses } from '../hooks/useExpenses.js'
import { ExpenseTable } from '../components/expenses/ExpenseTable.jsx'
import { AddExpenseModal } from '../components/expenses/AddExpenseModal.jsx'
import { SelfTransferModal } from '../components/expenses/SelfTransferModal.jsx'
import { AmountInput } from '../components/AmountInput.jsx'
import { get, post, put, del } from '../api/client.js'
import { fmtINR, fmtINRCompact, fmtDate, fmtMonthKey, monthKeyNow } from '../utils/formatters.js'
import {
  Modal, Badge, DataTable,
  FormField, PInput, PSelect, Btn, useBreakpoint, IconBtn, WideActionBtn, SubTabs,
} from '../components/ui.jsx'
import { CardsView } from '../components/cards/CardsView.jsx'
import { PageHero } from '../components/PageHero.jsx'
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
          <Icon3D name="tile_settings" size={56} style={{ margin: '0 auto 12px' }} />
          <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--text)', marginBottom: 6 }}>No income categories yet</div>
          <div style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.6, marginBottom: 20 }}>Money can't come in without a label. Add a couple in Settings first.</div>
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
            <FormField label="Amount (₹)"><AmountInput value={form.amount} onChange={e => set('amount', e.target.value)} /></FormField>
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
                      style={{ position: 'absolute', inset: '0 auto 0 0', background: '#8fa89b', borderRadius: 8 }} />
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
        <div className="chip-strip">
          {byCat.map(c => {
            const color = getCategoryColor(c.cat)
            return (
              <div key={c.cat} style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderRadius: 16, background: 'var(--surface)', border: '1px solid var(--border)' }}>
                <CategoryIcon category={c.cat} size={32} />
                <div>
                  <div style={{ fontSize: 11, color: '#6c6e6d', fontWeight: 500, whiteSpace: 'nowrap' }}>{c.cat}</div>
                  <div className="mono" style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--accent-deep)', whiteSpace: 'nowrap' }}>{fmtINR(c.total)}</div>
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
    <div className="chip-strip">
      {breakdown.slice(0, 8).map(c => {
        const amt = c.total ?? c.amount ?? 0
        const color = getCategoryColor(c.category)
        const isActive = (activeCat ?? '').split('|').includes(c.category)
        return (
          <button key={c.category} onClick={() => onSelect(c.category)} type="button"
            style={{
              flexShrink: 0, display: 'flex', alignItems: 'center', gap: 10,
              padding: '10px 14px', borderRadius: 16, border: 'none', cursor: 'pointer',
              background: isActive ? `${color}22` : 'var(--surface)',
              outline: isActive ? `1.5px solid ${color}` : '1px solid var(--border)',
              outlineOffset: -1, transition: 'all 0.2s',
            }}>
            <CategoryIcon category={c.category} size={32} />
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
/** Card dues next to the bank balances; the arrow opens the per-card view. */
function DuesChip({ cards, onOpen }) {
  // Headline = everything owed on the cards (bank's "total outstanding"); the line below says what's due next.
  const owed = cards.reduce((t, c) => t + c.outstanding, 0)
  const due = cards.reduce((t, c) => t + c.billed_due, 0)
  const next = cards.filter(c => c.status !== 'paid').sort((a, b) => a.due_date.localeCompare(b.due_date))[0]
  const late = cards.some(c => c.status === 'overdue')
  const when = next ? `${next.label} due ${new Date(`${next.due_date}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : 'Nothing due'
  return (
    <button type="button" onClick={onOpen} style={{
      flex: '1 1 150px', minWidth: 0, display: 'flex', alignItems: 'center', gap: 10, padding: '11px 14px', borderRadius: 12,
      cursor: 'pointer', textAlign: 'left', background: 'var(--surface-2)', border: '1px solid var(--border)', color: 'inherit',
    }}>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
        <span style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--text-2)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Card dues</span>
        <span className="mono" style={{ fontSize: 17, fontWeight: 800, letterSpacing: '-0.01em', whiteSpace: 'nowrap', color: late ? 'var(--danger)' : 'var(--text)' }}>{fmtINR(owed)}</span>
        <span style={{ fontSize: 11, color: 'var(--text-2)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{due > 0 ? `${fmtINR(due)} · ` : ''}{when}</span>
      </div>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--text-2)', flexShrink: 0 }}><path d="M9 6l6 6-6 6" /></svg>
    </button>
  )
}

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
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ position: 'relative' }}>
        <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-3)', pointerEvents: 'none', display: 'inline-flex' }}>
          <Icon.search size={15} strokeWidth={2} />
        </span>
        <PInput value={filters.q ?? ''} onChange={e => onChange({ ...filters, q: e.target.value || undefined })}
          placeholder="Search transactions…" style={{ paddingLeft: 36 }} />
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <PSelect value={filters.month ?? ''} onChange={e => onChange({ ...filters, month: e.target.value || undefined })}
          style={{ flex: '1 1 140px' }} multiple
          options={[{ value: '', label: 'All months' }, ...months.map(m => ({ value: m, label: fmtMonthKey(m) }))]} />
        <PSelect value={filters.category ?? ''} onChange={e => onChange({ ...filters, category: e.target.value || undefined })}
          style={{ flex: '1 1 140px' }} multiple
          options={[{ value: '', label: 'All categories' }, ...categories.map(c => ({ value: c, label: c }))]} />
        <PSelect value={filters.mode ?? ''} onChange={e => onChange({ ...filters, mode: e.target.value || undefined })}
          style={{ flex: '1 1 130px' }} multiple
          options={[{ value: '', label: 'All modes' }, ...paymentModes.map(m => ({ value: m, label: m }))]} />
      </div>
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
          <CategoryIcon category={row.category} size={26} />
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
        <CategoryIcon category={row.category} size={38} />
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
export default function Transactions({ setPage: setAppPage }) {
  // Unified = income + expenses in one ledger; Separated = the classic split.
  const [tab, setTab]         = useState('Unified')
  const [sepTab, setSepTab]   = useState('Expenses')
  const unified = tab === 'Unified'
  const separated = tab === 'Separated'
  // Card dues under the bank balances; its arrow opens the Cards view in place of the ledger.
  const [cardsTab, setCardsTab] = useState(false)
  const [dues, setDues] = useState(null)
  useEffect(() => { get('/dues').then(setDues).catch(() => {}) }, [])
  const showLedger = !cardsTab && (unified || (separated && sepTab === 'Expenses'))

  // ── Expenses state ──
  const [expFilters, setExpFilters] = useState({ month: monthKeyNow() })
  const [expModalOpen, setExpModal] = useState(false)
  const [editing, setEditing]       = useState(null)
  const [months, setMonths]         = useState([])
  const [summary, setSummary]       = useState(null)
  const [page, setPage]             = useState(1)
  const { rows, total: expTotal, loading: expLoading, addExpense, updateExpense, deleteExpense, reload: reloadExpenses } =
    useExpenses({ ...expFilters, include_income: unified ? 1 : undefined, page, limit: 50 })

  // ── Income state ──
  const [income, setIncome]         = useState([])
  const [incLoading, setIncLoading] = useState(true)
  const [incModal, setIncModal]     = useState(false)
  const [incEditing, setIncEditing] = useState(null)
  const [fy, setFy]                 = useState(getFY(new Date()))
  const [monthFilter, setMonthFilter] = useState(monthKeyNow())
  const [catFilter, setCatFilter]   = useState('')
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
      const row = d?.balances ?? (d?.rows ?? [])[0] ?? {}
      setBankBal({ primary: row.account_bal ?? null, secondary: row.sbi_bal ?? null })
    }).catch(() => {})
  }

  const loadIncome = () => {
    setIncLoading(true)
    get('/income').then(setIncome).catch(() => {}).finally(() => setIncLoading(false))
  }

  useEffect(() => { loadIncome() }, [])
  // Re-fetch when transactions change, so a newly used month shows up in the filter.
  useEffect(() => {
    get('/analytics/available-months').then(setMonths).catch(() => {})
  }, [rows, income])

  // Refresh bank balances whenever the expense set changes (add / edit / delete
  // / income change all reload `rows`), so the figures stay live.
  useEffect(loadBankBalances, [rows])

  const loadSummary = () => {
    // Category totals are per month: none when several months are picked.
    if (expFilters.month && !expFilters.month.includes('|')) get(`/analytics/summary/${expFilters.month}`).then(setSummary).catch(() => {})
    else setSummary(null)
  }
  useEffect(loadSummary, [expFilters.month])

  const refreshAfterIncomeChange = () => { loadIncome(); reloadExpenses(); loadSummary() }

  // ── Expenses derived ──
  const totalPages = Math.ceil(expTotal / 50)
  const outRows    = rows.filter(r => r.row_type !== 'income' && r.row_type !== 'self_transfer')
  const rowsTotal  = outRows.reduce((s, r) => s + r.amount, 0)
  const inTotal    = rows.filter(r => r.row_type === 'income').reduce((s, r) => s + r.amount, 0)
  const breakdown  = summary?.category_breakdown ?? []
  const monthTotal = summary?.total_expense ?? rowsTotal

  // ── Income derived ──
  const availableIncomeMonths = useMemo(
    () => [...new Set(income.map(i => i.date?.slice(0, 7)).filter(Boolean))].sort().reverse(),
    [income]
  )
  const filteredIncome = income.filter(i =>
    (!monthFilter || monthFilter.split('|').includes(i.date?.slice(0, 7))) && (!catFilter || catFilter.split('|').includes(i.category))
  )
  const filteredTotal = filteredIncome.reduce((s, i) => s + i.amount, 0)
  const byCategory = Object.entries(
    filteredIncome.reduce((acc, i) => { acc[i.category] = (acc[i.category] ?? 0) + i.amount; return acc }, {}),
  ).map(([cat, total]) => ({ cat, total })).filter(c => c.total > 0).sort((a, b) => b.total - a.total)

  const avgTxn = outRows.length ? rowsTotal / outRows.length : 0

  const addIncome    = async (form) => { await post('/income', form); refreshAfterIncomeChange() }
  const deleteIncome = async (id)   => { await del(`/income/${id}`); refreshAfterIncomeChange() }

  const openExpAdd    = () => { setEditing(null); setExpModal(true) }
  // Each ledger row type has its own table, so edit/delete must go to its own
  // endpoint — a self-transfer id is NOT an expense id.
  const [stEditing, setStEditing] = useState(null)
  const openExpEdit   = (row) => {
    if (row.row_type === 'income') { setIncEditing(row); setIncModal(true); return }
    if (row.row_type === 'self_transfer') { setStEditing(row); return }
    setEditing(row); setExpModal(true)
  }
  const openIncAdd    = () => { setIncEditing(null); setIncModal(true) }
  const handleRowDelete = async (id, row) => {
    if (row?.row_type === 'income') return deleteIncome(id)
    if (row?.row_type === 'self_transfer') { await del(`/self-transfers/${id}`); reloadExpenses(); return }
    return deleteExpense(id)
  }
  const handleExpSave = async (body) => {
    if (editing) await updateExpense(editing.id, body)
    else await addExpense(body)
  }

  // ─── Add pills: one action per flow direction ──────────────────────────
  const pill = (primary) => ({
    display: 'inline-flex', alignItems: 'center', gap: 6,
    padding: '9px 16px', borderRadius: 999, border: 'none', cursor: 'pointer',
    fontSize: 13.5, fontWeight: 700, letterSpacing: '-0.01em', whiteSpace: 'nowrap',
    background: primary ? 'var(--accent)' : 'var(--surface)',
    color: primary ? 'var(--on-accent)' : 'var(--success)',
    boxShadow: primary ? 'var(--shadow-sm)' : 'inset 0 0 0 1.5px var(--border)',
  })
  const AddPills = ({ floating = false }) => (
    <div style={{
      display: 'inline-flex', gap: 8,
      ...(floating ? { position: 'fixed', bottom: 'calc(80px + var(--safe-bottom))', left: '50%', transform: 'translateX(-50%)', zIndex: 150, padding: 6, borderRadius: 999, background: 'var(--bg-blur)', backdropFilter: 'blur(14px)', WebkitBackdropFilter: 'blur(14px)', boxShadow: 'var(--shadow-lg)' } : {}),
    }}>
      <button type="button" onClick={openExpAdd} style={pill(true)}><Icon.plus size={14} strokeWidth={2.5} /> Expense</button>
      <button type="button" onClick={openIncAdd} style={pill(false)}><Icon.plus size={14} strokeWidth={2.5} /> Income</button>
    </div>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, minWidth: 0 }}>

      {/* ── Page header (shared hero, like every other page) ── */}
      <PageHero
        title={cardsTab ? <>Plastic, with receipts.</> : unified ? <>The scene of the crime.</> : sepTab === 'Expenses' ? <>Where it all went.</> : <>Where it came from.</>}
        subtitle={cardsTab ? 'Every card on its own clock: what the last statement wants, what you have piled on since, and when the bank comes knocking.'
          : unified ? 'Every rupee in and out, with your bank balance keeping score after each one.'
          : sepTab === 'Expenses' ? 'Every spend, in order, with the bank balance quietly judging each one.'
          : 'Salary, refunds, dividends, and that one friend who finally paid you back.'}
        pod={!bp.isMobile ? <AddPills /> : null}
      />
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        {!cardsTab && <SubTabs tabs={['Unified', 'Separated']} active={tab} onChange={t => { setTab(t); setPage(1) }} />}
        {cardsTab && <Btn variant="ghost" onClick={() => setCardsTab(false)}>← Back to ledger</Btn>}
        {!cardsTab && separated && <SubTabs tabs={['Expenses', 'Income']} active={sepTab} onChange={t => { setSepTab(t); setPage(1) }} />}
        {!cardsTab && separated && sepTab === 'Income' && <SubTabs tabs={['Monthly', 'Annual (FY)']} active={incomeTab} onChange={setIncomeTab} />}
      </div>

      {/* ════════════════ EXPENSES TAB ════════════════ */}
      <AnimatePresence mode="wait">
        {showLedger && (
          <motion.div key={unified ? 'all' : 'exp'} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

            {/* Category chips */}
            {breakdown.length > 0 && (
              <CategoryChips breakdown={breakdown} total={monthTotal}
                activeCat={expFilters.category}
                onSelect={cat => setExpFilters(f => {
                  const cur = (f.category ?? '').split('|').filter(Boolean)
                  const next = cur.includes(cat) ? cur.filter(c => c !== cat) : [...cur, cat]
                  return { ...f, category: next.join('|') || undefined }
                })} />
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
                  {unified ? 'Ledger' : 'Ledger Statement'}
                </span>
                {unified ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 12.5, color: 'var(--text-2)' }}>
                    In: <strong style={{ color: 'var(--success)' }}>{fmtINR(inTotal)}</strong>
                  </span>
                  <span style={{ fontSize: 12.5, color: 'var(--text-2)' }}>
                    Out: <strong style={{ color: 'var(--text)' }}>{fmtINR(rowsTotal)}</strong>
                  </span>
                  <span style={{ fontSize: 12.5, color: 'var(--text-2)' }}>
                    Net: <strong style={{ color: inTotal - rowsTotal >= 0 ? 'var(--success)' : 'var(--danger)' }}>{inTotal - rowsTotal >= 0 ? '+' : '−'}{fmtINR(Math.abs(inTotal - rowsTotal))}</strong>
                  </span>
                </div>
                ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 12.5, color: 'var(--text-2)' }}>
                    Total Spent: <strong style={{ color: 'var(--text)' }}>{fmtINR(rowsTotal)}</strong>
                  </span>
                  {outRows.length > 0 && (
                    <span style={{ fontSize: 12.5, color: 'var(--text-2)' }}>
                      Avg Transaction: <strong style={{ color: 'var(--text)' }}>{fmtINR(avgTxn)}</strong>
                    </span>
                  )}
                </div>
                )}
              </div>

              {/* Current bank balances — live across income + expenses */}
              {(bankBal.primary != null || bankBal.secondary != null || dues?.cards?.length > 0) && (
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', padding: bp.isMobile ? '12px 14px' : '14px 24px', borderBottom: '1px solid var(--border)' }}>
                  {bankBal.primary != null && <BankChip label={primaryBank} value={bankBal.primary} />}
                  {bankBal.secondary != null && <BankChip label={secondaryBank} value={bankBal.secondary} />}
                  {dues?.cards?.length > 0 && <DuesChip cards={dues.cards} onOpen={() => setCardsTab(true)} />}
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
                <ExpenseTable rows={rows} loading={expLoading} onEdit={openExpEdit} onDelete={handleRowDelete} primaryBank={primaryBank} secondaryBank={secondaryBank} creditGroups={settings.credit_groups || []} />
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
        {cardsTab && <CardsView key="cards" setPage={setAppPage} />}

        {!cardsTab && separated && sepTab === 'Income' && (
          <motion.div key="inc" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

            {incomeTab === 'Annual (FY)' ? (
              <AnnualView income={income} fy={fy} setFy={setFy} />
            ) : (
              <>
                {/* By source chips */}
                {byCategory.length > 0 && (
                  <div className="chip-strip">
                    {byCategory.map(c => {
                      const color = getCategoryColor(c.cat)
                      return (
                        <button key={c.cat} onClick={() => setCatFilter(f => { const cur = f.split('|').filter(Boolean); return (cur.includes(c.cat) ? cur.filter(x => x !== c.cat) : [...cur, c.cat]).join('|') })} type="button"
                          style={{
                            flexShrink: 0, display: 'flex', alignItems: 'center', gap: 10,
                            padding: '10px 14px', borderRadius: 16, border: 'none', cursor: 'pointer',
                            background: catFilter.split('|').includes(c.cat) ? `${color}22` : 'var(--surface)',
                            outline: catFilter.split('|').includes(c.cat) ? `1.5px solid ${color}` : '1px solid var(--border)',
                            outlineOffset: -1, transition: 'all 0.2s',
                          }}>
                          <CategoryIcon category={c.cat} size={32} />
                          <div style={{ textAlign: 'left' }}>
                            <div style={{ fontSize: 11, color: 'var(--text-2)', fontWeight: 500, whiteSpace: 'nowrap' }}>{c.cat}</div>
                            <div className="mono" style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--accent-deep)', whiteSpace: 'nowrap' }}>{fmtINR(c.total)}</div>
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
                      Total: <strong style={{ color: 'var(--accent-deep)' }}>{fmtINR(filteredTotal)}</strong>
                    </span>
                  </div>

                  {/* Income filters */}
                  <div style={{ padding: bp.isMobile ? '12px 14px' : '12px 20px', borderBottom: '1px solid var(--border)', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <PSelect value={monthFilter} onChange={e => setMonthFilter(e.target.value)} style={{ flex: '1 1 140px' }} multiple
                      options={[{ value: '', label: 'All months' }, ...availableIncomeMonths.map(m => ({ value: m, label: fmtMonthKey(m) }))]} />
                    <PSelect value={catFilter} onChange={e => setCatFilter(e.target.value)} style={{ flex: '1 1 140px' }} multiple
                      options={[{ value: '', label: 'All sources' }, ...[...new Set(income.map(i => i.category).filter(Boolean))].sort().map(c => ({ value: c, label: c }))]} />
                  </div>

                  <div style={{ padding: bp.isMobile ? '12px 14px' : 0 }}>
                    {incLoading ? <TransactionIncomeSkeleton rows={5} /> : (filteredIncome.length === 0 ? (
                      <div style={{ padding: '48px 20px', textAlign: 'center', color: 'var(--text-3)', fontSize: 14 }}>No income matches these filters. Story of our lives.</div>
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

      {/* ── Add pills (mobile, floating) ── */}
      {bp.isMobile && <AddPills floating />}

      {/* Modals */}
      <SelfTransferModal open={!!stEditing} initial={stEditing} onClose={() => setStEditing(null)}
        onSaved={() => { setStEditing(null); reloadExpenses() }} />
      <AddExpenseModal open={expModalOpen} onClose={() => setExpModal(false)} onSave={handleExpSave} initial={editing} />
      <IncomeModal open={incModal} onClose={() => setIncModal(false)}
        onSave={incEditing
          ? async (form) => { await put(`/income/${incEditing.id}`, form); refreshAfterIncomeChange() }
          : addIncome}
        initial={incEditing} />
    </div>
  )
}
