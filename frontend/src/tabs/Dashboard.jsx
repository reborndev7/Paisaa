import { useState, useEffect, useCallback } from 'react'
import { motion } from 'motion/react'
import { get } from '../api/client.js'
import { monthKeyNow, fmtMonthKey, fmtINRCompact, fmtPct } from '../utils/formatters.js'
import { TiltCard, Card, CardTitle, ProgressBar, PSelect, useBreakpoint, SubTabs } from '../components/ui.jsx'
import { BarChart, DonutChart } from '../components/charts.jsx'
import { Icon } from '../components/icons.jsx'
import { PageHero, HeroStatStrip, SectionHeader } from '../components/PageHero.jsx'
import { RecurringAutoDetect } from '../components/dashboard/RecurringAutoDetect.jsx'

const stagger = (delay = 0) => ({
  initial: { opacity: 0, y: 18 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.7, delay, ease: [0.22, 1, 0.36, 1] },
})

// ─── Smaller helpers ─────────────────────────────────────────────────────────
function BudgetStatus({ monthKey }) {
  const [budgets, setBudgets] = useState([])
  useEffect(() => {
    get(`/analytics/budgets/${monthKey}`).then(setBudgets).catch(() => {})
  }, [monthKey])

  if (!budgets.length) return null

  return (
    <Card>
      <CardTitle>Budget status · {fmtMonthKey(monthKey)}</CardTitle>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {budgets.map(b => (
          <div key={b.id}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
              <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text)' }}>{b.category}</span>
              <span style={{ fontSize: 12, color: 'var(--text-2)' }} className="mono">
                <span style={{ color: b.pct >= 90 ? 'var(--danger)' : b.pct >= 70 ? 'var(--warning)' : 'var(--accent)', fontWeight: 700 }}>{fmtINRCompact(b.spent ?? 0)}</span>
                {' / '}{fmtINRCompact(b.monthly_limit ?? b.limit ?? 0)}
              </span>
            </div>
            <ProgressBar pct={b.pct ?? 0} color={b.color ?? 'var(--accent)'} />
          </div>
        ))}
      </div>
    </Card>
  )
}

function MonthlyTrend({ trend }) {
  if (!trend.length) return null
  const last6 = trend.slice(-6)
  return (
    <Card>
      <CardTitle>Last 6 months</CardTitle>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {last6.map(m => {
          const pct = m.income > 0 ? Math.round((m.expenses / m.income) * 100) : 0
          return (
            <div key={m.month_key ?? m.month}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
                <span style={{ fontSize: 12.5, color: 'var(--text)', fontWeight: 600 }}>{fmtMonthKey(m.month_key ?? m.month)}</span>
                <span className="mono" style={{ fontSize: 12, color: 'var(--text-2)' }}>
                  {fmtINRCompact(m.expenses)}{' '}
                  <span style={{ color: pct > 80 ? 'var(--danger)' : 'var(--accent)', fontWeight: 700 }}>({pct}%)</span>
                </span>
              </div>
              <ProgressBar pct={pct} color="var(--accent)" height={5} />
            </div>
          )
        })}
      </div>
    </Card>
  )
}

// ─── Month nav (compact glass) ───────────────────────────────────────────────
function MonthNav({ months, month, setMonth }) {
  const i = months.indexOf(month)
  return (
    <div style={{
      display: 'inline-flex', alignItems: 'center', gap: 6,
      background: 'rgba(255,255,255,0.7)',
      backdropFilter: 'saturate(180%) blur(14px)',
      border: '1px solid var(--border)',
      borderRadius: 14,
      padding: 4,
      boxShadow: 'var(--shadow-xs)',
    }}>
      <NavBtn dir="prev" disabled={i >= months.length - 1} onClick={() => setMonth(months[i + 1])} />
      <div style={{ minWidth: 170 }}>
        <PSelect value={month} onChange={e => setMonth(e.target.value)}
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
        padding: 8, borderRadius: 10, display: 'inline-flex',
        transition: 'all 0.2s var(--ease-liquid)', opacity: disabled ? 0.4 : 1,
      }}
      onMouseEnter={(e) => !disabled && (e.currentTarget.style.background = 'var(--accent-light)', e.currentTarget.style.color = 'var(--accent)')}
      onMouseLeave={(e) => !disabled && (e.currentTarget.style.background = 'transparent', e.currentTarget.style.color = 'var(--text-2)')}>
      {dir === 'prev' ? <Icon.arrowLeft size={16} strokeWidth={2.2} /> : <Icon.arrowRight size={16} strokeWidth={2.2} />}
    </button>
  )
}

// ─── Main ────────────────────────────────────────────────────────────────────
export default function Dashboard() {
  const [months, setMonths]   = useState([])
  const [month, setMonth]     = useState(monthKeyNow())
  const [summary, setSummary] = useState(null)
  const [trend, setTrend]     = useState([])
  const [loading, setLoading] = useState(true)
  const [view, setView]       = useState('Balance')
  const [investTotal, setInvestTotal] = useState(0)
  const [investXirr, setInvestXirr]   = useState(0)
  const bp = useBreakpoint()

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
    ]).then(([s, t]) => { setSummary(s); setTrend(t) })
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

  useEffect(() => {
    Promise.all([
      get('/investments/mf').catch(() => []),
      get('/investments/stocks').catch(() => []),
    ]).then(([mf, stocks]) => {
      const mfVal = (mf ?? []).reduce((s, h) => s + (h.current_value ?? 0), 0)
      const stVal = (stocks ?? []).reduce((s, h) => s + (h.current_value ?? 0), 0)
      setInvestTotal(mfVal + stVal)
      const mfPnl = (mf ?? []).reduce((s, h) => s + (h.pnl_pct ?? 0), 0) / Math.max((mf ?? []).length, 1)
      const stPnl = (stocks ?? []).reduce((s, h) => s + (h.pnl_pct ?? 0), 0) / Math.max((stocks ?? []).length, 1)
      setInvestXirr(Math.round(((mfPnl + stPnl) / 2) * 10) / 10)
    })
  }, [])

  const catData = (summary?.category_breakdown ?? []).map(c => ({ category: c.category, amount: c.total ?? c.amount ?? 0 }))
  const closing = summary?.balance?.closing_bal ?? 0
  const income  = summary?.balance?.income ?? 0
  const expense = summary?.total_expense ?? 0
  const savingsRate = summary?.savings_rate ?? 0
  const creditDues  = summary?.balance?.credit_dues ?? 0

  const barData = trend.map(t => ({
    month: fmtMonthKey(t.month_key ?? t.month).replace(' ', ' '),
    income: t.income ?? 0,
    expenses: t.expenses ?? 0,
  }))

  const isMobile = bp.isMobile
  const isTablet = bp.isTablet

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 44, minWidth: 0 }}>

      {/* ──────── Hero ──────── */}
      <PageHero
        eyebrow={`${fmtMonthKey(month)} · hisaab kitaab`}
        title={
          <>Your money,<br />on one page.</>
        }
        subtitle="A live cross-section of income, spend, savings, and recurring obligations — pulled straight from your transactions."
        pod={
          <HeroStatStrip items={[
            { label: 'Balance',  value: fmtINRCompact(closing),  accent: 'var(--accent)' },
            { label: 'Saved',    value: fmtPct(savingsRate),     accent: savingsRate >= 30 ? 'var(--success)' : savingsRate >= 15 ? 'var(--warning)' : 'var(--danger)' },
            { label: 'Spend',    value: fmtINRCompact(expense),  accent: 'var(--text)' },
          ]} />
        }
        chips={
          <>
            <MonthNav months={months} month={month} setMonth={setMonth} />
            <SubTabs tabs={['Balance', 'Savings']} active={view} onChange={setView} />
          </>
        }
      />

      {/* ──────── KPI bento ──────── */}
      <section>
        {loading ? (
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2,1fr)' : 'repeat(4,1fr)', gap: isMobile ? 12 : 16 }}>
            {[1,2,3,4].map(i => <div key={i} className="skeleton" style={{ height: 124, borderRadius: 22 }} />)}
          </div>
        ) : view === 'Balance' ? (
          <motion.div
            {...stagger(0)}
            style={{
              display: 'grid',
              gridAutoFlow: 'dense',
              gridTemplateColumns: isMobile ? 'repeat(2,1fr)' : 'repeat(4,1fr)',
              gap: isMobile ? 12 : 16,
            }}>
            <TiltCard gradient="linear-gradient(150deg,#1E2E8C 0%,#4868D8 60%,#7898F0 100%)"
              label="Closing balance" value={fmtINRCompact(closing)}
              sub={closing >= 0 ? 'Positive balance' : 'Negative balance'}
              subColor="rgba(255,255,255,0.80)" />
            <TiltCard gradient="linear-gradient(150deg,#0C5E3C 0%,#2A9870 55%,#58C49A 100%)"
              label={`${fmtMonthKey(month)} income`} value={fmtINRCompact(income)}
              sub="Total credited" subColor="rgba(255,255,255,0.80)" />
            <TiltCard gradient="linear-gradient(150deg,#9E1840 0%,#D04E70 55%,#EE90A0 100%)"
              label={`${fmtMonthKey(month)} expenses`} value={fmtINRCompact(expense)}
              sub="Total spent" subColor="rgba(255,255,255,0.80)" />
            <TiltCard gradient="linear-gradient(150deg,#8C4A08 0%,#C87830 55%,#E8A858 100%)"
              label="Net this month" value={fmtINRCompact(income - expense)}
              sub={`${fmtPct(savingsRate)} savings rate`} subColor="rgba(255,255,255,0.80)" />
          </motion.div>
        ) : (
          <motion.div
            {...stagger(0)}
            style={{
              display: 'grid',
              gridAutoFlow: 'dense',
              gridTemplateColumns: isMobile ? 'repeat(2,1fr)' : 'repeat(4,1fr)',
              gap: isMobile ? 12 : 16,
            }}>
            <TiltCard gradient="linear-gradient(150deg,#8C4A08 0%,#C87830 55%,#E8A858 100%)"
              label="Savings rate" value={fmtPct(savingsRate)}
              sub={savingsRate >= 30 ? 'Healthy' : savingsRate >= 15 ? 'Could improve' : 'Low'}
              subColor="rgba(255,255,255,0.85)" />
            <TiltCard gradient="linear-gradient(150deg,#0C5E3C 0%,#2A9870 55%,#58C49A 100%)"
              label="Saved this month" value={fmtINRCompact(Math.max(income - expense, 0))}
              sub={`of ${fmtINRCompact(income)} earned`} subColor="rgba(255,255,255,0.80)" />
            <TiltCard gradient="linear-gradient(150deg,#1E2E8C 0%,#4868D8 60%,#7898F0 100%)"
              label="6m average saved" value={(() => {
                const last6 = trend.slice(-6)
                const avg = last6.length ? last6.reduce((s, t) => s + Math.max((t.income ?? 0) - (t.expenses ?? 0), 0), 0) / last6.length : 0
                return fmtINRCompact(avg)
              })()}
              sub="per month" subColor="rgba(255,255,255,0.80)" />
            <TiltCard gradient="linear-gradient(150deg,#5D2C8C 0%,#9054D8 55%,#B484F0 100%)"
              label="If invested @12% p.a." value={(() => {
                const monthly = Math.max(income - expense, 0)
                const r = 0.12 / 12, n = 120
                const fv = monthly * ((Math.pow(1 + r, n) - 1) / r) * (1 + r)
                return fmtINRCompact(fv)
              })()}
              sub="in 10 years (SIP)" subColor="rgba(255,255,255,0.80)" />
          </motion.div>
        )}
      </section>

      {/* ──────── Charts ──────── */}
      <section>
        <SectionHeader
          eyebrow="The shape of the year"
          title="Flow & breakdown"
        />
        <div style={{
          display: 'grid',
          gridTemplateColumns: isMobile || isTablet ? '1fr' : '1.45fr 1fr',
          gap: 20, minWidth: 0,
        }}>
          <Card style={{ minWidth: 0, overflow: 'hidden' }}>
            <CardTitle>Income vs expenses · 12 months</CardTitle>
            {barData.length > 0 ? <BarChart data={barData} height={210} /> : <div className="skeleton" style={{ height: 210 }} />}
          </Card>
          <Card style={{ minWidth: 0, overflow: 'hidden' }}>
            <CardTitle>Spending mix · {fmtMonthKey(month)}</CardTitle>
            {catData.length > 0 ? <DonutChart data={catData} size={180} /> : <div style={{ padding: '50px 0', textAlign: 'center', color: 'var(--text-3)', fontSize: 13 }}>No expenses this month</div>}
          </Card>
        </div>
      </section>

      {/* ──────── Recurring auto-detect ──────── */}
      <section>
        <SectionHeader
          eyebrow="Patterns we noticed"
          title="Recurring & subscriptions"
        />
        <RecurringAutoDetect />
      </section>

      {/* ──────── Budgets + trend + side cards ──────── */}
      <section>
        <SectionHeader
          eyebrow="Discipline & holdings"
          title="Budgets, momentum, portfolio"
        />
        <div style={{
          display: 'grid',
          gridAutoFlow: 'dense',
          gridTemplateColumns: isMobile ? '1fr' : isTablet ? '1fr 1fr' : '1fr 1fr 300px',
          gap: 20, minWidth: 0,
        }}>
          <BudgetStatus monthKey={month} />
          <MonthlyTrend trend={trend} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <TiltCard gradient="linear-gradient(135deg,#5060C8 0%,#8090E0 100%)"
              label="Credit card dues"
              value={fmtINRCompact(creditDues)}
              sub={creditDues === 0 ? 'All dues cleared' : 'Outstanding'} />
            <TiltCard gradient="linear-gradient(135deg,#D87840 0%,#F0A060 100%)"
              label="Total investments"
              value={fmtINRCompact(investTotal)}
              sub={investXirr > 0 ? `${investXirr}% avg XIRR` : 'No holdings yet'} />
          </div>
        </div>
      </section>

    </div>
  )
}
