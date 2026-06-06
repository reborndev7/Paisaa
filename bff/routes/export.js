import { Router } from 'express'
import { exportExpenses } from '../services/xlsxExporter.js'

export function exportRouter() {
  const r = Router()

  r.get('/expenses', async (req, res) => {
    const { month, category } = req.query
    const buf = await exportExpenses(req.db, {
      month_key: month, category, crypto: req.crypto,
    })
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    res.setHeader('Content-Disposition', `attachment; filename="expenses-${month ?? 'all'}.xlsx"`)
    res.send(Buffer.from(buf))
  })

  return r
}
