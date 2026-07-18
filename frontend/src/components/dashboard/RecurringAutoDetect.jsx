import { useEffect, useMemo, useState, useCallback } from 'react'
import { get, post, put, del } from '../../api/client.js'
import { Card, CardTitle, Btn, Modal, PInput, PSelect, useBreakpoint } from '../ui.jsx'
import { PageLoader } from '../WalletLoader.jsx'
import { AmountInput } from '../../components/AmountInput.jsx'
import { Icon } from '../icons.jsx'
import { PAYMENT_MODES, CATEGORIES_LIST } from '../../utils/constants.js'

function fmtINR(n) { return '₹' + new Intl.NumberFormat('en-IN').format(Math.round(n ?? 0)) }
function monthKey(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2,'0')}` }

// Categories that are inherently variable/discretionary — never treat as recurring
const SKIP_CATEGORIES = new Set([
  'Petrol', 'Grocery', 'Groceries', 'Date', 'For Others', 'For Me', 'Eve Snacks',
  'Lunch', 'Food', 'Shopping', 'Entertainment', 'Travel',
])

// Name patterns that are clearly non-recurring (variable spend)
const SKIP_PATTERNS = [
  /\bblinkit\b/i, /\bswiggy\b/i, /\bzomato\b/i, /\bbig ?basket\b/i, /\bzepto\b/i,
  /\bpetrol\b/i, /\bfuel\b/i, /\bnayara\b/i, /\bhpcl\b/i, /\biocl\b/i, /\bbpcl\b/i,
  /\bgift\b/i, /\bdate\b/i, /\bkfc\b/i, /\bmcdonald\b/i, /\bdomino\b/i, /\bpizza\b/i,
  /\bamazon\b/i, /\bflipcart\b/i, /\bmyntra\b/i, /\binstamart\b/i, /\bgrocer\b/i,
  /\bvegetab\b/i, /\bdmart\b/i, /\bd mart\b/i,
]

function normalize(desc) {
  return (desc || '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\b(india|pvt|ltd|pvt ltd|limited|llc|corp|inc|services|technologies)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ').slice(0, 3).join(' ')
    .slice(0, 36)
}

/**
 * Auto-detect: same (normalized description + amount within 10%) appearing in
 * ≥ 2 distinct months across the last `lookbackMonths` months.
 * Skips discretionary/variable categories and known non-recurring merchants.
 */
function detectRecurring(expenses, lookbackMonths = 4) {
  if (!expenses?.length) return []

  // Group by name+amount-bucket (10% tolerance)
  const groups = {}
  for (const r of expenses) {
    // Skip non-recurring categories
    if (SKIP_CATEGORIES.has(r.category)) continue
    const name = normalize(r.description)
    if (!name) continue
    // Skip known non-recurring name patterns
    if (SKIP_PATTERNS.some(re => re.test(r.description || ''))) continue
    // amount bucket: round to nearest 10% step — tighter match for "same amount"
    const bucket = Math.round(r.amount / Math.max(r.amount * 0.10, 1))
    const key = `${name}|${bucket}`
    groups[key] ??= { name, amounts: [], months: new Set(), txns: [] }
    groups[key].amounts.push(r.amount)
    groups[key].months.add(r.month_key || (r.date ?? '').slice(0, 7))
    groups[key].txns.push(r)
  }

  const candidates = Object.values(groups)
    .filter(g => g.months.size >= 2)
    .map(g => {
      const avg = g.amounts.reduce((s, v) => s + v, 0) / g.amounts.length
      const monthsArr = Array.from(g.months).sort()
      const lastMo = monthsArr[monthsArr.length - 1]
      const cadence = monthsArr.length >= 3
        ? 'Monthly'
        : 'Likely monthly'
      // Predict next date: same day-of-month as last txn, in current month
      const last = g.txns.slice().sort((a, b) => (a.date < b.date ? 1 : -1))[0]
      const dom = last?.date ? parseInt(last.date.slice(8, 10)) : null
      const next = dom ? predictNext(dom) : null
      return {
        name: g.name.replace(/\b\w/g, c => c.toUpperCase()),
        amount: avg,
        months: monthsArr,
        lastMonth: lastMo,
        cadence,
        nextDate: next,
        category: last?.category || '—',
        mode: last?.payment_mode || '—',
        sample: last?.description || g.name,
      }
    })
    .sort((a, b) => b.amount - a.amount)
  return candidates.slice(0, 10)
}

function predictNext(dom) {
  const today = new Date()
  const m = new Date(today.getFullYear(), today.getMonth(), dom)
  if (m < today) m.setMonth(m.getMonth() + 1)
  return m.toISOString().slice(0, 10)
}

function daysUntil(iso) {
  if (!iso) return null
  const target = new Date(iso); target.setHours(0,0,0,0)
  const today = new Date(); today.setHours(0,0,0,0)
  return Math.round((target - today) / 86400000)
}

/** `active` = the action is already done (paid); reads as settled, not dimmed. */
function RowAction({ label, glyph, onClick, disabled, hoverColor, active }) {
  return (
    <button
      type="button" onClick={onClick} disabled={disabled}
      aria-label={label} title={label} aria-pressed={active || undefined}
      style={{
        width: 28, height: 28, borderRadius: 9, flexShrink: 0,
        border: `1px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
        background: active ? 'var(--accent-light)' : 'var(--surface)',
        color: active ? 'var(--accent-deep)' : 'var(--text-2)',
        cursor: disabled ? 'default' : 'pointer',
        display: 'grid', placeItems: 'center',
        opacity: disabled && !active ? 0.45 : 1,
        transition: 'color 0.15s var(--ease-out), border-color 0.15s var(--ease-out)',
      }}
      onMouseEnter={(e) => { if (!disabled) { e.currentTarget.style.color = hoverColor; e.currentTarget.style.borderColor = hoverColor } }}
      onMouseLeave={(e) => {
        // Must restore the active look, not the default — otherwise merely
        // hovering a paid row wipes its styling until the next re-render.
        e.currentTarget.style.color = active ? 'var(--accent-deep)' : 'var(--text-2)'
        e.currentTarget.style.borderColor = active ? 'var(--accent)' : 'var(--border)'
      }}
    >
      {glyph}
    </button>
  )
}

function EditRecurringModal({ row, onSave, onClose }) {
  const [form, setForm] = useState({
    id: row.id, name: row.name, amount: String(Math.round(row.amount)),
    category: CATEGORIES_LIST.includes(row.category) ? row.category : 'Misc',
    mode: PAYMENT_MODES.includes(row.mode) ? row.mode : 'UPI',
    nextDate: row.nextDate ?? null,
  })
  const [saving, setSaving] = useState(false)
  // PInput forwards the raw event; PSelect emits { target: { value } }.
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }))
  const valid = form.name.trim() && Number(form.amount) > 0

  const submit = async () => {
    if (!valid || saving) return
    setSaving(true)
    try { await onSave(form) } finally { setSaving(false) }
  }

  return (
    <Modal open onClose={onClose} title={row.id ? 'Edit recurring' : 'Save recurring'} width={420}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Labelled label="Name">
          <PInput value={form.name} onChange={set('name')} placeholder="Netflix" />
        </Labelled>
        <Labelled label="Amount (₹)">
          <AmountInput value={form.amount} onChange={set('amount')} />
        </Labelled>
        <Labelled label="Category">
          <PSelect value={form.category} options={CATEGORIES_LIST}
            onChange={set('category')} />
        </Labelled>
        <Labelled label="Payment mode">
          <PSelect value={form.mode} options={PAYMENT_MODES}
            onChange={set('mode')} />
        </Labelled>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 4 }}>
          <Btn variant="ghost2" onClick={onClose}>Cancel</Btn>
          <Btn onClick={submit} disabled={!valid || saving}>{saving ? 'Saving…' : 'Save'}</Btn>
        </div>
      </div>
    </Modal>
  )
}

function Labelled({ label, children }) {
  return (
    <div>
      <div className="eyebrow" style={{ fontSize: 10, marginBottom: 6 }}>{label}</div>
      {children}
    </div>
  )
}

/** Templates are keyed off the same normalisation the detector uses. */
const keyOf = (name) => normalize(name)

// Detected values can be placeholders ('—'); the API validates these fields.
const asTemplate = (row) => ({
  name: row.name,
  amount: Math.round((row.amount + Number.EPSILON) * 100) / 100,
  category: CATEGORIES_LIST.includes(row.category) ? row.category : 'Misc',
  payment_mode: PAYMENT_MODES.includes(row.mode) ? row.mode : 'UPI',
  day_of_month: row.nextDate ? parseInt(row.nextDate.slice(8, 10), 10) : undefined,
})

export function RecurringAutoDetect() {
  const [expenses, setExpenses] = useState([])
  const [templates, setTemplates] = useState([])
  const [loading, setLoading] = useState(true)
  const [showAll, setShowAll] = useState(false)
  const [editing, setEditing] = useState(null)
  const [busy, setBusy] = useState(null)

  const loadTemplates = useCallback(
    () => get('/recurring', { include_inactive: 1 }).then(setTemplates).catch(() => {}),
    [],
  )

  useEffect(() => {
    const now = new Date()
    const months = []
    for (let i = 0; i < 4; i++) {
      const d = new Date(now); d.setMonth(d.getMonth() - i)
      months.push(monthKey(d))
    }
    Promise.all([
      ...months.map(mo => get('/expenses', { month: mo, page: 1, limit: 2000 }).catch(() => ({ rows: [] }))),
    ])
      .then(results => setExpenses(results.flatMap(r => r.rows ?? [])))
      .finally(() => setLoading(false))
    loadTemplates()
  }, [loadTemplates])

  const thisMonth = monthKey(new Date())
  const detected = useMemo(() => detectRecurring(expenses), [expenses])

  // These patterns are *derived from* the ledger, so an item is almost always
  // already recorded before it ever shows up here. Deriving "paid" from the
  // ledger is what stops Mark-as-paid double-counting a bill you already
  // entered by hand — the last_paid_month stamp alone cannot see those.
  const paidKeys = useMemo(() => {
    const s = new Set()
    for (const e of expenses) {
      const mk = e.month_key || (e.date ?? '').slice(0, 7)
      if (mk === thisMonth) s.add(normalize(e.description))
    }
    return s
  }, [expenses, thisMonth])

  // Saved templates win over detection: they hold the user's edits, and an
  // inactive one means "dismissed" so the pattern stops being suggested.
  const rows = useMemo(() => {
    const byKey = new Map(templates.map(t => [keyOf(t.name), t]))
    const out = []
    const used = new Set()

    for (const d of detected) {
      const t = byKey.get(keyOf(d.name))
      if (t) {
        used.add(t.id)
        if (!t.active) continue
        out.push({ ...d, id: t.id, name: t.name, amount: t.amount, category: t.category, mode: t.payment_mode, lastPaid: t.last_paid_month })
      } else {
        out.push(d)
      }
    }
    // Saved-and-active templates the detector no longer sees still belong here.
    for (const t of templates) {
      if (t.active && !used.has(t.id)) {
        out.push({
          id: t.id, name: t.name, amount: t.amount, category: t.category,
          mode: t.payment_mode, cadence: 'Saved', months: [], lastPaid: t.last_paid_month,
          nextDate: t.day_of_month ? predictNext(t.day_of_month) : null,
        })
      }
    }
    return out.sort((a, b) => b.amount - a.amount)
  }, [detected, templates])

  /** Detected rows have no DB record — create one before acting on it. */
  const ensureId = async (row) => {
    if (row.id) return row.id
    const { id } = await post('/recurring', asTemplate(row))
    return id
  }

  const withBusy = async (row, fn) => {
    const tag = row.id ?? row.name
    setBusy(tag)
    try { await fn() } catch (e) { console.error('recurring action failed', e) }
    finally { setBusy(null) }
  }

  const markPaid = (row) => withBusy(row, async () => {
    const id = await ensureId(row)
    await post(`/recurring/${id}/post`, {})
    await loadTemplates()
  })

  const remove = (row) => withBusy(row, async () => {
    const id = await ensureId(row)   // materialise, then soft-delete => stays dismissed
    await del(`/recurring/${id}`)
    await loadTemplates()
  })

  const saveEdit = async (form) => {
    const body = asTemplate({ ...form, amount: Number(form.amount) })
    if (form.id) await put(`/recurring/${form.id}`, body)
    else await post('/recurring', body)
    setEditing(null)
    await loadTemplates()
  }

  const monthlyTotal = rows.reduce((s, d) => s + d.amount, 0)
  const visible = showAll ? rows : rows.slice(0, 5)
  const { isMobile } = useBreakpoint()

  if (loading) {
    return (
      <Card>
        <CardTitle>Recurring & Subscriptions</CardTitle>
        <PageLoader minHeight={80} />
      </Card>
    )
  }

  if (!rows.length) {
    return (
      <Card>
        <CardTitle>Recurring & Subscriptions</CardTitle>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 0', color: 'var(--text-2)' }}>
          <div style={{
            width: 36, height: 36, borderRadius: 11, background: 'var(--surface-3)',
            display: 'grid', placeItems: 'center', color: 'var(--text-3)',
          }}>
            <Icon.history size={18} />
          </div>
          <div style={{ fontSize: 13.5, lineHeight: 1.5 }}>
            No recurring patterns detected yet. Once a payment shows up in 2+ months, I'll surface it here.
          </div>
        </div>
      </Card>
    )
  }

  return (
    <Card>
      <CardTitle action={
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-2)' }}>
          <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--accent)', animation: 'paisaaPulse 2s infinite' }} />
          Auto-detected
        </span>
      }>
        Recurring & Subscriptions
      </CardTitle>

      {/* Summary strip */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 14,
        padding: '14px 16px', marginBottom: 14,
        borderRadius: 14,
        background: 'linear-gradient(135deg, rgba(125,149,133,0.08) 0%, rgba(125,149,133,0.06) 100%)',
        border: '1px solid var(--border)',
      }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="eyebrow" style={{ fontSize: 10, color: 'var(--text-2)' }}>Monthly load</div>
          <div className="font-display" style={{ fontWeight: 800, fontSize: 'clamp(11px, 3.5vw, 21px)', color: 'var(--accent)', letterSpacing: '-0.025em', lineHeight: 1.1, marginTop: 3, whiteSpace: 'nowrap' }}>
            {fmtINR(monthlyTotal)}
          </div>
        </div>
        <div style={{ width: 1, height: 36, background: 'var(--border)', flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="eyebrow" style={{ fontSize: 10, color: 'var(--text-2)' }}>Patterns</div>
          <div className="font-display" style={{ fontWeight: 800, fontSize: 'clamp(11px, 3.5vw, 21px)', color: 'var(--text)', letterSpacing: '-0.025em', lineHeight: 1.1, marginTop: 3 }}>
            {rows.length}
          </div>
        </div>
        <div style={{ width: 1, height: 36, background: 'var(--border)', flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="eyebrow" style={{ fontSize: 10, color: 'var(--text-2)' }}>Annual</div>
          <div className="font-display" style={{ fontWeight: 800, fontSize: 'clamp(11px, 3.5vw, 21px)', color: 'var(--text)', letterSpacing: '-0.025em', lineHeight: 1.1, marginTop: 3, whiteSpace: 'nowrap' }}>
            {fmtINR(monthlyTotal * 12)}
          </div>
        </div>
      </div>

      {/* List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {visible.map((d) => {
          const dueIn = daysUntil(d.nextDate)
          const urgent = dueIn !== null && dueIn >= 0 && dueIn <= 7
          const isBusy = busy === (d.id ?? d.name)
          // Ledger evidence first; the stamp is the fallback for renamed
          // templates whose name no longer matches any description.
          const paid = paidKeys.has(keyOf(d.name)) || d.lastPaid === thisMonth
          return (
            <div key={d.id ?? d.name} style={{
              padding: '12px 14px', borderRadius: 12,
              background: 'var(--surface-2)',
              border: '1px solid var(--border-soft)',
              transition: 'background 0.2s var(--ease-liquid)',
            }}
              onMouseEnter={(e) => e.currentTarget.style.background = 'var(--surface-3)'}
              onMouseLeave={(e) => e.currentTarget.style.background = 'var(--surface-2)'}>

              {/* Top row: icon + name/meta */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: isMobile ? 10 : 0 }}>
                <div style={{
                  width: 38, height: 38, borderRadius: 11, flexShrink: 0,
                  background: urgent
                    ? 'linear-gradient(135deg, rgba(224,77,107,0.18), rgba(225,133,64,0.18))'
                    : 'linear-gradient(135deg, rgba(125,149,133,0.14), rgba(125,149,133,0.10))',
                  color: urgent ? 'var(--danger)' : 'var(--accent)',
                  display: 'grid', placeItems: 'center',
                }}>
                  <Icon.refresh size={18} strokeWidth={2} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text)', letterSpacing: '-0.01em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {d.name}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-2)', marginTop: 2, display: 'flex', gap: 6, flexWrap: 'nowrap', overflow: 'hidden' }}>
                    <span style={{ whiteSpace: 'nowrap' }}>{d.cadence} · {d.months.length}mo</span>
                    <span style={{ color: 'var(--text-3)' }}>·</span>
                    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.category}</span>
                  </div>
                </div>
                {/* On desktop keep amount+actions inline on same row */}
                {!isMobile && (
                  <>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div className="font-display" style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.02em', lineHeight: 1.1 }}>
                        {fmtINR(d.amount)}
                      </div>
                      <div style={{ fontSize: 11, marginTop: 3, color: paid ? 'var(--accent-deep)' : urgent ? 'var(--danger)' : 'var(--text-2)', fontWeight: paid || urgent ? 700 : 500 }}>
                        {paid ? 'Paid this month' : dueIn === null ? '—' : dueIn < 0 ? `Last ${d.nextDate}` : dueIn === 0 ? 'Due today' : dueIn <= 7 ? `Due in ${dueIn}d` : `Next ${d.nextDate}`}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                      <RowAction label={paid ? `Paid for ${thisMonth}` : 'Mark as paid'} onClick={() => markPaid(d)} disabled={isBusy || paid} active={paid} glyph={<Icon.check size={15} strokeWidth={2.3} />} hoverColor="var(--accent-deep)" />
                      <RowAction label="Edit" onClick={() => setEditing({ ...d })} disabled={isBusy} glyph={<Icon.edit size={14} strokeWidth={2.1} />} hoverColor="var(--text)" />
                      <RowAction label="Delete" onClick={() => remove(d)} disabled={isBusy} glyph={<Icon.trash size={14} strokeWidth={2.1} />} hoverColor="var(--danger)" />
                    </div>
                  </>
                )}
              </div>

              {/* Bottom row (mobile only): amount + due status + actions */}
              {isMobile && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 50, gap: 8 }}>
                  <div>
                    <div className="font-display" style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.02em', lineHeight: 1.1 }}>
                      {fmtINR(d.amount)}
                    </div>
                    <div style={{ fontSize: 11, marginTop: 2, color: paid ? 'var(--accent-deep)' : urgent ? 'var(--danger)' : 'var(--text-2)', fontWeight: paid || urgent ? 700 : 500 }}>
                      {paid ? 'Paid this month' : dueIn === null ? '—' : dueIn < 0 ? `Last ${d.nextDate}` : dueIn === 0 ? 'Due today' : dueIn <= 7 ? `Due in ${dueIn}d` : `Next ${d.nextDate}`}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <RowAction label={paid ? `Paid for ${thisMonth}` : 'Mark as paid'} onClick={() => markPaid(d)} disabled={isBusy || paid} active={paid} glyph={<Icon.check size={15} strokeWidth={2.3} />} hoverColor="var(--accent-deep)" />
                    <RowAction label="Edit" onClick={() => setEditing({ ...d })} disabled={isBusy} glyph={<Icon.edit size={14} strokeWidth={2.1} />} hoverColor="var(--text)" />
                    <RowAction label="Delete" onClick={() => remove(d)} disabled={isBusy} glyph={<Icon.trash size={14} strokeWidth={2.1} />} hoverColor="var(--danger)" />
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {editing && (
        <EditRecurringModal row={editing} onSave={saveEdit} onClose={() => setEditing(null)} />
      )}

      {rows.length > 5 && (
        <div style={{ marginTop: 12, textAlign: 'center' }}>
          <Btn variant="ghost2" size="sm" onClick={() => setShowAll(s => !s)}>
            {showAll ? 'Show less' : `Show all ${rows.length}`}
          </Btn>
        </div>
      )}
    </Card>
  )
}
