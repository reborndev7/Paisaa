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

/** Rows that probably exist already: same direction, amount within ₹1, date within 2 days. */
function markDuplicates(db, rows) {
  const near = (table) => db.prepare(`SELECT 1 FROM ${table} WHERE ABS(amount - ?) < 1 AND date BETWEEN date(?, '-2 day') AND date(?, '+2 day') LIMIT 1`)
  const exp = near('expenses'), inc = near('income')
  return rows.map(r => ({ ...r, duplicate: !!(r.direction === 'debit' ? exp : inc).get(r.amount, r.date, r.date) }))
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
      const rows = markDuplicates(req.db, data.rows.map(x => ({ ...x, category: known.has(x.category) ? x.category : null })))
        .sort((a, b) => a.date.localeCompare(b.date))
      res.json({ rows, failed_chunks: data.failed_chunks ?? 0 })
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
        if (x.direction === 'debit') addExp.run(x.date, x.amount, desc, x.category, spend_mode, x.date.slice(0, 7), card)
        else addInc.run(x.date, x.amount, desc, x.category, x.date.slice(0, 7), income_account)
      }
    })
    tx()
    res.status(201).json({ added: rows.length })
  })

  return r
}
