import React from 'react'
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts'
import { getCategoryColor } from '../../utils/categoryColors.js'
import { fmtINR } from '../../utils/formatters.js'

const CustomTooltip = ({ active, payload }) => {
  if (!active || !payload?.length) return null
  const d = payload[0]
  return (
    <div className="card" style={{ padding: '8px 12px', fontSize: 13 }}>
      <span style={{ fontWeight: 600 }}>{d.name}</span>
      <span style={{ marginLeft: 8, color: 'var(--text-2)' }}>{fmtINR(d.value)}</span>
    </div>
  )
}

export const SpendingDonut = React.memo(function SpendingDonut({ data = [] }) {
  return (
    <div className="card" style={{ padding: '18px 20px' }}>
      <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 14 }}>Spend by Category</div>
      <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
        <ResponsiveContainer width={160} height={160}>
          <PieChart>
            <Pie data={data} dataKey="total" nameKey="category" cx="50%" cy="50%" innerRadius={44} outerRadius={72} paddingAngle={2}>
              {data.map((entry) => (
                <Cell key={entry.category} fill={getCategoryColor(entry.category)} />
              ))}
            </Pie>
            <Tooltip content={<CustomTooltip />} />
          </PieChart>
        </ResponsiveContainer>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 5, overflow: 'hidden' }}>
          {data.slice(0, 8).map(d => (
            <div key={d.category} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
              <div style={{ width: 8, height: 8, borderRadius: '50%', background: getCategoryColor(d.category), flexShrink: 0 }} />
              <span style={{ color: 'var(--text)', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.category}</span>
              <span style={{ color: 'var(--text-2)', fontFamily: 'JetBrains Mono, monospace', fontSize: 11 }}>{fmtINR(d.total)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
})
