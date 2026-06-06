import ExcelJS from 'exceljs'

export async function exportExpenses(db, { month_key, category, crypto } = {}) {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Expenses')

  ws.columns = [
    { header: 'Date',         key: 'date',         width: 14 },
    { header: 'Description',  key: 'description',  width: 30 },
    { header: 'Category',     key: 'category',     width: 18 },
    { header: 'Amount',       key: 'amount',       width: 14 },
    { header: 'Payment Mode', key: 'payment_mode', width: 18 },
    { header: 'Month',        key: 'month_key',    width: 10 },
  ]

  let query = 'SELECT * FROM expenses WHERE 1=1'
  const params = []
  if (month_key)  { query += ' AND month_key = ?'; params.push(month_key) }
  if (category)   { query += ' AND category = ?';  params.push(category) }
  query += ' ORDER BY date DESC'

  const rows = db.prepare(query).all(...params)
  if (crypto) crypto.decryptRows(rows, ['description'])
  rows.forEach(r => ws.addRow(r))

  ws.getRow(1).font = { bold: true }
  return wb.xlsx.writeBuffer()
}
