import React, { useMemo } from 'react'
import { LineChart, Line, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, CartesianGrid } from 'recharts'
import { getCategoryColor } from '../../utils/categoryColors.js'
import { fmtINRCompact } from '../../utils/formatters.js'

export const CategoryTrendChart = React.memo(function CategoryTrendChart({
  series = [],
  labels = [],
  selectedCats = [],
  xTickFormatter,
  xTooltipFormatter,
}) {
  const { categories, chartData } = useMemo(() => {
    const categories = series.map(s => s.category)
    const chartData = labels.map((label, idx) => {
      const row = { label }
      for (const s of series) row[s.category] = s.values?.[idx] ?? 0
      return row
    })
    return { categories, chartData }
  }, [series, labels])

  const visible = selectedCats.length ? selectedCats : categories.slice(0, 6)

  if (!chartData.length) return null

  return (
    <div style={{ width: '100%', minWidth: 0 }}>
      <ResponsiveContainer width="100%" height={260}>
        <LineChart data={chartData}>
          <CartesianGrid strokeDasharray="4 4" stroke="rgba(139,130,168,0.2)" vertical={false} />
          <XAxis dataKey="label" tickFormatter={xTickFormatter} tick={{ fontSize: 11, fill: 'var(--text-2)' }} axisLine={false} tickLine={false} />
          <YAxis tickFormatter={fmtINRCompact} tick={{ fontSize: 11, fill: 'var(--text-2)' }} axisLine={false} tickLine={false} />
          <Tooltip labelFormatter={xTooltipFormatter} formatter={(v) => [fmtINRCompact(v), 'Spend']} contentStyle={{ borderRadius: 10, border: '1px solid var(--border)' }} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
          {visible.map(cat => (
            <Line key={cat} type="monotone" dataKey={cat} stroke={getCategoryColor(cat)}
              strokeWidth={2.6} dot={false} activeDot={{ r: 4 }} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
})
