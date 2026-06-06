import { motion, useReducedMotion } from 'motion/react'
import { fmtINR, fmtPct, deltaArrow, deltaColor } from '../../utils/formatters.js'
import { cardVariants } from '../../utils/constants.js'

function Sparkline({ data = [] }) {
  if (data.length < 2) return null
  const max = Math.max(...data)
  const min = Math.min(...data)
  const range = max - min || 1
  const w = 60, h = 24
  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1)) * w
    const y = h - ((v - min) / range) * h
    return `${x},${y}`
  }).join(' ')
  return (
    <svg width={w} height={h} style={{ display: 'block' }}>
      <polyline fill="none" stroke="var(--accent)" strokeWidth={1.5} points={pts} />
    </svg>
  )
}

function KpiCard({ label, value, delta, deltaLabel, sparkData, color }) {
  const reduced = useReducedMotion()
  const card = (
    <div className="card" style={{ padding: '18px 20px', minWidth: 0 }}>
      <div style={{ fontSize: 12, color: 'var(--text-2)', fontWeight: 500, marginBottom: 6 }}>{label}</div>
      <div style={{ fontSize: 26, fontWeight: 700, color: color ?? 'var(--text)', fontFamily: 'InterVariable', letterSpacing: '-0.5px', lineHeight: 1.1 }}>
        {value}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
        {delta != null && (
          <span style={{ fontSize: 12, fontWeight: 600, color: deltaColor(delta) }}>
            {deltaArrow(delta)} {deltaLabel ?? Math.abs(delta).toFixed(1) + '%'}
          </span>
        )}
        <Sparkline data={sparkData} />
      </div>
    </div>
  )

  if (reduced) return card
  return (
    <motion.div variants={cardVariants} whileHover={{ y: -2 }}>
      {card}
    </motion.div>
  )
}

export function SummaryCards({ summary, prevSummary, sparkData = {} }) {
  const reduced = useReducedMotion()
  const expDelta = prevSummary?.total_expense > 0
    ? ((summary?.total_expense - prevSummary.total_expense) / prevSummary.total_expense) * 100
    : null
  const incDelta = prevSummary?.total_income > 0
    ? ((summary?.total_income - prevSummary.total_income) / prevSummary.total_income) * 100
    : null
  const bal = summary?.balance?.closing_bal ?? 0

  const container = (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 14 }}>
      <KpiCard label="Balance"      value={fmtINR(bal)} color={bal >= 0 ? 'var(--success)' : 'var(--danger)'} sparkData={sparkData.balance} />
      <KpiCard label="Spent"        value={fmtINR(summary?.total_expense)} delta={expDelta} sparkData={sparkData.expense} />
      <KpiCard label="Income"       value={fmtINR(summary?.total_income)}  delta={incDelta} color="var(--success)" sparkData={sparkData.income} />
      <KpiCard label="CC Dues"      value={fmtINR(summary?.balance?.credit_dues)} sparkData={sparkData.ccDues} />
      <KpiCard label="Savings Rate" value={fmtPct(summary?.savings_rate)}  color="var(--accent)" sparkData={sparkData.savings} />
    </div>
  )

  if (reduced) return container
  return (
    <motion.div
      variants={{ visible: { transition: { staggerChildren: 0.06 } } }}
      initial="hidden" animate="visible"
    >
      {container}
    </motion.div>
  )
}
