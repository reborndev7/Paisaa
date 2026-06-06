import { useState } from 'react'
import { fmtINR, fmtDate } from '../../utils/formatters.js'

function dayColor(val, max) {
  if (!val) return 'var(--surface-2)'
  const r = Math.min(val / (max || 1), 1)
  const g = Math.round(238 - r * 139)
  const b = Math.round(243 - r * 199)
  return `rgb(99, ${g}, ${b})`
}

export function SpendingHeatmap({ data = [] }) {
  const [tooltip, setTooltip] = useState(null)
  if (!data.length) return null

  const byDate = Object.fromEntries(data.map(d => [d.date, d.total]))
  const max    = Math.max(...data.map(d => d.total))

  const dates  = data.map(d => d.date)
  const start  = new Date(dates[0])
  const rows   = []
  let week     = []

  const cur = new Date(start)
  cur.setDate(cur.getDate() - cur.getDay())
  while (cur <= new Date(dates[dates.length - 1])) {
    const iso = cur.toISOString().slice(0, 10)
    week.push({ date: iso, val: byDate[iso] ?? 0 })
    if (week.length === 7) { rows.push(week); week = [] }
    cur.setDate(cur.getDate() + 1)
  }
  if (week.length) rows.push(week)

  return (
    <div className="card" style={{ padding: '18px 20px', position: 'relative' }}>
      <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 14 }}>Daily Spend Heatmap</div>
      <div style={{ display: 'flex', gap: 3 }}>
        {rows.map((week, wi) => (
          <div key={wi} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            {week.map(({ date, val }) => (
              <div
                key={date}
                onMouseEnter={e => setTooltip({ date, val, x: e.clientX, y: e.clientY })}
                onMouseLeave={() => setTooltip(null)}
                style={{ width: 14, height: 14, borderRadius: 3, background: dayColor(val, max), cursor: val ? 'pointer' : 'default' }}
              />
            ))}
          </div>
        ))}
      </div>
      {tooltip && (
        <div style={{
          position: 'fixed', left: tooltip.x + 10, top: tooltip.y - 30,
          background: 'var(--surface)', border: '1px solid var(--border)',
          borderRadius: 8, padding: '6px 10px', fontSize: 12, zIndex: 999,
          boxShadow: 'var(--shadow-md)', pointerEvents: 'none',
        }}>
          <strong>{fmtDate(tooltip.date)}</strong>
          {tooltip.val ? ` · ${fmtINR(tooltip.val)}` : ' · No spend'}
        </div>
      )}
    </div>
  )
}
