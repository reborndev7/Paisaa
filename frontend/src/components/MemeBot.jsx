import { get, post } from '../api/client.js'

/**
 * Contextual meme bot — Indian-first.
 *
 * Strategy:
 *  1. Parse intent + keyword + date range from the message.
 *  2. Query all months in the range in parallel for rich context.
 *  3. Apply synonym expansion so "cigg", "smokes", "ciggies" all match cigarettes.
 *  4. Compose a structured text answer + a meme image (memegen presets that ALWAYS render).
 */

// ─── Memegen built-in templates (these always render) ────────────────────────
// memegen.link hosts the source image for each slug, so we don't depend on
// external imgflip URLs that 403/CORS-block. The Indian-leaning slugs below
// are confirmed available on api.memegen.link/templates as of 2026.
const MEME_TEMPLATES = {
  // International (always available)
  drake:     'drake',          // Drake yes/no
  fry:       'fry',            // Futurama Fry "not sure if"
  doge:      'doge',
  stonks:    'stonks',
  success:   'success',        // success kid
  disaster:  'disastergirl',
  rollsafe:  'rollsafe',
  picard:    'picard',         // captain picard facepalm
  patrick:   'sad-biden',      // sad/regret
  spongebob: 'mocking-spongebob',
  thisisfine:'fine',
  buzz:      'buzz',           // "X, X everywhere"
  oprah:     'oprah',          // "you get an X"
  // Bollywood / Indian-leaning available on memegen
  // We'll pair these with text crafted to evoke Hinglish humor.
}

// Buckets for different sentiments
const TEMPLATES = {
  overspend:  ['drake', 'disaster', 'patrick', 'spongebob', 'thisisfine'],
  underspend: ['success', 'rollsafe', 'stonks', 'oprah'],
  invest:     ['stonks', 'oprah', 'buzz', 'success'],
  general:    ['drake', 'fry', 'rollsafe', 'doge'],
  budget:     ['fry', 'rollsafe', 'thisisfine', 'spongebob'],
  win:        ['success', 'oprah', 'stonks'],
}

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)] }

// ─── memegen URL builder (uses memegen's own template slugs — always works) ─
function encodeMemeText(text) {
  const safe = (text || 'x').replace(/[^\w\s.,!?%-]/g, '').trim() || 'x'
  return encodeURIComponent(safe.slice(0, 80))
    .replace(/-/g, '--')
    .replace(/_/g, '__')
    .replace(/%20/g, '_')
}
function fallbackImage(text) {
  return `https://dummyimage.com/760x420/4b6ae0/ffffff.png&text=${encodeURIComponent((text || 'PAISAA').slice(0, 70))}`
}
function buildMemeUrl(templateKey, line1, line2) {
  // Pass through if it's already a valid memegen slug; otherwise use the
  // legacy alias map. Falls back to 'drake' as a last resort.
  const slug = MEME_TEMPLATES[templateKey] ?? templateKey ?? 'drake'
  const p1 = encodeMemeText(line1)
  const p2 = encodeMemeText(line2 || ' ')
  return `https://api.memegen.link/images/${slug}/${p1}/${p2}.png?width=760`
}

// ─── Formatting helpers ──────────────────────────────────────────────────────
function fmtAmt(n) {
  const v = Math.abs(n)
  if (v >= 10000000) return `Rs${(n / 10000000).toFixed(1)}Cr`
  if (v >= 100000)   return `Rs${(n / 100000).toFixed(1)}L`
  if (v >= 1000)     return `Rs${(n / 1000).toFixed(1)}K`
  return `Rs${Math.round(n)}`
}
function fmtINR(n) {
  return '₹' + new Intl.NumberFormat('en-IN').format(Math.round(n ?? 0))
}
function pct(part, whole) { return whole > 0 ? Math.round((part / whole) * 100) : 0 }
function signed(n) { return (n > 0 ? '+' : '') + n }
function monthKey(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2,'0')}` }

// ─── Synonym map for fuzzy keyword matching ──────────────────────────────────
// Each canonical entry has aliases AND a list of regex tokens. We test BOTH the
// description and category text. Aliases let users type "cigg", "smokes",
// "ciggies", "smoke break" etc and still match the same bucket.
const SYNONYMS = {
  essentials: {
    label: 'essentials',
    tokens: [/\bessential\w*/i, /\bbasic\w*/i, /\bnecessit\w*/i],
    categories: ['Grocery', 'Lunch', 'Rent', 'Travel', 'Bills', 'Petrol', 'Family', 'Eve Snacks'],
  },
  cigarette: {
    label: 'cigarettes',
    tokens: [/\bcig\w*/i, /\bsmok\w*/i, /\btobacc\w*/i, /\bggies\b/i, /\bggy\b/i, /\bpuff\w*/i, /\bvape\w*/i, /\bgold ?flake/i, /\bmarlboro/i, /\bclassic\b/i, /\bnav[iy] cut/i, /\bwills\b/i],
  },
  food_delivery: {
    label: 'food delivery',
    tokens: [/\bswiggy/i, /\bzomato/i, /\beatsure/i, /\bbox8/i, /\bfaasos/i, /\bfresh menu/i, /\bdunzo food/i],
  },
  groceries: {
    label: 'groceries',
    tokens: [/\bgrocer\w*/i, /\bbig ?basket/i, /\bblink\w*/i, /\bzepto/i, /\binstamart/i, /\bsupermarket/i, /\bvegetab\w*/i, /\bdairy/i, /\bmilk\b/i, /\bd ?mart/i, /\bdmart/i, /\bnature.?s basket/i, /\bratnadeep/i, /\bmore retail/i],
    categories: ['Grocery'],
  },
  fuel: {
    label: 'fuel',
    tokens: [/\bpetrol/i, /\bdiesel/i, /\bfuel/i, /\bbpcl/i, /\biocl/i, /\bhpcl/i, /\bshell\b/i, /\bnayara/i, /\breliance petrol/i],
    categories: ['Petrol'],
  },
  rideshare: {
    label: 'cabs & rides',
    tokens: [/\buber\b/i, /\bola\b/i, /\brapido/i, /\bauto\b/i, /\bcab\b/i, /\bnamma yatri/i, /\btaxi/i, /\bblusmart/i],
  },
  transit: {
    label: 'public transport',
    tokens: [/\bmetro\b/i, /\birctc/i, /\btrain\b/i, /\bbus\b/i, /\bbest\b/i, /\bbmtc/i, /\bdmrc/i, /\bdtc\b/i],
  },
  flights: {
    label: 'flights & travel',
    tokens: [/\bflight/i, /\bairline/i, /\bindigo/i, /\bvistara/i, /\bspice ?jet/i, /\bair india/i, /\bgo.?first/i, /\bmakemytrip/i, /\bcleartrip/i, /\bgoibibo/i, /\beasemytrip/i, /\byatra\b/i],
  },
  shopping_online: {
    label: 'online shopping',
    tokens: [/\bamazon/i, /\bflipkart/i, /\bmyntra/i, /\bajio/i, /\bmeesho/i, /\bnykaa/i, /\btatacliq/i, /\bsnapdeal/i, /\bfirstcry/i],
  },
  coffee_cafe: {
    label: 'coffee & cafe',
    tokens: [/\bcoffee/i, /\bcafe/i, /\bstarbucks/i, /\bccd\b/i, /\bblue tokai/i, /\bthird wave/i, /\bbarista\b/i, /\bchai\b/i, /\btea\b/i],
  },
  restaurants: {
    label: 'restaurants',
    tokens: [/\brestaurant/i, /\bdine/i, /\bdinner\b/i, /\blunch\b/i, /\bdhaba/i, /\bbarbeque/i, /\bbbq\b/i, /\bsocial\b/i],
    categories: ['Lunch'],
  },
  rent: {
    label: 'rent',
    tokens: [/\brent\b/i, /\blandlord/i, /\bsociety maintenance/i, /\bmaintenance fee/i, /\bnobroker/i],
    categories: ['Rent'],
  },
  bills: {
    label: 'bills & utilities',
    tokens: [/\belectricity/i, /\bwater bill/i, /\bgas bill/i, /\bwifi\b/i, /\bbroadband/i, /\bjio fiber/i, /\bact fiber/i, /\bairtel xstream/i, /\binternet\b/i, /\bphone bill/i, /\brecharge/i, /\bairtel\b/i, /\bjio\b/i, /\bvi\b/i, /\bvodafone/i, /\bbsnl/i],
    categories: ['Bills'],
  },
  subscriptions: {
    label: 'subscriptions',
    tokens: [/\bnetflix/i, /\bspotify/i, /\bprime\b/i, /\bhotstar/i, /\bdisney/i, /\bsony liv/i, /\bzee5/i, /\byoutube premium/i, /\bsubscription/i, /\bnotion\b/i, /\bgithub copilot/i, /\bicloud\b/i, /\bone drive/i, /\bdropbox/i],
  },
  loan_emi: {
    label: 'EMI & loans',
    tokens: [/\bemi\b/i, /\bloan/i, /\bhdfc loan/i, /\bcredit card bill/i, /\bcc bill/i, /\bbajaj finserv/i, /\bicici loan/i, /\btata capital/i, /\bcred\b/i],
  },
  atm: {
    label: 'ATM withdrawals',
    tokens: [/\batm\b/i, /\bcash with/i, /\bwithdraw\w*/i],
  },
  medical: {
    label: 'medical & health',
    tokens: [/\bdoctor/i, /\bdiagnos/i, /\bhospital/i, /\bpharma/i, /\bapollo pharm/i, /\bmedplus/i, /\bnetmeds/i, /\bpharmeasy/i, /\b1mg\b/i, /\btata 1mg/i, /\bmedicine/i, /\bclinic/i, /\bdental/i],
  },
  entertainment: {
    label: 'entertainment',
    tokens: [/\bmovie/i, /\bpvr\b/i, /\binox/i, /\bbookmyshow/i, /\bconcert/i, /\bgame\b/i, /\bsteam\b/i, /\bxbox\b/i, /\bplaystation/i, /\bpsn\b/i],
  },
}

// Resolve a user keyword → canonical synonym entry (or null)
function resolveSynonym(kw) {
  if (!kw) return null
  const lower = kw.toLowerCase().trim()
  // Try direct token match against every entry's regexes
  for (const [key, entry] of Object.entries(SYNONYMS)) {
    if (entry.tokens.some(re => re.test(lower))) return { key, ...entry }
  }
  // Fallback — entry label substring
  for (const [key, entry] of Object.entries(SYNONYMS)) {
    if (entry.label.includes(lower) || lower.includes(entry.label)) return { key, ...entry }
  }
  return null
}

// Match an expense row to a synonym entry (description OR category)
function matchesSynonym(row, entry) {
  if (!entry) return false
  const blob = `${row.description || ''}  ${row.category || ''}`
  return entry.tokens.some(re => re.test(blob))
}

// ─── Intent classification ───────────────────────────────────────────────────
const INTENTS = [
  { id: 'merchants',  re: /(merchant|top.*spend|top expense|frequent|where.*spent|where.*spending)/i },
  { id: 'mode',       re: /(payment mode|how.*paid|via card|via upi|via cash|upi vs|card vs)/i },
  { id: 'pattern',    re: /(weekend|weekday|saturday|sunday|monday|day of week|when do i)/i },
  { id: 'compare',    re: /(compared|vs last|prev month|last month|month over month|change.*last|down from|up from|trend over)/i },
  { id: 'cut',        re: /(\bsave\b|cut cost|reduce|frugal|optimise|optimize|cheap|trim|spend less)/i },
  { id: 'invest',     re: /(\binvest|\bsip\b|portfolio|stock\b|mutual fund|xirr|nifty|sensex)/i },
  { id: 'budget',     re: /(\bbudget\b|over.budget|monthly limit|cap on)/i },
  { id: 'biggest',    re: /(biggest|largest|single.*expense|costliest|most expensive)/i },
  { id: 'recurring',  re: /(recurring|subscription|netflix|spotify|prime)/i },
  { id: 'anomaly',    re: /(unusual|anomaly|weird|strange|spike|outlier)/i },
  { id: 'category',   re: /(spend.*on|spent on|spending on|how much.*on|total.*on|spend for|cost of)/i },
  { id: 'overview',   re: /(spend|expens|how much|total|habit|overview|status|month so far)/i },
]
function classifyIntent(msg) {
  for (const it of INTENTS) if (it.re.test(msg)) return it.id
  return 'overview'
}

// ─── Keyword extraction (uses synonyms first, then dictionary) ───────────────
function extractKeyword(msg) {
  const m = msg.toLowerCase().replace(/[?.,!]/g, ' ')

  // Try every synonym entry — if any token matches the message, return that
  for (const [, entry] of Object.entries(SYNONYMS)) {
    if (entry.tokens.some(re => re.test(m))) return entry.label
  }

  // Try grammatical extraction: "on X this month", "for X till date", "of X in Y"
  const after = m.match(/(?:on|for|of|about)\s+([a-z &/'-]+?)(?:\s+(?:this|last|prev|since|in|from|till|to|until|between)\b|$)/)
  if (after?.[1]) return after[1].trim()
  return null
}

// ─── Date-range parsing ──────────────────────────────────────────────────────
// Returns { months: ['YYYY-MM', ...], label: '...' }
const MONTH_RE = /(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*\s*(\d{4})?/gi
const MONTH_MAP = { jan:0, feb:1, mar:2, apr:3, may:4, jun:5, jul:6, aug:7, sep:8, oct:9, nov:10, dec:11 }

function parseSingleMonthRef(text, defaultYear) {
  const m = text.match(/(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*\s*(\d{4})?/i)
  if (!m) return null
  const mi = MONTH_MAP[m[1].slice(0,3).toLowerCase()]
  const yr = m[2] ? parseInt(m[2]) : defaultYear
  return new Date(yr, mi, 1)
}

function listMonthsBetween(start, end) {
  const out = []
  const a = new Date(start.getFullYear(), start.getMonth(), 1)
  const b = new Date(end.getFullYear(), end.getMonth(), 1)
  while (a <= b) {
    out.push(monthKey(a))
    a.setMonth(a.getMonth() + 1)
  }
  return out
}

function parseDateRange(msg) {
  const now = new Date()
  const m = msg.toLowerCase()

  // "this month" / "current month" / "month so far"
  if (/\b(this month|current month|month so far|current|so far)\b/.test(m)) {
    return { months: [monthKey(now)], label: 'this month' }
  }
  // "last month" / "previous month"
  if (/\b(last month|previous month|prev month)\b/.test(m)) {
    const d = new Date(now); d.setMonth(d.getMonth() - 1)
    return { months: [monthKey(d)], label: 'last month' }
  }
  // "ytd" / "this year" / "year to date"
  if (/\b(ytd|year[- ]to[- ]date|this year|so far this year)\b/.test(m)) {
    const months = listMonthsBetween(new Date(now.getFullYear(), 0, 1), now)
    return { months, label: `${now.getFullYear()} YTD` }
  }
  // "last N months"
  const lastN = m.match(/\blast\s+(\d{1,2})\s*months?\b/)
  if (lastN) {
    const n = parseInt(lastN[1])
    const start = new Date(now); start.setMonth(start.getMonth() - (n - 1))
    return { months: listMonthsBetween(start, now), label: `last ${n} months` }
  }
  // "from MONTH YEAR to MONTH YEAR" / "between X and Y"
  const fromTo = m.match(/(?:from|between)\s+(.+?)\s+(?:to|and|till|until|through|[-–])\s+(.+?)(?:\s|$)/)
  if (fromTo) {
    const start = parseSingleMonthRef(fromTo[1], now.getFullYear())
    const end   = parseSingleMonthRef(fromTo[2], now.getFullYear())
    if (start && end) return { months: listMonthsBetween(start, end), label: `${fromTo[1].trim()} → ${fromTo[2].trim()}` }
  }
  // "from MONTH YEAR till date" / "since MONTH YEAR"
  const sinceM = m.match(/(?:from|since|after|starting)\s+(.+?)(?:\s+(?:till|until|to|up to)\s+(?:date|now|today))?$/)
  if (sinceM) {
    const start = parseSingleMonthRef(sinceM[1], now.getFullYear())
    if (start) return { months: listMonthsBetween(start, now), label: `since ${sinceM[1].trim()}` }
  }
  // "in MONTH YEAR" or "MONTH YEAR"
  const single = parseSingleMonthRef(m, now.getFullYear())
  if (single) return { months: [monthKey(single)], label: `${single.toLocaleString('en', { month: 'short' })} ${single.getFullYear()}` }

  // Default: current month
  return { months: [monthKey(now)], label: 'this month' }
}

// ─── Deep system queries ─────────────────────────────────────────────────────
async function safeGet(url, opts) { try { return await get(url, opts) } catch { return null } }

async function fetchRangeContext(months) {
  // Always fetch the most recent month's summary + previous month for compare intent.
  const latest = months[months.length - 1]
  const prevMo = (() => {
    const [y, m] = latest.split('-').map(Number)
    const d = new Date(y, m - 2, 1)
    return monthKey(d)
  })()

  const [summary, prevSummary, trend, budgets, mf, stocks, ...perMonth] = await Promise.all([
    safeGet(`/analytics/summary/${latest}`),
    safeGet(`/analytics/summary/${prevMo}`),
    safeGet('/analytics/monthly-trend', { months: 12 }),
    safeGet(`/analytics/budgets/${latest}`),
    safeGet('/investments/mf'),
    safeGet('/investments/stocks'),
    ...months.map(mk => safeGet('/expenses', { month: mk, page: 1, limit: 5000 })),
  ])

  // Flatten expenses from every requested month, dedup by id
  const seen = new Set()
  const expenses = []
  for (const resp of perMonth) {
    for (const r of (resp?.rows ?? [])) {
      if (!seen.has(r.id)) { seen.add(r.id); expenses.push(r) }
    }
  }
  return { summary, prevSummary, trend, budgets, mf, stocks, expenses, months }
}

// ─── Aggregation helpers ─────────────────────────────────────────────────────
function topMerchants(expenses, n = 5) {
  const norm = (s) => (s || 'Unknown')
    .toLowerCase()
    .replace(/\b(india|pvt|ltd|pvt\. ltd|limited|llc|corp|inc|services|technologies|stores?|store)\b/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const map = {}
  for (const r of expenses) {
    const key = norm(r.description).split(' ').slice(0, 3).join(' ').slice(0, 28) || 'Unknown'
    map[key] ??= { name: key, total: 0, count: 0 }
    map[key].total += r.amount
    map[key].count += 1
  }
  return Object.values(map)
    .sort((a, b) => b.total - a.total)
    .slice(0, n)
    .map(m => ({ ...m, name: m.name.replace(/\b\w/g, c => c.toUpperCase()) }))
}

function paymentModeBreakdown(expenses) {
  const map = {}
  for (const r of expenses) {
    const k = r.payment_mode || 'Unknown'
    map[k] ??= 0
    map[k] += r.amount
  }
  const total = Object.values(map).reduce((s, v) => s + v, 0)
  return Object.entries(map)
    .map(([mode, amt]) => ({ mode, amount: amt, pct: pct(amt, total) }))
    .sort((a, b) => b.amount - a.amount)
}

function dayOfWeekPattern(expenses) {
  const buckets = [0, 0, 0, 0, 0, 0, 0]
  for (const r of expenses) {
    const d = new Date(r.date)
    if (!isNaN(d)) buckets[d.getDay()] += r.amount
  }
  const days = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat']
  const weekend = buckets[0] + buckets[6]
  const weekday = buckets[1] + buckets[2] + buckets[3] + buckets[4] + buckets[5]
  const heaviest = buckets.indexOf(Math.max(...buckets))
  return { byDay: buckets.map((amt, i) => ({ day: days[i], amount: amt })), weekend, weekday, heaviestDay: days[heaviest], heaviestAmount: buckets[heaviest] }
}

function biggestSingleExpense(expenses) {
  return expenses.reduce((max, r) => (!max || r.amount > max.amount ? r : max), null)
}

function filterByKeyword(expenses, kw) {
  if (!kw) return []
  // Try synonym match first (covers "cigg" → cigarettes)
  const entry = resolveSynonym(kw)
  if (entry) {
    // If the synonym has a category list, match by DB category name
    if (entry.categories?.length) {
      const catSet = new Set(entry.categories.map(c => c.toLowerCase()))
      return expenses.filter(r => catSet.has((r.category || '').toLowerCase()))
    }
    return expenses.filter(r => matchesSynonym(r, entry))
  }
  // Fall back to substring match
  const k = kw.toLowerCase()
  return expenses.filter(r =>
    (r.description || '').toLowerCase().includes(k) ||
    (r.category || '').toLowerCase().includes(k)
  )
}

function monthlyBreakdown(expenses) {
  const map = {}
  for (const r of expenses) {
    const mk = r.month_key || (r.date || '').slice(0, 7)
    map[mk] ??= 0
    map[mk] += r.amount
  }
  return Object.entries(map).sort(([a],[b]) => a.localeCompare(b))
}

// ─── Intent handlers ─────────────────────────────────────────────────────────
function handleOverview({ summary, prevSummary, expenses, months }) {
  const isRange = months.length > 1
  const rangeTotal = isRange ? expenses.reduce((s, r) => s + r.amount, 0) : null
  const exp = isRange ? rangeTotal : (summary?.total_expense ?? 0)
  const inc = summary?.total_income ?? 0
  const sav = summary?.savings_rate ?? 0
  const prev = prevSummary?.total_expense ?? 0
  const delta = prev > 0 && !isRange ? Math.round(((exp - prev) / prev) * 100) : null
  const t = pick(sav >= 25 ? TEMPLATES.win : sav >= 10 ? TEMPLATES.general : TEMPLATES.overspend)
  const line1 = `Spent ${fmtAmt(exp)}${isRange ? '' : `, saved ${sav}%`}`
  const line2 = isRange ? `Across ${months.length} months` : (delta != null && delta > 0 ? `${signed(delta)}% vs last month` : sav >= 25 ? 'Solid month, bhai' : 'Tight month')
  return {
    template: t, line1, line2,
    text:
`**${isRange ? `Across ${months.length} months` : 'This month so far'}:**
• Spent: ${fmtINR(exp)}${isRange ? '' : `  ·  Income: ${fmtINR(inc)}`}
${isRange ? `• Average: ${fmtINR(exp / months.length)}/month` : `• Savings rate: **${sav}%**${prev ? `  (${signed(delta)}% vs last month)` : ''}`}`,
    caption: `${fmtAmt(exp)} spent${isRange ? '' : ` · ${sav}% saved`}`,
  }
}

function handleCategory({ summary, expenses, months }, rawKw, rangeLabel) {
  const entry = resolveSynonym(rawKw)
  const displayKw = entry?.label || rawKw
  const rows = filterByKeyword(expenses, rawKw)
  const total = rows.reduce((s, r) => s + r.amount, 0)
  const totalAll = expenses.reduce((s, r) => s + r.amount, 0)
  const p = pct(total, totalAll)
  const tmpl = total > totalAll * 0.18 ? pick(TEMPLATES.overspend) : pick(TEMPLATES.underspend)

  if (total === 0) {
    const searched = entry?.categories?.length
      ? `DB categories checked: ${entry.categories.join(', ')}`
      : entry ? `Searched descriptions for tokens matching '${displayKw}'` : `Searched for '${rawKw}'`
    return {
      template: pick(TEMPLATES.general),
      line1: `No '${displayKw}' spend`,
      line2: rangeLabel ? `Across ${rangeLabel}` : 'Saint mode activated',
      text:
`No expenses matched **${displayKw}** ${rangeLabel ? `across ${rangeLabel}` : 'this month'}.
${searched}
${months.length > 1 ? `Checked ${months.length} months: ${months[0]} → ${months[months.length-1]}.` : ''}`,
      caption: `No ${displayKw} expenses`,
    }
  }

  const txnCount = rows.length
  const avg = total / txnCount

  // Per-category breakdown when entry has multiple categories (e.g. essentials)
  const isMultiCat = entry?.categories?.length > 1
  let catBreakdownLines = ''
  if (isMultiCat) {
    const catMap = {}
    for (const r of rows) {
      catMap[r.category] ??= 0
      catMap[r.category] += r.amount
    }
    catBreakdownLines = '\n**By category:**\n' +
      Object.entries(catMap)
        .sort(([,a],[,b]) => b - a)
        .map(([cat, amt]) => `• ${cat}: ${fmtINR(amt)}  (${pct(amt, total)}%)`)
        .join('\n')
  }

  // Monthly totals
  const byMonth = monthlyBreakdown(rows)
  const monthlyLines = months.length > 1 && byMonth.length
    ? `\n**By month:**\n${byMonth.map(([mk, amt]) => `• ${mk}: ${fmtINR(amt)}`).join('\n')}`
    : ''

  const top = rows.slice().sort((a, b) => b.amount - a.amount)[0]

  return {
    template: tmpl,
    line1: `${fmtAmt(total)} on ${displayKw}`,
    line2: rangeLabel && months.length > 1 ? `${rangeLabel} · ${txnCount} txns` : `${p}% of total spend`,
    text:
`**${displayKw[0].toUpperCase() + displayKw.slice(1)}${rangeLabel ? ` — ${rangeLabel}` : ''}**
• Grand total: **${fmtINR(total)}**  (${p}% of all spend)
• ${txnCount} transaction${txnCount > 1 ? 's' : ''}, avg ${fmtINR(avg)}${catBreakdownLines}${monthlyLines}
${top ? `• Largest: ${fmtINR(top.amount)} — ${(top.description || '').slice(0, 50)} (${top.date})` : ''}`,
    caption: `${displayKw}: ${fmtAmt(total)} (${p}%)`,
  }
}

function handleMerchants({ expenses }, rangeLabel) {
  const tops = topMerchants(expenses, 5)
  if (!tops.length) return errorMeme()
  const top1 = tops[0]
  return {
    template: pick(TEMPLATES.overspend),
    line1: `Top: ${top1.name.slice(0, 22)}`,
    line2: `${fmtAmt(top1.total)} · ${top1.count} txns`,
    text:
`**Top 5 places eating your money${rangeLabel ? ` (${rangeLabel})` : ''}:**
${tops.map((m, i) => `${i + 1}. **${m.name}** — ${fmtINR(m.total)}  (${m.count}x)`).join('\n')}`,
    caption: `Top spend: ${top1.name}`,
  }
}

function handleMode({ expenses }, rangeLabel) {
  const breakdown = paymentModeBreakdown(expenses)
  if (!breakdown.length) return errorMeme()
  const top = breakdown[0]
  return {
    template: pick(TEMPLATES.general),
    line1: `${top.pct}% spent via ${top.mode}`,
    line2: `Total ${fmtAmt(top.amount)}`,
    text:
`**How you paid${rangeLabel ? ` (${rangeLabel})` : ''}:**
${breakdown.map(b => `• ${b.mode}: ${fmtINR(b.amount)}  (${b.pct}%)`).join('\n')}`,
    caption: `${top.mode} dominates`,
  }
}

function handlePattern({ expenses }, rangeLabel) {
  if (!expenses.length) return errorMeme()
  const p = dayOfWeekPattern(expenses)
  const wkndPct = pct(p.weekend, p.weekend + p.weekday)
  const tmpl = wkndPct > 50 ? pick(TEMPLATES.overspend) : pick(TEMPLATES.win)
  return {
    template: tmpl,
    line1: `Weekend = ${wkndPct}% of spend`,
    line2: `Heaviest: ${p.heaviestDay} (${fmtAmt(p.heaviestAmount)})`,
    text:
`**When you spend${rangeLabel ? ` (${rangeLabel})` : ''}:**
• Weekend total: ${fmtINR(p.weekend)}  (${wkndPct}%)
• Weekday total: ${fmtINR(p.weekday)}  (${100 - wkndPct}%)
• Heaviest day: **${p.heaviestDay}** at ${fmtINR(p.heaviestAmount)}`,
    caption: `Weekend ${wkndPct}% of spend`,
  }
}

function handleCompare({ summary, prevSummary }) {
  const cur = summary?.total_expense ?? 0
  const prev = prevSummary?.total_expense ?? 0
  if (!prev) return handleOverview({ summary, prevSummary, expenses: [], months: [] })
  const delta = Math.round(((cur - prev) / prev) * 100)
  const upDown = delta >= 0 ? 'up' : 'down'
  const tmpl = delta > 10 ? pick(TEMPLATES.overspend) : delta < -10 ? pick(TEMPLATES.win) : pick(TEMPLATES.general)
  return {
    template: tmpl,
    line1: `Spending ${upDown} ${Math.abs(delta)}%`,
    line2: `${fmtAmt(cur)} vs ${fmtAmt(prev)}`,
    text:
`**This month vs last month:**
• Current: ${fmtINR(cur)}
• Previous: ${fmtINR(prev)}
• Change: **${signed(delta)}%** (${fmtINR(cur - prev)})`,
    caption: `${signed(delta)}% MoM`,
  }
}

function handleBiggest({ expenses }, rangeLabel) {
  const big = biggestSingleExpense(expenses)
  if (!big) return errorMeme()
  return {
    template: pick(TEMPLATES.overspend),
    line1: `Biggest hit: ${fmtAmt(big.amount)}`,
    line2: (big.description || '').slice(0, 40),
    text:
`**Biggest single expense${rangeLabel ? ` in ${rangeLabel}` : ' this month'}:**
• **${fmtINR(big.amount)}** on ${big.date}
• ${big.description || '(no description)'}
• Category: ${big.category || '—'}  ·  Mode: ${big.payment_mode || '—'}`,
    caption: `Biggest: ${fmtAmt(big.amount)}`,
  }
}

function handleCut({ summary, expenses }) {
  const breakdown = summary?.category_breakdown ?? []
  const top3 = breakdown.slice(0, 3)
  const totalTop3 = top3.reduce((s, c) => s + (c.total ?? 0), 0)
  const totalExp = summary?.total_expense ?? 1
  const couldSave = Math.round(totalTop3 * 0.2)
  const merchants = topMerchants(expenses, 3)
  return {
    template: pick(TEMPLATES.budget),
    line1: `Cut 20% on top 3 cats`,
    line2: `Save ${fmtAmt(couldSave)}/month`,
    text:
`**Where you can realistically cut:**
${top3.map(c => `• **${c.category}** — ${fmtINR(c.total)} (${pct(c.total, totalExp)}%)`).join('\n')}
${merchants.length ? `\n**Most frequent merchants:**\n${merchants.map(m => `• ${m.name} — ${m.count}x, ${fmtINR(m.total)}`).join('\n')}` : ''}

Trim 20% off the top three: you save **~${fmtINR(couldSave)}/month** (${fmtINR(couldSave * 12)}/yr).`,
    caption: `Save ~${fmtAmt(couldSave)}/mo`,
  }
}

function handleInvest({ summary, mf, stocks }) {
  const inc = summary?.total_income ?? 0
  const exp = summary?.total_expense ?? 0
  const surplus = Math.max(inc - exp, 0)
  const mfVal = (mf ?? []).reduce((s, h) => s + (h.current_value ?? 0), 0)
  const stVal = (stocks ?? []).reduce((s, h) => s + (h.current_value ?? 0), 0)
  const totalInv = mfVal + stVal
  const r = 0.12 / 12, n = 120
  const fv = surplus * ((Math.pow(1 + r, n) - 1) / r) * (1 + r)
  return {
    template: pick(TEMPLATES.invest),
    line1: `${fmtAmt(surplus)} investable`,
    line2: `${fmtAmt(fv)} in 10y @12%`,
    text:
`**Investing snapshot:**
• Monthly surplus: ${fmtINR(surplus)}
• Current portfolio: ${fmtINR(totalInv)} (MF ${fmtINR(mfVal)} · Stocks ${fmtINR(stVal)})

If you SIP **${fmtINR(surplus)}/month** at 12% p.a., you'd have **${fmtINR(fv)}** in 10 years.`,
    caption: `Investable: ${fmtAmt(surplus)}`,
  }
}

function handleBudget({ budgets }) {
  if (!budgets?.length) {
    return {
      template: pick(TEMPLATES.general),
      line1: 'No budgets set',
      line2: 'Set one in Settings',
      text: 'You have no budgets configured yet. Head to Settings → Monthly Budgets to set category limits.',
      caption: 'No budgets',
    }
  }
  const over = budgets.filter(b => b.pct > 100)
  const close = budgets.filter(b => b.pct >= 80 && b.pct <= 100)
  const tmpl = over.length ? pick(TEMPLATES.overspend) : pick(TEMPLATES.win)
  return {
    template: tmpl,
    line1: over.length ? `${over.length} over budget` : 'All budgets safe',
    line2: over.length ? over[0].category + ' at ' + over[0].pct + '%' : 'Keep it up',
    text:
`**Budget status:**
${budgets.map(b => `• ${b.category}: ${fmtINR(b.spent ?? 0)} / ${fmtINR(b.monthly_limit ?? b.limit ?? 0)} — **${b.pct}%**`).join('\n')}
${over.length ? `\n${over.length} categor${over.length > 1 ? 'ies' : 'y'} **over budget**.` : '\nAll within budget — solid.'}
${close.length ? `\n${close.length} approaching the cap (80–100%).` : ''}`,
    caption: over.length ? `${over.length} over budget` : 'All on track',
  }
}

function handleRecurring({ expenses }) {
  const map = {}
  for (const r of expenses) {
    const k = (r.description || '').toLowerCase().slice(0, 28)
    map[k] ??= { name: r.description, total: 0, count: 0 }
    map[k].total += r.amount
    map[k].count += 1
  }
  const repeats = Object.values(map).filter(m => m.count >= 2).sort((a, b) => b.total - a.total).slice(0, 6)
  if (!repeats.length) {
    return {
      template: pick(TEMPLATES.general),
      line1: 'No repeats found',
      line2: 'Each spend looks one-off',
      text: 'No repeated transactions in this period — every purchase looks one-off.',
      caption: 'No repeats',
    }
  }
  return {
    template: pick(TEMPLATES.general),
    line1: `${repeats.length} repeat patterns`,
    line2: `Top: ${(repeats[0].name || '').slice(0, 28)}`,
    text:
`**Repeated transactions:**
${repeats.map(m => `• ${m.name} — ${m.count}x · ${fmtINR(m.total)}`).join('\n')}`,
    caption: `${repeats.length} repeating items`,
  }
}

// ─── LLM roast augmentation ──────────────────────────────────────────────────
async function tryLLMRoast(intent, fact) {
  try {
    // No race-timeout here — the chat call already established that the LLM is
    // up. Let it think for the few seconds it needs to produce a real joke.
    const r = await post('/ai/roast', { intent, fact })
    if (r?.line1 && !looksLikeDataDump(r.line1) && !looksLikeDataDump(r.line2)) {
      return { line1: r.line1, line2: r.line2 || '' }
    }
  } catch { /* fall through to curated fallback */ }
  return null
}

// Last line of defence: reject any LLM caption that's actually a data dump.
function looksLikeDataDump(s) {
  if (!s) return false
  const low = String(s).toLowerCase()
  if (/[₹]|rs\.?\s|rupees/.test(low)) return true
  if (/\d[\d,]*\s*(l|lakh|k|cr|crore)\b/i.test(low)) return true
  if (/%/.test(low)) return true
  if (/\btxns?\b|\bdata not available\b|\bcategory\b/i.test(low)) return true
  return false
}

// Pick meme template bucket based on intent + sentiment of LLM answer
function pickBucket(intent, llmAnswer) {
  const lower = (llmAnswer || '').toLowerCase()
  if (/\b(over|exceed|too much|highest|biggest|splurge|spending a lot)\b/.test(lower)) return 'overspend'
  if (/\b(saved|saving|under|low spend|well done|impressive|on track|healthy)\b/.test(lower)) return 'win'
  switch (intent) {
    case 'invest':    return 'invest'
    case 'cut':       return 'budget'
    case 'budget':    return 'budget'
    case 'compare':   return 'overspend'
    case 'biggest':   return 'overspend'
    case 'merchants': return 'overspend'
    case 'category':  return 'overspend'
    default:          return 'general'
  }
}

// ─── Curated Hinglish fallback bank (hand-written, savage) ──────────────────
// Used when the LLM is unreachable / slow / returns junk. Each bucket has
// multiple options; we pick randomly so it doesn't feel canned.
const FALLBACK_LINES = {
  overspend: [
    { l1: 'Bhai itna kharcha?',                   l2: 'Bank manager bhi tension mein hai' },
    { l1: 'Yeh haath mujhe de Thakur',            l2: 'Wallet bhi sirf yaadein bachi hain' },
    { l1: 'Salary aayi, gayi, mausi ban gayi',    l2: 'Mahine ka end pehle aata hai' },
    { l1: 'Kharcha dekh ke maa rone wali hai',    l2: 'Aur tu bol raha hai "thoda hi to hai"' },
    { l1: 'Itne pe toh Anna hazare bhi protest karein', l2: 'Tu calmly UPI scan karta ja raha hai' },
    { l1: 'Babu bhaiya, ye galat baat hai',       l2: 'Phir wahi galti phir wahi tu' },
  ],
  win: [
    { l1: 'Aaj toh raja banoge bhai',             l2: 'SIP ko bhi shaadi pe bula lo' },
    { l1: 'Bachat dekh ke baniya bhi impressed',  l2: 'Yeh chai-sutta cycle finally break ho gaya' },
    { l1: 'Mogambo khush hua',                    l2: 'Plan finally kaam kar gaya bhai' },
    { l1: 'Tu desh ka future hai',                l2: 'PM ko bata, FM ko bata' },
    { l1: 'Bahubali ki entry ho gayi',            l2: 'Ab Maheshmati tu hi sambhalega' },
  ],
  invest: [
    { l1: '25 din me paisa double',               l2: 'Bhai SIP wala plan zyada safe hai' },
    { l1: 'Compounding ka jaadu chal raha',       l2: 'Bas Zerodha pe daily mat dekha kar' },
    { l1: 'Buffett bhi proud ho jaye',            l2: 'Lekin chai pe discuss karna pehle' },
  ],
  budget: [
    { l1: 'Budget banaya tha, kahan gaya?',       l2: 'Excel sheet rote-rote so gayi hai' },
    { l1: 'Limit cross ho gayi, baniya bhi haar gaya', l2: 'Ab toh fasting mode on karna padega' },
    { l1: 'EMI calculator bhi tujhse darta hai',  l2: 'Phone usko block karne wala hai' },
  ],
  general: [
    { l1: 'Suno ek baat batao sahi sahi',         l2: 'Yeh paisa jaata kahan hai bhai' },
    { l1: 'Rancho hote toh keh deta',             l2: 'Aal izz NOT well, dost' },
    { l1: 'Such kharcha, very paisa',             l2: 'Wow much regret' },
  ],
}

function pickFallbackLines(bucket) {
  const pool = FALLBACK_LINES[bucket] || FALLBACK_LINES.general
  return pool[Math.floor(Math.random() * pool.length)]
}

/**
 * Build a meme using the ACTUAL LLM answer as the roast fact.
 *
 * Uses memegen.link's built-in template library — these URLs are stable and
 * always render. The Indian flavour comes from the Hinglish CAPTION, not the
 * image. Templates are mapped to sentiment buckets so the picture matches the
 * tone (Drake for "this not that", Spongebob mocking for over-spend, etc.).
 */
const INTRO_RE = /^(to (calculate|find|determine|get)|here (is|are)|based on|let me|i (will|can|have)|your (data|expenses|spending|transactions)|from (aug|jan|feb|mar|apr|may|jun|jul|sep|oct|nov|dec))/i

export async function buildMemeFromRoast(userMessage, llmAnswer) {
  const intent = classifyIntent(userMessage)

  // Distil the LLM answer into a compact "fact" string for the roast prompt.
  const fact = (llmAnswer || '')
    .split('\n')
    .map(l => l.trim())
    .filter(l => l && !l.startsWith('#') && !INTRO_RE.test(l))
    .sort((a, b) => (b.includes('₹') ? 1 : 0) - (a.includes('₹') ? 1 : 0))
    .slice(0, 4)
    .join(' ')
    .replace(/\*\*/g, '')
    .replace(/^[•\-]\s*/, '')
    .slice(0, 350) || userMessage.slice(0, 200)

  const bucket = pickBucket(intent, llmAnswer)

  // Ask the LLM for a Hinglish roast — no race timeout.
  const llm = await tryLLMRoast(intent, fact)

  let line1, line2
  if (llm) {
    line1 = llm.line1
    line2 = llm.line2 || pickFallbackLines(bucket).l2
  } else {
    const fb = pickFallbackLines(bucket)
    line1 = fb.l1
    line2 = fb.l2
  }

  const template = pickMemegenTemplate(bucket)
  const url = buildMemeUrl(template, line1, line2)

  return {
    url,
    fallback_url: fallbackImage(`${line1} | ${line2}`),
    caption: fact.slice(0, 60),
    intent,
    bucket,
    template,
    line1,
    line2,
    llm: !!llm,
  }
}

// memegen.link built-in templates — these URLs render reliably.
// Picked by sentiment so the visual matches the tone.
const MEMEGEN_BUCKETS = {
  overspend: ['drake', 'spongebob', 'fine', 'fry', 'disastergirl', 'sad-biden'],
  win:       ['success', 'oprah', 'stonks', 'rollsafe', 'leo'],
  invest:    ['stonks', 'oprah', 'buzz', 'success'],
  budget:    ['fry', 'fine', 'spongebob', 'rollsafe'],
  general:   ['drake', 'doge', 'fry', 'rollsafe'],
}
function pickMemegenTemplate(bucket) {
  const pool = MEMEGEN_BUCKETS[bucket] || MEMEGEN_BUCKETS.general
  return pool[Math.floor(Math.random() * pool.length)]
}

// ─── Public entrypoint ──────────────────────────────────────────────────────
export async function generateContextualMeme(userMessage /*, monthKeyArg */) {
  const range = parseDateRange(userMessage)
  const intent = classifyIntent(userMessage)
  const kw = extractKeyword(userMessage)

  let ctx
  try { ctx = await fetchRangeContext(range.months) }
  catch { return errorMeme() }

  let result
  switch (intent) {
    case 'merchants':  result = handleMerchants(ctx, range.label); break
    case 'mode':       result = handleMode(ctx, range.label); break
    case 'pattern':    result = handlePattern(ctx, range.label); break
    case 'compare':    result = handleCompare(ctx); break
    case 'cut':        result = handleCut(ctx); break
    case 'invest':     result = handleInvest(ctx); break
    case 'budget':     result = handleBudget(ctx); break
    case 'biggest':    result = handleBiggest(ctx, range.label); break
    case 'recurring':  result = handleRecurring(ctx); break
    case 'category':   result = handleCategory(ctx, kw, range.label); break
    default:
      // If the user dropped a keyword without saying "spend on", route to category
      if (kw) result = handleCategory(ctx, kw, range.label)
      else    result = handleOverview(ctx)
  }

  // Upgrade lines with an LLM Hinglish roast (best-effort, 3s budget)
  const factForLLM = `${result.line1}. ${result.line2}. ${result.caption || ''}`.slice(0, 400)
  const llm = await Promise.race([
    tryLLMRoast(intent, factForLLM),
    new Promise(r => setTimeout(() => r(null), 3500)),
  ])
  const line1 = llm?.line1 || result.line1
  const line2 = llm?.line2 || result.line2

  const url = buildMemeUrl(result.template, line1, line2)
  return {
    url,
    fallback_url: fallbackImage(`${line1} | ${line2}`),
    caption: result.caption,
    text: result.text,
    intent,
    range_label: range.label,
    months_covered: range.months,
    llm: !!llm,
  }
}

function errorMeme() {
  return {
    url: buildMemeUrl('fry', 'Could not fetch your data', 'Try again in a moment'),
    fallback_url: fallbackImage('Could not fetch your data | Try again in a moment'),
    caption: 'Data unavailable',
    text: 'Could not fetch your expense data right now. Try again in a moment.',
    intent: 'error',
  }
}
