import { Router } from 'express'
import multer from 'multer'
import { userUploadLimiter, maxUploadBytes } from '../middleware/quotas.js'
import { importXlsx, wipeTransactionalData } from '../services/xlsxImporter.js'

const ALLOWED_MIMES = new Set([
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'application/vnd.ms-office',
  'text/csv',
  'application/csv',
  'text/plain',
  'application/octet-stream', // some OS/browser combos send this for xlsx
])

// XLSX / OOXML files are ZIP archives — magic bytes: PK\x03\x04
const XLSX_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04])

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxUploadBytes() },
  fileFilter: (_req, file, cb) => {
    const extOk  = /\.(xlsx|xls|csv)$/i.test(file.originalname)
    const mimeOk = ALLOWED_MIMES.has(file.mimetype)
    if (!extOk || !mimeOk) return cb(new Error('Only .xlsx, .xls, .csv allowed'), false)
    cb(null, true)
  },
})

export function importRouter() {
  const r = Router()

  r.post('/excel', userUploadLimiter, upload.single('file'), async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'No file provided. Field name must be "file".' })

    const overwrite = req.query.overwrite !== '0'

    try {
      // One transaction: the wipe only sticks if the file was read and actually had rows. On 2026-11-28 the old
      // order (wipe, then read a temp file that failed) emptied a ledger.
      const run = req.db.transaction(() => {
        if (overwrite) wipeTransactionalData(req.db)
        const result = importXlsx(req.db, req.file.buffer, { crypto: req.crypto })
        if (!result.totalExpenses && !result.totalIncome) {
          throw Object.assign(new Error("No transactions found in that file, so nothing was changed. This import expects the PAISAA Monthly_budget.xlsx layout; for bank statements use Import a bank statement."), { status: 400 })
        }
        return result
      })
      const result = run()

      res.json({
        ok: true,
        replaced: overwrite,
        sheets: result.sheets,
        totalExpenses: Math.round(result.totalExpenses),
        totalIncome: Math.round(result.totalIncome),
        expenseCategories: result.expenseCategories ?? [],
        incomeCategories:  result.incomeCategories  ?? [],
        filename: req.file.originalname,
      })
    } catch (e) {
      console.error('[import/excel] failed:', e.message)
      res.status(e.status ?? 500).json({ ok: false, error: e.message })
    }
  })

  return r
}
