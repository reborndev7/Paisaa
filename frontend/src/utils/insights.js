// Deterministic money insights. Every message is computed from your own data
// with a fixed rule, so each one can be traced back to the numbers behind it.
// Tone: 'bad' needs action, 'warn' worth a look, 'good' reassurance, 'info' FYI.
import { fmtINRCompact, fmtMonthKey } from './formatters.js'
import { maturityStatus, fdMaturityValue, fdCurrentValue, bucketOf } from './wealth.js'

// Cash movements that aren't consumption (see Trends trajectory).
export const NOT_SPEND = new Set(['Investments', 'Investment', 'Self Transfer', 'Credit Card Bill'])

const TONE_ORDER = { bad: 0, warn: 1, info: 2, good: 3 }

// Average monthly consumption spend over complete months in the MoM window.
export function avgMonthlySpend(mom, nowMk) {
  const months = (mom?.months ?? []).filter(m => m !== nowMk)
  if (!months.length) return 0
  const total = Object.entries(mom.matrix ?? {})
    .filter(([cat]) => !NOT_SPEND.has(cat))
    .reduce((s, [, row]) => s + months.reduce((t, m) => t + (row?.[m] ?? 0), 0), 0)
  return total / months.length
}

export function buildInsights({ plan, tracker = [], mom, totals, allocation = [], assets = [], bankBal, nowMk, today = new Date() }) {
  const out = []
  const push = (tone, title, detail, action) => out.push({ tone, title, detail, action })

  // ── 1. Plan: this month and last month ────────────────────────────────────
  const cur = tracker.find(r => r.mk === nowMk)
  if (cur?.planned) {
    const dim = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate()
    const elapsed = today.getDate() / dim
    const left = Math.max(0, cur.planned.total - cur.goalActual)
    const pct = cur.goalActual / cur.planned.total
    if (left <= 0) push('good', 'This month’s SIPs are done', `Invested ${fmtINRCompact(cur.goalActual)} of the ${fmtINRCompact(cur.planned.total)} plan.`)
    else push(pct + 0.15 < elapsed ? 'warn' : 'info',
      `${fmtINRCompact(left)} left to invest this month`,
      `${fmtINRCompact(cur.goalActual)} of ${fmtINRCompact(cur.planned.total)} done · ${dim - today.getDate()} days left. Plan: equity ${fmtINRCompact(cur.planned.equity)}, debt ${fmtINRCompact(cur.planned.debt)}, commodities ${fmtINRCompact(cur.planned.gold)}.`,
      { label: 'Log an investment', page: 'transactions' })
  }
  const last = [...tracker].reverse().find(r => r.mk !== nowMk && r.planned)
  if (last) {
    if (last.status === 'missed') push('bad', `No SIPs logged for ${fmtMonthKey(last.mk)}`, `Plan was ${fmtINRCompact(last.planned.total)}. If you did invest, log it in the ledger under Investments.`, { label: 'Open ledger', page: 'transactions' })
    else if (last.status === 'short') push('warn', `${fmtMonthKey(last.mk)} was ${fmtINRCompact(-last.gap)} short`, `Invested ${fmtINRCompact(last.goalActual)} of ${fmtINRCompact(last.planned.total)} planned.`)
    if (last.cumGap != null && Math.abs(last.cumGap) >= 1000) {
      push(last.cumGap >= 0 ? 'good' : 'bad',
        last.cumGap >= 0 ? `${fmtINRCompact(last.cumGap)} ahead of plan` : `${fmtINRCompact(-last.cumGap)} behind plan`,
        last.cumGap >= 0 ? 'Cumulative since the plan started.' : 'Cumulative since the plan started — catch up with new money, not by breaking FDs.',
        { label: 'See tracker', page: 'wealth' })
    }
  }

  // ── 2. Spending spikes vs your own average ────────────────────────────────
  const months = mom?.months ?? []
  const trendMk = months.length > 1 && months[months.length - 1] === nowMk ? months[months.length - 2] : months[months.length - 1]
  if (trendMk && months.length >= 3) {
    const spikes = Object.entries(mom.matrix ?? {})
      .filter(([cat]) => !NOT_SPEND.has(cat))
      .map(([cat, row]) => {
        // Average over complete months only — the current month is partial.
        const full = months.filter(m => m !== nowMk)
        const avg = full.reduce((s, m) => s + (row?.[m] ?? 0), 0) / full.length
        const v = row?.[trendMk] ?? 0
        return { cat, avg, v, over: v - avg, d: avg ? (v - avg) / avg : 0 }
      })
      .filter(x => x.d > 0.3 && x.over > 1000)
      .sort((a, b) => b.over - a.over)
      .slice(0, 3)
    for (const x of spikes) {
      push('warn', `${x.cat} ${Math.round(x.d * 100)}% above usual`, `${fmtINRCompact(x.v)} in ${fmtMonthKey(trendMk)} vs your ${fmtINRCompact(x.avg)} monthly average (+${fmtINRCompact(x.over)}).`, { label: 'See trends', page: 'trends' })
    }
  }

  // ── 3. Fixed deposits maturing soon ───────────────────────────────────────
  for (const a of assets) {
    const m = maturityStatus(a.maturity_date)
    if (!m || bucketOf(a) !== 'debt') continue
    if (m.days >= 0 && m.days <= 45) {
      const val = fdMaturityValue(a) ?? fdCurrentValue(a)
      push(m.days <= 14 ? 'warn' : 'info', `${a.meta?.bank || a.name} matures in ${m.days} days`, `~${fmtINRCompact(val)} frees up. Per your debt plan: RBI Floating Rate Bond (buy by Oct 2027) or a G-sec maturing 2033–34. Don't leave it in savings.`, { label: 'View FDs', page: 'investments' })
    } else if (m.days < 0) {
      push('bad', `${a.meta?.bank || a.name} matured ${-m.days} days ago`, 'Mark it moved or update the holding so your net worth stays right.', { label: 'View FDs', page: 'investments' })
    }
  }

  // ── 4. Allocation drift (goal corpus) ─────────────────────────────────────
  const drift = allocation.filter(a => !a.onTrack).sort((a, b) => Math.abs(b.currentPct - b.targetPct) - Math.abs(a.currentPct - a.targetPct))[0]
  if (drift) {
    const under = drift.currentPct < drift.targetPct
    push('info', `${drift.label} is ${Math.round(drift.currentPct)}% vs ${drift.targetPct}% target`,
      under ? `Route more of your new money to ${drift.label.toLowerCase()} until it catches up — no need to sell anything.`
            : `Over-weight. Tilt new SIPs toward the other buckets rather than selling.`,
      { label: 'Allocation', page: 'wealth' })
  }

  // ── 5. Emergency fund + idle cash ─────────────────────────────────────────
  const spend = avgMonthlySpend(mom, nowMk)
  if (spend > 0 && totals) {
    const emergency = totals.byBucket?.emergency ?? 0
    const months6 = spend * 6
    if (emergency < months6) {
      push(emergency < spend * 3 ? 'bad' : 'warn', `Emergency fund covers ${(emergency / spend).toFixed(1)} months`,
        `Target is 6 months of spend (${fmtINRCompact(months6)} at your ${fmtINRCompact(spend)}/mo average). Keep it in a liquid fund or sweep FD.`,
        { label: 'Holdings', page: 'investments' })
    }
    const bank = bankBal?.total ?? 0
    const idle = bank - spend * 2
    if (idle > 25000) {
      push('info', `${fmtINRCompact(idle)} idle in your bank`, `Balance is ${fmtINRCompact(bank)}, more than 2 months of spend. ${emergency < months6 ? 'Top up the emergency fund first, then' : 'Consider'} moving the rest into this month's SIPs.`)
    }
  }

  return out.sort((a, b) => TONE_ORDER[a.tone] - TONE_ORDER[b.tone])
}
