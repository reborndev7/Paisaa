import React from 'react'
import { RadialBarChart, RadialBar, Legend, ResponsiveContainer, Tooltip } from 'recharts'
import { fmtINR, fmtPct } from '../../utils/formatters.js'

export const PortfolioDonut = React.memo(function PortfolioDonut({ totals }) {
  const { mfValue = 0, stkValue = 0, total = 0, invested = 0, retPct = 0 } = totals ?? {}
  const data = [
    { name: 'Mutual Funds', value: mfValue,  fill: 'var(--accent)' },
    { name: 'Stocks',       value: stkValue, fill: 'var(--success)' },
  ].filter(d => d.value > 0)

  return (
    <div className="card" style={{ padding: '18px 20px' }}>
      <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 14 }}>Portfolio Allocation</div>
      <div style={{ display: 'flex', gap: 20, alignItems: 'center' }}>
        <ResponsiveContainer width={200} height={200}>
          <RadialBarChart cx="50%" cy="50%" innerRadius="30%" outerRadius="90%" data={data}>
            <RadialBar dataKey="value" />
            <Tooltip formatter={(v) => fmtINR(v)} />
            <Legend />
          </RadialBarChart>
        </ResponsiveContainer>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div>
            <div style={{ fontSize: 12, color: 'var(--text-2)' }}>Total Value</div>
            <div style={{ fontSize: 22, fontWeight: 700 }}>{fmtINR(total)}</div>
          </div>
          <div>
            <div style={{ fontSize: 12, color: 'var(--text-2)' }}>Invested</div>
            <div style={{ fontSize: 16, fontWeight: 600 }}>{fmtINR(invested)}</div>
          </div>
          <div>
            <div style={{ fontSize: 12, color: 'var(--text-2)' }}>Overall Return</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: retPct >= 0 ? 'var(--success)' : 'var(--danger)' }}>
              {fmtPct(retPct)}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
})
