import { fmtINR } from '../../utils/formatters.js'

export function AnomalyHighlights({ anomalies = [], narration }) {
  if (!anomalies.length && !narration) return null
  return (
    <div className="card" style={{ padding: '18px 20px' }}>
      <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 12 }}>Spending Anomalies</div>
      {narration && (
        <p style={{ fontSize: 13, color: 'var(--text-2)', marginBottom: 14, lineHeight: 1.6 }}>{narration}</p>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {anomalies.map((a, i) => (
          <div key={i} style={{
            borderLeft: `3px solid ${a.direction === 'over' ? 'var(--danger)' : '#3B82F6'}`,
            padding: '10px 14px',
            background: a.direction === 'over' ? 'var(--danger-light)' : '#EFF6FF',
            borderRadius: '0 8px 8px 0',
          }}>
            <div style={{ fontWeight: 600, fontSize: 13 }}>{a.category} — {fmtINR(a.amount)}</div>
            <div style={{ fontSize: 12, color: 'var(--text-2)', marginTop: 2 }}>
              {a.direction === 'over' ? '↑ Over' : '↓ Under'} average ({fmtINR(a.mean)}) · z-score {a.z_score}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
