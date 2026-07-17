import { useState, useEffect, useMemo } from 'react'
import { motion } from 'motion/react'
import { get, post, del } from '../api/client.js'
import { fmtINR, fmtINRCompact, fmtDate, fmtMonthKey, monthKeyNow } from '../utils/formatters.js'
import { ACCOUNTS } from '../utils/constants.js'
import {
  Card, CardTitle, Modal, Badge,
  FormField, PInput, PSelect, Btn, DataTable, SubTabs,
} from '../components/ui.jsx'
import { Icon } from '../components/icons.jsx'
import { PageHero, HeroStatStrip, SectionHeader } from '../components/PageHero.jsx'

const INCOME_CATEGORIES = ['Paycheck', 'From Friends', 'Cashback', 'Dividend', 'Investment Return']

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

// ─── Modal ────────────────────────────────────────────────────────────────
function IncomeModal({ open, onClose, onSave, initial }) {
  const empty = { date: new Date().toISOString().slice(0, 10), description: '', category: 'Paycheck', amount: '', account: 'HDFC' }
  const [form, setForm] = useState(empty)
  const [accSearch, setAccSearch] = useState('')

  useEffect(() => {
    setForm(initial ? { ...initial, amount: String(initial.amount), account: initial.account ?? 'HDFC' } : empty)
    setAccSearch('')
  }, [open, initial])

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const valid = form.date && form.description.trim() && +form.amount > 0

  const handleSave = () => {
    if (!valid) return
    onSave({ ...form, amount: +form.amount })
    onClose()
  }
  const filteredAccounts = accSearch.trim()
    ? ACCOUNTS.filter(a => a.toLowerCase().includes(accSearch.toLowerCase()))
    : ACCOUNTS

  return (
    <Modal open={open} onClose={onClose} title={initial ? 'Edit income' : 'Add income'}>
      <FormField label="Date">
        <PInput type="date" value={form.date} onChange={e => set('date', e.target.value)} />
      </FormField>
      <FormField label="Description">
        <PInput value={form.description} onChange={e => set('description', e.target.value)} placeholder="e.g. Monthly Salary" />
      </FormField>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <FormField label="Category">
          <PSelect value={form.category} onChange={e => set('category', e.target.value)} options={INCOME_CATEGORIES} />
        </FormField>
        <FormField label="Amount (₹)">
          <PInput type="number" value={form.amount} onChange={e => set('amount', e.target.value)} placeholder="0" />
        </FormField>
      </div>
      <FormField label="Income Destination">
        <PInput
          value={accSearch || (!ACCOUNTS.includes(form.account) ? form.account : '')}
          onChange={e => { setAccSearch(e.target.value); set('account', e.target.value || 'HDFC') }}
          placeholder={`Selected: ${form.account} — type to filter or enter custom`}
        />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {filteredAccounts.map(acc => {
            const selected = form.account === acc
            return (
              <button key={acc} type="button"
                onClick={() => { set('account', acc); setAccSearch('') }}
                style={{
                  padding: '5px 12px', borderRadius: 20, border: '1.5px solid',
                  borderColor: selected ? 'var(--accent)' : 'var(--border)',
                  background: selected ? 'var(--accent)' : 'transparent',
                  color: selected ? '#fff' : 'var(--text-2)',
                  fontWeight: 600, fontSize: 12, cursor: 'pointer', transition: 'all 0.13s',
                }}
              >{acc}</button>
            )
          })}
          {accSearch.trim() && !ACCOUNTS.some(a => a.toLowerCase() === accSearch.toLowerCase()) && (
            <button type="button"
              onClick={() => { set('account', accSearch.trim()); setAccSearch('') }}
              style={{
                padding: '5px 12px', borderRadius: 20, border: '1.5px dashed var(--accent)',
                background: 'rgba(75,106,224,0.07)', color: 'var(--accent)',
                fontWeight: 600, fontSize: 12, cursor: 'pointer',
              }}
            >+ Use "{accSearch.trim()}"</button>
          )}
        </div>
      </FormField>
      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 6 }}>
        <Btn variant="ghost2" onClick={onClose}>Cancel</Btn>
        <Btn onClick={handleSave} disabled={!valid}>{initial ? 'Update' : 'Add income'}</Btn>
      </div>
    </Modal>
  )
}

// ─── Mono source ticker ───────────────────────────────────────────────────
function SourceTicker({ items }) {
  if (!items.length) return null
  const total = items.reduce((s, x) => s + x.total, 0)
  return (
    <div style={{
      borderRadius: 20,
      border: '1px solid var(--border)',
      background: '#fff',
      overflow: 'hidden',
      boxShadow: 'var(--shadow-xs)',
    }}>
      <div style={{
        padding: '14px 22px',
        borderBottom: '1px solid var(--border-soft)',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap',
      }}>
        <span className="mono" style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.24em', color: 'var(--text-2)', textTransform: 'uppercase' }}>
          ACTIVE SOURCES
        </span>
        <span className="font-display" style={{ fontSize: 18, fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.022em' }}>
          {fmtINR(total)} total
        </span>
      </div>
      <div style={{ display: 'flex', overflowX: 'auto' }}>
        {items.map((c, i) => {
          const pct = total > 0 ? (c.total / total) * 100 : 0
          return (
            <div key={c.cat} style={{
              padding: '18px 22px',
              borderRight: i < items.length - 1 ? '1px solid var(--border-soft)' : 'none',
              minWidth: 180, flexShrink: 0,
              position: 'relative',
            }}>
              <Badge category={c.cat} />
              <div className="font-display" style={{
                marginTop: 10, fontSize: 22, fontWeight: 800,
                color: 'var(--text)', letterSpacing: '-0.025em', lineHeight: 1.05,
              }}>
                {fmtINRCompact(c.total)}
              </div>
              <div className="mono" style={{
                marginTop: 4, fontSize: 11, fontWeight: 600, color: 'var(--text-2)', letterSpacing: '0.06em',
              }}>
                {pct.toFixed(1)}% share
              </div>
              <div style={{
                position: 'absolute', left: 22, right: 22, bottom: 12,
                height: 3, borderRadius: 999, background: 'var(--surface-3)', overflow: 'hidden',
              }}>
                <div style={{
                  width: `${pct}%`, height: '100%', borderRadius: 999,
                  background: 'linear-gradient(90deg, var(--accent), var(--success))',
                }} />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ─── Annual view ───────────────────────────────────────────────────────────
function AnnualView({ income, fy, setFy }) {
  const months = fyMonths(fy)
  const byMonth = months.map(mk => ({
    mk,
    total: income.filter(i => i.date?.startsWith(mk)).reduce((s, i) => s + i.amount, 0),
  }))
  const fyTotal = byMonth.reduce((s, m) => s + m.total, 0)
  const maxMonth = Math.max(...byMonth.map(m => m.total), 1)
  const activeMonths = byMonth.filter(m => m.total > 0).length

  const fyIncome = income.filter(i => months.includes(i.date?.slice(0, 7)))
  const byCat = INCOME_CATEGORIES.map(c => ({
    cat: c,
    total: fyIncome.filter(i => i.category === c).reduce((s, i) => s + i.amount, 0),
  })).filter(c => c.total > 0).sort((a, b) => b.total - a.total)

  const availableFYs = [...new Set(income.map(i => getFY(i.date)))].sort((a, b) => b - a)
  const fyOptions = availableFYs.length
    ? availableFYs.map(f => ({ value: String(f), label: fyLabel(f) }))
    : [{ value: String(fy), label: fyLabel(fy) }]

  return (
    <>
      <PageHero
        eyebrow={`${fyLabel(fy)} · Apr ${fy} – Mar ${fy + 1}`}
        title={<>A year of<br />paychecks & wins.</>}
        subtitle="Roll up your earnings across the Indian financial year, by month and by source."
        pod={
          <HeroStatStrip items={[
            { label: 'FY total',  value: fmtINRCompact(fyTotal),  accent: 'var(--success)' },
            { label: 'Monthly avg', value: fmtINRCompact(activeMonths ? fyTotal / activeMonths : 0), accent: 'var(--accent)' },
            { label: 'Sources',   value: String(byCat.length),    accent: 'var(--text)' },
          ]} />
        }
        chips={
          <div style={{ minWidth: 200 }}>
            <PSelect value={String(fy)} onChange={e => setFy(parseInt(e.target.value))} options={fyOptions} />
          </div>
        }
      />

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
        <section>
          <SectionHeader eyebrow="Where it came from" title={`${fyLabel(fy)} by source`} />
          <SourceTicker items={byCat} />
        </section>
      )}
    </>
  )
}

// ─── Main ─────────────────────────────────────────────────────────────────
export default function Income() {
  const [income, setIncome] = useState([])
  const [loading, setLoading] = useState(true)
  const [modal, setModal] = useState(false)
  const [editing, setEditing] = useState(null)

  const [tab, setTab] = useState('Monthly')
  const [monthFilter, setMonthFilter] = useState(monthKeyNow())
  const [catFilter, setCatFilter] = useState('')
  const [fy, setFy] = useState(getFY(new Date()))

  const load = () => {
    setLoading(true)
    get('/income').then(setIncome).catch(() => {}).finally(() => setLoading(false))
  }
  useEffect(() => { load() }, [])

  const availableMonths = useMemo(
    () => [...new Set(income.map(i => i.date?.slice(0, 7)).filter(Boolean))].sort().reverse(),
    [income]
  )

  const filtered = income.filter(i =>
    (!monthFilter || i.date?.startsWith(monthFilter)) &&
    (!catFilter || i.category === catFilter)
  )
  const filteredTotal = filtered.reduce((s, i) => s + i.amount, 0)
  const thisMonthKey = monthKeyNow()
  const thisMonthIncome = income.filter(i => i.date?.startsWith(thisMonthKey)).reduce((s, i) => s + i.amount, 0)

  const byCategory = INCOME_CATEGORIES.map(cat => ({
    cat, total: filtered.filter(i => i.category === cat).reduce((s, i) => s + i.amount, 0),
  })).filter(c => c.total > 0).sort((a, b) => b.total - a.total)

  const addIncome    = async (form) => { await post('/income', form); load() }
  const deleteIncome = async (id)   => { await del(`/income/${id}`); load() }

  if (tab === 'Annual (FY)') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 40, minWidth: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <SubTabs tabs={['Monthly', 'Annual (FY)']} active={tab} onChange={setTab} />
          <Btn onClick={() => { setEditing(null); setModal(true) }}>
            <Icon.plus size={14} strokeWidth={2.4} /> Add income
          </Btn>
        </div>
        <AnnualView income={income} fy={fy} setFy={setFy} />
        <IncomeModal open={modal} onClose={() => setModal(false)}
          onSave={editing ? async (form) => { await post(`/income/${editing.id}`, form); load() } : addIncome}
          initial={editing} />
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 40, minWidth: 0 }}>

      <PageHero
        eyebrow={`${fmtMonthKey(monthFilter || monthKeyNow())} · ${filtered.length} entries`}
        title={<>Income, accounted<br />in full.</>}
        subtitle="Every credit, salary, refund and dividend — tracked in one place. The view you want for tax time, lending decisions, or just bragging."
        pod={
          <HeroStatStrip items={[
            { label: 'Filtered',   value: fmtINRCompact(filteredTotal), accent: 'var(--success)' },
            { label: 'This month', value: fmtINRCompact(thisMonthIncome), accent: 'var(--accent)' },
            { label: 'Sources',    value: String(byCategory.length), accent: 'var(--text)' },
          ]} />
        }
        chips={
          <>
            <SubTabs tabs={['Monthly', 'Annual (FY)']} active={tab} onChange={setTab} />
            <Btn onClick={() => { setEditing(null); setModal(true) }}>
              <Icon.plus size={14} strokeWidth={2.4} /> Add income
            </Btn>
          </>
        }
      />

      {byCategory.length > 0 && (
        <section>
          <SectionHeader eyebrow="By source" title="What's earning, where" />
          <SourceTicker items={byCategory} />
        </section>
      )}

      <section>
        <SectionHeader eyebrow="Filter the ledger" title="Entries"
          action={
            <span className="mono" style={{ fontSize: 12, color: 'var(--text-2)', letterSpacing: '0.06em' }}>
              <strong style={{ color: 'var(--text)', fontWeight: 700 }}>{fmtINR(filteredTotal)}</strong> visible
            </span>
          } />

        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 16 }}>
          <div style={{ minWidth: 180 }}>
            <PSelect value={monthFilter} onChange={e => setMonthFilter(e.target.value)}
              options={[{ value: '', label: 'All months' }, ...availableMonths.map(m => ({ value: m, label: fmtMonthKey(m) }))]} />
          </div>
          <div style={{ minWidth: 180 }}>
            <PSelect value={catFilter} onChange={e => setCatFilter(e.target.value)}
              options={[{ value: '', label: 'All sources' }, ...INCOME_CATEGORIES.map(c => ({ value: c, label: c }))]} />
          </div>
        </div>

        {loading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {[1, 2, 3].map(i => <div key={i} className="skeleton" style={{ height: 56, borderRadius: 14 }} />)}
          </div>
        ) : (
          <DataTable isEmpty={filtered.length === 0} emptyMsg="No income entries match these filters"
            columns={[
              { label: 'Date' }, { label: 'Description' }, { label: 'Category' },
              { label: 'Account' }, { label: 'Amount', align: 'right' }, { label: '' },
            ]}>
            {filtered.map(row => (
              <IncomeRow key={row.id} row={row}
                onEdit={() => { setEditing(row); setModal(true) }}
                onDelete={() => deleteIncome(row.id)} />
            ))}
          </DataTable>
        )}
      </section>

      <IncomeModal open={modal} onClose={() => setModal(false)}
        onSave={editing ? async (form) => { await post(`/income/${editing.id}`, form); load() } : addIncome}
        initial={editing} />
    </div>
  )
}

function IncomeRow({ row, onEdit, onDelete }) {
  const [hov, setHov] = useState(false)
  const acc = row.account ?? 'HDFC'
  const accLower = acc.toLowerCase()
  const accStyle = accLower.includes('sbi')
    ? { background: '#e8f4fd', color: '#1a5c8a' }
    : accLower.includes('cc') || accLower.includes('card') || accLower.includes('amex') || accLower.includes('scapia')
      ? { background: '#fff4e6', color: '#b45309' }
      : { background: '#eef1ff', color: '#3349b3' }
  return (
    <tr onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{ borderBottom: '1px solid var(--border-soft)', background: hov ? 'var(--surface-2)' : '#fff', transition: 'background 0.18s var(--ease-liquid)' }}>
      <td className="mono" style={{ padding: '12px 18px', fontSize: 12, color: 'var(--text-2)', whiteSpace: 'nowrap', letterSpacing: '0.02em' }}>{fmtDate(row.date)}</td>
      <td style={{ padding: '12px 18px', fontSize: 14, color: 'var(--text)', fontWeight: 500, letterSpacing: '-0.005em' }}>{row.description}</td>
      <td style={{ padding: '12px 18px' }}><Badge category={row.category} /></td>
      <td style={{ padding: '12px 18px' }}>
        <span style={{
          padding: '3px 10px', borderRadius: 8, fontSize: 12, fontWeight: 700,
          ...accStyle,
        }}>{acc}</span>
      </td>
      <td className="mono" style={{ padding: '12px 18px', textAlign: 'right', fontSize: 15, fontWeight: 700, color: 'var(--success)', whiteSpace: 'nowrap', letterSpacing: '-0.005em' }}>+{fmtINR(row.amount)}</td>
      <td style={{ padding: '11px 14px', minWidth: 120 }}>
        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', opacity: hov ? 1 : 0, transition: 'opacity 0.18s' }}>
          <Btn size="sm" variant="ghost" onClick={onEdit}>Edit</Btn>
          <Btn size="sm" variant="danger" onClick={onDelete}>Del</Btn>
        </div>
      </td>
    </tr>
  )
}
