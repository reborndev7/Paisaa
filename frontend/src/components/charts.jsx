import { useState, useRef, useEffect } from 'react'
import { CategoryIcon } from './Icon3D.jsx'
import { ProgressBar } from './ui.jsx'
import { getCategoryColor } from '../utils/categoryColors.js'
import { fmtINRCompact, fmtINR, fmtPct } from '../utils/formatters.js'

// Smooth line through points. Control points sit at the segment's horizontal
// midpoint but keep their endpoint's y, so each segment stays within its own
// y-range — no overshoot dipping below zero, which a Catmull-Rom spline would do.
function smoothPath(pts) {
  if (pts.length < 2) return ''
  let d = `M${pts[0][0]},${pts[0][1]}`
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1]
    const [x1, y1] = pts[i]
    const mx = (x0 + x1) / 2
    d += ` C${mx},${y0} ${mx},${y1} ${x1},${y1}`
  }
  return d
}

// ── Sparkline ─────────────────────────────────────────────────────────────────
export function Sparkline({ data, width, height, color, stretch }) {
  const W = width ?? 80, H = height ?? 32
  if (!data || data.length < 2) return <span style={{ color: '#CFC9BC', fontSize: 11 }}>—</span>
  const min = Math.min(...data), max = Math.max(...data)
  const range = max - min || 1
  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1)) * (W - 4) + 2
    const y = H - ((v - min) / range) * (H - 6) - 3
    return [x, y]
  })
  const trend = data[data.length - 1] >= data[0]
  const c = color ?? (trend ? 'var(--accent-solid)' : '#A9C3EE')
  const line = smoothPath(pts)
  const areaPath = `${line} L${pts[pts.length - 1][0]},${H} L${pts[0][0]},${H} Z`
  // Colours can be `var(--token)`, whose punctuation is illegal in an SVG id —
  // an unresolvable url(#…) silently falls back to black fill.
  const gradId = `sg-${c.replace(/[^a-zA-Z0-9]/g, '')}`
  return (
    <svg
      width={stretch ? '100%' : W} height={H}
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio={stretch ? 'none' : 'xMidYMid meet'}
      style={{ display: 'block', overflow: 'hidden' }}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={c} stopOpacity={0.18} />
          <stop offset="100%" stopColor={c} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path d={line} fill="none" stroke={c} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" vectorEffect={stretch ? 'non-scaling-stroke' : undefined} />
      {!stretch && <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r={2.5} fill={c} />}
    </svg>
  )
}

// ── Donut Chart ───────────────────────────────────────────────────────────────
// Same design as the app: thin rounded ring with the total inside, then full-width rows
// (3D icon, name, amount, share %, share bar). Hovering a row or a slice highlights both.
export function DonutChart({ data, size, centerLabel = 'spent' }) {
  const [hov, setHov] = useState(null)
  // Layout follows the space the card actually has: two columns (ring | rows) once there's room for both
  // to breathe, stacked in narrow cards and on phones. Measured, not guessed from the viewport.
  const boxRef = useRef(null)
  const [wide, setWide] = useState(false)
  useEffect(() => {
    const el = boxRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([e]) => setWide(e.contentRect.width >= 600))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const columns = wide
  const S = size ?? 184
  const all = (data ?? []).filter(d => d.amount > 0).sort((a, b) => b.amount - a.amount)
  const total = all.reduce((s, d) => s + d.amount, 0)
  if (!total) return null
  // Fold the tail into "Other" only when that hides two or more slices; a single leftover keeps its own name
  // (folding one slice just renamed it, e.g. Commodities showed up as a second "Other").
  const keep = all.length <= 7 ? all.length : 6
  const top = all.slice(0, keep)
  const rest = all.slice(keep).reduce((s, d) => s + d.amount, 0)
  const rows = rest > 0 ? [...top, { category: 'Other', amount: rest, emoji: '📦' }] : top
  const stroke = S * 0.1, r = (S - stroke) / 2, C = 2 * Math.PI * r, gap = all.length > 1 ? Math.min(6, C * 0.012) : 0
  let offset = 0
  const colorOf = d => d.color ?? getCategoryColor(d.category)
  const segs = all.map(d => {
    const len = (d.amount / total) * C
    const seg = { ...d, dash: Math.max(len - gap, 0.1), offset }
    offset += len
    return seg
  })
  const hovItem = all.find(d => d.category === hov)
  return (
    // columns: ring on the left, rows on the right (wide cards); otherwise stacked (narrow cards, mobile).
    <div ref={boxRef} style={{ display: 'flex', flexDirection: columns ? 'row' : 'column', alignItems: 'center', gap: columns ? 48 : 22, width: '100%' }}>
      <div style={{ position: 'relative', width: S, height: S, flexShrink: 0 }}>
        <svg width={S} height={S} viewBox={`0 0 ${S} ${S}`} style={{ transform: 'rotate(-90deg)', display: 'block' }}>
          {segs.map(sg => (
            <circle key={sg.category} cx={S / 2} cy={S / 2} r={r} fill="none" stroke={colorOf(sg)}
              strokeWidth={hov === sg.category ? stroke * 1.25 : stroke} strokeLinecap="round"
              strokeDasharray={`${sg.dash} ${C}`} strokeDashoffset={-sg.offset}
              opacity={hov === null || hov === sg.category ? 1 : 0.3}
              style={{ cursor: 'pointer', transition: 'opacity 0.15s, stroke-width 0.15s' }}
              onMouseEnter={() => setHov(sg.category)} onMouseLeave={() => setHov(null)} />
          ))}
        </svg>
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center', pointerEvents: 'none' }}>
          <div>
            <div className="font-display" style={{ fontSize: S * 0.14, fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.03em' }}>
              {fmtINRCompact(hovItem ? hovItem.amount : total)}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-2)', marginTop: 2, maxWidth: S * 0.6, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {hovItem ? hovItem.category : centerLabel}
            </div>
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, width: '100%', flex: columns ? 1 : undefined, minWidth: 0 }}>
        {rows.map(d => {
          const c = colorOf(d)
          const pct = (d.amount / total) * 100
          return (
            <div key={d.category} onMouseEnter={() => setHov(d.category)} onMouseLeave={() => setHov(null)}
              style={{ display: 'flex', alignItems: 'center', gap: 12, opacity: hov === null || hov === d.category ? 1 : 0.45, transition: 'opacity 0.15s' }}>
              <CategoryIcon category={d.category} emoji={d.emoji} size={34} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 6 }}>
                  <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 600, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.category}</span>
                  <span className="mono" style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text)' }}>{fmtINRCompact(d.amount)}</span>
                  <span style={{ fontSize: 12, color: 'var(--text-3)', width: 34, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{Math.round(pct)}%</span>
                </div>
                <ProgressBar pct={pct} color={c} height={6} />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ── Grouped Bar Chart (Income vs Expenses) ────────────────────────────────────
export function BarChart({ data, height }) {
  const [hov, setHov] = useState(null)
  const H = height ?? 200
  if (!data || !data.length) return null
  const allVals = data.flatMap(d => [d.income, d.expenses])
  const maxVal = Math.max(...allVals, 1)
  const barW = 13, gap = 3, groupW = barW * 2 + gap + 18
  const padL = 50, padT = 52, padB = 38, padR = 16
  const chartW = data.length * groupW + padL + padR
  const getY = v => padT + (1 - v / maxVal) * H

  return (
    <div style={{ overflowX: 'auto', width: '100%', minWidth: 0 }}>
      <svg width={chartW} height={H + padT + padB} viewBox={`0 0 ${chartW} ${H + padT + padB}`} style={{ display: 'block', maxWidth: '100%', minWidth: Math.max(chartW, 320) }}>
        {[0, 0.25, 0.5, 0.75, 1].map(f => {
          const y = padT + (1 - f) * H
          return (
            <g key={f}>
              <line x1={padL} y1={y} x2={chartW - padR} y2={y} stroke={f === 0 ? 'var(--border-focus)' : 'var(--border)'} strokeWidth={f === 0 ? 1.5 : 1} />
              <text x={padL - 5} y={y + 4} textAnchor="end" fontSize={11} fill="var(--text-2)" fontFamily="'Plus Jakarta Sans Variable',sans-serif">{fmtINRCompact(maxVal * f)}</text>
            </g>
          )
        })}
        {data.map((d, i) => {
          const gx = padL + i * groupW
          const incH = Math.max((d.income / maxVal) * H, 2)
          const expH = Math.max((d.expenses / maxVal) * H, 2)
          const isH = hov === i
          const incY = getY(d.income)
          const expY = getY(d.expenses)
          return (
            <g key={d.month ?? i} onMouseEnter={() => setHov(i)} onMouseLeave={() => setHov(null)} style={{ cursor: 'pointer' }}>
              {isH && <rect x={gx - 3} y={padT} width={barW * 2 + gap + 6} height={H} rx={6} fill="var(--accent-light)" />}
              <defs>
                <linearGradient id={`inc-${i}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--accent-solid)" /><stop offset="100%" stopColor="var(--accent-solid)" /></linearGradient>
                <linearGradient id={`exp-${i}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#A9C3EE" /><stop offset="100%" stopColor="#A9C3EE" /></linearGradient>
              </defs>
              <rect x={gx} y={incY} width={barW} height={incH} rx={4} fill="var(--accent-solid)" opacity={isH ? 1 : 0.9} />
              <rect x={gx + barW + gap} y={expY} width={barW} height={expH} rx={4} fill="#A9C3EE" opacity={isH ? 1 : 0.9} />
              {isH && (
                <g>
                  <rect x={gx - 8} y={padT - 46} width={90} height={42} rx={7} fill="var(--text)" opacity={0.92} />
                  <text x={gx + 28} y={padT - 31} textAnchor="middle" fontSize={9} fill="var(--surface-3)" fontFamily="'Plus Jakarta Sans Variable',sans-serif">{d.month ?? d.month_key}</text>
                  <text x={gx + 28} y={padT - 19} textAnchor="middle" fontSize={9} fill="var(--accent-solid)" fontFamily="'Plus Jakarta Sans Variable',sans-serif">In {fmtINRCompact(d.income)}</text>
                  <text x={gx + 28} y={padT - 8} textAnchor="middle" fontSize={9} fill="#A9C3EE" fontFamily="'Plus Jakarta Sans Variable',sans-serif">Out {fmtINRCompact(d.expenses)}</text>
                </g>
              )}
              <text x={gx + barW + gap / 2} y={H + padT + 22} textAnchor="middle" fontSize={9} fill="var(--text-2)" fontFamily="'Plus Jakarta Sans Variable',sans-serif">{d.month ?? d.month_key}</text>
            </g>
          )
        })}
        <g transform={`translate(${chartW - 108},2)`}>
          <circle cx={4} cy={5} r={4} fill="var(--accent-solid)" />
          <text x={12} y={8} fontSize={10} fill="var(--text-2)" fontFamily="'Plus Jakarta Sans Variable',sans-serif">Income</text>
          <circle cx={60} cy={5} r={4} fill="#A9C3EE" />
          <text x={68} y={8} fontSize={10} fill="var(--text-2)" fontFamily="'Plus Jakarta Sans Variable',sans-serif">Expenses</text>
        </g>
      </svg>
    </div>
  )
}

// ── Area / Multi-line Chart ────────────────────────────────────────────────────
export function AreaChart({ series, months, height, activeCategories }) {
  const [hov, setHov] = useState(null)
  const H = height ?? 220
  const W = 560
  const padL = 48, padT = 14, padB = 28, padR = 14
  const innerW = W - padL - padR, innerH = H - padT - padB
  const monthList = months ?? []
  const active = activeCategories ?? (series ?? []).map(s => s.category)
  // Only render series that have data points aligned with the month axis
  const activeSeries = (series ?? []).filter(s =>
    active.includes(s.category) && Array.isArray(s.values) && s.values.length > 0
  )
  const allVals = activeSeries.flatMap(s => s.values)
  if (!activeSeries.length || monthList.length < 2) {
    return (
      <div style={{ padding: '40px 0', textAlign: 'center', color: 'var(--text-3)', fontSize: 13 }}>
        Not enough data to plot trends
      </div>
    )
  }
  const maxVal = Math.max(...allVals, 1)
  const gx = i => padL + (i / (monthList.length - 1)) * innerW
  const gy = v => padT + (1 - v / maxVal) * innerH

  return (
    <div style={{ width: '100%', minWidth: 0, overflow: 'hidden' }}>
      <svg width="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" style={{ display: 'block', maxWidth: '100%' }}>
        {[0, 0.25, 0.5, 0.75, 1].map(f => {
          const y = gy(maxVal * f)
          return (
            <g key={f}>
              <line x1={padL} y1={y} x2={W - padR} y2={y} stroke={f === 0 ? 'var(--border-focus)' : 'var(--border)'} strokeWidth={f === 0 ? 1.5 : 1} strokeDasharray={f === 0 ? '0' : '4,4'} />
              <text x={padL - 6} y={y + 4} textAnchor="end" fontSize={9} fill="var(--text-3)" fontFamily="'Plus Jakarta Sans Variable',sans-serif">{fmtINRCompact(maxVal * f)}</text>
            </g>
          )
        })}
        {activeSeries.map(s => {
          const pts = s.values.map((v, i) => [gx(i), gy(v)])
          const line = pts.map(p => p.join(',')).join(' ')
          const area = `M${pts[0][0]},${pts[0][1]} ${pts.slice(1).map(p => `L${p[0]},${p[1]}`).join(' ')} L${pts[pts.length - 1][0]},${gy(0)} L${pts[0][0]},${gy(0)} Z`
          const isFade = hov !== null && hov !== s.category
          return (
            <g key={s.category} style={{ cursor: 'pointer' }} onMouseEnter={() => setHov(s.category)} onMouseLeave={() => setHov(null)}>
              <path d={area} fill={s.color} opacity={isFade ? 0.04 : 0.08} />
              <polyline points={line} fill="none" stroke={s.color} strokeWidth={isFade ? 1 : 2.2} strokeLinecap="round" strokeLinejoin="round" opacity={isFade ? 0.3 : 1} />
              {!isFade && pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={3} fill={s.color} opacity={0.7} />)}
            </g>
          )
        })}
        {monthList.map((m, i) => (
          <text key={m} x={gx(i)} y={H - 6} textAnchor="middle" fontSize={9} fill="var(--text-2)" fontFamily="'Plus Jakarta Sans Variable',sans-serif">{m}</text>
        ))}
      </svg>
    </div>
  )
}

// ── Savings Rate Line ─────────────────────────────────────────────────────────
export function SavingsLine({ data, height, valueKey = 'rate', tickFormatter, tooltipFormatter, xLabelStep = 1 }) {
  const [hov, setHov] = useState(null)
  const H = height ?? 180, W = 520
  const padL = 46, padT = 14, padB = 26, padR = 30
  const innerW = W - padL - padR, innerH = H - padT - padB
  if (!data || !data.length) return null
  const maxR = Math.max(...data.map(d => Number(d[valueKey] ?? 0)), 1)
  const gx = i => padL + (i / (data.length - 1)) * innerW
  const gy = v => padT + (1 - v / maxR) * innerH
  const pts = data.map((d, i) => [gx(i), gy(Number(d[valueKey] ?? 0))])
  const yFmt = tickFormatter ?? ((v) => `${v.toFixed(0)}%`)
  const tipFmt = tooltipFormatter ?? ((v) => `${Number(v ?? 0).toFixed(1)}%`)
  const area = `M${pts[0][0]},${pts[0][1]} ${pts.slice(1).map(p => `L${p[0]},${p[1]}`).join(' ')} L${pts[pts.length - 1][0]},${gy(0)} L${pts[0][0]},${gy(0)} Z`
  return (
    <svg width="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" style={{ display: 'block', maxWidth: '100%' }}>
      <defs>
        <linearGradient id="savingsGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.22} />
          <stop offset="100%" stopColor="var(--accent)" stopOpacity={0} />
        </linearGradient>
      </defs>
      {[0, 0.25, 0.5, 0.75, 1].map(f => {
        const y = gy(maxR * f)
        return (
          <g key={f}>
            <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="var(--border)" strokeWidth={1} />
            <text x={padL - 5} y={y + 4} textAnchor="end" fontSize={11} fill="var(--text-2)" fontFamily="'Plus Jakarta Sans Variable',sans-serif">{yFmt(maxR * f)}</text>
          </g>
        )
      })}
      <path d={area} fill="url(#savingsGrad)" />
      <polyline points={pts.map(p => p.join(',')).join(' ')} fill="none" stroke="var(--accent)" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
      {pts.map((p, i) => (
        <g key={i} onMouseEnter={() => setHov(i)} onMouseLeave={() => setHov(null)} style={{ cursor: 'pointer' }}>
          <circle cx={p[0]} cy={p[1]} r={hov === i ? 5 : 3} fill={hov === i ? 'var(--accent)' : 'var(--surface)'} stroke="var(--accent)" strokeWidth={2} style={{ transition: 'r 0.15s' }} />
          {hov === i && (
            <g>
              {(() => {
                const tipY = Math.max(4, p[1] - 30)
                return (
                  <>
                    <rect x={p[0] - 32} y={tipY} width={64} height={22} rx={5} fill="var(--text)" opacity={0.9} />
                    <text x={p[0]} y={tipY + 15} textAnchor="middle" fontSize={11} fill="var(--surface)" fontFamily="'Plus Jakarta Sans Variable',sans-serif">{tipFmt(data[i][valueKey])}</text>
                  </>
                )
              })()}
            </g>
          )}
        </g>
      ))}
      {data.map((d, i) => {
        const show = i === data.length - 1 || i % xLabelStep === 0
        if (!show) return null
        return (
          <text key={d.month ?? i} x={gx(i)} y={H - 6} textAnchor="middle" fontSize={11} fill="var(--text-2)" fontFamily="'Plus Jakarta Sans Variable',sans-serif">{d.month ?? d.month_key}</text>
        )
      })}
    </svg>
  )
}

// ── Spend Heatmap (days/weeks/months) ─────────────────────────────────────────
/** Heat cell colour: the accent at the given strength (0..1), on both themes. */
export const heatColor = (a) => `color-mix(in srgb, var(--accent) ${Math.round(a * 100)}%, transparent)`

export function SpendHeatmap({ expenses, monthKey, mode = 'day', buckets = [] }) {
  if (mode !== 'day') {
    const vals = (buckets ?? []).map(b => Number(b.value ?? 0))
    const maxVal = Math.max(...vals, 1)
    // auto-fill: as many columns as fit, so cells wrap on phones instead of scrolling sideways.
    return (
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(72px, 1fr))', gap: 6 }}>
        {(buckets ?? []).map((b) => {
          const v = Number(b.value ?? 0)
          const alpha = v ? 0.15 + (v / maxVal) * 0.8 : 0
          return (
            <div
              key={b.key}
              title={b.title || `${b.label}: ${fmtINR(v)}`}
              aria-label={b.title || `${b.label}: ${fmtINR(v)}`}
              role="img"
              style={{
                minHeight: 52,
                borderRadius: 10,
                background: v ? heatColor(alpha) : 'var(--surface-2)',
                border: '1px solid var(--border)',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                alignItems: 'center',
                padding: '6px 4px',
                color: alpha > 0.6 ? '#ffffff' : 'var(--text-2)',
              }}
            >
              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.04em' }}>{b.label}</div>
              <div style={{ fontSize: 11, fontWeight: 700, marginTop: 2 }}>{fmtINRCompact(v)}</div>
            </div>
          )
        })}
      </div>
    )
  }

  const days = {}
  const prefix = monthKey ?? new Date().toISOString().slice(0, 7)
  ;(expenses ?? []).filter(e => e.date?.startsWith(prefix)).forEach(e => {
    const d = parseInt(e.date.split('-')[2])
    days[d] = (days[d] ?? 0) + (e.amount ?? 0)
  })
  const maxDay = Math.max(...Object.values(days), 1)
  const daysInMonth = new Date(parseInt(prefix.split('-')[0]), parseInt(prefix.split('-')[1]), 0).getDate()
  const cells = Array.from({ length: daysInMonth }, (_, i) => i + 1)
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
      {cells.map(d => {
        const v = days[d] ?? 0
        const alpha = v ? 0.15 + (v / maxDay) * 0.8 : 0
        return (
          <div key={d}
            title={v ? `${d}: ${fmtINR(v)}` : `${d}: No spend`}
            aria-label={v ? `Day ${d}: ${fmtINR(v)}` : `Day ${d}: No spend`}
            role="img"
            style={{ width: 32, height: 32, borderRadius: 7, background: v ? heatColor(alpha) : 'var(--surface-2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 600, color: alpha > 0.6 ? '#ffffff' : 'var(--text-2)', cursor: 'default', transition: 'background 0.2s', border: '1px solid var(--border)' }}>
            {d}
          </div>
        )
      })}
    </div>
  )
}
