import { useEffect, useMemo, useState } from 'react'
import { get } from '../../api/client.js'
import { Card, CardTitle, Btn } from '../ui.jsx'
import { Icon } from '../icons.jsx'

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

export function RecurringAutoDetect() {
  const [expenses, setExpenses] = useState([])
  const [loading, setLoading] = useState(true)
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    const now = new Date()
    const months = []
    for (let i = 0; i < 4; i++) {
      const d = new Date(now); d.setMonth(d.getMonth() - i)
      months.push(monthKey(d))
    }
    Promise.all(months.map(mo => get('/expenses', { month: mo, page: 1, limit: 2000 }).catch(() => ({ rows: [] }))))
      .then(results => {
        const all = results.flatMap(r => r.rows ?? [])
        setExpenses(all)
      })
      .finally(() => setLoading(false))
  }, [])

  const detected = useMemo(() => detectRecurring(expenses), [expenses])
  const monthlyTotal = detected.reduce((s, d) => s + d.amount, 0)
  const visible = showAll ? detected : detected.slice(0, 5)

  if (loading) {
    return (
      <Card>
        <CardTitle>Recurring & Subscriptions</CardTitle>
        <div className="skeleton" style={{ height: 80, borderRadius: 12 }} />
      </Card>
    )
  }

  if (!detected.length) {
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
        background: 'linear-gradient(135deg, rgba(75,106,224,0.08) 0%, rgba(126,99,232,0.06) 100%)',
        border: '1px solid var(--border)',
      }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="eyebrow" style={{ fontSize: 10, color: 'var(--text-2)' }}>Monthly load</div>
          <div className="font-display" style={{ fontWeight: 800, fontSize: 'clamp(15px, 4.6vw, 22px)', color: 'var(--accent)', letterSpacing: '-0.025em', lineHeight: 1.1, marginTop: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {fmtINR(monthlyTotal)}
          </div>
        </div>
        <div style={{ width: 1, height: 36, background: 'var(--border)', flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="eyebrow" style={{ fontSize: 10, color: 'var(--text-2)' }}>Patterns</div>
          <div className="font-display" style={{ fontWeight: 800, fontSize: 'clamp(15px, 4.6vw, 22px)', color: 'var(--text)', letterSpacing: '-0.025em', lineHeight: 1.1, marginTop: 3 }}>
            {detected.length}
          </div>
        </div>
        <div style={{ width: 1, height: 36, background: 'var(--border)', flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="eyebrow" style={{ fontSize: 10, color: 'var(--text-2)' }}>Annual</div>
          <div className="font-display" style={{ fontWeight: 800, fontSize: 'clamp(15px, 4.6vw, 22px)', color: 'var(--text)', letterSpacing: '-0.025em', lineHeight: 1.1, marginTop: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {fmtINR(monthlyTotal * 12)}
          </div>
        </div>
      </div>

      {/* List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {visible.map((d, i) => {
          const dueIn = daysUntil(d.nextDate)
          const urgent = dueIn !== null && dueIn >= 0 && dueIn <= 7
          return (
            <div key={i} style={{
              display: 'flex', alignItems: 'center', gap: 14,
              padding: '12px 14px', borderRadius: 12,
              background: 'var(--surface-2)',
              border: '1px solid var(--border-soft)',
              transition: 'background 0.2s var(--ease-liquid)',
            }}
              onMouseEnter={(e) => e.currentTarget.style.background = 'var(--surface-3)'}
              onMouseLeave={(e) => e.currentTarget.style.background = 'var(--surface-2)'}>
              <div style={{
                width: 38, height: 38, borderRadius: 11,
                background: urgent
                  ? 'linear-gradient(135deg, rgba(224,77,107,0.18), rgba(225,133,64,0.18))'
                  : 'linear-gradient(135deg, rgba(75,106,224,0.14), rgba(126,99,232,0.10))',
                color: urgent ? 'var(--danger)' : 'var(--accent)',
                display: 'grid', placeItems: 'center', flexShrink: 0,
              }}>
                <Icon.refresh size={18} strokeWidth={2} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text)', letterSpacing: '-0.01em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {d.name}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-2)', marginTop: 2, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <span>{d.cadence} · {d.months.length} months</span>
                  <span style={{ color: 'var(--text-3)' }}>·</span>
                  <span>{d.category}</span>
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div className="font-display" style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.02em', lineHeight: 1.1 }}>
                  {fmtINR(d.amount)}
                </div>
                <div style={{ fontSize: 11, color: urgent ? 'var(--danger)' : 'var(--text-2)', fontWeight: urgent ? 700 : 500, marginTop: 3 }}>
                  {dueIn === null ? '—' :
                   dueIn < 0    ? `Last ${d.nextDate}` :
                   dueIn === 0  ? 'Due today' :
                   dueIn <= 7   ? `Due in ${dueIn}d` :
                   `Next ${d.nextDate}`}
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {detected.length > 5 && (
        <div style={{ marginTop: 12, textAlign: 'center' }}>
          <Btn variant="ghost2" size="sm" onClick={() => setShowAll(s => !s)}>
            {showAll ? 'Show less' : `Show all ${detected.length}`}
          </Btn>
        </div>
      )}
    </Card>
  )
}
