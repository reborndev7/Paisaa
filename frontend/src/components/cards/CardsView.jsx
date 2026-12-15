import { useEffect, useState } from 'react'
import { get } from '../../api/client.js'
import { fmtINR } from '../../utils/formatters.js'
import { Card, Btn } from '../ui.jsx'
import { StatCards } from '../PageHero.jsx'
import { Icon3D, CategoryIcon } from '../Icon3D.jsx'

const shortDate = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })

const TONE = {
  overdue:  { fg: 'var(--danger)',  bg: 'color-mix(in srgb, var(--danger) 12%, transparent)' },
  due_soon: { fg: 'var(--warning)', bg: 'color-mix(in srgb, var(--warning) 14%, transparent)' },
  due:      { fg: 'var(--text-2)',  bg: 'var(--surface-2)' },
  paid:     { fg: 'var(--success)', bg: 'color-mix(in srgb, var(--success) 12%, transparent)' },
}

function dueLine(c) {
  if (c.status === 'paid') return 'All paid. Look at you.'
  if (c.days_to_due < 0) return `Overdue by ${-c.days_to_due} day${c.days_to_due === -1 ? '' : 's'}. The bank has noticed.`
  if (c.days_to_due === 0) return 'Due today. Like, today today.'
  return `Due ${shortDate(c.due_date)}, in ${c.days_to_due} day${c.days_to_due === 1 ? '' : 's'}`
}

/** The Ledger's Cards tab: one panel per card with what's due and by when, the last statement, this cycle so far, and its transactions. */
export function CardsView({ setPage }) {
  const [d, setD] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => { get('/dues').then(setD).catch(e => setError(e.message)) }, [])

  const cards = d?.cards ?? []
  const totalDue = cards.reduce((t, c) => t + c.billed_due, 0)
  const totalUnbilled = cards.reduce((t, c) => t + c.unbilled, 0)
  const next = cards.filter(c => c.status !== 'paid').sort((a, b) => a.due_date.localeCompare(b.due_date))[0]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, minWidth: 0 }}>
      {error && <Card><div style={{ color: 'var(--danger)', fontSize: 13 }}>{error}</div></Card>}

      {d && cards.length === 0 && (
        <Card>
          <div style={{ textAlign: 'center', padding: '24px 8px' }}>
            <Icon3D emoji="💳" size={64} style={{ margin: '0 auto 12px' }} />
            <div className="font-display" style={{ fontWeight: 800, fontSize: 18, color: 'var(--text)', marginBottom: 6 }}>No cards set up yet</div>
            <div style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.55, maxWidth: 420, margin: '0 auto 16px' }}>
              Add your cards in Settings: pick which payment modes belong to each, plus its statement and due day. Then this page does the math.
            </div>
            <Btn onClick={() => setPage?.('settings')}>Set up cards</Btn>
          </div>
        </Card>
      )}

      {cards.length > 0 && (
        <StatCards minCol={200} items={[
          { label: 'Due across cards', value: fmtINR(totalDue), tint: 'peach', sub: next ? `Next: ${next.label}, ${shortDate(next.due_date)}` : 'Nothing due' },
          { label: 'Unbilled so far', value: fmtINR(totalUnbilled), tint: 'lavender', sub: 'Lands on the next statements' },
          { label: 'Cards', value: String(cards.length), tint: 'sage', sub: cards.map(c => c.label).join(', ') },
        ]} />
      )}

      {cards.map(c => <CardPanel key={c.key} c={c} />)}

      {d?.unassigned?.count > 0 && (
        <div style={{ fontSize: 12.5, color: 'var(--text-2)', lineHeight: 1.55 }}>
          {d.unassigned.count} card {d.unassigned.count === 1 ? 'payment isn’t' : 'payments aren’t'} linked to any card ({fmtINR(d.unassigned.total)}).
          Open {d.unassigned.count === 1 ? 'it' : 'them'} in the Ledger and pick the card, so the numbers above stay honest.
        </div>
      )}
    </div>
  )
}

function CardPanel({ c }) {
  const t = TONE[c.status] ?? TONE.due
  const groups = [
    ['This cycle, not billed yet', c.transactions.filter(x => x.period === 'unbilled')],
    [`On the ${shortDate(c.last_statement_date)} statement`, c.transactions.filter(x => x.period === 'statement')],
    ['Payments since the statement', c.transactions.filter(x => x.period === 'payment')],
  ].filter(([, rows]) => rows.length)

  return (
    <Card>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <Icon3D emoji="💳" size={44} />
        <div style={{ flex: 1, minWidth: 180 }}>
          <div className="font-display" style={{ fontWeight: 800, fontSize: 20, letterSpacing: '-0.02em', color: 'var(--text)' }}>{c.label}</div>
          <div style={{ fontSize: 12, color: 'var(--text-2)', marginTop: 2 }}>
            Cycle ends on the {ordinal(c.statement_day)}, due on the {ordinal(c.due_day)} · {c.modes.join(', ')}
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div className="mono" style={{ fontSize: 26, fontWeight: 800, color: c.status === 'paid' ? 'var(--text-3)' : 'var(--text)' }}>{fmtINR(c.billed_due)}</div>
          <span style={{ display: 'inline-block', marginTop: 4, fontSize: 12, fontWeight: 700, color: t.fg, background: t.bg, padding: '3px 10px', borderRadius: 999 }}>{dueLine(c)}</span>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginTop: 18 }}>
        <Fact label="Last statement" value={fmtINR(c.statement_amount)} sub={shortDate(c.last_statement_date)} />
        <Fact label="Paid since" value={fmtINR(c.paid_since_statement)} sub="towards it" />
        <Fact label="Unbilled so far" value={fmtINR(c.unbilled)} sub={`Next statement ${shortDate(c.next_statement_date)}`} />
        <Fact label="Total owed" value={fmtINR(c.outstanding)} sub="statement + unbilled" />
      </div>

      {groups.length === 0
        ? <div style={{ marginTop: 16, fontSize: 13, color: 'var(--text-3)' }}>No spends this cycle. The card is resting.</div>
        : groups.map(([title, rows]) => (
          <div key={title} style={{ marginTop: 18 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-2)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 4 }}>{title}</div>
            {rows.map((x, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '9px 0', borderTop: i ? '1px solid var(--border)' : 'none' }}>
                {x.kind === 'charge' ? <CategoryIcon category={x.category} size={30} /> : <Icon3D emoji={x.kind === 'payment' ? '💸' : '↩️'} size={30} />}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{x.description || (x.kind === 'payment' ? 'Bill payment' : 'Refund')}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-2)' }}>{shortDate(x.date)}{x.kind === 'charge' && x.mode ? ` · ${x.mode}` : x.kind === 'refund' ? ' · refund' : ''}</div>
                </div>
                <div className="mono" style={{ fontSize: 14, fontWeight: 700, color: x.kind === 'charge' ? 'var(--text)' : 'var(--success)' }}>
                  {x.kind === 'charge' ? '' : '−'}{fmtINR(x.amount)}
                </div>
              </div>
            ))}
          </div>
        ))}
    </Card>
  )
}

function Fact({ label, value, sub }) {
  return (
    <div style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 14, padding: '12px 14px' }}>
      <div style={{ fontSize: 11.5, color: 'var(--text-2)', fontWeight: 600 }}>{label}</div>
      <div className="mono" style={{ fontSize: 17, fontWeight: 800, color: 'var(--text)', marginTop: 4 }}>{value}</div>
      <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 2 }}>{sub}</div>
    </div>
  )
}

const ordinal = (n) => `${n}${[, 'st', 'nd', 'rd'][(n % 100 >> 3 ^ 1 && n % 10)] || 'th'}`
