// Wealth / goal-plan domain logic, ported from the "₹1 Crore by 35" sheet.
// The server only stores the plan config + raw holdings; every projection
// (roadmap, standings, allocation drift) is computed here, the same way the
// spreadsheet did it in formulas.

// ── Buckets ──────────────────────────────────────────────────────────────────
// Three buckets count toward the goal corpus (equity/debt/gold). The rest
// (emergency, cash, retirement) are tracked for net worth but excluded, exactly
// like the sheet's "Counts toward ₹1 Cr?" column.
export const GOAL_BUCKETS = ['equity', 'debt', 'gold']
export const ALL_BUCKETS  = ['equity', 'debt', 'gold', 'emergency', 'cash', 'retirement']

export const BUCKET_META = {
  equity:     { label: 'Equity',     color: '#4F7A5B', emoji: '📈' },
  debt:       { label: 'Debt',       color: '#C08A3E', emoji: '🏦' },
  gold:       { label: 'Commodities', color: '#C9A227', emoji: '🪙' },
  emergency:  { label: 'Emergency',  color: '#6B8CAE', emoji: '🛟' },
  cash:       { label: 'Cash',       color: '#8A8F98', emoji: '💵' },
  retirement: { label: 'Retirement', color: '#7A6BAE', emoji: '🪺' },
}

// kind → default bucket + whether it counts toward the goal by default.
// A holding can override either via meta.bucket / meta.counts.
export const KIND_META = {
  nps:         { label: 'NPS',            emoji: '🪺', bucket: 'retirement', counts: false },
  epf:         { label: 'EPF',            emoji: '🏢', bucket: 'retirement', counts: false },
  ppf:         { label: 'PPF',            emoji: '🏛️', bucket: 'retirement', counts: false },
  fd:          { label: 'Fixed Deposit',  emoji: '🏦', bucket: 'debt',       counts: true  },
  esop:        { label: 'ESOP',           emoji: '📜', bucket: 'equity',     counts: false },
  rsu:         { label: 'RSU',            emoji: '📜', bucket: 'equity',     counts: false },
  gold:        { label: 'Gold',           emoji: '🪙', bucket: 'gold',       counts: true  },
  silver:      { label: 'Silver',         emoji: '🥈', bucket: 'gold',       counts: false },
  commodity:   { label: 'Commodity',      emoji: '🛢️', bucket: 'gold',       counts: false },
  real_estate: { label: 'Real Estate',    emoji: '🏠', bucket: 'other',      counts: false },
  cash:        { label: 'Cash',           emoji: '💵', bucket: 'cash',       counts: false },
  other:       { label: 'Other',          emoji: '📊', bucket: 'equity',     counts: true  },
}

export const ASSET_KINDS = Object.keys(KIND_META)

export const bucketOf = (a) => a?.meta?.bucket ?? KIND_META[a?.kind]?.bucket ?? 'other'
export const countsToGoal = (a) =>
  a?.meta?.counts != null ? !!a.meta.counts : (KIND_META[a?.kind]?.counts ?? false)

// Sum current_value per bucket, and the equity/debt/gold goal corpus.
export function bucketTotals(assets = []) {
  const byBucket = {}
  let goalCorpus = 0, netWorth = 0
  for (const a of assets) {
    const v = fdCurrentValue(a)
    const b = bucketOf(a)
    byBucket[b] = (byBucket[b] ?? 0) + v
    netWorth += v
    if (countsToGoal(a) && GOAL_BUCKETS.includes(b)) goalCorpus += v
  }
  const goal = { equity: 0, debt: 0, gold: 0 }
  for (const a of assets) {
    if (!countsToGoal(a)) continue
    const b = bucketOf(a)
    if (b in goal) goal[b] += fdCurrentValue(a)
  }
  return { byBucket, goal, goalCorpus, netWorth }
}

// ── Projection engine ────────────────────────────────────────────────────────
// Monthly compounding across the horizon; the SIP steps up every 12 months
// (each November), matching the sheet's Roadmap tab.
function growBucket(start, monthlySip, annualPct, stepupPct, months) {
  const rm = annualPct / 100 / 12
  let val = start, sip = monthlySip, invested = 0
  const yearEnd = []           // value at the end of each 12-month block
  const yearSip = []           // the monthly SIP used during that block
  const yearInvested = []      // amount contributed during that block
  let blockInvested = 0
  for (let m = 1; m <= months; m++) {
    val = val * (1 + rm) + sip
    invested += sip
    blockInvested += sip
    if (m % 12 === 0) {
      yearEnd.push(val)
      yearSip.push(sip)
      yearInvested.push(blockInvested)
      blockInvested = 0
      sip = sip * (1 + stepupPct / 100)   // raise SIP each November
    }
  }
  if (months % 12 !== 0) {               // trailing partial year
    yearEnd.push(val)
    yearSip.push(sip)
    yearInvested.push(blockInvested)
  }
  return { final: val, invested, yearEnd, yearSip, yearInvested }
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
function addMonths(ym, n) {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(y, m - 1 + n, 1)
  return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

// Returns [{ year, period, age, sipEquity, sipDebt, sipGold, sipTotal,
//            investedThisYear, equity, debt, gold, corpus, pctTarget,
//            equityStress, corpusStress }], including a year-0 "today" row.
export function projectRoadmap(plan, cur) {
  const { months, stepup_pct, start_month, current_age, target_corpus } = plan
  const years = Math.ceil(months / 12)
  const eq  = growBucket(cur.equity, plan.sip_equity, plan.equity_return, stepup_pct, months)
  const dbt = growBucket(cur.debt,   plan.sip_debt,   plan.debt_return,  stepup_pct, months)
  const gld = growBucket(cur.gold,   plan.sip_gold,   plan.gold_return,  stepup_pct, months)
  const eqS = growBucket(cur.equity, plan.sip_equity, plan.stress_equity, stepup_pct, months)

  const rows = [{
    year: 0, period: `Today (${addMonths(start_month, 0)})`, age: current_age,
    sipEquity: 0, sipDebt: 0, sipGold: 0, sipTotal: 0, investedThisYear: 0,
    equity: cur.equity, debt: cur.debt, gold: cur.gold,
    corpus: cur.equity + cur.debt + cur.gold,
    pctTarget: (cur.equity + cur.debt + cur.gold) / target_corpus * 100,
    equityStress: cur.equity, corpusStress: cur.equity + cur.debt + cur.gold,
  }]
  for (let i = 0; i < years; i++) {
    const equity = eq.yearEnd[i], debt = dbt.yearEnd[i], gold = gld.yearEnd[i]
    const corpus = equity + debt + gold
    const equityStress = eqS.yearEnd[i]
    const corpusStress = equityStress + debt + gold
    rows.push({
      year: i + 1,
      period: `${addMonths(start_month, i * 12)} – ${addMonths(start_month, (i + 1) * 12 - 1)}`,
      age: current_age + i + 1,
      sipEquity: eq.yearSip[i], sipDebt: dbt.yearSip[i], sipGold: gld.yearSip[i],
      sipTotal: eq.yearSip[i] + dbt.yearSip[i] + gld.yearSip[i],
      investedThisYear: eq.yearInvested[i] + dbt.yearInvested[i] + gld.yearInvested[i],
      equity, debt, gold, corpus,
      pctTarget: corpus / target_corpus * 100,
      equityStress, corpusStress,
    })
  }
  return rows
}

// Headline numbers for the Dashboard-style standings panel.
export function computeStandings(plan, cur, roadmap) {
  const goalCorpus = cur.equity + cur.debt + cur.gold
  const last = roadmap[roadmap.length - 1]
  const years = plan.months / 12
  const targetTodayMoney = plan.target_corpus / Math.pow(1 + plan.inflation_pct / 100, years)
  return {
    goalCorpus,
    progressPct: goalCorpus / plan.target_corpus * 100,
    projectedBase: last.corpus,
    projectedStress: last.corpusStress,
    targetTodayMoney,
    onTrackBase: last.corpus >= plan.target_corpus,
    onTrackStress: last.corpusStress >= plan.target_corpus,
    year1Sip: plan.sip_equity + plan.sip_debt + plan.sip_gold,
  }
}

// Target vs current allocation, with 5-point drift tolerance (sheet rule).
export function allocationRows(plan, cur) {
  const total = cur.equity + cur.debt + cur.gold || 1
  const targets = { equity: plan.target_equity_pct, debt: plan.target_debt_pct, gold: plan.target_gold_pct }
  return GOAL_BUCKETS.map(b => {
    const value = cur[b]
    const currentPct = value / total * 100
    const targetPct = targets[b]
    const targetValue = plan.target_corpus * targetPct / 100
    return {
      bucket: b, label: BUCKET_META[b].label, color: BUCKET_META[b].color,
      value, currentPct, targetPct,
      targetValue, gap: targetValue - value,
      onTrack: Math.abs(currentPct - targetPct) <= 5,
    }
  })
}

// Days until an FD / dated asset matures. amber ≤30, red if overdue.
export function maturityStatus(dateStr) {
  if (!dateStr) return null
  const days = Math.ceil((new Date(dateStr) - new Date()) / 86400000)
  return { days, tone: days < 0 ? 'red' : days <= 30 ? 'amber' : 'green' }
}

// ── Reference data (Instruments tab) ─────────────────────────────────────────
export const INSTRUMENTS = [
  { name: 'RBI Floating Rate Savings Bond', bucket: 'debt', rate: 8.05, postTax: 6.38, real: 1.18, verdict: 'Recommended', where: 'Agency banks (net banking / branch)', use: 'Lump sum from maturing FDs; buy by Oct 2027', watch: 'Rate resets every 6 months. Interest is paid out, so reinvest it.' },
  { name: 'NSC (National Savings Certificate)', bucket: 'debt', rate: 7.70, postTax: 6.10, real: 0.90, verdict: 'Recommended', where: 'Post office', use: 'Monthly debt option until Oct 2029', watch: 'Locked for 5 years.' },
  { name: 'Government bonds / state bonds (SDLs)', bucket: 'debt', rate: 7.40, postTax: 5.86, real: 0.66, verdict: 'Recommended', where: 'RBI Retail Direct or broker', use: "Lock today's high yields to 2033–34", watch: 'Price falls if you sell early while rates rise.' },
  { name: 'AAA / PSU corporate bonds', bucket: 'debt', rate: 7.90, postTax: 6.26, real: 1.06, verdict: 'Optional', where: 'SEBI-registered online bond platforms', use: 'Small yield pickup over govt bonds', watch: 'Only AAA; avoid 11–13% offers.' },
  { name: 'Small finance bank FD', bucket: 'debt', rate: 8.00, postTax: 6.34, real: 1.14, verdict: 'Optional', where: 'Bank app / FD platforms', use: 'Short ladder, parking money', watch: 'Never more than ₹5L in one bank.' },
  { name: 'Arbitrage fund', bucket: 'debt', rate: 6.50, postTax: 5.69, real: 0.49, verdict: 'Recommended', where: 'MF app / AMC', use: 'Monthly debt SIP', watch: 'Returns vary; can dip in calm markets.' },
  { name: 'Post office RD', bucket: 'debt', rate: 6.70, postTax: 5.31, real: 0.11, verdict: 'Optional', where: 'Post office', use: 'Fixed monthly habit', watch: 'Lowest rate of the debt options.' },
  { name: 'Gold ETF', bucket: 'gold', rate: 8.00, postTax: 7.00, real: 1.80, verdict: 'Recommended', where: 'Broker / demat', use: 'Monthly gold SIP', watch: 'Volatile; gold is up ~28% in a year.' },
  { name: 'Gold fund-of-funds', bucket: 'gold', rate: 8.00, postTax: 7.00, real: 1.80, verdict: 'Optional', where: 'MF app / AMC', use: 'Gold SIP without a demat account', watch: 'Slightly higher cost than an ETF.' },
  { name: 'Digital gold apps', bucket: 'avoid', rate: null, postTax: null, real: null, verdict: 'Avoid', where: '—', use: '—', watch: 'SEBI warning: no investor protection.' },
]

// Debt-pool restructuring targets: share of the debt pool per instrument.
// Amounts are computed from the user's own debt holdings at render time.
export const DEBT_PLAN = [
  { name: 'RBI Floating Rate Savings Bond', share: 0.35, rate: 8.05, matures: '7 years', notes: 'Govt-backed. Rate resets every 6 months. No early exit.' },
  { name: 'Government bonds / state bonds (SDLs)', share: 0.30, rate: 7.40, matures: 'By goal date', notes: 'Buy via RBI Retail Direct or broker. Hold to maturity.' },
  { name: 'AAA / PSU corporate bonds', share: 0.24, rate: 7.90, matures: 'By goal date', notes: 'Only AAA via SEBI-registered bond platforms.' },
  { name: 'Small finance bank FD (ladder)', share: 0.11, rate: 8.00, matures: '1–3 years', notes: 'Keep under ₹5L per bank (deposit insurance limit).' },
]

// Debt instrument types for the per-location holdings.
export const DEBT_TYPES = ['FD', 'RBI Bond', 'Govt / SDL', 'AAA / PSU Bond', 'NSC', 'Arbitrage', 'Other']

// ── FD compounding ───────────────────────────────────────────────────────────
// Fixed deposits grow by compound interest. Current value and maturity value
// are computed from principal + rate + frequency + start date, not typed in.
export const COMPOUND_FREQ = { Quarterly: 4, 'Semi-annually': 2, Annually: 1 }

const yearsBetween = (from, to) =>
  (new Date(to) - new Date(from)) / (365.25 * 24 * 3600 * 1000)

// principal · (1 + r/n)^(n·t). Returns null if inputs are incomplete.
export function fdValue(principal, ratePct, freqLabel, fromDate, toDate) {
  if (!principal || ratePct == null || !fromDate || !toDate) return null
  const n = COMPOUND_FREQ[freqLabel] ?? 4
  const t = Math.max(0, yearsBetween(fromDate, toDate))
  return principal * Math.pow(1 + (ratePct / 100) / n, n * t)
}

const todayISO = () => new Date().toISOString().slice(0, 10)

// An FD is "computed" when it carries the compounding params. Otherwise these
// fall back to the stored value (non-FD debt, or bonds entered manually).
export const isComputedFd = (a) => !!(a?.invested && a?.expected_return != null && a?.meta?.start_date && a?.meta?.compounding)

export function fdCurrentValue(a) {
  if (!isComputedFd(a)) return a?.current_value ?? 0
  const v = fdValue(a.invested, a.expected_return, a.meta.compounding, a.meta.start_date, todayISO())
  return v != null ? Math.round(v * 100) / 100 : (a.current_value ?? 0)
}

export function fdMaturityValue(a) {
  if (!isComputedFd(a) || !a.maturity_date) return null
  const v = fdValue(a.invested, a.expected_return, a.meta.compounding, a.meta.start_date, a.maturity_date)
  return v != null ? Math.round(v * 100) / 100 : null
}


// Playbook, built from the user's own plan (nothing personal is hardcoded).
const inr = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`
export function actionPlan(plan) {
  const goalEnd = addMonthKey(plan.start_month, plan.months - 1)
  const glide   = addMonthKey(plan.start_month, Math.max(0, plan.months - 24))
  return [
    'Keep 6 months of expenses as an emergency fund in a liquid fund or sweep-in FD. It is not part of the goal.',
    `Monthly: ${inr(plan.sip_equity)} equity (index / flexi-cap / stocks), ${inr(plan.sip_debt)} debt (arbitrage fund or NSC), ${inr(plan.sip_gold)} commodities (Gold ETF / FoF). Raise SIPs ${plan.stepup_pct}% every year.`,
    'As each FD matures, follow the debt plan below. Never break an FD early.',
    `Lock long-term debt so it matures by your goal date (${goalEnd}): RBI Floating Rate Bonds (7-year) and 5-year NSCs only while they still mature in time.`,
    'Gold: use a Gold ETF or Gold fund-of-funds. Avoid digital gold apps (unregulated, no investor protection).',
    'RSUs: sell on vest, move proceeds into equity funds, and log them in the ledger as Investments.',
    `From ${glide}: start a glide path — route new money to debt and shift some equity to debt each half-year.`,
  ]
}


// ── Plan vs actual tracking ──────────────────────────────────────────────────
// Month arithmetic on YYYY-MM keys.
export const monthDiff = (a, b) => {
  const [ay, am] = a.split('-').map(Number), [by, bm] = b.split('-').map(Number)
  return (by - ay) * 12 + (bm - am)
}
export const addMonthKey = (mk, n) => {
  const [y, m] = mk.split('-').map(Number)
  const d = new Date(y, m - 1 + n, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

// Planned SIP for a month: year-1 amounts stepped up every 12 months from the
// plan start (each November). null outside the plan window.
export function plannedForMonth(plan, mk) {
  const idx = monthDiff(plan.start_month, mk)
  if (idx < 0 || idx >= plan.months) return null
  const f = Math.pow(1 + plan.stepup_pct / 100, Math.floor(idx / 12))
  const equity = plan.sip_equity * f, debt = plan.sip_debt * f, gold = plan.sip_gold * f
  return { equity, debt, gold, total: equity + debt + gold }
}

// Buckets that count toward the goal plan. EPF/PPF top-ups (retirement) are
// tracked but, like the sheet, not counted against the ₹1 Cr SIP plan.
const PLAN_COUNTED = ['equity', 'debt', 'gold', 'unassigned']

// One row per month (last `span` months up to now): planned vs actually
// invested, per bucket, with a status and the running gap since plan start.
export function trackerRows(plan, actuals, nowMk, span = 12) {
  const byMonth = Object.fromEntries((actuals || []).map(a => [a.month_key, a]))
  const rows = []
  let cumGap = 0
  for (let i = span - 1; i >= 0; i--) {
    const mk = addMonthKey(nowMk, -i)
    const a = byMonth[mk]?.buckets ?? {}
    const goalActual = PLAN_COUNTED.reduce((s, b) => s + (a[b] ?? 0), 0)
    const planned = plannedForMonth(plan, mk)
    let status
    if (!planned) status = 'pre-plan'
    else if (mk === nowMk) status = 'in-progress'
    else if (goalActual >= planned.total * 0.95) status = 'on-track'
    else if (goalActual > 0) status = 'short'
    else status = 'missed'
    if (planned && mk !== nowMk) cumGap += goalActual - planned.total
    rows.push({ mk, planned, actual: a, goalActual, status, gap: planned ? goalActual - planned.total : null, cumGap: planned ? cumGap : null })
  }
  return rows
}

// Pre-P1 seeds created a manual "Equity" lump that duplicated the real MF +
// Stocks holdings. Equity now comes from those tables; the lump is removed.
export const LEGACY_EQUITY_NAME = 'Equity: mutual funds + stocks'
