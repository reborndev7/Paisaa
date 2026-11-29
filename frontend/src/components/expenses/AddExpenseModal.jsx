import { useState, useEffect } from 'react'
import { Icon3D } from '../Icon3D.jsx'
import { useVocabulary, refreshVocabulary } from '../../hooks/useVocabulary.js'
import { get, post } from '../../api/client.js'
import { Modal, FormField, PInput, PSelect, Btn } from '../ui.jsx'
import { AmountInput } from '../../components/AmountInput.jsx'
import { AutocompleteInput } from '../AutocompleteInput.jsx'
import { useUserSettings } from '../../hooks/useUserSettings.js'

const ADD_NEW_SENTINEL = '__add_new__'

// Investment routing: an Investments expense goes into a specific holding.
const isInvestCat = (c) => /^invest/i.test((c || '').trim())
const INVEST_TYPES = [
  { value: 'mf',        label: 'Mutual fund' },
  { value: 'stock',     label: 'Stock' },
  { value: 'commodity', label: 'Commodity' },
  { value: 'epf',       label: 'EPF' },
  { value: 'ppf',       label: 'PPF' },
  { value: 'fd',        label: 'New FD' },
  { value: 'other',     label: 'Other holding' },
]
const ASSET_FILTER = {
  commodity: a => (a.meta?.bucket ?? '') === 'gold' || ['gold', 'silver', 'commodity'].includes(a.kind),
  epf:       a => a.kind === 'epf',
  ppf:       a => a.kind === 'ppf',
  other:     a => !['debt', 'gold', 'retirement'].includes(a.meta?.bucket) && !['fd', 'epf', 'ppf', 'nps', 'gold'].includes(a.kind),
}
const BUCKET_FOR = { commodity: 'gold', epf: 'retirement', ppf: 'retirement', other: 'other' }
const blankInvest = { type: '', id: '', quantity: '', fdName: '', fdBank: '', fdRate: '', fdComp: 'Quarterly', fdMaturity: '' }

function parseTarget(t) {
  if (!t) return null
  try { return typeof t === 'string' ? JSON.parse(t) : t } catch { return null }
}
// Height of the fixed numpad (4×64 keys + 3×12 gaps + 12+12 padding) plus the
export function AddExpenseModal({ open, onClose, onSave, initial }) {
  // `initial` with an id edits a saved expense; without one it only pre-fills a new entry (e.g. a statement row).
  const isEdit = Boolean(initial?.id)
  const today = new Date().toISOString().slice(0, 10)
  const { categories, paymentModes, categoryObjects, paymentModeObjects } = useVocabulary()
  const cards = (useUserSettings().settings.credit_groups ?? []).filter(c => c.modes?.length)
  const defaultCategory = categories[0] ?? ''
  const defaultMode     = paymentModes[0] ?? ''
  const [form, setForm] = useState({
    date: today, amount: '', description: '', category: defaultCategory, payment_mode: defaultMode,
    is_credit: false, is_loan: false, loan_person: '',
  })
  const [pending, setPending] = useState(false)
  const [extraCats, setExtraCats] = useState([])
  const [addingCat, setAddingCat] = useState(false)
  const [newCatInput, setNewCatInput] = useState('')
  const [splitWith, setSplitWith] = useState(false)
  const [participants, setParticipants] = useState([{ name: '', share: '' }])
  const [peopleNames, setPeopleNames] = useState([])
  const [descSuggestions, setDescSuggestions] = useState([])
  const [invest, setInvest]           = useState(blankInvest)
  const [investDirty, setInvestDirty] = useState(false)
  const [targets, setTargets]         = useState({ mf: [], stocks: [], assets: [] })
  const setInv = (k, v) => { setInvest(i => ({ ...i, [k]: v })); setInvestDirty(true) }
  const isInvest = isInvestCat(form.category)

  // Load the holdings an investment can go into, only when needed.
  useEffect(() => {
    if (!open || !isInvest) return
    Promise.all([
      get('/investments/mf').catch(() => []),
      get('/investments/stocks').catch(() => []),
      get('/wealth/assets').catch(() => []),
    ]).then(([mf, stocks, assets]) => setTargets({ mf, stocks, assets }))
  }, [open, isInvest])

  useEffect(() => {
    if (!open) return
    const prev = parseTarget(initial?.invest_target)
    setInvestDirty(false)
    if (!prev) { setInvest(blankInvest); return }
    const type = prev.type === 'asset'
      ? (Object.entries(BUCKET_FOR).find(([, b]) => b === prev.bucket)?.[0] ?? 'other')
      : prev.type
    setInvest({ ...blankInvest, type, id: prev.id ? String(prev.id) : '', quantity: prev.quantity ? String(prev.quantity) : '' })
  }, [initial, open])

  useEffect(() => {
    if (initial) {
      setForm({
        ...initial,
        amount: String(initial.amount),
        is_credit: Boolean(initial.is_credit),
        is_loan: Boolean(initial.is_loan),
        loan_person: initial.loan_person ?? '',
      })
    }
    else setForm({ date: today, amount: '', description: '', category: defaultCategory, payment_mode: defaultMode, is_credit: false, is_loan: false, loan_person: '' })
    setAddingCat(false)
    setNewCatInput('')
    setSplitWith(false)
    setParticipants([{ name: '', share: '' }])
  }, [initial, open])

  useEffect(() => {
    get('/loans/people-names').then(setPeopleNames).catch(() => {})
  }, [open])

  const confirmNewCat = () => {
    const trimmed = newCatInput.trim()
    if (!trimmed) return
    // Only stage the name in local state. Don't refresh the vocab cache yet:
    // the DB doesn't know about this category until an expense actually saves
    // with it, so refreshing now would just re-read the old list and clobber
    // anything the user added on top.
    if (![...categories, ...extraCats].includes(trimmed)) {
      setExtraCats(prev => [...prev, trimmed])
    }
    set('category', trimmed)
    setAddingCat(false)
    setNewCatInput('')
  }

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const fetchDescSuggestions = async (q) => {
    if (!q || q.length < 2) { setDescSuggestions([]); return }
    try { setDescSuggestions(await get('/expenses/autocomplete', { q })) } catch { /* ignore */ }
  }

  const setP = (i, k, v) => setParticipants(ps => ps.map((p, idx) => idx === i ? { ...p, [k]: v } : p))
  const addParticipant = () => setParticipants(ps => [...ps, { name: '', share: '' }])
  const removeParticipant = i => setParticipants(ps => ps.filter((_, idx) => idx !== i))
  const splitEvenly = () => {
    const amt = parseFloat(form.amount)
    const count = participants.length
    if (!amt || count === 0) return
    const share = Math.round((amt / (count + 1)) * 100) / 100
    setParticipants(ps => ps.map(p => ({ ...p, share: String(share) })))
  }
  const totalShares = participants.reduce((s, p) => s + (parseFloat(p.share) || 0), 0)

  // What the backend should book this investment into (see services/investRouting).
  const buildTarget = () => {
    const t = invest.type
    if (t === 'mf')    return { type: 'mf', id: +invest.id, bucket: 'equity' }
    if (t === 'stock') return { type: 'stock', id: +invest.id, quantity: +invest.quantity, bucket: 'equity' }
    if (t === 'fd')    return { type: 'fd', bucket: 'debt', fd: {
      name: invest.fdName.trim() || `${invest.fdBank.trim() || 'Bank'} FD`,
      bank: invest.fdBank.trim() || undefined,
      rate: +invest.fdRate, compounding: invest.fdComp,
      maturity_date: invest.fdMaturity || undefined,
    } }
    if (BUCKET_FOR[t]) return { type: 'asset', id: +invest.id, bucket: BUCKET_FOR[t] }
    return null
  }
  // New investments must say where they go; edits of older entries (already
  // reflected in holdings) only re-book if the user touches the routing.
  const investValid = !isInvest || (isEdit && !investDirty) || (
    invest.type === 'fd' ? invest.fdRate !== '' && +invest.fdRate >= 0
    : invest.type === 'stock' ? invest.id && +invest.quantity > 0
    : !!(invest.type && invest.id)
  )
  // undefined = leave the existing booking alone; null = remove it.
  const investPayload = () => {
    if (!isInvest) return initial?.invest_target ? null : undefined
    if (isEdit && !investDirty) return undefined
    return buildTarget()
  }

  const valid = form.date && form.description.trim() && +form.amount > 0 && form.category && investValid

  const handleSave = async () => {
    if (!valid || pending) return
    setPending(true)
    try {
      const savedCategory = form.category
      await onSave({
        ...form,
        amount: parseFloat(form.amount),
        is_credit: form.is_credit === true || form.is_credit === 1 || form.is_credit === '1',
        is_loan: form.is_loan === true || form.is_loan === 1 || form.is_loan === '1',
        invest_target: investPayload(),
        // Only bill payments carry a card; a lone card is the default.
        card_key: form.category === 'Credit Card Bill' ? (form.card_key ?? (cards.length === 1 ? cards[0].key : null)) : null,
      })
      if (splitWith) {
        const parts = participants.filter(p => p.name.trim() && parseFloat(p.share) > 0)
        if (parts.length > 0) {
          try {
            await post('/splits', {
              description: form.description.trim(),
              total_amount: parseFloat(form.amount),
              date: form.date,
              paid_by: 'me',
              participants: parts.map(p => ({ name: p.name.trim(), share: parseFloat(p.share) })),
            })
          } catch (err) {
            console.error('[AddExpenseModal] Split creation failed:', err)
          }
        }
      }
      if (savedCategory && !categories.includes(savedCategory)) {
        refreshVocabulary()
      }
      onClose()
    } catch (err) {
      console.error('[AddExpenseModal] Save failed:', err)
    } finally {
      setPending(false)
    }
  }

  const noCategories = categories.length === 0
  const noModes = paymentModes.length === 0

  return (
    <Modal open={open} onClose={onClose} title={isEdit ? 'Edit Expense' : 'Add Expense'}>
      {(noCategories || noModes) && !isEdit ? (
        <div style={{ padding: '24px 20px', textAlign: 'center' }}>
          <Icon3D name="tile_settings" size={56} style={{ margin: '0 auto 12px' }} />
          <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--text)', marginBottom: 6 }}>
            Set up your categories first
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.6, marginBottom: 20 }}>
            {noCategories && <span>You have no expense categories. </span>}
            {noModes && <span>You have no payment modes. </span>}
            Add them in Settings before recording expenses.
          </div>
          <Btn onClick={onClose}>Go to Settings</Btn>
        </div>
      ) : null}
      {(!noCategories && !noModes) || isEdit ? <>
      <FormField label="Date">
        <PInput type="date" value={form.date} onChange={e => set('date', e.target.value)} />
      </FormField>

      <FormField label="Description">
        <AutocompleteInput
          value={form.description}
          placeholder="e.g. Swiggy lunch order"
          suggestions={descSuggestions}
          onChange={e => { set('description', e.target.value); fetchDescSuggestions(e.target.value) }}
          onSelect={async s => {
            set('description', s); setDescSuggestions([])
            // Prefill last amount / category / payment mode for this merchant.
            try {
              const last = await get('/expenses/last', { description: s })
              if (last) setForm(f => ({
                ...f,
                description: s,
                amount: String(last.amount),
                category: last.category || f.category,
                payment_mode: last.payment_mode || f.payment_mode,
              }))
            } catch { /* ignore */ }
          }}
        />
      </FormField>

      <div style={{ display: 'grid', gridTemplateColumns: addingCat ? '1fr' : 'minmax(0,1fr) minmax(0,1fr)', gap: 14 }}>
        <FormField label="Category">
          {addingCat ? (
            <div style={{ display: 'flex', gap: 6 }}>
              <PInput
                value={newCatInput}
                onChange={e => setNewCatInput(e.target.value)}
                placeholder="New category name"
                autoFocus
                onKeyDown={e => {
                  if (e.key === 'Enter') confirmNewCat()
                  if (e.key === 'Escape') { setAddingCat(false); setNewCatInput('') }
                }}
              />
              <Btn onClick={confirmNewCat} disabled={!newCatInput.trim()} style={{ flexShrink: 0, padding: '0 14px', fontSize: 13 }}>Add</Btn>
              <Btn variant="ghost2" onClick={() => { setAddingCat(false); setNewCatInput('') }} style={{ flexShrink: 0, padding: '0 10px', fontSize: 13 }}>✕</Btn>
            </div>
          ) : (
            <PSelect
              value={form.category}
              onChange={e => {
                if (e.target.value === ADD_NEW_SENTINEL) { setAddingCat(true) }
                else set('category', e.target.value)
              }}
              options={[
                { value: '', label: 'Select category…' },
                ...[...categoryObjects, ...extraCats.map(c => ({ label: c, emoji: '' }))].map(c => ({ value: c.label ?? c, label: `${c.emoji ?? ''} ${c.label ?? c}`.trim() })),
                { value: ADD_NEW_SENTINEL, label: '+ Add category…' },
              ]}
            />
          )}
        </FormField>
        <FormField label="Amount (₹)">
          <AmountInput value={form.amount} onChange={e => set('amount', e.target.value)} />
        </FormField>
      </div>

      <FormField label="Payment Mode">
        <PSelect value={form.payment_mode} onChange={e => set('payment_mode', e.target.value)}
          options={[{ value: '', label: 'Select mode…' }, ...paymentModeObjects.map(m => ({ value: m.label ?? m, label: `${m.emoji ?? ''} ${m.label ?? m}`.trim() }))]} />
      </FormField>

      {form.category === 'Credit Card Bill' && cards.length > 0 && (
        <FormField label="Which card did this pay?">
          <PSelect value={form.card_key ?? (cards.length === 1 ? cards[0].key : '')} onChange={e => set('card_key', e.target.value || null)}
            options={[{ value: '', label: 'Choose card…' }, ...cards.map(c => ({ value: c.key, label: c.label }))]} />
        </FormField>
      )}

      {isInvest && (
        <div style={{ background: 'var(--accent-light)', borderRadius: 14, padding: '14px 14px 4px', marginBottom: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent-deep)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 10 }}>
            Invest into
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 12 }}>
            <FormField label="Where">
              <PSelect value={invest.type} onChange={e => { setInv('type', e.target.value); setInv('id', '') }}
                options={[{ value: '', label: 'Choose…' }, ...INVEST_TYPES]} />
            </FormField>

            {invest.type === 'mf' && (
              <FormField label="Fund">
                <PSelect value={invest.id} onChange={e => setInv('id', e.target.value)}
                  options={[{ value: '', label: targets.mf.length ? 'Choose fund…' : 'No funds — add in Holdings' },
                    ...targets.mf.map(f => ({ value: String(f.id), label: targets.mf.filter(g => g.fund_name === f.fund_name).length > 1 ? `${f.fund_name} · ${f.folio_no ? `Folio …${String(f.folio_no).slice(-4)}` : `${(+f.units || 0).toFixed(1)} units`}` : f.fund_name }))]} />
              </FormField>
            )}
            {invest.type === 'stock' && (
              <FormField label="Stock">
                <PSelect value={invest.id} onChange={e => setInv('id', e.target.value)}
                  options={[{ value: '', label: targets.stocks.length ? 'Choose stock…' : 'No stocks — add in Holdings' },
                    ...targets.stocks.map(s => ({ value: String(s.id), label: s.symbol }))]} />
              </FormField>
            )}
            {ASSET_FILTER[invest.type] && (
              <FormField label="Holding">
                <PSelect value={invest.id} onChange={e => setInv('id', e.target.value)}
                  options={(() => {
                    const list = targets.assets.filter(ASSET_FILTER[invest.type])
                    return [{ value: '', label: list.length ? 'Choose holding…' : 'None yet — add in Holdings' },
                      ...list.map(a => ({ value: String(a.id), label: a.name }))]
                  })()} />
              </FormField>
            )}
            {invest.type === 'fd' && (
              <FormField label="Bank">
                <PInput value={invest.fdBank} onChange={e => setInv('fdBank', e.target.value)} placeholder="e.g. SBI" />
              </FormField>
            )}
          </div>

          {invest.type === 'stock' && (
            <FormField label="Quantity bought">
              <PInput type="number" value={invest.quantity} onChange={e => setInv('quantity', e.target.value)} placeholder="e.g. 10" />
            </FormField>
          )}
          {invest.type === 'fd' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 12 }}>
              <FormField label="Rate (%)">
                <PInput type="number" value={invest.fdRate} onChange={e => setInv('fdRate', e.target.value)} placeholder="7.1" />
              </FormField>
              <FormField label="Compounding">
                <PSelect value={invest.fdComp} onChange={e => setInv('fdComp', e.target.value)}
                  options={['Quarterly', 'Semi-annually', 'Annually']} />
              </FormField>
              <FormField label="Maturity">
                <PInput type="date" value={invest.fdMaturity} onChange={e => setInv('fdMaturity', e.target.value)} />
              </FormField>
            </div>
          )}
          <div style={{ fontSize: 11.5, color: 'var(--text-2)', margin: '-4px 0 10px' }}>
            {invest.type === 'mf' ? 'Units are bought at the NAV on the expense date.'
              : invest.type === 'stock' ? 'Price per share = amount ÷ quantity.'
              : invest.type === 'fd' ? 'Creates a new FD that starts on the expense date.'
              : invest.type ? 'Adds this amount to the holding.'
              : 'Pick where this money went so your holdings stay in sync.'}
            {initial?.invest_target && !investDirty && ' Already booked — change it to re-book.'}
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: 16, marginBottom: 16 }}>
        <label style={{ fontSize: 13, display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer', color: 'var(--text)', fontWeight: 500 }}>
          <input type="checkbox" checked={form.is_credit} onChange={e => set('is_credit', e.target.checked)} />
          Credit transaction
        </label>
        <label style={{ fontSize: 13, display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer', color: 'var(--text)', fontWeight: 500 }}>
          <input type="checkbox" checked={form.is_loan} onChange={e => set('is_loan', e.target.checked)} />
          Track as loan
        </label>
        <label style={{ fontSize: 13, display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer', color: 'var(--text)', fontWeight: 500 }}>
          <input type="checkbox" checked={splitWith} onChange={e => setSplitWith(e.target.checked)} />
          Split with people
        </label>
      </div>

      {form.is_loan && (
        <FormField label="Person">
          <AutocompleteInput
            value={form.loan_person}
            placeholder="Name"
            suggestions={peopleNames}
            onChange={e => set('loan_person', e.target.value)}
            onSelect={s => set('loan_person', s)}
          />
        </FormField>
      )}

      {splitWith && (
        <div style={{
          background: 'rgba(26,58,58,0.05)', border: '1px solid rgba(26,58,58,0.18)',
          borderRadius: 12, padding: '14px 14px 10px', marginBottom: 14,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Split with
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" onClick={splitEvenly} style={{
                fontSize: 11, fontWeight: 600, padding: '3px 9px', borderRadius: 6,
                border: '1px solid rgba(26,58,58,0.35)', background: 'transparent',
                color: 'var(--accent)', cursor: 'pointer',
              }}>Split evenly</button>
              <button type="button" onClick={addParticipant} style={{
                fontSize: 11, fontWeight: 600, padding: '3px 9px', borderRadius: 6,
                border: 'none', background: 'var(--accent)', color: 'var(--on-accent)', cursor: 'pointer',
              }}>+ Add</button>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            {participants.map((p, i) => (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 90px 28px', gap: 6, alignItems: 'center' }}>
                <AutocompleteInput
                  placeholder="Name"
                  value={p.name}
                  suggestions={peopleNames}
                  onChange={e => setP(i, 'name', e.target.value)}
                  onSelect={s => setP(i, 'name', s)}
                />
                <PInput type="number" placeholder="₹ share" value={p.share} onChange={e => setP(i, 'share', e.target.value)} />
                <button type="button" onClick={() => removeParticipant(i)} style={{
                  width: 28, height: 32, borderRadius: 7, border: '1px solid var(--border)',
                  background: 'transparent', color: '#9ca3af', cursor: 'pointer', fontSize: 13, lineHeight: 1,
                }}>✕</button>
              </div>
            ))}
          </div>
          {totalShares > 0 && (
            <div style={{ marginTop: 8, fontSize: 11, color: '#5B5375' }}>
              Shares total: <strong>₹{totalShares.toFixed(2)}</strong>
              {form.amount && Math.abs(totalShares - parseFloat(form.amount)) > 0.5 && (
                <span style={{ color: '#f59e0b', marginLeft: 8 }}>
                  · differs from expense by ₹{Math.abs(totalShares - parseFloat(form.amount)).toFixed(2)}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 6 }}>
        <Btn variant="ghost2" onClick={onClose}>Cancel</Btn>
        <Btn onClick={handleSave} disabled={!valid || pending}>{pending ? 'Saving…' : isEdit ? 'Update' : 'Add Expense'}</Btn>
      </div>
      </> : null}
    </Modal>
  )
}
