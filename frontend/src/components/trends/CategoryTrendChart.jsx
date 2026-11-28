import React, { useMemo } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import { fmtINRCompact, fmtINR } from '../../utils/formatters.js'

// Stacked bars, one per period: the height is total spend, the segments are the categories.
// Lines for 8+ categories crossed into an unreadable tangle and smoothing dipped below zero.
export const CategoryTrendChart = React.memo(function CategoryTrendChart({
  series = [],          // [{ category, values[], color }] already ranked, "Other" last
  labels = [],
  selectedCats = [],
  xTickFormatter,
  xTooltipFormatter,
}) {
  const chartData = useMemo(() => labels.map((label, idx) => {
    const row = { label }
    for (const s of series) row[s.category] = s.values?.[idx] ?? 0
    return row
  }), [series, labels])

  const visible = series.filter(s => selectedCats.includes(s.category))
  if (!chartData.length) return null

  return (
    <div style={{ width: '100%', minWidth: 0 }}>
      <ResponsiveContainer width="100%" height={280}>
        <BarChart data={chartData} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barCategoryGap="28%">
          <CartesianGrid strokeDasharray="3 5" stroke="var(--border)" vertical={false} />
          <XAxis dataKey="label" tickFormatter={xTickFormatter} tick={{ fontSize: 12, fill: 'var(--text-2)' }} axisLine={false} tickLine={false} />
          <YAxis tickFormatter={fmtINRCompact} tick={{ fontSize: 12, fill: 'var(--text-2)' }} axisLine={false} tickLine={false} width={56} />
          <Tooltip cursor={{ fill: 'var(--surface-2)', opacity: 0.6 }}
            content={({ active, payload, label }) => active && payload?.length ? (
              <TrendTooltip title={xTooltipFormatter ? xTooltipFormatter(label) : label} payload={payload} />
            ) : null} />
          {visible.map((s, i) => (
            <Bar key={s.category} dataKey={s.category} stackId="spend" fill={s.color} maxBarSize={44}
              radius={i === visible.length - 1 ? [6, 6, 0, 0] : 0} isAnimationActive={false} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
})

function TrendTooltip({ title, payload }) {
  const rows = payload.filter(p => Number(p.value) > 0).sort((a, b) => b.value - a.value)
  const total = rows.reduce((t, p) => t + Number(p.value), 0)
  return (
    <div style={{
      background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12,
      padding: '10px 12px', boxShadow: 'var(--shadow-md, 0 8px 24px rgba(0,0,0,0.18))', minWidth: 180,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, fontSize: 12, fontWeight: 700, color: 'var(--text)', marginBottom: 6 }}>
        <span>{title}</span><span className="mono">{fmtINR(total)}</span>
      </div>
      {rows.map(p => (
        <div key={p.dataKey} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-2)', lineHeight: '20px' }}>
          <span style={{ width: 8, height: 8, borderRadius: 2, background: p.color, flexShrink: 0 }} />
          <span style={{ flex: 1 }}>{p.dataKey}</span>
          <span className="mono" style={{ color: 'var(--text)' }}>{fmtINRCompact(p.value)}</span>
        </div>
      ))}
    </div>
  )
}
