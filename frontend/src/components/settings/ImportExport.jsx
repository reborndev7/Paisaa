import { useState, useRef } from 'react'
import { fmtMonthKey } from '../../utils/formatters.js'
import { Card, CardTitle, PSelect, Btn } from '../ui.jsx'
import { Icon, CoinSpinner } from '../icons.jsx'
import { upload, post } from '../../api/client.js'
import { refreshVocabulary } from '../../hooks/useVocabulary.js'

function fmtINRCompact(n) {
  const v = Math.abs(n ?? 0)
  if (v >= 10000000) return `₹${(n / 10000000).toFixed(2)}Cr`
  if (v >= 100000)   return `₹${(n / 100000).toFixed(2)}L`
  if (v >= 1000)     return `₹${(n / 1000).toFixed(1)}K`
  return `₹${Math.round(n ?? 0)}`
}

export function ImportExport({ months = [], onImported }) {
  const [month, setMonth]     = useState('')
  const [loading, setLoading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [status, setStatus]   = useState({ kind: 'idle' })   // idle | uploading | success | error
  const fileRef = useRef(null)

  const download = async () => {
    setLoading(true)
    try {
      const url = `/api/export/expenses${month ? `?month=${month}` : ''}`
      const resp = await fetch(url)
      const blob = await resp.blob()
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `expenses-${month || 'all'}.xlsx`
      a.click()
    } finally { setLoading(false) }
  }

  const processFile = async (file) => {
    if (!file) return
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) {
      setStatus({ kind: 'error', message: 'Only .xlsx, .xls, or .csv files are supported' })
      return
    }

    setStatus({ kind: 'uploading', filename: file.name })
    try {
      const result = await upload('/import/excel', file, { params: { overwrite: 1 } })
      setStatus({ kind: 'success', result })
      onImported?.()
      // After import: ask AI to assign emojis to any newly imported categories
      if (result.expenseCategories?.length) {
        post('/ai/suggest-category-emojis', { labels: result.expenseCategories, type: 'expense' }).catch(() => {})
      }
      if (result.incomeCategories?.length) {
        post('/ai/suggest-category-emojis', { labels: result.incomeCategories, type: 'income' }).catch(() => {})
      }
      refreshVocabulary()
      // Force a hard refresh of summary widgets after a brief delay so users see the success state
      setTimeout(() => { window.dispatchEvent(new CustomEvent('paisaa:data-imported', { detail: result })) }, 200)
      setTimeout(() => setStatus({ kind: 'idle' }), 7000)
    } catch (e) {
      setStatus({ kind: 'error', message: e.message || 'Import failed' })
      setTimeout(() => setStatus({ kind: 'idle' }), 6000)
    }
  }

  const onDrop = (e) => {
    e.preventDefault()
    setDragging(false)
    processFile(e.dataTransfer.files[0])
  }

  // ── Render variants ────────────────────────────────────────────────────
  const renderState = () => {
    if (status.kind === 'uploading') {
      return (
        <div>
          <div style={{ display: 'inline-flex', marginBottom: 12 }}><CoinSpinner size={34} /></div>
          <div className="font-display" style={{ fontWeight: 800, fontSize: 17, color: 'var(--accent)', letterSpacing: '-0.02em' }}>Importing & overwriting database…</div>
          <div style={{ fontSize: 13, color: 'var(--text-2)', marginTop: 5 }}>{status.filename} — this can take a few seconds</div>
        </div>
      )
    }
    if (status.kind === 'success') {
      const r = status.result || {}
      return (
        <div>
          <div style={{
            width: 48, height: 48, borderRadius: 15, background: 'var(--success-light)',
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            marginBottom: 12, color: 'var(--success)',
            boxShadow: 'inset 0 0 0 1.5px rgba(45,139,112,0.22)',
          }}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12l5 5 11-12"/></svg>
          </div>
          <div className="font-display" style={{ fontWeight: 800, fontSize: 18, color: 'var(--success)', letterSpacing: '-0.022em' }}>
            Imported {r.sheets ?? 0} month{r.sheets === 1 ? '' : 's'}
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-2)', marginTop: 6, lineHeight: 1.6 }}>
            Expenses: <strong style={{ color: 'var(--text)' }}>{fmtINRCompact(r.totalExpenses)}</strong>
            {'  ·  '}Income: <strong style={{ color: 'var(--text)' }}>{fmtINRCompact(r.totalIncome)}</strong>
          </div>
          {r.replaced && (
            <div style={{ marginTop: 8, fontSize: 11.5, color: 'var(--text-3)' }}>
              Previous data was wiped and replaced with this file.
            </div>
          )}
        </div>
      )
    }
    if (status.kind === 'error') {
      return (
        <div>
          <div style={{
            width: 48, height: 48, borderRadius: 15, background: 'var(--danger-light)',
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            marginBottom: 12, color: 'var(--danger)',
          }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/></svg>
          </div>
          <div className="font-display" style={{ fontWeight: 800, fontSize: 17, color: 'var(--danger)', letterSpacing: '-0.02em' }}>Import failed</div>
          <div style={{ fontSize: 13, color: 'var(--text-2)', marginTop: 5, maxWidth: 360, marginInline: 'auto' }}>{status.message}</div>
        </div>
      )
    }
    return (
      <div>
        <div style={{
          width: 56, height: 56, borderRadius: 17, background: 'var(--accent-light)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          margin: '0 auto 16px', color: 'var(--accent)',
          boxShadow: 'inset 0 0 0 1.5px rgba(125,149,133,0.20)',
        }}>
          <Icon.arrowUp size={26} strokeWidth={2.1} />
        </div>
        <div className="font-display" style={{ fontWeight: 800, fontSize: 18, color: 'var(--text)', letterSpacing: '-0.022em' }}>
          Drop your Monthly_budget.xlsx here
        </div>
        <div style={{ fontSize: 13, color: 'var(--text-2)', marginTop: 6 }}>
          or click to browse · .xlsx / .xls / .csv · existing data will be replaced
        </div>
      </div>
    )
  }

  return (
    <Card>
      <CardTitle>Import & Export Data</CardTitle>

      {/* Drop zone */}
      <div
        onDragOver={e => { e.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        onClick={() => status.kind !== 'uploading' && fileRef.current?.click()}
        style={{
          border: `2px dashed ${dragging ? 'var(--accent)' : status.kind === 'success' ? 'var(--success)' : status.kind === 'error' ? 'var(--danger)' : 'rgba(125,149,133,0.30)'}`,
          borderRadius: 18, padding: '36px 24px', textAlign: 'center',
          cursor: status.kind === 'uploading' ? 'wait' : 'pointer',
          background: dragging
            ? 'var(--accent-light)'
            : status.kind === 'success' ? 'var(--success-light)' : status.kind === 'error' ? 'var(--danger-light)' : 'var(--surface-2)',
          transition: 'all 0.25s var(--ease-liquid)',
          marginBottom: 18,
        }}>
        <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" style={{ display: 'none' }} onChange={e => processFile(e.target.files[0])} />
        {renderState()}
      </div>

      {/* Export section */}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <PSelect value={month} onChange={e => setMonth(e.target.value)} style={{ width: 200 }}
          options={[{ value: '', label: 'All months' }, ...months.map(m => ({ value: m, label: fmtMonthKey(m) }))]} />
        <Btn onClick={download} disabled={loading} variant="ghost">
          {loading
            ? <><CoinSpinner size={14} /> Exporting…</>
            : <><Icon.arrowDown size={15} strokeWidth={2.1} /> Export XLSX</>}
        </Btn>
      </div>
    </Card>
  )
}
