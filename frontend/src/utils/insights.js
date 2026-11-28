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
    if (left <= 0) push('good', 'SIPs done. Future you says thanks', `${fmtINRCompact(cur.goalActual)} of the ${fmtINRCompact(cur.planned.total)} plan is in. Go spend the rest guilt-free. Within reason.`)
    else push(pct + 0.15 < elapsed ? 'warn' : 'info',
      `${fmtINRCompact(left)} still waiting to be invested`,
      `${fmtINRCompact(cur.goalActual)} of ${fmtINRCompact(cur.planned.total)} done, ${dim - today.getDate()} days to go before it becomes next month's problem. Plan: equity ${fmtINRCompact(cur.planned.equity)}, debt ${fmtINRCompact(cur.planned.debt)}, commodities ${fmtINRCompact(cur.planned.gold)}.`,
      { label: 'Log an investment', page: 'transactions' })
  }
  const last = [...tracker].reverse().find(r => r.mk !== nowMk && r.planned)
  if (last) {
    if (last.status === 'missed') push('bad', `${fmtMonthKey(last.mk)}: zero SIPs logged`, `The plan said ${fmtINRCompact(last.planned.total)}. If you did invest and forgot to log it, add it under Investments. If not, we don't talk about it.`, { label: 'Open ledger', page: 'transactions' })
    else if (last.status === 'short') push('warn', `${fmtMonthKey(last.mk)} came up ${fmtINRCompact(-last.gap)} short`, `${fmtINRCompact(last.goalActual)} of ${fmtINRCompact(last.planned.total)} made it in. Close. Not close enough.`)
    if (last.cumGap != null && Math.abs(last.cumGap) >= 1000) {
      push(last.cumGap >= 0 ? 'good' : 'bad',
        last.cumGap >= 0 ? `${fmtINRCompact(last.cumGap)} ahead of plan. Show-off` : `${fmtINRCompact(-last.cumGap)} behind plan`,
        last.cumGap >= 0 ? 'Counting from day one of the plan. Keep it up.' : 'Counting from day one. Catch up with new money, not by breaking FDs. The FDs did nothing wrong.',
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
      push('warn', `${x.cat} went ${Math.round(x.d * 100)}% over usual`, `${fmtINRCompact(x.v)} in ${fmtMonthKey(trendMk)} vs your usual ${fmtINRCompact(x.avg)}. That's ${fmtINRCompact(x.over)} extra. Was it worth it? Don't answer that.`, { label: 'See trends', page: 'trends' })
    }
  }

  // ── 3. Fixed deposits maturing soon ───────────────────────────────────────
  for (const a of assets) {
    const m = maturityStatus(a.maturity_date)
    if (!m || bucketOf(a) !== 'debt') continue
    if (m.days >= 0 && m.days <= 45) {
      const val = fdMaturityValue(a) ?? fdCurrentValue(a)
      push(m.days <= 14 ? 'warn' : 'info', `${a.meta?.bank || a.name} matures in ${m.days} days`, `~${fmtINRCompact(val)} frees up. Your debt plan says RBI Floating Rate Bond (buy by Oct 2027) or a G-sec maturing 2033–34. Do not let it nap in savings.`, { label: 'View FDs', page: 'investments' })
    } else if (m.days < 0) {
      push('bad', `${a.meta?.bank || a.name} matured ${-m.days} days ago`, 'The money moved on. Update the holding so your net worth stops living in the past.', { label: 'View FDs', page: 'investments' })
    }
  }

  // ── 4. Allocation drift (goal corpus) ─────────────────────────────────────
  const drift = allocation.filter(a => !a.onTrack).sort((a, b) => Math.abs(b.currentPct - b.targetPct) - Math.abs(a.currentPct - a.targetPct))[0]
  if (drift) {
    const under = drift.currentPct < drift.targetPct
    push('info', `${drift.label} is at ${Math.round(drift.currentPct)}%, target ${drift.targetPct}%`,
      under ? `Send more new money to ${drift.label.toLowerCase()} until it catches up. No need to sell anything, calm down.`
            : `A little overweight. Point new SIPs at the other buckets instead of selling.`,
      { label: 'Allocation', page: 'wealth' })
  }

  // ── 5. Emergency fund + idle cash ─────────────────────────────────────────
  const spend = avgMonthlySpend(mom, nowMk)
  if (spend > 0 && totals) {
    const emergency = totals.byBucket?.emergency ?? 0
    const months6 = spend * 6
    if (emergency < months6) {
      push(emergency < spend * 3 ? 'bad' : 'warn', `Emergency fund lasts ${(emergency / spend).toFixed(1)} months`,
        `Aim for 6 months of spend (${fmtINRCompact(months6)} at your ${fmtINRCompact(spend)}/mo). Emergencies don't send calendar invites. Park it in a liquid fund or sweep FD.`,
        { label: 'Holdings', page: 'investments' })
    }
    const bank = bankBal?.total ?? 0
    const idle = bank - spend * 2
    if (idle > 25000) {
      push('info', `${fmtINRCompact(idle)} lying around doing nothing`, `Your bank has ${fmtINRCompact(bank)}, more than 2 months of spend. ${emergency < months6 ? 'Top up the emergency fund first, then move' : 'Move'} the rest into this month's SIPs and give it a job.`)
    }
  }

  return out.sort((a, b) => TONE_ORDER[a.tone] - TONE_ORDER[b.tone])
}
