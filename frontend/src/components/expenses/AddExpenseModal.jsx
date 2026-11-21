import { useState, useEffect } from 'react'
import { useVocabulary, refreshVocabulary } from '../../hooks/useVocabulary.js'
import { get, post } from '../../api/client.js'
import { Modal, FormField, PInput, PSelect, Btn } from '../ui.jsx'
import { AmountInput } from '../../components/AmountInput.jsx'
import { AutocompleteInput } from '../AutocompleteInput.jsx'

const ADD_NEW_SENTINEL = '__add_new__'
// Height of the fixed numpad (4×64 keys + 3×12 gaps + 12+12 padding) plus the
export function AddExpenseModal({ open, onClose, onSave, initial }) {
  const today = new Date().toISOString().slice(0, 10)
  const { categories, paymentModes, categoryObjects, paymentModeObjects } = useVocabulary()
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

  const valid = form.date && form.description.trim() && +form.amount > 0 && form.category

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
    <Modal open={open} onClose={onClose} title={initial ? 'Edit Expense' : 'Add Expense'}>
      {(noCategories || noModes) && !initial ? (
        <div style={{ padding: '24px 20px', textAlign: 'center' }}>
          <div style={{ fontSize: 36, marginBottom: 12 }}>⚙️</div>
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
      {(!noCategories && !noModes) || initial ? <>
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
        <Btn onClick={handleSave} disabled={!valid || pending}>{pending ? 'Saving…' : initial ? 'Update' : 'Add Expense'}</Btn>
      </div>
      </> : null}
    </Modal>
  )
}
