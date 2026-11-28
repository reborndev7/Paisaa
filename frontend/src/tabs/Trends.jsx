import { useState, useEffect, useMemo } from 'react'
import { useWealth } from '../hooks/useWealth.js'
import { NOT_SPEND } from '../utils/insights.js'
import { get, post } from '../api/client.js'
import { monthKeyNow, fmtMonthKey, fmtINRCompact, fmtINR } from '../utils/formatters.js'
import { Card, CardTitle, PSelect, useBreakpoint } from '../components/ui.jsx'
import { SpendHeatmap, SavingsLine, heatColor } from '../components/charts.jsx'
import { CategoryTrendChart } from '../components/trends/CategoryTrendChart.jsx'
import { getCategoryColor } from '../utils/categoryColors.js'
import { PageHero, HeroStatStrip, SectionHeader } from '../components/PageHero.jsx'

// Distinct hues that read on both themes; "Other" stays neutral.
const TREND_PALETTE = ['#3B82F6', '#F59E0B', '#10B981', '#EF4444', '#8B5CF6', '#06B6D4']
const TREND_OTHER = '#94A3B8'

const fmtMoMAmount = (v) => {
  const n = Number(v ?? 0)
  if (n <= 0) return '—'
  if (n < 1000) return fmtINR(n)
  if (n < 100000) return `₹${(n / 1000).toFixed(1)}k`
  return `₹${(n / 100000).toFixed(1)}L`
}

// Local YYYY-MM-DD: toISOString() converts to UTC, which moved every IST date back a day.
const localKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const startOfWeekKey = (dateStr) => {
  const d = new Date(`${dateStr}T00:00:00`)
  d.setDate(d.getDate() - (d.getDay() + 6) % 7)
  return localKey(d)
}

const endOfWeekKey = (weekStart) => {
  const d = new Date(`${weekStart}T00:00:00`)
  d.setDate(d.getDate() + 6)
  return localKey(d)
}

// "26 Jan": the week's Monday. The full range is in the tooltip.
const weekLabel = (weekStart) => new Date(`${weekStart}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })

const shortDate = (isoDate) => {
  const d = new Date(`${isoDate}T00:00:00`)
  const day = String(d.getDate()).padStart(2, '0')
  const month = String(d.getMonth() + 1).padStart(2, '0')
  return `${day}/${month}`
}

const longDate = (isoDate) => {
  const d = new Date(`${isoDate}T00:00:00`)
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}


// ── Month-over-Month table ────────────────────────────────────────────────────
// Last complete month vs the category's monthly run-rate. ±15% = steady.
function TrendChip({ last, avg }) {
  if (!avg) return <span style={{ color: 'var(--text-3)' }}>—</span>
  const d = (last - avg) / avg
  if (Math.abs(d) < 0.15) return <span style={{ fontSize: 11.5, color: 'var(--text-3)' }}>steady</span>
  return (
    <span style={{ fontSize: 11.5, fontWeight: 700, color: d > 0 ? 'var(--danger)' : 'var(--success)' }}>
      {d > 0 ? '▲' : '▼'} {Math.round(Math.abs(d) * 100)}%
    </span>
  )
}

function MoMTable({ months, categories, matrix }) {
  const [hov, setHov] = useState(null)
  if (!months.length) return null
  const allVals = Object.values(matrix).flatMap(r => Object.values(r)).filter(Boolean)
  const maxVal = Math.max(...allVals, 1)
  // Run-rate average per category over *complete* months (the current month
  // is partial and would drag every average down). No-spend months count as ₹0.
  const full = months.filter(m => m !== monthKeyNow())
  const base = full.length ? full : months
  const avg = Object.fromEntries(categories.map(c => [c, base.reduce((s, m) => s + (matrix[c]?.[m] ?? 0), 0) / base.length]))
  // The current month is partial, so trend compares the last complete month.
  const trendMonth = months.length > 1 && months[months.length - 1] === monthKeyNow()
    ? months[months.length - 2] : months[months.length - 1]
  const rows = [...categories].sort((a, b) => avg[b] - avg[a])
  const headCell = { padding: '11px 12px', textAlign: 'right', fontSize: 11, fontWeight: 700, color: 'var(--text-2)', textTransform: 'uppercase', letterSpacing: '0.06em', whiteSpace: 'nowrap' }

  return (
    <Card noPad>
      <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
        <CardTitle>Month-over-month breakdown</CardTitle>
        <span style={{ fontSize: 11.5, color: 'var(--text-2)' }}>Sorted by monthly average · trend = {fmtMonthKey(trendMonth)} vs average</span>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: 'var(--surface-2)', borderBottom: '1px solid var(--border)' }}>
              <th style={{ padding: '11px 16px', textAlign: 'left', fontSize: 11, fontWeight: 700, color: 'var(--text-2)', textTransform: 'uppercase', letterSpacing: '0.06em', minWidth: 130 }}>Category</th>
              {months.map(m => (
                <th key={m} style={headCell}>{fmtMonthKey(m)}</th>
              ))}
              <th style={{ ...headCell, color: 'var(--text)', borderLeft: '1px solid var(--border)' }}>Avg / mo</th>
              <th style={headCell}>Trend</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(cat => {
              const row = matrix[cat] ?? {}
              return (
                <tr key={cat} onMouseEnter={() => setHov(cat)} onMouseLeave={() => setHov(null)}
                  style={{ borderBottom: '1px solid var(--border-soft)', background: hov === cat ? 'var(--surface-2)' : 'transparent', transition: 'background 0.12s' }}>
                  <td style={{ padding: '11px 16px' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600 }}>
                      <span style={{ width: 8, height: 8, borderRadius: 2, background: getCategoryColor(cat), flexShrink: 0 }} />
                      {cat}
                    </span>
                  </td>
                  {months.map((m, i) => {
                    const v = row[m] ?? 0
                    const prev = i > 0 ? (row[months[i - 1]] ?? 0) : null
                    const delta = prev != null && prev > 0 ? ((v - prev) / prev) * 100 : null
                    const isHigh = v / maxVal > 0.6
                    const isMed = v / maxVal > 0.3
                    const cellBg = v === 0 ? 'transparent' : isHigh ? 'rgba(255,79,79,0.07)' : isMed ? 'rgba(255,176,32,0.06)' : 'rgba(0,200,150,0.05)'
                    return (
                      <td key={m} style={{ padding: '11px 12px', textAlign: 'right', background: cellBg, transition: 'background 0.15s' }}>
                        <div style={{ fontSize: 13, fontWeight: 700, fontFamily: "'Bricolage Grotesque Variable',sans-serif", color: v === 0 ? 'var(--text-3)' : 'var(--text)' }}>
                          {fmtMoMAmount(v)}
                        </div>
                        {delta !== null && v > 0 && (
                          <div style={{ fontSize: 10, color: delta > 0 ? 'var(--danger)' : 'var(--success)', fontWeight: 600 }}>
                            {delta > 0 ? '▲' : '▼'}{Math.abs(delta).toFixed(0)}%
                          </div>
                        )}
                      </td>
                    )
                  })}
                  <td style={{ padding: '11px 12px', textAlign: 'right', borderLeft: '1px solid var(--border)', fontSize: 13, fontWeight: 800, fontFamily: "'Bricolage Grotesque Variable',sans-serif", color: 'var(--text)' }}>
                    {fmtMoMAmount(avg[cat])}
                  </td>
                  <td style={{ padding: '11px 12px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <TrendChip last={row[trendMonth] ?? 0} avg={avg[cat]} />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

// ── Anomaly card ──────────────────────────────────────────────────────────────
function AnomalyCard({ anomalies, narration }) {
  if (!anomalies?.length && !narration) return null
  return (
    <Card>
      <CardTitle>AI Anomaly Highlights</CardTitle>
      {narration && <p style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.65, marginBottom: anomalies.length ? 14 : 0 }}>{narration}</p>}
      {!anomalies?.length && (
        <div style={{ fontSize: 12.5, color: 'var(--text-2)', background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 10, padding: '10px 12px' }}>
          No hard outliers crossed the strict threshold, but these spend signals can still help tune budgets and habits.
        </div>
      )}
      {anomalies.map((a, i) => (
        <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 0', borderTop: i === 0 ? '1px solid var(--border)' : 'none' }}>
          <div style={{ width: 8, height: 8, borderRadius: '50%', background: a.severity === 'high' ? 'var(--danger)' : 'var(--warning)', marginTop: 5, flexShrink: 0 }} />
          <div>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)', marginBottom: 2 }}>{a.description}</div>
            <div style={{ fontSize: 12, color: 'var(--text-2)' }}>{a.category} · {a.date}</div>
          </div>
        </div>
      ))}
    </Card>
  )
}

export default function Trends() {
  const [range, setRange]         = useState(6)
  const [mom, setMom]             = useState({ months: [], categories: [], matrix: {} })
  const [catTrendLabels, setCatTrendLabels] = useState([])
  const [catTrendGranularity, setCatTrendGranularity] = useState('month')
  const [catTrend, setCatTrend]   = useState([])
  const [flows, setFlows]         = useState([])   // per month: income, spend, net saved
  const { totals: wealthTotals }  = useWealth()
  const netWorthNow = wealthTotals?.netWorth ?? null

  // Net-worth trajectory: anchored at today's real net worth (all holdings +
  // cash), stepping back one month at a time by what was actually saved that
  // month. Market moves aren't backfilled — this is savings-driven history.
  const trajectory = useMemo(() => {
    if (netWorthNow == null || !flows.length) return []
    const end = new Array(flows.length)
    end[flows.length - 1] = netWorthNow
    for (let i = flows.length - 1; i > 0; i--) end[i - 1] = end[i] - flows[i].net
    return flows.map((f, i) => ({ monthKey: f.monthKey, month: f.month, amount: Math.round(end[i]), net: f.net }))
  }, [flows, netWorthNow])
  const [expenses, setExpenses]   = useState([])
  const [heatBuckets, setHeatBuckets] = useState([])
  const [heatMonth, setHeatMonth] = useState(monthKeyNow())
  const [activeCats, setActiveCats] = useState([])
  const [anomalies, setAnomalies] = useState({ anomalies: [], narration: '' })
  const [availMonths, setAvailMonths] = useState([])

  const trendGranularity = range === 1 ? 'day' : range === 3 ? 'week' : 'month'

  useEffect(() => {
    get('/analytics/available-months').then(setAvailMonths).catch(() => {})
  }, [])

  useEffect(() => {
    Promise.all([
      get('/analytics/mom', { months: range }),
      get('/analytics/category-trend', { months: range, granularity: trendGranularity }),
      get('/analytics/savings-rate', { months: range }),
    ]).then(([m, c, s]) => {
      setMom(m ?? { months: [], categories: [], matrix: {} })
      // category-trend now returns { months, series: [{category, values[]}] }
      const rawSeries = Array.isArray(c) ? [] : (c?.series ?? [])
      const labels = Array.isArray(c?.labels)
        ? c.labels
        : Array.isArray(c?.months)
          ? c.months
          : []
      // Real spend only, ranked; the top 6 keep their own colour, the rest fold into "Other".
      const ranked = rawSeries
        .filter(r => Array.isArray(r.values) && r.values.length > 0 && !NOT_SPEND.has(r.category))
        .map(r => ({ category: r.category, values: r.values.map(Number), total: r.values.reduce((t, v) => t + Number(v || 0), 0) }))
        .filter(r => r.total > 0)
        .sort((a, b) => b.total - a.total)
      const series = ranked.slice(0, 6).map((r, i) => ({ ...r, color: TREND_PALETTE[i] }))
      const rest = ranked.slice(6)
      if (rest.length) series.push({
        category: 'Other', color: TREND_OTHER,
        values: labels.map((_, i) => rest.reduce((t, r) => t + (r.values[i] || 0), 0)),
      })
      setCatTrendLabels(labels)
      setCatTrendGranularity(c?.granularity ?? trendGranularity)
      setCatTrend(series)
      setActiveCats(series.map(x => x.category))
      // savings-rate
      const savingsRows = (s ?? []).map(r => ({
        monthKey: r.month_key ?? r.month,
        month: fmtMonthKey(r.month_key ?? r.month),
        savingsRate: r.rate ?? r.savings_rate ?? 0,
        income: r.income ?? 0,
      }))
      const matrix = m?.matrix ?? {}
      setFlows(savingsRows
        .filter(r => r.monthKey)
        .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
        .map(r => {
          const spend = Object.entries(matrix)
            .filter(([cat]) => !NOT_SPEND.has(cat))
            .reduce((t, [, row]) => t + Number(row?.[r.monthKey] ?? 0), 0)
          return { monthKey: r.monthKey, month: r.month, income: r.income, spend, net: r.income - spend }
        }))
    }).catch(err => console.error('Trends load failed:', err))
  }, [range, trendGranularity])

  useEffect(() => {
    get('/expenses', { month: heatMonth, limit: 500 }).then(d => {
      setExpenses(d.rows ?? d ?? [])
      if (d.rows?.length) {
        post('/analytics/anomalies', { rows: d.rows }).then(setAnomalies).catch(() => {})
      }
    }).catch(() => {})
  }, [heatMonth])

  useEffect(() => {
    const mode = range === 24 ? 'month' : (range >= 3 ? 'week' : 'day')
    if (mode === 'day') {
      setHeatBuckets([])
      return
    }

    const monthsForRange = (mom.months ?? []).slice(-range)
    if (!monthsForRange.length) {
      setHeatBuckets([])
      return
    }

    Promise.all(monthsForRange.map(m => get('/expenses', { month: m, limit: 1000 })))
      .then((results) => {
        const rows = results.flatMap(r => r.rows ?? r ?? []).filter(r => !NOT_SPEND.has(r.category))
        if (mode === 'month') {
          const sums = Object.fromEntries(monthsForRange.map(m => [m, 0]))
          rows.forEach(r => {
            if (r.month_key && sums[r.month_key] != null) sums[r.month_key] += Number(r.amount ?? 0)
          })
          setHeatBuckets(monthsForRange.map(m => ({
            key: m,
            label: fmtMonthKey(m),
            value: sums[m] ?? 0,
            title: `${fmtMonthKey(m)}: ${fmtINR(sums[m] ?? 0)}`,
          })))
        } else {
          const weekMap = {}
          rows.forEach(r => {
            if (!r.date) return
            const wk = startOfWeekKey(r.date)
            weekMap[wk] = (weekMap[wk] ?? 0) + Number(r.amount ?? 0)
          })
          const weekKeys = Object.keys(weekMap).sort()
          setHeatBuckets(weekKeys.map(k => {
            const end = endOfWeekKey(k)
            return {
              key: k,
              label: weekLabel(k),
              value: weekMap[k],
              title: `${shortDate(k)}-${shortDate(end)}: ${fmtINR(weekMap[k])}`,
            }
          }))
        }
      })
      .catch(() => setHeatBuckets([]))
  }, [range, mom.months])

  const toggleCat = (cat) => {
    setActiveCats(prev =>
      prev.includes(cat) ? (prev.length > 1 ? prev.filter(c => c !== cat) : prev) : [...prev, cat]
    )
  }

  // Stats are about monthly savings (the flow), not the net-worth level.
  const bestSaving = flows.reduce((best, d) => d.net > (best?.net ?? -Infinity) ? d : best, null)
  const avgSaving = flows.length ? flows.reduce((s, d) => s + d.net, 0) / flows.length : null
  const worstSaving = flows.reduce((worst, d) => d.net < (worst?.net ?? Infinity) ? d : worst, null)

  const bp = useBreakpoint()
  const twoCol = bp.w >= 1100
  const chartLabelStep = range >= 24 ? (bp.isMobile ? 6 : 3) : range >= 12 ? (bp.isMobile ? 3 : 2) : 1
  const heatMode = range === 24 ? 'month' : (range >= 3 ? 'week' : 'day')
  const trendTickFormatter = catTrendGranularity === 'month'
    ? fmtMonthKey
    : catTrendGranularity === 'week'
      ? weekLabel
      : shortDate
  const trendTooltipFormatter = catTrendGranularity === 'month'
    ? fmtMonthKey
    : catTrendGranularity === 'week'
      ? (k) => `Week ${weekLabel(k)}`
      : longDate

  return (
    <div className="page-stagger" style={{ display: 'flex', flexDirection: 'column', gap: 24, minWidth: 0 }}>
      <PageHero
        title={<>The shape of your spend.</>}
        subtitle="Visualize cash movement and seasonal trend parameters across categories."
        pod={
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, padding: 4, background: 'var(--surface)', borderRadius: 16, border: '1px solid var(--border)' }}>
            {[1, 3, 6, 12, 24].map(n => (
              <button key={n} onClick={() => setRange(n)}
                style={{
                  padding: '6px 14px', fontSize: 13, fontWeight: range === n ? 700 : 500,
                  borderRadius: 12, border: 'none', cursor: 'pointer',
                  background: range === n ? 'var(--accent-solid)' : 'transparent',
                  color: range === n ? 'var(--on-accent)' : 'var(--text-2)',
                  transition: 'all 0.25s var(--ease-liquid)',
                  whiteSpace: 'nowrap',
                }}>
                {n}m
              </button>
            ))}
          </div>
        }
      />

      {/* Category trend */}
      {catTrend.length > 0 && (
        <section>
          <SectionHeader eyebrow="Long-form curves" title="Category spend over time" />
          <Card style={{ minWidth: 0, overflow: 'hidden' }}>
          <CardTitle>Spend by category</CardTitle>
          <div style={{ fontSize: 12, color: 'var(--text-2)', margin: '-6px 0 12px' }}>
            Bar height is total spend; tap a category to hide or show it. Investments and transfers are left out.
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
            {catTrend.map(s => (
              <button key={s.category} onClick={() => toggleCat(s.category)}
                style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '4px 11px', borderRadius: 999, border: `1.5px solid ${activeCats.includes(s.category) ? s.color : 'var(--border)'}`, background: activeCats.includes(s.category) ? `${s.color}14` : 'transparent', cursor: 'pointer', fontSize: 12, fontWeight: 600, color: activeCats.includes(s.category) ? s.color : 'var(--text-3)', transition: 'all 0.15s' }}>
                <div style={{ width: 7, height: 7, borderRadius: '50%', background: activeCats.includes(s.category) ? s.color : 'var(--text-3)' }} />
                {s.category}
              </button>
            ))}
          </div>
          <div style={{ width: '100%', minWidth: 0, overflow: 'hidden' }}>
            <CategoryTrendChart
              series={catTrend}
              labels={catTrendLabels}
              selectedCats={activeCats}
              xTickFormatter={trendTickFormatter}
              xTooltipFormatter={trendTooltipFormatter}
            />
          </div>
          </Card>
        </section>
      )}

      {/* MoM Table */}
      <section>
        <SectionHeader eyebrow="The grid view" title="Month-over-month breakdown" />
        <MoMTable months={mom.months} categories={mom.categories} matrix={mom.matrix} />
      </section>

      {/* Savings + Heatmap */}
      <section>
        <SectionHeader eyebrow="Discipline & rhythm" title={`Net worth & savings, ${heatMode} heat`} />
        <div style={{ display: 'grid', gridTemplateColumns: twoCol ? '1fr 1fr' : '1fr', gap: 20, minWidth: 0 }}>
        <Card style={{ minWidth: 0, overflow: 'hidden' }}>
          <CardTitle>Net worth trajectory</CardTitle>
          <div style={{ fontSize: 12, color: 'var(--text-2)', margin: '-6px 0 12px', lineHeight: 1.5 }}>
            Ends at today's net worth{netWorthNow != null ? ` (${fmtINRCompact(netWorthNow)})` : ''}; earlier months back out what you saved each month. Market gains aren't backfilled.
          </div>
          <div style={{ width: '100%', minWidth: 0, overflow: 'hidden' }}>
            <SavingsLine
              data={trajectory}
              height={180}
              valueKey="amount"
              tickFormatter={fmtINRCompact}
              tooltipFormatter={fmtINRCompact}
              xLabelStep={chartLabelStep}
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12, marginTop: 16 }}>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 11, color: 'var(--text-2)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Best month saved</div>
              <div style={{ fontSize: 18, fontWeight: 800, fontFamily: "'Bricolage Grotesque Variable',sans-serif", color: 'var(--success)' }}>{bestSaving ? fmtINRCompact(bestSaving.net) : '—'}</div>
              <div style={{ fontSize: 11, color: 'var(--text-2)' }}>{bestSaving?.month ?? ''}</div>
            </div>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 11, color: 'var(--text-2)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Avg saved / mo</div>
              <div style={{ fontSize: 18, fontWeight: 800, fontFamily: "'Bricolage Grotesque Variable',sans-serif", color: 'var(--accent)' }}>{avgSaving != null ? fmtINRCompact(avgSaving) : '—'}</div>
              <div style={{ fontSize: 11, color: 'var(--text-2)' }}>Last {range}m</div>
            </div>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 11, color: 'var(--text-2)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Worst month</div>
              <div style={{ fontSize: 18, fontWeight: 800, fontFamily: "'Bricolage Grotesque Variable',sans-serif", color: (worstSaving?.net ?? 0) < 0 ? 'var(--danger)' : 'var(--text)' }}>{worstSaving ? fmtINRCompact(worstSaving.net) : '—'}</div>
              <div style={{ fontSize: 11, color: 'var(--text-2)' }}>{worstSaving?.month ?? ''}</div>
            </div>
          </div>
        </Card>

        <Card style={{ minWidth: 0, overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, gap: 12, flexWrap: 'wrap' }}>
            <span className="font-display" style={{ fontWeight: 800, fontSize: 18, color: 'var(--text)', letterSpacing: '-0.025em' }}>
              {heatMode === 'month' ? 'Monthly Spend Heatmap' : heatMode === 'week' ? 'Weekly Spend Heatmap' : 'Daily Spend Heatmap'}
            </span>
            {heatMode === 'day' && (
            <div style={{ minWidth: 140 }}>
              <PSelect value={heatMonth} onChange={e => setHeatMonth(e.target.value)}
                options={availMonths.map(m => ({ value: m, label: fmtMonthKey(m) }))} />
            </div>
            )}
          </div>
          <div style={{ width: '100%', minWidth: 0, overflow: 'auto' }}>
            <SpendHeatmap
              expenses={expenses}
              monthKey={heatMonth}
              mode={heatMode}
              buckets={heatBuckets}
            />
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 12, justifyContent: 'flex-end' }}>
            <span style={{ fontSize: 11, color: 'var(--text-2)' }}>Low</span>
            {[0.1, 0.3, 0.55, 0.75, 0.95].map(a => (
              <div key={a} style={{ width: 16, height: 16, borderRadius: 4, background: heatColor(a) }} />
            ))}
            <span style={{ fontSize: 11, color: 'var(--text-2)' }}>High</span>
          </div>
        </Card>
        </div>
      </section>

      {(anomalies.anomalies?.length > 0 || anomalies.narration) && (
        <section>
          <SectionHeader eyebrow="Outliers worth a look" title="What stood out" />
          <AnomalyCard anomalies={anomalies.anomalies} narration={anomalies.narration} />
        </section>
      )}
    </div>
  )
}
