import { Router } from 'express'
import multer from 'multer'
import { userUploadLimiter, maxUploadBytes } from '../middleware/quotas.js'
import { tmpdir } from 'os'
import { join } from 'path'
import { writeFileSync, unlinkSync, existsSync } from 'fs'
import { randomBytes } from 'crypto'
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
    const tmpName = `import-${Date.now()}-${randomBytes(4).toString('hex')}.xlsx`
    const tmpPath = join(tmpdir(), tmpName)

    try {
      writeFileSync(tmpPath, req.file.buffer)

      if (overwrite) wipeTransactionalData(req.db)
      const result = await importXlsx(req.db, tmpPath, { crypto: req.crypto })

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
      console.error('[import/excel] failed:', e)
      res.status(500).json({ ok: false, error: e.message })
    } finally {
      if (existsSync(tmpPath)) { try { unlinkSync(tmpPath) } catch {} }
    }
  })

  return r
}
