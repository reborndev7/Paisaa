import { useMemo, useRef, useState } from 'react'
import { api, post } from '../../api/client.js'
import { fmtINR } from '../../utils/formatters.js'
import { ACCOUNTS } from '../../utils/constants.js'
import { useVocabulary } from '../../hooks/useVocabulary.js'
import { Card, CardTitle, PSelect, PInput, FormField, Btn, SubTabs } from '../ui.jsx'
import { CoinSpinner } from '../icons.jsx'

const shortDate = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' })

/**
 * Bank or card statement -> transactions. Upload a PDF/Excel/CSV, the AI pulls out the rows, you tick what to keep.
 * Likely duplicates (already in the ledger) and card-statement payment lines start unticked.
 */
export function StatementImport() {
  const { categories, incomeCategories, paymentModes } = useVocabulary()
  const [kind, setKind] = useState('Bank statement')
  const isCard = kind === 'Card statement'
  const [spendMode, setSpendMode] = useState('')
  const [incomeAccount, setIncomeAccount] = useState('')
  const [file, setFile] = useState(null)
  const [password, setPassword] = useState('')
  const [needsPassword, setNeedsPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [rows, setRows] = useState(null)
  const [done, setDone] = useState(null)
  const [format, setFormat] = useState(null)
  const fileRef = useRef(null)

  const mode = spendMode || paymentModes[0] || ''
  const account = incomeAccount || (isCard ? mode : ACCOUNTS[0])
  const accountOptions = useMemo(() => [...new Set([...(isCard ? [mode] : []), ...ACCOUNTS, ...paymentModes])].filter(Boolean), [isCard, mode, paymentModes])

  const read = async () => {
    if (!file) return
    setBusy(true); setError(null); setDone(null)
    try {
      const fd = new FormData()
      fd.append('file', file)
      fd.append('kind', isCard ? 'card' : 'bank')
      if (password) fd.append('password', password)
      fd.append('spend_mode', mode)
      fd.append('income_account', account)
      const d = (await api.post('/statements/parse', fd, { headers: { 'Content-Type': 'multipart/form-data' } })).data
      setRows(d.rows.map((r, i) => ({ ...r, id: i, keep: !r.duplicate && !r.offset && !(isCard && r.card_payment) })))
      setFormat(d.format)
      setNeedsPassword(false)
      if (d.failed_chunks) setError(`Part of the statement couldn't be read (${d.failed_chunks} section${d.failed_chunks > 1 ? 's' : ''}). Check the list against your statement.`)
    } catch (e) {
      const msg = e.message || "Couldn't read that statement"
      if (/password/i.test(msg)) setNeedsPassword(true)
      setError(msg)
    } finally { setBusy(false) }
  }

  const kept = (rows ?? []).filter(r => r.keep)
  const missingCat = kept.some(r => !r.category)
  const save = async () => {
    setBusy(true); setError(null)
    try {
      const d = await post('/statements/commit', {
        spend_mode: mode, income_account: account,
        rows: kept.map(({ date, description, amount, direction, category, payment_mode }) => ({ date, description, amount, direction, category, payment_mode })),
      })
      setDone(d.added); setRows(null); setFile(null); setPassword('')
      if (fileRef.current) fileRef.current.value = ''
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  const update = (id, patch) => setRows(rs => rs.map(r => (r.id === id ? { ...r, ...patch } : r)))

  return (
    <Card>
      <CardTitle>Import a bank statement</CardTitle>
      <div style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.55, marginBottom: 14 }}>
        Drop in a PDF, Excel or CSV statement. The AI reads the rows, you check them, and only what you tick gets added.
        Account numbers are masked before anything leaves the server.
      </div>

      {rows == null ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <SubTabs tabs={['Bank statement', 'Card statement']} active={kind} onChange={k => { setKind(k); setIncomeAccount('') }} />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
            <FormField label={isCard ? 'Card (payment mode)' : 'Spends go in as'}>
              <PSelect value={mode} onChange={e => setSpendMode(e.target.value)} options={paymentModes.map(m => ({ value: m, label: m }))} />
            </FormField>
            <FormField label={isCard ? 'Refunds go to' : 'Money in goes to'}>
              <PSelect value={account} onChange={e => setIncomeAccount(e.target.value)} options={accountOptions.map(a => ({ value: a, label: a }))} />
            </FormField>
          </div>
          <input ref={fileRef} type="file" accept=".pdf,.xlsx,.xls,.csv,application/pdf,text/csv"
            onChange={e => { setFile(e.target.files?.[0] ?? null); setNeedsPassword(false); setError(null) }}
            style={{ fontSize: 13, color: 'var(--text-2)' }} />
          {(needsPassword || /\.pdf$/i.test(file?.name ?? '')) && (
            <FormField label={needsPassword ? 'PDF password (needed)' : 'PDF password, if it has one'}>
              <PInput type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Often your DOB or customer ID" autoComplete="off" />
            </FormField>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Btn onClick={read} disabled={!file || busy || !mode}>{busy ? 'Reading…' : 'Read statement'}</Btn>
            {busy && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--text-2)' }}><CoinSpinner size={18} /> Long statements take a minute or two.</span>}
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 13, color: 'var(--text-2)' }}>
            Found {rows.length} transaction{rows.length === 1 ? '' : 's'}{format && format !== 'AI' ? ` (read as ${format})` : ''}. Untick anything you don't want; possible duplicates start unticked.
          </div>
          <div style={{ overflowX: 'auto', border: '1px solid var(--border)', borderRadius: 14 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 640 }}>
              <thead>
                <tr style={{ background: 'var(--surface-2)', color: 'var(--text-2)', textAlign: 'left' }}>
                  <th style={{ padding: '8px 10px', width: 32 }}>
                    <input type="checkbox" checked={rows.length > 0 && rows.every(r => r.keep)} onChange={e => setRows(rs => rs.map(r => ({ ...r, keep: e.target.checked })))} aria-label="Tick all" />
                  </th>
                  <th style={{ padding: '8px 6px' }}>Date</th><th style={{ padding: '8px 6px' }}>Description</th>
                  <th style={{ padding: '8px 6px' }}>Category</th><th style={{ padding: '8px 10px', textAlign: 'right' }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.id} style={{ borderTop: '1px solid var(--border)', opacity: r.keep ? 1 : 0.55 }}>
                    <td style={{ padding: '8px 10px' }}><input type="checkbox" checked={r.keep} onChange={e => update(r.id, { keep: e.target.checked })} aria-label={`Keep ${r.description}`} /></td>
                    <td style={{ padding: '8px 6px', whiteSpace: 'nowrap', color: 'var(--text-2)' }}>{shortDate(r.date)}</td>
                    <td style={{ padding: '8px 6px' }}>
                      <div style={{ color: 'var(--text)', fontWeight: 600 }}>{r.description}</div>
                      {r.duplicate && <div style={{ fontSize: 11, color: 'var(--warning)', fontWeight: 600 }}>Looks like it's already in your ledger</div>}
                      {r.payment_mode && (
                        <select value={r.payment_mode} onChange={e => update(r.id, { payment_mode: e.target.value })} aria-label="Card"
                          style={{ marginTop: 3, fontSize: 11, fontWeight: 600, color: r.card_sure === false ? 'var(--warning)' : 'var(--text-2)', background: 'transparent', border: '1px solid var(--border)', borderRadius: 6, padding: '1px 4px' }}>
                          {paymentModes.map(m => <option key={m} value={m}>{m}{r.card_sure === false && m === r.payment_mode ? ' (card unsure)' : ''}</option>)}
                        </select>
                      )}
                      {r.offset && <div style={{ fontSize: 11, color: 'var(--text-3)', fontWeight: 600 }}>Cancelled out by a matching credit</div>}
                      {isCard && r.card_payment && <div style={{ fontSize: 11, color: 'var(--text-3)', fontWeight: 600 }}>Card payment: usually logged from the bank side already</div>}
                    </td>
                    <td style={{ padding: '6px 6px', minWidth: 150 }}>
                      <PSelect value={r.category ?? ''} onChange={e => update(r.id, { category: e.target.value || null })}
                        options={[{ value: '', label: 'Pick…' }, ...(r.direction === 'debit' ? categories : incomeCategories).map(c => ({ value: c, label: c }))]} />
                    </td>
                    <td className="mono" style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700, whiteSpace: 'nowrap', color: r.direction === 'credit' ? 'var(--success)' : 'var(--text)' }}>
                      {r.direction === 'credit' ? '+' : '−'}{fmtINR(r.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <Btn onClick={save} disabled={busy || kept.length === 0 || missingCat}>{busy ? 'Adding…' : `Add ${kept.length} transaction${kept.length === 1 ? '' : 's'}`}</Btn>
            <Btn variant="ghost" onClick={() => { setRows(null); setError(null) }} disabled={busy}>Start over</Btn>
            {missingCat && <span style={{ fontSize: 12, color: 'var(--warning)', fontWeight: 600 }}>Pick a category for every ticked row</span>}
          </div>
        </div>
      )}

      {error && <div style={{ marginTop: 12, fontSize: 12.5, color: 'var(--danger)', fontWeight: 600 }}>{error}</div>}
      {done != null && <div style={{ marginTop: 12, fontSize: 13, color: 'var(--success)', fontWeight: 600 }}>Added {done} transaction{done === 1 ? '' : 's'} to your ledger.</div>}
    </Card>
  )
}
