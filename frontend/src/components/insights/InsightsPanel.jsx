import { useState } from 'react'
import { maskMoney } from '../../utils/formatters.js'
import { Card } from '../ui.jsx'

const TONE = {
  bad:  { dot: 'var(--danger)',  bg: 'var(--danger-light)',  label: 'Act' },
  warn: { dot: 'var(--warning)', bg: 'var(--warning-light)', label: 'Check' },
  info: { dot: 'var(--accent)',  bg: 'var(--accent-light)',  label: 'Note' },
  good: { dot: 'var(--success)', bg: 'var(--success-light)', label: 'Good' },
}

// Ranked, rule-based nudges. Each line names the number it came from.
export function InsightsPanel({ insights = [], setPage, limit = 5, title = 'Things you should probably look at' }) {
  const [all, setAll] = useState(false)
  if (!insights.length) return null
  const shown = all ? insights : insights.slice(0, limit)
  return (
    <Card>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, marginBottom: 6 }}>
        <span className="font-display" style={{ fontSize: 18, fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--text)' }}>{title}</span>
        <span style={{ fontSize: 12, color: 'var(--text-2)' }}>{insights.length} insight{insights.length !== 1 ? 's' : ''} from your data</span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {shown.map((x, i) => {
          const t = TONE[x.tone] ?? TONE.info
          return (
            <div key={i} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '13px 0', borderTop: i ? '1px solid var(--border-soft)' : 'none' }}>
              <span style={{ marginTop: 2, fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', color: t.dot, background: t.bg, borderRadius: 6, padding: '3px 7px', flexShrink: 0, minWidth: 44, textAlign: 'center' }}>{t.label}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)', lineHeight: 1.35 }}>{maskMoney(x.title)}</div>
                <div style={{ fontSize: 12.5, color: 'var(--text-2)', marginTop: 3, lineHeight: 1.5 }}>{maskMoney(x.detail)}</div>
              </div>
              {x.action && setPage && (
                <button type="button" onClick={() => setPage(x.action.page)}
                  style={{ flexShrink: 0, alignSelf: 'center', fontSize: 12, fontWeight: 700, color: 'var(--accent-deep)', background: 'transparent', border: '1px solid var(--border)', borderRadius: 999, padding: '6px 12px', cursor: 'pointer', whiteSpace: 'nowrap' }}>
                  {x.action.label} →
                </button>
              )}
            </div>
          )
        })}
      </div>
      {insights.length > limit && (
        <button type="button" onClick={() => setAll(v => !v)}
          style={{ marginTop: 4, fontSize: 12.5, fontWeight: 600, color: 'var(--text-2)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
          {all ? 'Show fewer' : `Show all ${insights.length}`}
        </button>
      )}
    </Card>
  )
}
