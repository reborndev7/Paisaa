import dayjs from 'dayjs'

// Privacy mode (the eye next to Net worth): every amount renders as "₹ ••••"; percentages stay.
// Remembered in this browser; App subscribes and re-renders when it flips.
let hidden = (() => { try { return localStorage.getItem('paisaa:hideAmounts') === '1' } catch { return false } })()
const listeners = new Set()
export const MASKED = '₹ ••••'
export const privacy = {
  get hidden() { return hidden },
  toggle() {
    hidden = !hidden
    try { localStorage.setItem('paisaa:hideAmounts', hidden ? '1' : '0') } catch { /* private mode: session only */ }
    listeners.forEach(f => f())
  },
  subscribe(f) { listeners.add(f); return () => listeners.delete(f) },
}

/** For prebuilt text (insights, AI): masks every rupee figure in privacy mode, leaves it as is otherwise. */
export const maskMoney = (text) => hidden && typeof text === 'string'
  ? text.replace(/[−-]?₹\s?[\d,]+(\.\d+)?\s?(K|L|Cr|k|cr)?/g, MASKED) : text

export const fmtINR = (n) => hidden ? MASKED :
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n ?? 0)

export const fmtINR2 = (n) => hidden ? MASKED :
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n ?? 0)

export const fmtINRCompact = (n) => {
  if (hidden) return MASKED
  if (Math.abs(n) >= 1_00_000) return `₹${(n / 1_00_000).toFixed(1)}L`
  if (Math.abs(n) >= 1_000)    return `₹${(n / 1_000).toFixed(1)}K`
  return `₹${Math.round(n)}`
}

export const fmtUSD = (n) => `$${Number(n ?? 0).toFixed(2)}`

export const fmtPct = (n) => `${(n ?? 0).toFixed(1)}%`

export const fmtDate = (d) => dayjs(d).format('DD MMM YYYY')

export const fmtMonthKey = (mk) => dayjs(mk + '-01').format('MMM YYYY')

export const monthKeyNow = () => dayjs().format('YYYY-MM')

export const prevMonthKey = (mk) => dayjs(mk + '-01').subtract(1, 'month').format('YYYY-MM')

export const deltaColor = (delta) =>
  delta > 0 ? 'var(--success)' : delta < 0 ? 'var(--danger)' : 'var(--text-3)'

export const deltaArrow = (delta) => (delta > 0 ? '↑' : delta < 0 ? '↓' : '–')

/** Icons only in the UI: removes emoji (e.g. from AI replies) and tidies the spacing left behind. */
const EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}\u{20E3}]/gu
export const stripEmoji = (text) => typeof text === 'string' ? text.replace(EMOJI_RE, '').replace(/[ \t]{2,}/g, ' ') : text
