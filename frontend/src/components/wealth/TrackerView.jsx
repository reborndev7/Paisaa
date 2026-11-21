import { Card, DataTable } from '../ui.jsx'
import { SectionHeader, StatCards } from '../PageHero.jsx'
import { fmtINR, fmtINRCompact, fmtMonthKey } from '../../utils/formatters.js'

const STATUS = {
  'on-track':    { label: 'On track',    color: 'var(--success)', bg: 'var(--success-light)' },
  'short':       { label: 'Short',       color: 'var(--warning)', bg: 'var(--warning-light)' },
  'missed':      { label: 'Missed',      color: 'var(--danger)',  bg: 'var(--danger-light)' },
  'in-progress': { label: 'In progress', color: 'var(--accent-deep)', bg: 'var(--accent-light)' },
  'pre-plan':    { label: 'Before plan', color: 'var(--text-3)',  bg: 'var(--surface-2)' },
}

// Planned SIPs (from the goal plan) vs what the ledger shows you invested.
export function TrackerView({ tracker = [] }) {
  const planRows = tracker.filter(r => r.planned && r.status !== 'in-progress')
  const cur = tracker.find(r => r.status === 'in-progress')
  const lastCum = [...tracker].reverse().find(r => r.cumGap != null)?.cumGap ?? null
  const hit = planRows.filter(r => r.status === 'on-track').length
  const cell = { padding: '11px 14px', fontSize: 13.5, textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      <StatCards items={[
        { label: 'This month', tint: 'sage',
          value: cur ? `${fmtINRCompact(cur.goalActual)} / ${fmtINRCompact(cur.planned.total)}` : '—',
          sub: cur ? `${Math.min(100, Math.round(cur.goalActual / cur.planned.total * 100))}% of planned SIPs` : 'Plan not started' },
        { label: 'Months on track', tint: 'blue',
          value: planRows.length ? `${hit} / ${planRows.length}` : '—', sub: 'completed plan months' },
        { label: 'Ahead / behind plan', tint: lastCum != null && lastCum < 0 ? 'peach' : 'lavender',
          value: lastCum == null ? '—' : `${lastCum >= 0 ? '+' : '−'}${fmtINRCompact(Math.abs(lastCum))}`,
          accent: lastCum == null ? undefined : lastCum >= 0 ? 'var(--success)' : 'var(--danger)', sub: 'cumulative since plan start' },
      ]} />

      <section>
        <SectionHeader eyebrow="Tracker" title="Planned vs invested, month by month"
          action={<span style={{ fontSize: 12.5, color: 'var(--text-2)' }}>From Investments entries in your ledger</span>} />
        <DataTable minWidth={760} columns={[
          { label: 'Month' }, { label: 'Planned', align: 'right' }, { label: 'Invested', align: 'right' },
          { label: 'Equity', align: 'right' }, { label: 'Debt', align: 'right' }, { label: 'Commod.', align: 'right' },
          { label: 'Gap', align: 'right' }, { label: 'Status', align: 'right' },
        ]}>
          {[...tracker].reverse().map(r => {
            const s = STATUS[r.status]
            const a = r.actual
            const pct = r.planned ? Math.min(1, r.goalActual / r.planned.total) : 0
            return (
              <tr key={r.mk} style={{ borderBottom: '1px solid var(--border-soft)', opacity: r.status === 'pre-plan' ? 0.6 : 1 }}>
                <td style={{ ...cell, textAlign: 'left', fontWeight: 600 }}>{fmtMonthKey(r.mk)}</td>
                <td style={{ ...cell, color: 'var(--text-2)' }}>{r.planned ? fmtINR(r.planned.total) : '—'}</td>
                <td style={{ ...cell, fontWeight: 700 }}>
                  {r.goalActual ? fmtINR(r.goalActual) : '—'}
                  {r.planned && (
                    <div style={{ marginTop: 5, height: 4, borderRadius: 999, background: 'var(--surface-3)', overflow: 'hidden' }}>
                      <div style={{ width: `${pct * 100}%`, height: '100%', background: s.color }} />
                    </div>
                  )}
                </td>
                <td style={{ ...cell, color: 'var(--text-2)' }}>{a.equity ? fmtINRCompact(a.equity) : '—'}</td>
                <td style={{ ...cell, color: 'var(--text-2)' }}>{a.debt ? fmtINRCompact(a.debt) : '—'}</td>
                <td style={{ ...cell, color: 'var(--text-2)' }}>{a.gold ? fmtINRCompact(a.gold) : '—'}</td>
                <td style={{ ...cell, color: r.gap == null ? 'var(--text-3)' : r.gap >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                  {r.gap == null || r.status === 'in-progress' ? '—' : `${r.gap >= 0 ? '+' : '−'}${fmtINRCompact(Math.abs(r.gap))}`}
                </td>
                <td style={{ ...cell }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: s.color, background: s.bg, borderRadius: 999, padding: '3px 9px' }}>{s.label}</span>
                </td>
              </tr>
            )
          })}
        </DataTable>
        {tracker.some(r => r.actual.unassigned) && (
          <div style={{ marginTop: 10, fontSize: 12, color: 'var(--text-3)' }}>
            Investments logged before routing existed count toward the monthly total but not a bucket. New entries are split automatically.
          </div>
        )}
      </section>
    </div>
  )
}
