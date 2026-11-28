import { useEffect, useState } from 'react'
import { get } from '../../api/client.js'
import { fmtINR } from '../../utils/formatters.js'
import { Card, CardTitle } from '../ui.jsx'
import { Icon3D, CategoryIcon } from '../Icon3D.jsx'

const shortDate = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })

const TONE = {
  overdue:  { fg: 'var(--danger)',  bg: 'color-mix(in srgb, var(--danger) 12%, transparent)' },
  due_soon: { fg: 'var(--warning)', bg: 'color-mix(in srgb, var(--warning) 14%, transparent)' },
  due:      { fg: 'var(--text-2)',  bg: 'var(--surface-2)' },
  paid:     { fg: 'var(--success)', bg: 'color-mix(in srgb, var(--success) 12%, transparent)' },
}

function whenText(status, days, due) {
  if (status === 'paid') return 'Paid'
  if (days < 0) return `Overdue ${-days}d`
  if (days === 0) return 'Due today'
  return days <= 5 ? `Due in ${days}d` : `Due ${shortDate(due)}`
}

/** Card bills and recurring bills, soonest first: what to pay and by when. */
export function UpcomingDues() {
  const [d, setD] = useState(null)
  useEffect(() => { get('/dues').then(setD).catch(() => setD(null)) }, [])
  if (!d || (!d.cards?.length && !d.bills?.length)) return null

  const rows = [
    ...d.cards.map(c => ({
      key: `c-${c.key}`, icon: <Icon3D emoji="💳" size={34} />, title: c.label,
      sub: `Statement ${shortDate(c.last_statement_date)}${c.unbilled > 0 ? ` · ${fmtINR(c.unbilled)} unbilled` : ''}`,
      amount: c.billed_due, due: c.due_date, days: c.days_to_due, status: c.status,
    })),
    ...d.bills.map(b => ({
      key: `b-${b.id}`, icon: <CategoryIcon category={b.category} size={34} />, title: b.name,
      sub: [b.category, b.payment_mode].filter(Boolean).join(' · '),
      amount: b.amount, due: b.due_date, days: b.days_to_due, status: b.status,
    })),
  ].sort((a, b) => (a.status === 'paid') - (b.status === 'paid') || a.due.localeCompare(b.due))

  return (
    <Card>
      <CardTitle>Coming for your wallet</CardTitle>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {rows.map((r, i) => {
          const t = TONE[r.status] ?? TONE.due
          return (
            <div key={r.key} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderTop: i ? '1px solid var(--border)' : 'none' }}>
              {r.icon}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.title}</div>
                <div style={{ fontSize: 12, color: 'var(--text-2)', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.sub}</div>
              </div>
              <div style={{ textAlign: 'right', flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                <span className="mono" style={{ fontSize: 14.5, fontWeight: 800, color: r.status === 'paid' ? 'var(--text-3)' : 'var(--text)' }}>{fmtINR(r.amount)}</span>
                <span style={{ fontSize: 11, fontWeight: 700, color: t.fg, background: t.bg, padding: '2px 8px', borderRadius: 999 }}>{whenText(r.status, r.days, r.due)}</span>
              </div>
            </div>
          )
        })}
      </div>
      {d.unassigned?.count > 0 && (
        <div style={{ marginTop: 10, fontSize: 12, color: 'var(--text-2)', lineHeight: 1.5 }}>
          {d.unassigned.count} card {d.unassigned.count === 1 ? 'payment isn’t' : 'payments aren’t'} linked to a card ({fmtINR(d.unassigned.total)}).
          Edit {d.unassigned.count === 1 ? 'it' : 'them'} in the Ledger and pick the card so dues stay right.
        </div>
      )}
    </Card>
  )
}
