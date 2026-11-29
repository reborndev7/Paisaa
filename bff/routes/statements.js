import { Router } from 'express'
import multer from 'multer'
import * as XLSX from 'xlsx'
import { z } from 'zod'
import { userUploadLimiter, aiDailyQuota, maxUploadBytes, storageGuard } from '../middleware/quotas.js'
import { sanitizeBody } from '../middleware/security.js'
import { getCards, billCard, BILL_CATEGORY } from '../services/cards.js'

/**
 * Import transactions from a bank or credit-card statement.
 *   POST /statements/parse   multipart { file, password?, kind: bank|card } -> rows to review (nothing saved)
 *   POST /statements/commit  { spend_mode, income_account, rows } -> saves the rows the user kept
 * PDFs are read by the Python service (it handles passwords); spreadsheets here. The text is masked and turned into
 * rows by the LLM over there. Every row is reviewed before it is written.
 */

const PY = () => process.env.PYTHON_BACKEND_URL ?? 'http://localhost:8000'
const internal = () => (process.env.INTERNAL_API_TOKEN ? { 'X-Internal-Token': process.env.INTERNAL_API_TOKEN } : {})

const PDF_MAGIC = Buffer.from('%PDF')
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04])          // .xlsx
const OLE_MAGIC = Buffer.from([0xd0, 0xcf, 0x11, 0xe0])          // old .xls

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxUploadBytes() },
  fileFilter: (_req, file, cb) => (/\.(pdf|xlsx|xls|csv)$/i.test(file.originalname)
    ? cb(null, true) : cb(new Error('Upload a PDF, Excel (.xlsx/.xls) or CSV statement'), false)),
})

async function py(path, body) {
  const r = await fetch(`${PY()}${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...internal() },
    body: JSON.stringify(body), signal: AbortSignal.timeout(300_000),
  })
  const data = await r.json().catch(() => ({}))
  return { status: r.status, data }
}

/** Statement file -> plain text. Throws { status, message } for the client. */
async function statementText(file, password) {
  const head = file.buffer.subarray(0, 4)
  if (/\.pdf$/i.test(file.originalname)) {
    if (!head.equals(PDF_MAGIC)) throw { status: 400, message: "That file isn't a real PDF" }
    const { status, data } = await py('/ai/pdf-text', { file_b64: file.buffer.toString('base64'), password })
    if (status === 423) throw { status: 423, message: data.detail === 'wrong password' ? 'Wrong password for that PDF' : 'This PDF is password protected' }
    if (status !== 200) throw { status: 400, message: data.detail || "Couldn't read that PDF" }
    return data.text || ''
  }
  if (/\.(xlsx|xls)$/i.test(file.originalname) && !head.equals(ZIP_MAGIC) && !head.equals(OLE_MAGIC)) {
    throw { status: 400, message: "That file isn't a real Excel file" }
  }
  const wb = XLSX.read(file.buffer, { type: 'buffer', cellDates: false, sheetRows: 5000 })
  return wb.SheetNames.map(n => XLSX.utils.sheet_to_csv(wb.Sheets[n], { blankrows: false })).join('\n')
}

/**
 * Rows that probably exist already: same direction, amount within ₹1, date within 2 days, AND the existing entry used
 * the same payment mode / account as this import or shares a merchant word. Amount alone matched every ₹20 shop.
 */
function markDuplicates(db, crypto, rows, { spendMode, incomeAccount } = {}) {
  const near = {
    debit: db.prepare(`SELECT description, payment_mode AS via FROM expenses WHERE ABS(amount - ?) < 1 AND date BETWEEN date(?, '-2 day') AND date(?, '+2 day')`),
    credit: db.prepare(`SELECT description, account AS via FROM income WHERE ABS(amount - ?) < 1 AND date BETWEEN date(?, '-2 day') AND date(?, '+2 day')`),
  }
  const skip = cardWords(db)
  // Card bills paid separately on one day but logged as one combined "Credit Card Bills" entry: the day's sum matches.
  const bills = db.prepare(`SELECT 1 FROM expenses WHERE category = ? AND ABS(amount - ?) < 1 AND date BETWEEN date(?, '-2 day') AND date(?, '+2 day') LIMIT 1`)
  const daySum = {}
  for (const r of rows) if (r.card_payment && r.direction === 'debit') daySum[r.date] = (daySum[r.date] ?? 0) + r.amount
  const combinedDup = new Set(Object.entries(daySum).filter(([d, sum]) => bills.get(BILL_CATEGORY, sum, d, d)).map(([d]) => d))
  return rows.map(r => {
    if (r.card_payment && r.direction === 'debit' && combinedDup.has(r.date)) return { ...r, duplicate: true }
    const cands = near[r.direction].all(r.amount, r.date, r.date)
    if (crypto) crypto.decryptRows(cands, ['description'])
    const mine = new Set(words(r.description, skip))
    const via = r.direction === 'debit' ? (r.payment_mode || spendMode) : incomeAccount
    const duplicate = cands.some(c => (via && c.via === via) || words(c.description, skip).some(w => mine.has(w)))
    return { ...r, duplicate }
  })
}

// Words that say nothing about the merchant: cities, company suffixes, payment noise.
const NOISE = new Set(['gurgaon', 'gurugram', 'bangalore', 'bengaluru', 'mumbai', 'delhi', 'noida', 'kolkata', 'chennai', 'hyderabad', 'pune',
  'cooch', 'behar', 'coochbehar', 'food', 'foods', 'plaza', 'mart', 'mega', 'cafe', 'shop', 'shope', 'credit', 'debit', 'transfer',
  'private', 'limited', 'pvt', 'ltd', 'india', 'payments', 'payment', 'designs', 'retail', 'store', 'stores', 'enterprises', 'services',
  'refund', 'upi', 'card', 'bill', 'online', 'from', 'with', 'the'])
const words = (s, extra) => (String(s ?? '').toLowerCase().match(/[a-z]{4,}/g) ?? []).filter(w => !NOISE.has(w) && !extra?.has(w))
// Card names and modes ("scapia", "rupay", "jupiter"...) appear in bill payments, so they must not decide a category.
const cardWords = (db) => new Set(getCards(db).flatMap(c => [c.label, ...c.modes]).flatMap(x => String(x).toLowerCase().match(/[a-z]{4,}/g) ?? []))

/** Category from the user's own past entries: the category most often used with a shared merchant word. */
function categorizeFromHistory(db, crypto, rows) {
  const skip = cardWords(db)
  const past = [
    ...db.prepare(`SELECT description, category, 'debit' AS dir FROM expenses ORDER BY date DESC LIMIT 3000`).all(),
    ...db.prepare(`SELECT description, category, 'credit' AS dir FROM income ORDER BY date DESC LIMIT 1000`).all(),
  ]
  if (crypto) crypto.decryptRows(past, ['description'])
  const index = { debit: new Map(), credit: new Map() }       // word -> { category: count }
  for (const p of past) {
    if (p.category === BILL_CATEGORY) continue                  // only real bill payments get that, below
    for (const w of new Set(words(p.description, skip))) {
      const m = index[p.dir].get(w) ?? {}
      m[p.category] = (m[p.category] ?? 0) + 1
      index[p.dir].set(w, m)
    }
  }
  return rows.map(r => {
    if (r.category) return r
    if (r.card_payment && r.direction === 'debit') return { ...r, category: BILL_CATEGORY }
    const score = {}
    for (const w of words(r.description, skip)) for (const [c, n] of Object.entries(index[r.direction].get(w) ?? {})) score[c] = (score[c] ?? 0) + n
    const best = Object.entries(score).sort((a, b) => b[1] - a[1])[0]
    return best ? { ...r, category: best[0] } : r
  })
}

const commitSchema = z.object({
  spend_mode: z.string().min(1).max(32),
  income_account: z.string().min(1).max(32),
  rows: z.array(z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    description: z.string().min(1).max(200).trim(),
    amount: z.number().positive().max(10_000_000),
    direction: z.enum(['debit', 'credit']),
    category: z.string().min(1).max(50).trim(),
    payment_mode: z.string().min(1).max(32).nullable().optional(),   // per-row card (e.g. Scapia Visa vs RuPay)
  })).min(1).max(1000),
})

export function statementsRouter() {
  const r = Router()

  r.post('/parse', userUploadLimiter, aiDailyQuota, upload.single('file'), async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Choose a statement file first' })
    try {
      const text = await statementText(req.file, req.body.password || undefined)
      if (text.replace(/\s/g, '').length < 40) {
        return res.status(400).json({ error: "Couldn't find any text in that file. Scanned (image) PDFs aren't supported yet." })
      }
      const cats = req.db.prepare(`SELECT label FROM custom_categories WHERE type = 'expense' ORDER BY sort_order`).all().map(x => x.label)
      const inc = req.db.prepare(`SELECT label FROM custom_categories WHERE type = 'income' ORDER BY sort_order`).all().map(x => x.label)
      const kind = req.body.kind === 'card' ? 'credit card' : 'bank account'
      const { status, data } = await py('/ai/parse-statement', { text, kind, categories: cats, income_categories: inc })
      if (status !== 200) return res.status(502).json({ error: data.detail || 'The AI could not read this statement. Try again in a minute.' })
      const known = new Set([...cats, ...inc])
      // A statement covering two cards (Scapia Visa + RuPay) says which per row; map that to the user's own mode names.
      const modes = req.db.prepare(`SELECT label FROM custom_payment_modes ORDER BY sort_order`).all().map(x => x.label)
      const spend = String(req.body.spend_mode ?? '')
      const modeFor = (hint) => {
        if (!hint) return null
        const fits = modes.filter(m => m.toLowerCase().includes(hint))
        const shared = new Set(spend.toLowerCase().match(/[a-z]{3,}/g) ?? [])
        return fits.find(m => (m.toLowerCase().match(/[a-z]{3,}/g) ?? []).some(w => w !== hint && shared.has(w))) ?? fits[0] ?? null
      }
      let rows = data.rows.map(x => ({ ...x, category: known.has(x.category) ? x.category : null,
        payment_mode: x.direction === 'debit' ? (modeFor(x.card_hint) ?? null) : null }))
      rows = categorizeFromHistory(req.db, req.crypto, rows)
      // A spend with a matching "Fuel Surcharge-<same merchant>" line is a fuel station.
      const fuelCat = cats.find(c => /petrol|fuel/i.test(c))
      if (fuelCat) {
        const fuelAt = new Set(rows.filter(r => /^fuel ?surcharge-/i.test(r.description)).map(r => r.description.replace(/^fuel ?surcharge-/i, '').toLowerCase()))
        rows = rows.map(r => (r.direction === 'debit' && fuelAt.has(r.description.toLowerCase()) ? { ...r, category: fuelCat } : r))
        rows = rows.map(r => (/^fuel ?surcharge-/i.test(r.description) && !r.category ? { ...r, category: fuelCat } : r))
      }
      const missing = rows.map((r, i) => ({ id: i, direction: r.direction, description: r.description })).filter((_, i) => !rows[i].category)
      if (missing.length) {
        const { status: cs, data: map } = await py('/ai/categorize', { rows: missing, categories: cats, income_categories: inc })
        if (cs === 200) rows = rows.map((r, i) => (r.category || !known.has(map[i]) ? r : { ...r, category: map[i] }))
      }
      rows = markDuplicates(req.db, req.crypto, rows, { spendMode: req.body.spend_mode, incomeAccount: req.body.income_account })
        .sort((a, b) => a.date.localeCompare(b.date))
      res.json({ rows, format: data.format ?? 'AI', failed_chunks: data.failed_chunks ?? 0 })
    } catch (e) {
      if (e?.status) return res.status(e.status).json({ error: e.message })
      console.error('[statements] parse:', e.message)
      res.status(500).json({ error: "Couldn't read that statement" })
    }
  })

  r.post('/commit', storageGuard, sanitizeBody, (req, res) => {
    const parsed = commitSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: 'Some rows are missing a date, amount or category' })
    const { spend_mode, income_account, rows } = parsed.data
    const addExp = req.db.prepare(`INSERT INTO expenses (date, amount, description, category, payment_mode, is_credit, month_key, source, card_key)
      VALUES (?, ?, ?, ?, ?, 0, ?, 'import', ?)`)
    const cards = getCards(req.db)
    const addInc = req.db.prepare(`INSERT INTO income (date, amount, description, category, month_key, source, account)
      VALUES (?, ?, ?, ?, ?, 'import', ?)`)
    const tx = req.db.transaction(() => {
      for (const x of rows) {
        const desc = req.crypto.encrypt(x.description)
        // A card bill paid from the bank gets linked to its card when the description names one.
        const card = x.category === BILL_CATEGORY ? billCard(cards, {}, x.description) : null
        if (x.direction === 'debit') addExp.run(x.date, x.amount, desc, x.category, x.payment_mode || spend_mode, x.date.slice(0, 7), card)
        else addInc.run(x.date, x.amount, desc, x.category, x.date.slice(0, 7), income_account)
      }
    })
    tx()
    res.status(201).json({ added: rows.length })
  })

  return r
}
