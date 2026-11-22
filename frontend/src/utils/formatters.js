import dayjs from 'dayjs'

export const fmtINR = (n) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n ?? 0)

export const fmtINR2 = (n) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n ?? 0)

export const fmtINRCompact = (n) => {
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
