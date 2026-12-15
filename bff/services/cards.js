/**
 * Credit cards with their own billing cycles.
 *
 * Cards live in user_settings.credit_groups:
 *   [{ key, label, modes: ['Scapia Rupay', ...], statement_day: 1-31, due_day: 1-31 }]
 * A spend belongs to a card when its payment_mode is one of the card's modes. A bill payment is an expense
 * in the "Credit Card Bill" category; its card is expenses.card_key, or for older rows a guess from the
 * description (card name or mode mentioned), or the only card if there is just one.
 *
 * Per card, statement by statement (older history is ignored: combined "Credit Card Bills" payments and gaps in
 * logging made an all-time running balance unreliable):
 *   statement  = net spend in the last statement period [previous statement date, last statement date): a spend
 *                dated on the statement day itself posts after the cut and lands on the next statement
 *   billed due = statement - payments since the last statement date
 *   unbilled   = net spend since the last statement date (payments never reduce it)
 */

export const BILL_CATEGORY = 'Credit Card Bill'

const pad = n => String(n).padStart(2, '0')
const daysIn = (y, m) => new Date(y, m, 0).getDate()               // m is 1-12
const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(Math.min(d, daysIn(y, m)))}`
const shift = (y, m, by) => { const t = y * 12 + (m - 1) + by; return [Math.floor(t / 12), (t % 12) + 1] }
const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100
const addDays = (d, n) => new Date(Date.parse(d) + n * 86_400_000).toISOString().slice(0, 10)
const POSTING_LAG_DAYS = 3

/** Cards from settings, cleaned. Entries without modes are ignored (legacy regex-only groups). */
export function getCards(db) {
  let raw = []
  try { raw = JSON.parse(db.prepare(`SELECT value FROM user_settings WHERE key = 'credit_groups'`).get()?.value || '[]') } catch {}
  return (Array.isArray(raw) ? raw : [])
    .filter(c => c && c.key && Array.isArray(c.modes) && c.modes.length)
    .map(c => ({
      key: String(c.key), label: String(c.label || c.key),
      modes: c.modes.map(String),
      statement_day: clampDay(c.statement_day), due_day: clampDay(c.due_day),
    }))
}
const clampDay = d => Math.min(31, Math.max(1, parseInt(d) || 1))

/** Validates a credit_groups payload from the settings form; throws on bad input. */
export function sanitizeCards(list) {
  if (!Array.isArray(list) || list.length > 20) throw new Error('credit_groups must be a list of up to 20 cards')
  return list.map(c => {
    const key = String(c?.key ?? '').slice(0, 40)
    const label = String(c?.label ?? '').trim().slice(0, 40)
    if (!/^[\w-]{1,40}$/.test(key) || !label) throw new Error('each card needs a key and a name')
    const modes = (Array.isArray(c.modes) ? c.modes : []).map(m => String(m).trim().slice(0, 32)).filter(Boolean).slice(0, 10)
    return { key, label, modes, statement_day: clampDay(c.statement_day), due_day: clampDay(c.due_day) }
  })
}

/** Payment modes that belong to any card: these never touch the bank balance. */
export function cardModeSet(db) {
  return new Set(getCards(db).flatMap(c => c.modes.map(m => m.toLowerCase())))
}

export const cardOfMode = (cards, mode) => {
  const m = String(mode ?? '').toLowerCase()
  return cards.find(c => c.modes.some(x => x.toLowerCase() === m))?.key ?? null
}

/** Which card a bill payment paid: explicit card_key, else a guess from the description, else the only card. */
export function billCard(cards, row, description) {
  if (row.card_key && cards.some(c => c.key === row.card_key)) return row.card_key
  const d = String(description ?? '').toLowerCase()
  if (d) {
    // Card name first, then a mode name. Generic mode names ("Credit Card", "CC") appear in every bill's
    // description, so they never decide the card.
    const generic = (w) => 'credit card bills'.includes(w) || w.length < 3
    const hit = cards.find(c => c.label && d.includes(c.label.toLowerCase()))
      ?? cards.find(c => c.modes.some(m => { const w = m.toLowerCase(); return !generic(w) && d.includes(w) }))
    if (hit) return hit.key
  }
  return cards.length === 1 ? cards[0].key : null
}

/** Last statement date on or before today, the one before it, and the due date for the last statement. */
export function cycleDates(today, statementDay, dueDay) {
  const [y, m] = [+today.slice(0, 4), +today.slice(5, 7)]
  let [sy, sm] = [y, m]
  if (ymd(y, m, statementDay) > today) [sy, sm] = shift(y, m, -1)
  const last = ymd(sy, sm, statementDay)
  const [py, pm] = shift(sy, sm, -1)
  const prev = ymd(py, pm, statementDay)
  let due = ymd(sy, sm, dueDay)
  if (due <= last) { const [dy, dm] = shift(sy, sm, 1); due = ymd(dy, dm, dueDay) }
  const [ny, nm] = shift(sy, sm, 1)
  return { last, prev, due, next: ymd(ny, nm, statementDay) }
}

/**
 * Status of every card. `rows` lets callers pass decrypted data; otherwise it is read from db.
 * Returns { cards: [...], unassigned: { count, total } } (bill payments no card could be matched to).
 */
export function cardStatus(db, crypto, today = new Date().toISOString().slice(0, 10)) {
  const cards = getCards(db)
  if (!cards.length) return { cards: [], unassigned: { count: 0, total: 0 } }

  const exp = db.prepare(`SELECT id, date, amount, payment_mode, category, description, card_key FROM expenses ORDER BY date, id`).all()
  if (crypto) crypto.decryptRows(exp, ['description'])
  const inc = db.prepare(`SELECT date, amount, account, description FROM income ORDER BY date, id`).all()
  if (crypto) crypto.decryptRows(inc, ['description'])

  const events = Object.fromEntries(cards.map(c => [c.key, []]))
  const unassigned = { count: 0, total: 0 }
  // Only payments made after some card's latest statement change a due amount, so only those get flagged.
  const since = cards.map(c => cycleDates(today, c.statement_day, c.due_day).last).sort()[0]
  for (const e of exp) {
    if (e.category === BILL_CATEGORY) {
      const k = billCard(cards, e, e.description)
      if (k) events[k].push({ date: e.date, amt: -e.amount, kind: 'payment', desc: e.description, mode: e.payment_mode })
      else if (e.date >= since) { unassigned.count++; unassigned.total = r2(unassigned.total + e.amount) }
    } else {
      const k = cardOfMode(cards, e.payment_mode)
      if (k) events[k].push({ date: e.date, amt: e.amount, kind: 'charge', desc: e.description, mode: e.payment_mode, category: e.category })
    }
  }
  for (const i of inc) {
    const k = cardOfMode(cards, i.account)                      // refund credited to the card
    if (!k) continue
    // A bill payment is often logged twice: the bank-side expense and an "income" into the card. The second
    // copy is the same money, not a refund; counting it wiped the next statement.
    const dupOfPayment = events[k].some(e => e.kind === 'payment' && Math.abs(-e.amt - i.amount) < 1
      && Math.abs(Date.parse(e.date) - Date.parse(i.date)) <= 2 * 86_400_000)
    if (dupOfPayment) continue
    // Logged only on the card side ("Billpayment Payment", "Credit Card Bill"): a payment, not a refund.
    const kind = /bill|payment/i.test(i.description ?? '') ? 'payment' : 'refund'
    events[k].push({ date: i.date, amt: -i.amount, kind, desc: i.description, mode: i.account })
  }

  const out = cards.map(c => {
    const { last, prev, due, next } = cycleDates(today, c.statement_day, c.due_day)
    const ev = events[c.key].sort((a, b) => a.date.localeCompare(b.date))
    let unbilled = 0, statement = 0, paidSince = 0, lateSpend = 0
    const lagFrom = addDays(last, -POSTING_LAG_DAYS)
    for (const e of ev) {
      if (e.kind === 'payment') { if (e.date >= last) paidSince -= e.amt; continue }
      if (e.date >= last) unbilled += e.amt
      else if (e.date >= prev) { statement += e.amt; if (e.date >= lagFrom && e.kind === 'charge') lateSpend += e.amt }
    }
    statement = Math.max(0, statement)
    let billedDue = Math.max(0, statement - paidSince)
    // Spends from the last few days before the statement date often post after it and land on the next
    // statement. When the bill was paid and what's left is no more than those spends, they moved: show them as
    // unbilled instead of an overdue balance.
    // ponytail: fixed 3-day lag guess; a per-card "statement amount" field would make this exact.
    if (paidSince > 0 && billedDue > 0 && billedDue <= lateSpend) { unbilled += billedDue; billedDue = 0 }
    // Unbilled is exactly the card's spend since the statement. Payments only settle the billed amount: a payment
    // bigger than the logged statement usually means spends missing from the log, not money paid ahead.
    unbilled = Math.max(0, unbilled)
    const outstanding = billedDue + unbilled
    const daysToDue = Math.round((Date.parse(due) - Date.parse(today)) / 86_400_000)
    const status = billedDue <= 0 ? 'paid' : daysToDue < 0 ? 'overdue' : daysToDue <= 5 ? 'due_soon' : 'due'
    return {
      key: c.key, label: c.label, modes: c.modes, statement_day: c.statement_day, due_day: c.due_day,
      last_statement_date: last, next_statement_date: next, due_date: due, days_to_due: daysToDue,
      statement_amount: r2(statement), paid_since_statement: r2(paidSince),
      billed_due: r2(billedDue), unbilled: r2(unbilled), outstanding: r2(outstanding), status,
      // Everything since the last statement period began, newest first: the statement's spends and this cycle's.
      transactions: ev.filter(e => e.date >= prev).reverse().slice(0, 100).map(e => ({
        date: e.date, amount: r2(Math.abs(e.amt)), kind: e.kind, description: e.desc ?? '', mode: e.mode ?? null,
        category: e.category ?? null, period: e.kind === 'payment' ? 'payment' : e.date >= last ? 'unbilled' : 'statement',
      })),
    }
  })
  return { cards: out, unassigned }
}

/**
 * Recurring bills with a due day: this month's due date and whether it's been marked paid this month.
 * A bill paid this month shows next month's date, so the list always looks ahead.
 */
// Same as normalize() in the web's RecurringAutoDetect.jsx and the app's normalizeDesc.
const normalizeName = (d) => String(d ?? '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ')
  .replace(/\b(india|pvt|ltd|pvt ltd|limited|llc|corp|inc|services|technologies)\b/g, '')
  .replace(/\s+/g, ' ').trim().split(' ').slice(0, 3).join(' ').slice(0, 36)

export function billDues(db, crypto, today = new Date().toISOString().slice(0, 10)) {
  const rows = db.prepare(`SELECT id, name, amount, category, payment_mode, day_of_month, last_paid_month
    FROM recurring_templates WHERE active = 1 AND day_of_month IS NOT NULL`).all()
  if (crypto) crypto.decryptRows(rows, ['name'])
  const [y, m] = [+today.slice(0, 4), +today.slice(5, 7)]
  const month = today.slice(0, 7)
  // A bill entered by hand this month (not posted from the template) counts as paid too, same match as the clients.
  const spent = db.prepare(`SELECT description FROM expenses WHERE month_key = ?`).all(month)
  if (crypto) crypto.decryptRows(spent, ['description'])
  const loggedNames = new Set(spent.map(e => normalizeName(e.description)))
  return rows.map(r => {
    const paid = r.last_paid_month === month || loggedNames.has(normalizeName(r.name))
    const [dy, dm] = paid ? shift(y, m, 1) : [y, m]
    const due = ymd(dy, dm, r.day_of_month)
    const days = Math.round((Date.parse(due) - Date.parse(today)) / 86_400_000)
    const status = paid ? 'paid' : days < 0 ? 'overdue' : days <= 5 ? 'due_soon' : 'due'
    return { id: r.id, name: r.name, amount: r.amount, category: r.category, payment_mode: r.payment_mode,
      day_of_month: r.day_of_month, due_date: due, days_to_due: days, paid_this_month: paid, status }
  }).sort((a, b) => a.due_date.localeCompare(b.due_date))
}
