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
      <path d="M20.5 15.5A9 9 0 1 1 8.5 3.7" />
      <path d="M21 12A9 9 0 0 0 12 3v9z" />
    </svg>
  ),
  wealth: ({ size, color, strokeWidth } = {}) => (
    <svg {...baseProps(size, color, strokeWidth)}>
      <path d="M2.5 20.5 9 9.5l3.6 6 2.4-3.5 6.5 8.5z" />
      <path d="M9 9.5V3.5l5 2-5 2" />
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
  chat: ({ size, color, strokeWidth } = {}) => (
    <svg {...baseProps(size, color, strokeWidth)}>
      <path d="M20 11.5a7.5 7.5 0 0 1-10.9 6.7L4 20l1.8-4.6A7.5 7.5 0 1 1 20 11.5z" />
      <path d="M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01" />
    </svg>
  ),
  /* Figma `chat-icon` (42:134) — two stacked bubbles + gold sparkle. Filled, not stroked. */
  aiChat: ({ size = 26, color = 'currentColor', sparkle = '#FFE580' } = {}) => (
    <svg width={size} height={size} viewBox="0 0 26 26" fill="none" style={{ overflow: 'visible' }} aria-hidden="true">
      <rect x="0" y="0" width="18" height="13" rx="4" fill={color} />
      <rect x="10" y="11" width="14" height="10" rx="3" fill={color} opacity="0.65" />
      {/* Gold sparkle at the main bubble's top-right corner (Figma 42:137). */}
      <path
        d="M15.5 -5 Q16.1 -0.9 20 -0.5 Q16.1 -0.1 15.5 4 Q14.9 -0.1 11 -0.5 Q14.9 -0.9 15.5 -5 Z"
        fill={sparkle}
      />
    </svg>
  ),
  send: ({ size, color, strokeWidth } = {}) => (
    <svg {...baseProps(size, color, strokeWidth)}>
      <path d="M3 11l18-8-8 18-2-8z" />
    </svg>
  ),
  check: ({ size, color, strokeWidth } = {}) => (
    <svg {...baseProps(size, color, strokeWidth)}>
      <path d="M4 12.5l5 5L20 6.5" />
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
  edit: ({ size, color, strokeWidth } = {}) => (
    <svg {...baseProps(size, color, strokeWidth)}>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  ),
  trash: ({ size, color, strokeWidth } = {}) => (
    <svg {...baseProps(size, color, strokeWidth)}>
      <path d="M3 6h18" />
      <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6M14 11v6" />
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
          <stop offset="0" stopColor="var(--accent)"/>
          <stop offset="1" stopColor="#D87840"/>
        </linearGradient>
      </defs>
      <circle cx="12" cy="12" r="9" stroke="url(#cs)" strokeWidth="2.5" fill="none" strokeDasharray="38 18" strokeLinecap="round"/>
    </svg>
  )
}
