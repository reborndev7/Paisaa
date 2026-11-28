import { motion } from 'motion/react'
import { useBreakpoint, useCardTilt } from './ui.jsx'

/**
 * Editorial split hero used at the top of every tab.
 *
 *   ┌──────────────────────────────────────────────────────────────┐
 *   │ eyebrow · mono                                                │
 *   │                                                               │
 *   │ DISPLAY-LG HEADLINE WITH                  ┌──────────────┐    │
 *   │ INLINE ACCENT WORD.                       │ right pod    │    │
 *   │ supporting line (text-2).                 │ (KPIs / CTA) │    │
 *   │                                           └──────────────┘    │
 *   │ chips / sub-controls (optional)                               │
 *   └──────────────────────────────────────────────────────────────┘
 *
 * The headline accepts arbitrary children so callers can embed an
 * accent <span className="gradient-stroke"> inside the wording.
 *
 * Spacing rhythm: section padding is enforced from the OUTSIDE (the tab
 * decides gap between sections). The hero itself is dense + breathing.
 */
export function PageHero({
  eyebrow,
  title,
  subtitle,
  pod,        // ReactNode rendered on the right side (KPIs, CTAs, status)
  chips,      // optional ReactNode shown beneath the headline (filters, sub-tabs)
  align = 'split',  // 'split' (default) | 'center'
}) {
  const bp = useBreakpoint()
  const stack = bp.isMobile || align === 'center'

  return (
    <header style={{
      position: 'relative',
      paddingBottom: 4,
      marginBottom: 8,
    }}>
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        style={{
          position: 'relative',
          zIndex: 1,
          display: 'flex',
          flexDirection: stack ? 'column' : 'row',
          alignItems: 'center',
          justifyContent: stack ? 'flex-start' : 'space-between',
          gap: stack ? 22 : 32,
        }}
      >
        {/* Left — headline column */}
        <div style={{ flex: 1, minWidth: 260, maxWidth: 760 }}>
          {eyebrow && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.05, duration: 0.5 }}
              className="mono"
              style={{
                fontSize: 11, fontWeight: 600,
                letterSpacing: '0.28em',
                textTransform: 'uppercase',
                color: 'var(--text-2)',
                marginBottom: 14,
              }}
            >
              {eyebrow}
            </motion.div>
          )}
          <motion.h1
            className="display-lg"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1, duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            style={{
              margin: 0,
              maxWidth: 720,
            }}
          >
            {title}
          </motion.h1>
          {subtitle && (
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.22, duration: 0.6 }}
              style={{
                marginTop: 14,
                fontSize: 15.5,
                lineHeight: 1.55,
                color: 'var(--text-2)',
                maxWidth: 620,
                letterSpacing: '-0.005em',
              }}
            >
              {subtitle}
            </motion.p>
          )}
        </div>

        {/* Right — info pod */}
        {pod && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.18, duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
            style={{
              flexShrink: 0,
              alignSelf: stack ? 'stretch' : 'center',
            }}
          >
            {pod}
          </motion.div>
        )}
      </motion.div>

      {chips && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3, duration: 0.55 }}
          style={{
            position: 'relative',
            zIndex: 1,
            marginTop: 24,
            display: 'flex',
            flexWrap: 'wrap',
            gap: 10,
            alignItems: 'center',
          }}
        >
          {chips}
        </motion.div>
      )}
    </header>
  )
}

/**
 * Compact 3-up KPI strip designed to live in PageHero's `pod` slot.
 * Big mono numerals on a glass surface — no gradients, no tiles.
 */
export function HeroStatStrip({ items = [] }) {
  const { isMobile } = useBreakpoint()
  const { ref, tiltStyle } = useCardTilt(4)
  return (
    <div ref={ref} style={{
      ...tiltStyle,
      // Grid with minmax(0,1fr) columns so cells always share the width and
      // never push the strip past the viewport (the flexbox min-width:auto trap).
      display: 'grid',
      gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))`,
      gap: isMobile ? 10 : 0,
      background: 'color-mix(in srgb, var(--surface) 82%, transparent)',
      backdropFilter: 'saturate(180%) blur(14px)',
      WebkitBackdropFilter: 'saturate(180%) blur(14px)',
      borderRadius: 18,
      border: '1px solid var(--border)',
      padding: isMobile ? '12px 14px' : '14px 18px',
      boxShadow: 'var(--shadow-sm)',
    }}>
      {items.map((it, i) => (
        <div key={i} style={{
          minWidth: 0,
          paddingLeft: (isMobile || i === 0) ? 0 : 18,
          paddingRight: (isMobile || i === items.length - 1) ? 0 : 18,
          borderLeft: (!isMobile && i !== 0) ? '1px solid var(--border)' : 'none',
        }}>
          <div className="mono" style={{
            fontSize: 9.5, fontWeight: 600, letterSpacing: isMobile ? '0.12em' : '0.22em',
            color: 'var(--text-2)', textTransform: 'uppercase', lineHeight: 1.25,
          }}>
            {it.label}
          </div>
          <div className="font-display" style={{
            marginTop: 4,
            fontSize: isMobile ? 'clamp(13px, 3.8vw, 18px)' : 22, fontWeight: 800, letterSpacing: '-0.025em',
            color: it.accent || 'var(--text)',
            lineHeight: 1.1,
            wordBreak: 'break-all',
          }}>
            {it.value}
          </div>
          {it.sub && (
            <div style={{ marginTop: 2, fontSize: 11, color: 'var(--text-2)', whiteSpace: 'nowrap' }}>
              {it.sub}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

// Tint → { surface, border, dot } lookup for the signature stat cards.
const TINTS = {
  plain:    { bg: 'var(--surface)',      bd: 'var(--border)',     dot: 'var(--dot-sage)'     },
  sage:     { bg: 'var(--tint-sage)',    bd: '#DAE4DD',           dot: 'var(--dot-sage)'     },
  peach:    { bg: 'var(--tint-peach)',   bd: '#F1E3D4',           dot: 'var(--dot-peach)'    },
  lavender: { bg: 'var(--tint-lavender)',bd: '#E4DCF0',           dot: 'var(--dot-lavender)' },
  blue:     { bg: 'var(--tint-blue)',    bd: '#DCE8F3',           dot: 'var(--dot-blue)'     },
}

/**
 * The signature paisaa stat-card row — soft tinted cards, each a small grey
 * label above a big display value. Optional emoji chip on the left (used on
 * the Transactions category cards). Renders as a responsive grid.
 *
 *   items: [{ label, value, tint?, accent?, icon?, sub? }]
 */
export function StatCards({ items = [], minCol = 200 }) {
  const { isMobile } = useBreakpoint()
  return (
    <div style={{
      display: 'grid',
      gridTemplateColumns: isMobile
        ? (items.length <= 2 ? `repeat(${items.length}, minmax(0,1fr))` : '1fr')
        : `repeat(auto-fit, minmax(${minCol}px, 1fr))`,
      gap: isMobile ? 12 : 16,
      minWidth: 0,
    }}>
      {items.map((it, i) => <StatTile key={i} it={it} />)}
    </div>
  )
}

function StatTile({ it }) {
  // Uniform glass tiles like the app: no pastel tints or tilt; colour only on values that mean something (it.accent).
  const t = TINTS.plain
  return (
    <div style={{
      position: 'relative', overflow: 'hidden',
      background: 'var(--glass-bg)', WebkitBackdropFilter: 'var(--glass-blur)', backdropFilter: 'var(--glass-blur)',
      border: '1px solid var(--glass-border)', boxShadow: 'var(--shadow-sm), inset 0 1px 0 rgba(255,255,255,0.55)',
      borderRadius: 'var(--r-lg)',
      padding: it.icon ? '16px 18px' : '20px 22px',
      minWidth: 0,
      display: 'flex',
      gap: 12,
      alignItems: it.icon ? 'center' : 'flex-start',
      flexDirection: it.icon ? 'row' : 'column',
    }}>
      {it.icon && (
        <span style={{
          width: 40, height: 40, borderRadius: 12, flexShrink: 0,
          background: 'color-mix(in srgb, var(--surface) 70%, transparent)', border: `1px solid ${t.bd}`,
          display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20,
        }}>{it.icon}</span>
      )}
      <div style={{ minWidth: 0 }}>
        <div style={{
          fontSize: 13, fontWeight: 500, color: 'var(--text-2)',
          letterSpacing: '-0.005em', whiteSpace: 'nowrap',
          overflow: 'hidden', textOverflow: 'ellipsis',
        }}>{it.label}</div>
        <div className="font-display" style={{
          marginTop: it.icon ? 2 : 8,
          fontSize: it.icon ? 20 : 'clamp(22px, 2.2vw, 30px)',
          fontWeight: 800, letterSpacing: '-0.03em', lineHeight: 1.05,
          color: it.accent || 'var(--text)',
          overflowWrap: 'anywhere',
        }}>{it.value}</div>
        {it.sub && (
          <div style={{ marginTop: 5, fontSize: 12, color: 'var(--text-2)' }}>{it.sub}</div>
        )}
      </div>
    </div>
  )
}

/**
 * Single CTA pod — primary button anchored top-right with a context line.
 */
export function HeroActionPod({ children }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      {children}
    </div>
  )
}

/**
 * Section header used between hero and a long content block.
 * Bigger than a card title, paired with a thin rule.
 */
export function SectionHeader({ eyebrow, title, action }) {
  return (
    <div style={{
      display: 'flex',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
      gap: 16,
      marginBottom: 18,
      paddingBottom: 12,
      borderBottom: '1px solid var(--border-soft)',
    }}>
      <div>
        {eyebrow && (
          <div className="mono" style={{
            fontSize: 10, fontWeight: 600, letterSpacing: '0.24em',
            color: 'var(--text-2)', textTransform: 'uppercase', marginBottom: 8,
          }}>
            {eyebrow}
          </div>
        )}
        <h2 className="font-display" style={{
          fontSize: 24, fontWeight: 800, letterSpacing: '-0.025em', lineHeight: 1.1,
          color: 'var(--text)', margin: 0,
        }}>
          {title}
        </h2>
      </div>
      {action}
    </div>
  )
}
