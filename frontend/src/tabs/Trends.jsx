import { useState, useEffect } from 'react'
import { get, post } from '../api/client.js'
import { monthKeyNow, fmtMonthKey, fmtINRCompact, fmtINR } from '../utils/formatters.js'
import { Card, CardTitle, PSelect, useBreakpoint } from '../components/ui.jsx'
import { SpendHeatmap, SavingsLine } from '../components/charts.jsx'
import { CategoryTrendChart } from '../components/trends/CategoryTrendChart.jsx'
import { getCategoryColor } from '../utils/categoryColors.js'
import { PageHero, HeroStatStrip, SectionHeader } from '../components/PageHero.jsx'

const fmtMoMAmount = (v) => {
  const n = Number(v ?? 0)
  if (n <= 0) return '—'
  if (n < 1000) return fmtINR(n)
  if (n < 100000) return `₹${(n / 1000).toFixed(1)}k`
  return `₹${(n / 100000).toFixed(1)}L`
}

const startOfWeekKey = (dateStr) => {
  const d = new Date(`${dateStr}T00:00:00`)
  const dow = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - dow)
  return d.toISOString().slice(0, 10)
}

const endOfWeekKey = (weekStart) => {
  const d = new Date(`${weekStart}T00:00:00`)
  d.setDate(d.getDate() + 6)
  return d.toISOString().slice(0, 10)
}

const weekLabel = (weekStart) => {
  const weekEnd = endOfWeekKey(weekStart)
  return `${shortDate(weekStart)}-${shortDate(weekEnd)}`
}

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
function MoMTable({ months, categories, matrix }) {
  const [hov, setHov] = useState(null)
  if (!months.length) return null
  const allVals = Object.values(matrix).flatMap(r => Object.values(r)).filter(Boolean)
  const maxVal = Math.max(...allVals, 1)

  return (
    <Card noPad>
      <div style={{ padding: '16px 20px', borderBottom: '1px solid #e2dce6' }}>
        <CardTitle>Month-over-Month Breakdown</CardTitle>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: '#faf8f5', borderBottom: '1px solid #e2dce6' }}>
              <th style={{ padding: '11px 16px', textAlign: 'left', fontSize: 11, fontWeight: 700, color: '#8B82A8', textTransform: 'uppercase', letterSpacing: '0.06em', minWidth: 130 }}>Category</th>
              {months.map(m => (
                <th key={m} style={{ padding: '11px 12px', textAlign: 'right', fontSize: 11, fontWeight: 700, color: '#8B82A8', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{fmtMonthKey(m)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {categories.map(cat => {
              const row = matrix[cat] ?? {}
              return (
                <tr key={cat} onMouseEnter={() => setHov(cat)} onMouseLeave={() => setHov(null)}
                  style={{ borderBottom: '1px solid #F3F1FA', background: hov === cat ? '#FDFCFF' : '#fff', transition: 'background 0.12s' }}>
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
                        <div style={{ fontSize: 13, fontWeight: 700, fontFamily: "'Bricolage Grotesque Variable',sans-serif", color: v === 0 ? '#C4BDD8' : '#18142E' }}>
                          {fmtMoMAmount(v)}
                        </div>
                        {delta !== null && v > 0 && (
                          <div style={{ fontSize: 10, color: delta > 0 ? '#D85070' : '#3A9580', fontWeight: 600 }}>
                            {delta > 0 ? '▲' : '▼'}{Math.abs(delta).toFixed(0)}%
                          </div>
                        )}
                      </td>
                    )
                  })}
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
      {narration && <p style={{ fontSize: 13, color: '#6B6080', lineHeight: 1.65, marginBottom: anomalies.length ? 14 : 0 }}>{narration}</p>}
      {!anomalies?.length && (
        <div style={{ fontSize: 12.5, color: '#7A7192', background: '#F8F6FD', border: '1px solid #EAE3F6', borderRadius: 10, padding: '10px 12px' }}>
          No hard outliers crossed the strict threshold, but these spend signals can still help tune budgets and habits.
        </div>
      )}
      {anomalies.map((a, i) => (
        <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 0', borderTop: i === 0 ? '1px solid #e2dce6' : 'none' }}>
          <div style={{ width: 8, height: 8, borderRadius: '50%', background: a.severity === 'high' ? '#D85070' : '#E09040', marginTop: 5, flexShrink: 0 }} />
          <div>
            <div style={{ fontSize: 13, fontWeight: 600, color: '#18142E', marginBottom: 2 }}>{a.description}</div>
            <div style={{ fontSize: 12, color: '#8B82A8' }}>{a.category} · {a.date}</div>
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
  const [investRate, setInvestRate] = useState([])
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
      const series = rawSeries
        .filter(r => Array.isArray(r.values) && r.values.length > 0)
        .map(row => ({
          category: row.category,
          values: row.values,
          color: getCategoryColor(row.category),
        }))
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
      const investByMonth = m?.matrix?.Investments ?? {}
      const investSeries = savingsRows.map((r) => {
        const invAmt = Number(investByMonth[r.monthKey] ?? 0)
        const rate = r.income > 0 ? (invAmt / r.income) * 100 : 0
        return {
          monthKey: r.monthKey,
          month: r.month,
          rate: Number(rate.toFixed(1)),
          amount: invAmt,
        }
      })
      setInvestRate(investSeries)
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
        const rows = results.flatMap(r => r.rows ?? r ?? [])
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

  const bestSaving = investRate.reduce((best, d) => d.amount > (best?.amount ?? -Infinity) ? d : best, null)
  const avgSaving = investRate.length ? (investRate.reduce((s, d) => s + (d.amount ?? 0), 0) / investRate.length) : null
  const worstSaving = investRate.reduce((worst, d) => d.amount < (worst?.amount ?? Infinity) ? d : worst, null)

  const bp = useBreakpoint()
  const twoCol = bp.w >= 980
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

  // Live account balance for the hero strip
  const [accountBal, setAccountBal] = useState(null)
  useEffect(() => {
    get(`/analytics/summary/${monthKeyNow()}`)
      .then(d => setAccountBal(d?.balance?.closing_bal ?? null))
      .catch(() => {})
  }, [])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 40, minWidth: 0 }}>
      <PageHero
        eyebrow={`Trailing ${range} months · ${mom.months.length} data points`}
        title={<>The shape of<br />your spending.</>}
        subtitle="Month-over-month signals, savings momentum, and a daily heatmap — so patterns become obvious before they become habits."
        pod={
          <HeroStatStrip items={[
            { label: 'Account',   value: accountBal != null ? fmtINRCompact(accountBal) : '—', accent: 'var(--accent)' },
            { label: 'Avg investments',  value: avgSaving != null ? fmtINRCompact(avgSaving) : '—', sub: `Last ${range}m`, accent: 'var(--text)' },
            { label: 'Best invest month', value: bestSaving ? fmtINRCompact(bestSaving.amount) : '—', sub: bestSaving?.month || '', accent: 'var(--success)' },
          ]} />
        }
        chips={
          <div style={{ display: 'inline-flex', gap: 4, padding: 4, background: 'var(--surface-2)', borderRadius: 12, border: '1px solid var(--border)' }}>
            {[1, 3, 6, 12, 24].map(n => (
              <button key={n} onClick={() => setRange(n)}
                style={{
                  padding: '7px 16px', fontSize: 13, fontWeight: range === n ? 700 : 500,
                  borderRadius: 9, border: 'none', cursor: 'pointer',
                  background: range === n ? 'linear-gradient(135deg, #4B6AE0, #7E63E8)' : 'transparent',
                  color: range === n ? '#fff' : 'var(--text-2)',
                  transition: 'all 0.25s var(--ease-liquid)',
                  boxShadow: range === n ? '0 4px 12px -4px rgba(75,106,224,0.4)' : 'none',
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
          <CardTitle>Category Spend Trends</CardTitle>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
            {catTrend.map(s => (
              <button key={s.category} onClick={() => toggleCat(s.category)}
                style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '4px 11px', borderRadius: 999, border: `1.5px solid ${activeCats.includes(s.category) ? s.color : '#e2dce6'}`, background: activeCats.includes(s.category) ? `${s.color}14` : 'transparent', cursor: 'pointer', fontSize: 12, fontWeight: 600, color: activeCats.includes(s.category) ? s.color : '#AAA5BE', transition: 'all 0.15s' }}>
                <div style={{ width: 7, height: 7, borderRadius: '50%', background: activeCats.includes(s.category) ? s.color : '#D1CCDF' }} />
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
        <SectionHeader eyebrow="Discipline & rhythm" title={`Investments trend, ${heatMode} heat`} />
        <div style={{ display: 'grid', gridTemplateColumns: twoCol ? '1fr 1fr' : '1fr', gap: 20, minWidth: 0 }}>
        <Card style={{ minWidth: 0, overflow: 'hidden' }}>
          <CardTitle>Investments Rate</CardTitle>
          <div style={{ width: '100%', minWidth: 0, overflow: 'hidden' }}>
            <SavingsLine
              data={investRate}
              height={180}
              valueKey="amount"
              tickFormatter={fmtINRCompact}
              tooltipFormatter={fmtINRCompact}
              xLabelStep={chartLabelStep}
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 16 }}>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 11, color: '#8B82A8', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Best</div>
              <div style={{ fontSize: 18, fontWeight: 800, fontFamily: "'Bricolage Grotesque Variable',sans-serif", color: '#3A9580' }}>{bestSaving ? fmtINRCompact(bestSaving.amount) : '—'}</div>
              <div style={{ fontSize: 11, color: '#8B82A8' }}>{bestSaving?.month ?? ''}</div>
            </div>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 11, color: '#8B82A8', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Average</div>
              <div style={{ fontSize: 18, fontWeight: 800, fontFamily: "'Bricolage Grotesque Variable',sans-serif", color: '#4B6AE0' }}>{avgSaving != null ? fmtINRCompact(avgSaving) : '—'}</div>
              <div style={{ fontSize: 11, color: '#8B82A8' }}>Last {range}m</div>
            </div>
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 11, color: '#8B82A8', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Worst</div>
              <div style={{ fontSize: 18, fontWeight: 800, fontFamily: "'Bricolage Grotesque Variable',sans-serif", color: '#D85070' }}>{worstSaving ? fmtINRCompact(worstSaving.amount) : '—'}</div>
              <div style={{ fontSize: 11, color: '#8B82A8' }}>{worstSaving?.month ?? ''}</div>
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
            <span style={{ fontSize: 11, color: '#8B82A8' }}>Low</span>
            {[0.1, 0.3, 0.55, 0.75, 0.95].map(a => (
              <div key={a} style={{ width: 16, height: 16, borderRadius: 4, background: `rgba(75,106,224,${a})` }} />
            ))}
            <span style={{ fontSize: 11, color: '#8B82A8' }}>High</span>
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
