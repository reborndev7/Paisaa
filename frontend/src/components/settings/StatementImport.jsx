import { useMemo, useRef, useState } from 'react'
import { api, post } from '../../api/client.js'
import { ACCOUNTS } from '../../utils/constants.js'
import { useVocabulary } from '../../hooks/useVocabulary.js'
import { Card, CardTitle, PSelect, PInput, FormField, Btn, SubTabs } from '../ui.jsx'
import { CoinSpinner } from '../icons.jsx'
import { AddExpenseModal } from '../expenses/AddExpenseModal.jsx'

// Investments go into a holding, which only the full expense form knows how to pick.
const isInvest = (r) => r.direction === 'debit' && /^invest/i.test(r.category ?? '')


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
  const [investRow, setInvestRow] = useState(null)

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
  // Every field is pre-filled from the statement but editable; a ticked row needs all of them to be valid.
  const gaps = (r) => [!r.date && 'date', !String(r.description).trim() && 'description', !(+r.amount > 0) && 'amount', !r.category && 'category'].filter(Boolean)
  const bad = kept.filter(r => gaps(r).length)
  const invest = kept.filter(isInvest)
  const incomplete = bad.length > 0
  const save = async () => {
    if (busy) return
    if (incomplete) {
      // Say exactly which rows block the save and bring the first one into view, instead of a button that does nothing.
      const list = bad.slice(0, 3).map(r => `${String(r.description).trim() || `row ${rows.indexOf(r) + 1}`} (${gaps(r).join(', ')})`).join('; ')
      setError(`Fix ${bad.length} row${bad.length === 1 ? '' : 's'} first: ${list}${bad.length > 3 ? '…' : ''}`)
      document.getElementById(`stmt-row-${bad[0].id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      return
    }
    if (invest.length) {
      setError(`${invest.length} investment${invest.length === 1 ? '' : 's'} still need${invest.length === 1 ? 's' : ''} a holding: use "Where did it go?" on ${invest.length === 1 ? 'that row' : 'those rows'}.`)
      document.getElementById(`stmt-row-${invest[0].id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      return
    }
    setBusy(true); setError(null)
    try {
      const d = await post('/statements/commit', {
        spend_mode: mode, income_account: account,
        rows: kept.map(({ date, description, amount, direction, category, payment_mode }) => ({
          date, description: String(description).trim(), amount: +amount, direction, category,
          payment_mode: direction === 'debit' ? (payment_mode || null) : null,
        })),
      })
      setDone(d.added); setRows(null); setFile(null); setPassword('')
      if (fileRef.current) fileRef.current.value = ''
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  const update = (id, patch) => setRows(rs => rs.map(r => (r.id === id ? { ...r, ...patch } : r)))
  // Flipping spend <-> money in swaps the category list, so a category from the other list is dropped.
  const setDirection = (r, direction) => update(r.id, {
    direction, category: (direction === 'debit' ? categories : incomeCategories).includes(r.category) ? r.category : null,
  })
  const cell = { padding: '6px 6px', verticalAlign: 'top' }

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
            Found {rows.length} transaction{rows.length === 1 ? '' : 's'}{format && format !== 'AI' ? ` (read as ${format})` : ''}. Check and edit any field, untick anything you don't want; possible duplicates start unticked.
          </div>
          <div style={{ overflowX: 'auto', border: '1px solid var(--border)', borderRadius: 14 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 980 }}>
              <thead>
                <tr style={{ background: 'var(--surface-2)', color: 'var(--text-2)', textAlign: 'left' }}>
                  <th style={{ padding: '8px 10px', width: 32 }}>
                    <input type="checkbox" checked={rows.some(r => !r.saved) && rows.every(r => r.keep || r.saved)} onChange={e => setRows(rs => rs.map(r => (r.saved ? r : { ...r, keep: e.target.checked })))} aria-label="Tick all" />
                  </th>
                  <th style={{ padding: '8px 6px' }}>Date</th><th style={{ padding: '8px 6px' }}>Description</th>
                  <th style={{ padding: '8px 6px' }}>Type</th><th style={{ padding: '8px 6px' }}>Category</th>
                  <th style={{ padding: '8px 6px' }}>Paid with</th><th style={{ padding: '8px 10px', textAlign: 'right' }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.id} id={`stmt-row-${r.id}`} style={{ borderTop: '1px solid var(--border)', opacity: r.keep ? 1 : 0.55,
                    boxShadow: r.keep && gaps(r).length ? 'inset 3px 0 0 var(--warning)' : 'none' }}>
                    <td style={{ padding: '14px 10px', verticalAlign: 'top' }}><input type="checkbox" checked={r.keep} disabled={r.saved} onChange={e => update(r.id, { keep: e.target.checked })} aria-label={`Keep ${r.description}`} /></td>
                    <td style={{ ...cell, width: 150 }}>
                      <PInput type="date" value={r.date} onChange={e => update(r.id, { date: e.target.value })} style={{ padding: '7px 9px', fontSize: 13 }} />
                    </td>
                    <td style={{ ...cell, minWidth: 220 }}>
                      <PInput value={r.description} onChange={e => update(r.id, { description: e.target.value })} placeholder="What was it?" style={{ padding: '7px 9px', fontSize: 13, fontWeight: 600 }} />
                      {r.saved && <div style={{ marginTop: 3, fontSize: 11, color: 'var(--success)', fontWeight: 600 }}>Added to your ledger and holdings</div>}
                      {r.duplicate && <div style={{ marginTop: 3, fontSize: 11, color: 'var(--warning)', fontWeight: 600 }}>Looks like it's already in your ledger</div>}
                      {r.offset && <div style={{ marginTop: 3, fontSize: 11, color: 'var(--text-3)', fontWeight: 600 }}>Cancelled out by a matching credit</div>}
                      {isCard && r.card_payment && <div style={{ marginTop: 3, fontSize: 11, color: 'var(--text-3)', fontWeight: 600 }}>Card payment: usually logged from the bank side already</div>}
                    </td>
                    <td style={{ ...cell, minWidth: 140 }}>
                      <PSelect value={r.direction} onChange={e => setDirection(r, e.target.value)}
                        options={[{ value: 'debit', label: 'Spend' }, { value: 'credit', label: 'Money in' }]} />
                    </td>
                    <td style={{ ...cell, minWidth: 150 }}>
                      <PSelect value={r.category ?? ''} onChange={e => update(r.id, { category: e.target.value || null })}
                        options={[{ value: '', label: 'Pick…' }, ...(r.direction === 'debit' ? categories : incomeCategories).map(c => ({ value: c, label: c }))]} />
                      {isInvest(r) && r.keep && (
                        <button type="button" onClick={() => setInvestRow(r)}
                          style={{ marginTop: 4, padding: 0, border: 'none', background: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 700, color: 'var(--accent)' }}>
                          Where did it go? →
                        </button>
                      )}
                    </td>
                    <td style={{ ...cell, minWidth: 150 }}>
                      {r.direction === 'debit' ? (
                        <>
                          <PSelect value={r.payment_mode || mode} onChange={e => update(r.id, { payment_mode: e.target.value, card_sure: true })}
                            options={paymentModes.map(m => ({ value: m, label: m }))} />
                          {r.card_sure === false && <div style={{ marginTop: 3, fontSize: 11, color: 'var(--warning)', fontWeight: 600 }}>Card unsure, check</div>}
                        </>
                      ) : <div style={{ padding: '8px 2px', fontSize: 12.5, color: 'var(--text-2)' }}>{account}</div>}
                    </td>
                    <td style={{ ...cell, width: 130, paddingRight: 10 }}>
                      <PInput value={r.amount} onChange={e => /^\d*\.?\d{0,2}$/.test(e.target.value) && update(r.id, { amount: e.target.value })}
                        style={{ padding: '7px 9px', fontSize: 13, fontWeight: 700, textAlign: 'right', fontFamily: "'JetBrains Mono', monospace", color: r.direction === 'credit' ? 'var(--success)' : 'var(--text)' }} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <Btn onClick={save} disabled={busy || kept.length === 0}>{busy ? 'Adding…' : `Add ${kept.length} transaction${kept.length === 1 ? '' : 's'}`}</Btn>
            <Btn variant="ghost" onClick={() => { setRows(null); setError(null) }} disabled={busy}>Start over</Btn>
            {incomplete && <span style={{ fontSize: 12, color: 'var(--warning)', fontWeight: 600 }}>{bad.length} ticked row{bad.length === 1 ? ' needs' : 's need'} a date, description, amount above zero and a category (marked on the left)</span>}
          </div>
        </div>
      )}

      {error && <div style={{ marginTop: 12, fontSize: 12.5, color: 'var(--danger)', fontWeight: 600 }}>{error}</div>}
      <AddExpenseModal open={investRow != null} onClose={() => setInvestRow(null)}
        initial={investRow && { date: investRow.date, description: String(investRow.description).trim(), amount: +investRow.amount || '',
          category: investRow.category, payment_mode: investRow.payment_mode || mode }}
        onSave={async (body) => {
          await post('/expenses', body)
          // Saved on its own (with its holding), so it leaves the batch.
          update(investRow.id, { keep: false, saved: true })
        }} />
      {done != null && <div style={{ marginTop: 12, fontSize: 13, color: 'var(--success)', fontWeight: 600 }}>Added {done} transaction{done === 1 ? '' : 's'} to your ledger.</div>}
    </Card>
  )
}
