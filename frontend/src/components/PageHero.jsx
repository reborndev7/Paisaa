import { motion } from 'motion/react'
import { useBreakpoint } from './ui.jsx'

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
      paddingBottom: 28,
      borderBottom: '1px solid var(--border-soft)',
      marginBottom: 8,
    }}>
      {/* Ambient blur — adds depth without flat color */}
      <div aria-hidden style={{
        position: 'absolute', inset: '-40px -20px 0 -20px',
        background:
          'radial-gradient(800px 240px at 12% 20%, rgba(75,106,224,0.08) 0%, transparent 60%),' +
          'radial-gradient(600px 200px at 95% 100%, rgba(216,120,64,0.06) 0%, transparent 60%)',
        pointerEvents: 'none',
        zIndex: 0,
      }} />

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        style={{
          position: 'relative',
          zIndex: 1,
          display: 'flex',
          flexDirection: stack ? 'column' : 'row',
          alignItems: stack ? 'stretch' : 'center',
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
              alignSelf: stack ? 'stretch' : 'flex-end',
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
  return (
    <div style={{
      // Grid with minmax(0,1fr) columns so cells always share the width and
      // never push the strip past the viewport (the flexbox min-width:auto trap).
      display: 'grid',
      gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))`,
      gap: isMobile ? 10 : 0,
      background: 'rgba(255,255,255,0.7)',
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
            fontSize: isMobile ? 'clamp(15px, 4.6vw, 20px)' : 22, fontWeight: 800, letterSpacing: '-0.025em',
            color: it.accent || 'var(--text)',
            lineHeight: 1.05,
            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
          }}>
            {it.value}
          </div>
          {it.sub && (
            <div style={{ marginTop: 2, fontSize: 11, color: 'var(--text-2)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {it.sub}
            </div>
          )}
        </div>
      ))}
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
