/**
 * Premium icon set — Lucide-inspired strokes, animation-ready.
 * All icons accept { size, color, strokeWidth, animate } props.
 * `animate` adds subtle hover micro-motion (gradient sweep, draw-in, rotation).
 */

const baseProps = (size = 20, color = 'currentColor', strokeWidth = 1.7) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: color,
  strokeWidth,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
})

// ── Brand mark (matches public/favicon.svg exactly) ─────────────────────────
export function BrandMark({ size = 40 }) {
  const id = `bm-${size}`
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" style={{ display: 'block', flexShrink: 0 }}>
      <defs>
        <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0"   stopColor="#1B2A8E"/>
          <stop offset=".45" stopColor="#4B6AE0"/>
          <stop offset=".8"  stopColor="#7E63E8"/>
          <stop offset="1"   stopColor="#D87840"/>
        </linearGradient>
        <radialGradient id={`${id}-hi`} cx=".3" cy=".22" r=".75">
          <stop offset="0" stopColor="#fff" stopOpacity=".55"/>
          <stop offset="1" stopColor="#fff" stopOpacity="0"/>
        </radialGradient>
        <linearGradient id={`${id}-sh`} x1="0" y1="40" x2="0" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#000" stopOpacity="0"/>
          <stop offset="1" stopColor="#000" stopOpacity=".18"/>
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#${id}-bg)`}/>
      <rect width="64" height="64" rx="16" fill={`url(#${id}-hi)`}/>
      <rect width="64" height="64" rx="16" fill={`url(#${id}-sh)`}/>
      <g fill="none" stroke="#fff" strokeWidth="4.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 18h22"/>
        <path d="M21 26h22"/>
        <path d="M21 18c8 0 12 3.6 12 8.4 0 4.8-4 8.4-12 8.4"/>
        <path d="M21 34.8h6l15 11.2"/>
      </g>
      <rect x="1.5" y="1.5" width="61" height="61" rx="14.5" fill="none" stroke="#fff" strokeOpacity=".22" strokeWidth="1"/>
    </svg>
  )
}

// ── Navigation icons ─────────────────────────────────────────────────────────
export const Icon = {
  dashboard: ({ size, color, strokeWidth } = {}) => (
    <svg {...baseProps(size, color, strokeWidth)}>
      <rect x="3"  y="3"  width="7" height="9" rx="2" />
      <rect x="14" y="3"  width="7" height="5" rx="2" />
      <rect x="14" y="12" width="7" height="9" rx="2" />
      <rect x="3"  y="16" width="7" height="5" rx="2" />
    </svg>
  ),
  expenses: ({ size, color, strokeWidth } = {}) => (
    <svg {...baseProps(size, color, strokeWidth)}>
      <path d="M3 7h13l-2 -3" />
      <path d="M21 17H8l2 3" />
    </svg>
  ),
  income: ({ size, color, strokeWidth } = {}) => (
    <svg {...baseProps(size, color, strokeWidth)}>
      <path d="M12 4v12" />
      <path d="M7 11l5 5 5-5" />
      <path d="M4 20h16" />
    </svg>
  ),
  transactions: ({ size, color, strokeWidth } = {}) => (
    <svg {...baseProps(size, color, strokeWidth)}>
      <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
      <rect x="9" y="3" width="6" height="4" rx="2" />
      <path d="M9 12h6" />
      <path d="M9 16h4" />
    </svg>
  ),
  investments: ({ size, color, strokeWidth } = {}) => (
    <svg {...baseProps(size, color, strokeWidth)}>
      <path d="M3 17l5-5 4 3 7-8" />
      <path d="M14 7h6v6" />
    </svg>
  ),
  trends: ({ size, color, strokeWidth } = {}) => (
    <svg {...baseProps(size, color, strokeWidth)}>
      <path d="M3 3v18h18" />
      <path d="M7 15l3-4 3 3 5-7" />
    </svg>
  ),
  people: ({ size, color, strokeWidth } = {}) => (
    <svg {...baseProps(size, color, strokeWidth)}>
      <circle cx="9" cy="7" r="3" />
      <path d="M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      <path d="M21 21v-2a4 4 0 0 0-3-3.87" />
    </svg>
  ),
  settings: ({ size, color, strokeWidth } = {}) => (
    <svg {...baseProps(size, color, strokeWidth)}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.02a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  ),
  search: ({ size, color, strokeWidth } = {}) => (
    <svg {...baseProps(size, color, strokeWidth)}>
      <circle cx="11" cy="11" r="7" />
      <path d="M21 21l-4.3-4.3" />
    </svg>
  ),
  bell: ({ size, color, strokeWidth } = {}) => (
    <svg {...baseProps(size, color, strokeWidth)}>
      <path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.7 21a2 2 0 0 1-3.4 0" />
    </svg>
  ),
  sparkles: ({ size, color, strokeWidth } = {}) => (
    <svg {...baseProps(size, color, strokeWidth)}>
      <path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6z" />
      <path d="M19 14v4" /><path d="M17 16h4" />
    </svg>
  ),
  send: ({ size, color, strokeWidth } = {}) => (
    <svg {...baseProps(size, color, strokeWidth)}>
      <path d="M3 11l18-8-8 18-2-8z" />
    </svg>
  ),
  close: ({ size, color, strokeWidth } = {}) => (
    <svg {...baseProps(size, color, strokeWidth)}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  ),
  arrowDown: ({ size, color, strokeWidth } = {}) => (
    <svg {...baseProps(size, color, strokeWidth)}>
      <path d="M6 9l6 6 6-6" />
    </svg>
  ),
  arrowUp: ({ size, color, strokeWidth } = {}) => (
    <svg {...baseProps(size, color, strokeWidth)}>
      <path d="M6 15l6-6 6 6" />
    </svg>
  ),
  arrowRight: ({ size, color, strokeWidth } = {}) => (
    <svg {...baseProps(size, color, strokeWidth)}>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  ),
  arrowLeft: ({ size, color, strokeWidth } = {}) => (
    <svg {...baseProps(size, color, strokeWidth)}>
      <path d="M19 12H5M11 18l-6-6 6-6" />
    </svg>
  ),
  plus: ({ size, color, strokeWidth } = {}) => (
    <svg {...baseProps(size, color, strokeWidth)}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  ),
  menu: ({ size, color, strokeWidth } = {}) => (
    <svg {...baseProps(size, color, strokeWidth)}>
      <path d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  ),
  refresh: ({ size, color, strokeWidth } = {}) => (
    <svg {...baseProps(size, color, strokeWidth)}>
      <path d="M3 12a9 9 0 0 1 15-6.7L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M21 12a9 9 0 0 1-15 6.7L3 16" />
      <path d="M3 21v-5h5" />
    </svg>
  ),
  wallet: ({ size, color, strokeWidth } = {}) => (
    <svg {...baseProps(size, color, strokeWidth)}>
      <path d="M3 7v10a3 3 0 0 0 3 3h12a3 3 0 0 0 3-3v-7H7a2 2 0 0 1 0-4h14V6a2 2 0 0 0-2-2H6a3 3 0 0 0-3 3z" />
      <circle cx="17" cy="13" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  ),
  spark: ({ size, color, strokeWidth } = {}) => (
    <svg {...baseProps(size, color, strokeWidth)}>
      <path d="M12 2v6M12 16v6M2 12h6M16 12h6M5 5l4.2 4.2M14.8 14.8L19 19M5 19l4.2-4.2M14.8 9.2L19 5" />
    </svg>
  ),
  rupee: ({ size, color, strokeWidth } = {}) => (
    <svg {...baseProps(size, color, strokeWidth)}>
      <path d="M6 5h12" />
      <path d="M6 9h12" />
      <path d="M6 5c4 0 6 1.6 6 4 0 2.4-2 4-6 4" />
      <path d="M6 13h4l8 7" />
    </svg>
  ),
  history: ({ size, color, strokeWidth } = {}) => (
    <svg {...baseProps(size, color, strokeWidth)}>
      <path d="M3 12a9 9 0 1 0 3-6.7" />
      <path d="M3 4v5h5" />
      <path d="M12 7v5l3 2" />
    </svg>
  ),
}

// ── Animated coin spinner (for loading) ──────────────────────────────────────
export function CoinSpinner({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" style={{ animation: 'spinSlow 1.2s linear infinite' }}>
      <defs>
        <linearGradient id="cs" x1="0" y1="0" x2="24" y2="24">
          <stop offset="0" stopColor="#4B6AE0"/>
          <stop offset="1" stopColor="#D87840"/>
        </linearGradient>
      </defs>
      <circle cx="12" cy="12" r="9" stroke="url(#cs)" strokeWidth="2.5" fill="none" strokeDasharray="38 18" strokeLinecap="round"/>
    </svg>
  )
}
