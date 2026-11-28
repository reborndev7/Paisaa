import { useState, useEffect, useCallback } from 'react'
import { get } from '../api/client.js'
import { monthKeyNow, fmtMonthKey, fmtINRCompact } from '../utils/formatters.js'
import { privacy } from '../utils/formatters.js'
import { Card, CardTitle, PSelect, useBreakpoint } from '../components/ui.jsx'
import { BarChart, DonutChart } from '../components/charts.jsx'
import { Icon } from '../components/icons.jsx'
import { StatCards } from '../components/PageHero.jsx'
import { GreetingHeader, TrendMiniCard, TxnCard } from '../components/paisaa.jsx'
import { RecurringAutoDetect } from '../components/dashboard/RecurringAutoDetect.jsx'
import { UpcomingDues } from '../components/dashboard/UpcomingDues.jsx'
import { SkelWrap } from '../components/Skeletons.jsx'
import { useWealth } from '../hooks/useWealth.js'
import { useInsights } from '../hooks/useInsights.js'
import { InsightsPanel } from '../components/insights/InsightsPanel.jsx'
import Skeleton from 'react-loading-skeleton'

// ─── Month nav (compact) ──────────────────────────────────────────────────────
function MonthNav({ months, month, setMonth, full }) {
  const i = months.indexOf(month)
  return (
    <div style={{
      display: 'inline-flex', alignItems: 'center', width: full ? '100%' : 'auto',
      background: 'var(--surface)', border: '1px solid var(--border)',
      borderRadius: 999, padding: 3, boxShadow: 'var(--shadow-xs)',
      flexShrink: 0,
    }}>
      <NavBtn dir="prev" disabled={i >= months.length - 1} onClick={() => setMonth(months[i + 1])} />
      <div style={{ minWidth: 0, flex: full ? 1 : 'none', width: full ? 'auto' : 132 }}>
        <PSelect bare align="center" value={month} onChange={e => setMonth(e.target.value)}
          options={months.map(m => ({ value: m, label: fmtMonthKey(m) }))} />
      </div>
      <NavBtn dir="next" disabled={i <= 0} onClick={() => setMonth(months[i - 1])} />
    </div>
  )
}
function NavBtn({ dir, disabled, onClick }) {
  return (
    <button onClick={onClick} disabled={disabled} aria-label={dir}
      style={{
        background: 'transparent', border: 'none', cursor: disabled ? 'not-allowed' : 'pointer',
        color: disabled ? 'var(--text-3)' : 'var(--text-2)',
        width: 30, height: 30, borderRadius: 999, flexShrink: 0,
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        transition: 'all 0.2s var(--ease-liquid)', opacity: disabled ? 0.4 : 1,
      }}
      onMouseEnter={(e) => !disabled && (e.currentTarget.style.background = 'var(--accent-light)', e.currentTarget.style.color = 'var(--accent-deep)')}
      onMouseLeave={(e) => !disabled && (e.currentTarget.style.background = 'transparent', e.currentTarget.style.color = 'var(--text-2)')}>
      {dir === 'prev' ? <Icon.arrowLeft size={16} strokeWidth={2.2} /> : <Icon.arrowRight size={16} strokeWidth={2.2} />}
    </button>
  )
}

// ─── Main ────────────────────────────────────────────────────────────────────
export default function Dashboard({ user, setPage }) {
  const [months, setMonths]   = useState([])
  const [month, setMonth]     = useState(monthKeyNow())
  const [summary, setSummary] = useState(null)
  const [trend, setTrend]     = useState([])
  const [recent, setRecent]   = useState([])
  const [loading, setLoading] = useState(true)
  // Net worth comes from the wealth engine — the same number as Wealth Plan and
  // Holdings: bank (from ledger) + MF + stocks + FDs + retirement + commodities.
  const wealth = useWealth()
  const { insights } = useInsights(wealth)
  const netWorth = wealth.loading ? null : wealth.totals.netWorth
  const bp = useBreakpoint()
  const isMobile = bp.isMobile
  const isTablet = bp.isTablet

  useEffect(() => {
    get('/analytics/available-months').then(m => {
      setMonths(m)
      if (m.length && !m.includes(month)) setMonth(m[0])
    }).catch(() => {})
  }, [])

  const loadDashboard = useCallback(() => {
    setLoading(true)
    Promise.all([
      get(`/analytics/summary/${month}`),
      get('/analytics/monthly-trend', { months: 12 }),
      get('/expenses', { month, page: 1, limit: 20, with_balance: 1 }).catch(() => ({ rows: [] })),
      get('/income', { month }).catch(() => []),
    ]).then(([s, t, ex, inc]) => {
      setSummary(s); setTrend(t)
      // Recent activity is both sides of the ledger, newest first.
      const merged = [
        ...(ex.rows ?? []).map(r => ({ ...r, kind: 'debit', _k: `e${r.id}` })),
        ...(Array.isArray(inc) ? inc : []).map(r => ({ ...r, kind: 'credit', _k: `i${r.id}` })),
      ].sort((a, b) => String(b.date).localeCompare(String(a.date)))
      setRecent(merged.slice(0, 8))
    })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [month])

  useEffect(() => { loadDashboard() }, [loadDashboard])

  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') loadDashboard() }
    document.addEventListener('visibilitychange', onVisible)
    const timer = setInterval(loadDashboard, 60_000)
    return () => { document.removeEventListener('visibilitychange', onVisible); clearInterval(timer) }
  }, [loadDashboard])


  const catData = (summary?.category_breakdown ?? []).map(c => ({ category: c.category, amount: c.total ?? c.amount ?? 0 }))
  const closing = summary?.balance?.closing_bal ?? 0
  const income  = summary?.total_income ?? 0
  const expense = summary?.total_expense ?? 0

  const barData = trend.map(t => ({
    month: fmtMonthKey(t.month_key ?? t.month),
    income: t.income ?? 0,
    expenses: t.expenses ?? 0,
  }))

  const spendSeries = trend.slice(-12).map(t => t.expenses ?? 0)
  // API rows carry `month_key` ('2026-07'); `month` only exists on barData above.
  const spendLabels = trend.slice(-12).map(t => fmtMonthKey(t.month_key ?? t.month))
  const avgSpend = spendSeries.length ? spendSeries.reduce((a, b) => a + b, 0) / spendSeries.length : 0

  // One responsive layout for both breakpoints — same greeting hero, and every
  // section present on mobile and desktop (grids collapse on narrow screens).
  const stackCharts = isMobile || isTablet
  return (
    <div className="page-stagger" style={{ display: 'flex', flexDirection: 'column', gap: isMobile ? 22 : 28, minWidth: 0 }}>

      {/* Greeting hero — identical on mobile + desktop */}
      <GreetingHeader name={user?.name} avatarUrl={user?.picture_url} user={user} page="dashboard" setPage={setPage} />

      <InsightsPanel insights={insights} setPage={setPage} limit={4} />

      {/* Balance + month nav */}
      <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', alignItems: isMobile ? 'stretch' : 'flex-end', justifyContent: 'space-between', gap: 16 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13.5, color: 'var(--text-2)', fontWeight: 500 }}>
            Total Net Worth
            <button type="button" onClick={() => privacy.toggle()} aria-pressed={privacy.hidden}
              aria-label={privacy.hidden ? 'Show amounts' : 'Hide amounts'} title={privacy.hidden ? 'Show amounts' : 'Hide amounts'}
              style={{ width: 32, height: 32, borderRadius: 999, border: 'none', background: 'transparent', color: 'var(--text-2)', cursor: 'pointer', display: 'grid', placeItems: 'center' }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                {privacy.hidden
                  ? <><path d="M10.6 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a18 18 0 0 1-2.4 3.4" /><path d="M6.6 6.6A18 18 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /><path d="M3 3l18 18" /></>
                  : <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>}
              </svg>
            </button>
          </div>
          <div className="font-display" style={{ fontSize: 'clamp(42px, 5.2vw, 64px)', fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1.05, fontVariantNumeric: 'tabular-nums', color: (netWorth ?? 0) < 0 ? 'var(--danger)' : 'var(--text)', marginTop: 4 }}>
            {netWorth == null ? '—' : fmtINRCompact(netWorth)}
          </div>
        </div>
        <MonthNav months={months} month={month} setMonth={setMonth} full={isMobile} />
      </div>

      {/* Spending trend */}
      <TrendMiniCard title="The damage, over time" data={spendSeries} labels={spendLabels}
        caption={avgSpend ? `${fmtINRCompact(avgSpend)} avg/mo` : undefined} />

      {/* Tinted stat cards */}
      {loading ? (
        <SkelWrap>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12 }}>
            <Skeleton height={80} borderRadius={16} />
            <Skeleton height={80} borderRadius={16} />
            <Skeleton height={80} borderRadius={16} />
          </div>
        </SkelWrap>
      ) : (
        <StatCards minCol={200} items={[
          { label: 'Came in this month',   value: fmtINRCompact(income),           tint: 'sage' },
          { label: 'Went out this month', value: fmtINRCompact(expense),          tint: 'peach' },
          { label: 'Survived the month with',     value: fmtINRCompact(income - expense), tint: 'lavender', accent: (income - expense) < 0 ? 'var(--danger)' : 'var(--success)' },
        ]} />
      )}

      {/* Card statements and bills, soonest first */}
      <UpcomingDues />

      {/* Flow + Category mix */}
      <div style={{ display: 'grid', gridTemplateColumns: stackCharts ? '1fr' : '1.5fr 1fr', gap: 20, minWidth: 0 }}>
        <Card style={{ minWidth: 0, overflow: 'hidden' }}>
          <CardTitle>Money in vs money out</CardTitle>
          {barData.length > 0 ? <BarChart data={barData} height={210} /> : null}
        </Card>
        <Card style={{ minWidth: 0, overflow: 'hidden' }}>
          <CardTitle>Where it all went</CardTitle>
          {catData.length > 0 ? <DonutChart data={catData} size={170} /> : <div style={{ padding: '50px 0', textAlign: 'center', color: 'var(--text-3)', fontSize: 13 }}>Nothing spent this month. Suspicious, but okay.</div>}
        </Card>
      </div>

      {/* Recent activity */}
      <div>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 12 }}>
          <span className="font-display" style={{ fontSize: 20, fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--text)' }}>Latest crimes</span>
          <button onClick={() => setPage?.('transactions')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--accent-deep)', fontWeight: 700, fontSize: 13.5 }}>
            See the full ledger
          </button>
        </div>
        <div className="stagger-list" style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 8 }}>
          {recent.length === 0
            ? <div style={{ color: 'var(--text-3)', fontSize: 13, padding: '8px 2px' }}>No transactions yet. Enjoy it while it lasts.</div>
            : recent.map(r => (
              <TxnCard key={r._k} title={r.description} category={r.category}
                mode={r.kind === 'credit' ? r.account : r.payment_mode}
                amount={r.amount} kind={r.kind} balance={r.account_bal}
                onClick={() => setPage?.('transactions')} />
            ))}
        </div>
      </div>

      {/* Recurring expenses */}
      <RecurringAutoDetect />

    </div>
  )
}
