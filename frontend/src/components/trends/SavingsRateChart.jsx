import React from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, Cell, ReferenceLine, ResponsiveContainer } from 'recharts'
import { fmtMonthKey, fmtPct } from '../../utils/formatters.js'

const barColor = (v) => v >= 30 ? 'var(--success)' : v >= 15 ? 'var(--warning)' : 'var(--danger)'

export const SavingsRateChart = React.memo(function SavingsRateChart({ data = [] }) {
  return (
    <div className="card" style={{ padding: '18px 20px' }}>
      <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 14 }}>Savings Rate</div>
      <ResponsiveContainer width="100%" height={200}>
        <BarChart data={data}>
          <XAxis dataKey="month_key" tickFormatter={fmtMonthKey} tick={{ fontSize: 11, fill: 'var(--text-2)' }} axisLine={false} tickLine={false} />
          <YAxis tickFormatter={v => `${v}%`} tick={{ fontSize: 11, fill: 'var(--text-2)' }} axisLine={false} tickLine={false} />
          <Tooltip formatter={(v) => [fmtPct(v), 'Savings Rate']} labelFormatter={fmtMonthKey} />
          <ReferenceLine y={30} stroke="var(--success)" strokeDasharray="4 4" />
          <ReferenceLine y={15} stroke="var(--warning)" strokeDasharray="4 4" />
          <Bar dataKey="savings_rate" radius={[4, 4, 0, 0]}>
            {data.map((d, i) => <Cell key={i} fill={barColor(d.savings_rate)} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
})
