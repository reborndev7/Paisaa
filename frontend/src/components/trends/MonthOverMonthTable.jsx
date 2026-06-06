import { fmtINRCompact, fmtMonthKey } from '../../utils/formatters.js'

function heatColor(val, max) {
  if (!val || !max) return 'transparent'
  const ratio = Math.min(val / max, 1)
  const r = Math.round(239 + (99 - 239) * ratio)
  const g = Math.round(246 + (102 - 246) * ratio)
  const b = Math.round(253 + (241 - 253) * ratio)
  return `rgb(${r},${g},${b})`
}

export function MonthOverMonthTable({ months = [], categories = [], matrix = {} }) {
  const maxes = {}
  for (const cat of categories) {
    maxes[cat] = Math.max(...months.map(m => matrix[cat]?.[m] ?? 0))
  }

  return (
    <div className="card" style={{ overflow: 'auto' }}>
      <div style={{ fontSize: 14, fontWeight: 600, padding: '14px 18px', borderBottom: '1px solid var(--border)' }}>
        Month-over-Month Breakdown
      </div>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
        <thead>
          <tr style={{ background: 'var(--surface-2)', position: 'sticky', top: 0 }}>
            <th style={{ padding: '9px 14px', textAlign: 'left', fontWeight: 600, color: 'var(--text-2)', minWidth: 140, borderBottom: '1px solid var(--border)' }}>Category</th>
            {months.map(m => (
              <th key={m} style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 600, color: 'var(--text-2)', whiteSpace: 'nowrap', borderBottom: '1px solid var(--border)' }}>
                {fmtMonthKey(m)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {categories.map(cat => (
            <tr key={cat} style={{ borderBottom: '1px solid var(--border)' }}>
              <td style={{ padding: '8px 14px', fontWeight: 500 }}>{cat}</td>
              {months.map(m => {
                const val = matrix[cat]?.[m] ?? 0
                return (
                  <td key={m} style={{
                    padding: '8px 10px', textAlign: 'right',
                    background: heatColor(val, maxes[cat]),
                    fontFamily: 'JetBrains Mono, monospace',
                    color: val ? 'var(--text)' : 'var(--text-3)',
                  }}>
                    {val ? fmtINRCompact(val) : '—'}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
