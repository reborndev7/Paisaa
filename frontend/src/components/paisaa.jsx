import { fmtINR, fmtINRCompact } from '../utils/formatters.js'
import { getCategoryColor } from '../utils/categoryColors.js'
import { Sparkline } from './charts.jsx'
import { useCardTilt } from './ui.jsx'
import { getVocabCache } from '../hooks/useVocabulary.js'

// ── Centralized category → emoji (used by cards, chips, badges) ───────────────
export const CATEGORY_EMOJI = {
  Food: '🍔', Lunch: '🍱', 'Eve Snacks': '☕', Grocery: '🛒', Groceries: '🛒',
  Shopping: '🛍️', Bills: '⚡', Rent: '🏠', Travel: '✈️', Trip: '🧳',
  Transport: '🚕', Petrol: '⛽', Investments: '📈', 'Credit Card Bill': '💳',
  'For Me': '🎁', 'For Others': '🤝', Family: '👨‍👩‍👧', Date: '❤️', Leisure: '🎬',
  Misc: '💸', 'ATM Withdrawl': '🏧', 'House Building': '🧱', Salary: '💰',
  Paycheck: '💰', Refund: '↩️', Cashback: '💸', Dividend: '📈', 'From Friends': '🤝',
}

// Look up emoji from the live vocabulary cache (DB-stored), fall back to static map
export function catEmoji(cat) {
  if (!cat) return '💸'
  const vocab = getVocabCache()
  if (vocab) {
    const all = [...(vocab.categoryObjects ?? []), ...(vocab.incomeCategoryObjects ?? [])]
    const found = all.find(o => o.label === cat)
    if (found?.emoji) return found.emoji
  }
  return CATEGORY_EMOJI[cat] ?? '💸'
}

const TINTS = {
  plain:    { bg: 'var(--surface-2)',    bd: 'var(--border)' },
  sage:     { bg: 'var(--tint-sage)',    bd: '#DAE4DD' },
  peach:    { bg: 'var(--tint-peach)',   bd: '#F1E3D4' },
  lavender: { bg: 'var(--tint-lavender)',bd: '#E4DCF0' },
  blue:     { bg: 'var(--tint-blue)',    bd: '#DCE8F3' },
}

function timeGreeting() {
  const h = new Date().getHours()
  if (h < 12) return 'good morning'
  if (h < 17) return 'good afternoon'
  return 'good evening'
}

// ── Greeting header (mobile hero) ─────────────────────────────────────────────
export function GreetingHeader({ name, avatarUrl }) {
  const first = (name || '').trim().split(' ')[0] || 'there'
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 'clamp(14px, 1.7vw, 22px)', color: 'var(--text-2)', fontWeight: 500 }}>{timeGreeting()},</div>
        <div className="font-display" style={{
          fontSize: 'clamp(34px, 6.4vw, 80px)', fontWeight: 800, color: 'var(--text)',
          letterSpacing: '-0.04em', lineHeight: 1.02, marginTop: 4,
          whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
        }}>
          {first} <span aria-hidden>👋</span>
        </div>
      </div>
      <img
        src={avatarUrl || '/avatar-illustration.png'}
        alt={name ?? 'You'}
        referrerPolicy="no-referrer"
        onError={(e) => { if (e.currentTarget.src.indexOf('avatar-illustration') === -1) e.currentTarget.src = '/avatar-illustration.png' }}
        style={{
          width: 'clamp(54px, 6.8vw, 88px)', height: 'clamp(54px, 6.8vw, 88px)',
          borderRadius: 999, objectFit: 'cover', flexShrink: 0,
          border: '1px solid var(--border)', background: 'var(--surface-2)',
        }}
      />
    </div>
  )
}

// ── Mini trend card (sparkline + avg/day) ─────────────────────────────────────
export function TrendMiniCard({ title = "This week's trend", data = [], labels = [], caption }) {
  const H = 70
  const hasData = data.length >= 2
  const max = hasData ? Math.max(...data) : 0
  const min = hasData ? Math.min(...data) : 0
  const mid = (max + min) / 2

  // First / middle / last only — a tick per point is unreadable at this size.
  // Guard on real content: an array of empty strings renders an invisible row.
  const named = labels.filter(Boolean).length > 0
  const xTicks = hasData && named
    ? [labels[0], labels[Math.floor((labels.length - 1) / 2)], labels[labels.length - 1]]
    : []
  const { ref, tiltStyle } = useCardTilt(6)

  return (
    <div ref={ref} style={{
      ...tiltStyle,
      background: 'var(--surface)', border: '1px solid var(--border)',
      borderRadius: 20, padding: '16px 18px', boxShadow: 'var(--shadow-xs)',
    }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: 10 }}>
        <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text)' }}>{title}</span>
        {caption && <span className="mono" style={{ fontSize: 12, color: 'var(--accent-deep)', fontWeight: 700 }}>{caption}</span>}
      </div>

      {hasData ? (
        <>
          <div style={{ display: 'flex', gap: 10, minWidth: 0 }}>
            {/* y axis */}
            <div className="mono" style={{
              display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
              height: H, fontSize: 9.5, color: 'var(--text-3)', textAlign: 'right',
              flexShrink: 0, fontVariantNumeric: 'tabular-nums',
            }}>
              <span>{fmtINRCompact(max)}</span>
              <span>{fmtINRCompact(mid)}</span>
              <span>{fmtINRCompact(min)}</span>
            </div>

            <div style={{ flex: 1, minWidth: 0, position: 'relative' }}>
              {/* gridlines at the three y ticks */}
              {[0, 0.5, 1].map(f => (
                <div key={f} style={{
                  position: 'absolute', left: 0, right: 0, top: `${f * 100}%`,
                  borderTop: '1px dashed var(--border)', opacity: 0.7, pointerEvents: 'none',
                }} />
              ))}
              <div style={{ width: '100%', overflow: 'hidden' }}>
                <Sparkline data={data} width={600} height={H} color="var(--accent-solid)" stretch />
              </div>
            </div>
          </div>

          {/* x axis */}
          {xTicks.length > 0 && (
            <div style={{
              display: 'flex', justifyContent: 'space-between',
              fontSize: 9.5, color: 'var(--text-3)', marginTop: 6,
            }}>
              {xTicks.map((t, i) => <span key={i}>{t}</span>)}
            </div>
          )}
        </>
      ) : (
        <div style={{ height: H, display: 'grid', placeItems: 'center', color: 'var(--text-3)', fontSize: 12 }}>
          Not enough data yet
        </div>
      )}
    </div>
  )
}

// ── Date group header (mobile ledger) ─────────────────────────────────────────
export function DateGroupHeader({ label }) {
  return (
    <div style={{
      fontSize: 12, fontWeight: 700, color: 'var(--text-2)',
      letterSpacing: '0.01em', padding: '4px 4px 2px',
    }}>{label}</div>
  )
}

function Pill({ children }) {
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', padding: '2px 9px',
      borderRadius: 8, fontSize: 11, fontWeight: 600,
      background: 'var(--surface-2)', border: '1px solid var(--border-soft)',
      color: 'var(--text-2)', whiteSpace: 'nowrap',
    }}>{children}</span>
  )
}

// ── Floating badge (welcome screen) ───────────────────────────────────────────
export function FloatingBadge({ emoji, label, tint = 'plain', style }) {
  const t = TINTS[tint] || TINTS.plain
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 6,
      padding: '7px 14px', borderRadius: 999, fontSize: 13, fontWeight: 600,
      color: 'var(--text)', background: t.bg, border: `1px solid ${t.bd}`,
      boxShadow: '0 6px 18px -8px rgba(42,44,43,0.18)', whiteSpace: 'nowrap',
      ...style,
    }}>
      <span aria-hidden>{emoji}</span>{label}
    </span>
  )
}

// ── Transaction card (mobile ledger + recent activity) ────────────────────────
// kind: 'debit' (spend, shown -₹) | 'credit' (income, shown +₹ in sage)
export function TxnCard({ title, category, mode, amount, kind = 'debit', balance, onClick, showPills = true }) {
  const color = getCategoryColor(category)
  const positive = kind === 'credit'
  return (
    <button type="button" onClick={onClick} disabled={!onClick}
      style={{
        width: '100%', textAlign: 'left', cursor: onClick ? 'pointer' : 'default',
        background: 'var(--surface)', border: '1px solid var(--border)',
        borderRadius: 16, padding: '12px 14px',
        display: 'flex', alignItems: 'center', gap: 12,
      }}>
      <span style={{
        width: 40, height: 40, borderRadius: 999, flexShrink: 0,
        background: `${color}1e`, display: 'grid', placeItems: 'center', fontSize: 19,
      }}>{catEmoji(category)}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--text)', letterSpacing: '-0.01em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {title}
        </div>
        <div style={{ marginTop: 4, display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          {showPills && category && <Pill>{category}</Pill>}
          {showPills && mode && <Pill>{mode}</Pill>}
          {!showPills && category && <span style={{ fontSize: 12, color: 'var(--text-2)' }}>{category}</span>}
        </div>
      </div>
      <div style={{ textAlign: 'right', flexShrink: 0 }}>
        <div className="mono" style={{
          fontSize: 14.5, fontWeight: 800, letterSpacing: '-0.01em',
          color: positive ? 'var(--accent-deep)' : 'var(--text)',
          fontVariantNumeric: 'tabular-nums',
        }}>
          {positive ? '+' : '−'}{fmtINR(Math.abs(amount)).replace('₹', '₹')}
        </div>
        {balance != null && (
          <div style={{ fontSize: 11, color: 'var(--text-2)', marginTop: 2 }}>
            Bal: {fmtINRCompact(balance)}
          </div>
        )}
      </div>
    </button>
  )
}
