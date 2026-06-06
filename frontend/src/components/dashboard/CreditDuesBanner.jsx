import { fmtINR } from '../../utils/formatters.js'

export function CreditDuesBanner({ dues = 0, dueInDays }) {
  const MAX_DUES = 50000
  const pct = Math.min((dues / MAX_DUES) * 100, 100)

  return (
    <div className="card" style={{ padding: '18px 20px' }}>
      <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 12 }}>Credit Dues</div>
      <div style={{ fontSize: 24, fontWeight: 700, color: dues > 0 ? 'var(--danger)' : 'var(--success)', marginBottom: 10 }}>
        {fmtINR(dues)}
      </div>
      <div style={{ background: 'var(--surface-2)', borderRadius: 4, height: 6, overflow: 'hidden' }}>
        <div style={{ width: `${pct}%`, height: '100%', background: pct > 80 ? 'var(--danger)' : pct > 50 ? 'var(--warning)' : 'var(--accent)', borderRadius: 4, transition: 'width 0.4s ease' }} />
      </div>
      {dueInDays != null && (
        <div style={{ fontSize: 12, color: 'var(--text-2)', marginTop: 8 }}>
          Due in <strong>{dueInDays}</strong> days
        </div>
      )}
    </div>
  )
}
