import { useState, useEffect } from 'react'
import { useVocabulary, refreshVocabulary } from '../../hooks/useVocabulary.js'
import { get } from '../../api/client.js'
import { Modal, FormField, PInput, PSelect, Btn } from '../ui.jsx'

const ADD_NEW_SENTINEL = '__add_new__'

export function AddExpenseModal({ open, onClose, onSave, initial }) {
  const today = new Date().toISOString().slice(0, 10)
  const { categories, paymentModes } = useVocabulary()
  // Sensible defaults if the user's vocab is still loading: first known
  // category and the first known payment mode.
  const defaultCategory = categories[0] ?? ''
  const defaultMode     = paymentModes[0] ?? 'UPI'
  const [form, setForm] = useState({
    date: today, amount: '', description: '', category: defaultCategory, payment_mode: defaultMode,
    is_credit: false, is_loan: false, loan_person: '',
  })
  const [suggestions, setSuggestions] = useState([])
  const [pending, setPending] = useState(false)
  const [extraCats, setExtraCats] = useState([])
  const [addingCat, setAddingCat] = useState(false)
  const [newCatInput, setNewCatInput] = useState('')

  useEffect(() => {
    if (initial) {
      setForm({
        ...initial,
        amount: String(initial.amount),
        is_credit: Boolean(initial.is_credit),
        is_loan: false,
        loan_person: '',
      })
    }
    else setForm({ date: today, amount: '', description: '', category: defaultCategory, payment_mode: defaultMode, is_credit: false, is_loan: false, loan_person: '' })
    setSuggestions([])
    setAddingCat(false)
    setNewCatInput('')
  }, [initial, open])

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

  const fetchSuggestions = async (q) => {
    if (!q || q.length < 2) { setSuggestions([]); return }
    try { setSuggestions(await get('/expenses/autocomplete', { q })) } catch { /* ignore */ }
  }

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
      // Refresh the vocabulary AFTER the save so the BFF has had a chance to
      // persist the new category — that way every other dropdown picks it up.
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

  return (
    <Modal open={open} onClose={onClose} title={initial ? 'Edit Expense' : 'Add Expense'}>
      <FormField label="Date">
        <PInput type="date" value={form.date} onChange={e => set('date', e.target.value)} />
      </FormField>

      <FormField label="Description">
        <div style={{ position: 'relative' }}>
          <PInput value={form.description} onChange={e => { set('description', e.target.value); fetchSuggestions(e.target.value) }}
            placeholder="e.g. Swiggy lunch order" />
          {suggestions.length > 0 && (
            <div style={{ position: 'absolute', background: '#fff', border: '1px solid #e2dce6', borderRadius: 10, zIndex: 10, width: '100%', top: '105%', boxShadow: '0 8px 24px rgba(0,0,0,0.10)' }}>
              {suggestions.map(s => (
                <div key={s} onClick={() => { set('description', s); setSuggestions([]) }}
                  style={{ padding: '9px 14px', cursor: 'pointer', fontSize: 13, color: '#18142E' }}
                  onMouseEnter={e => e.currentTarget.style.background = '#faf8f5'}
                  onMouseLeave={e => e.currentTarget.style.background = '#fff'}
                >{s}</div>
              ))}
            </div>
          )}
        </div>
      </FormField>

      <div style={{ display: 'grid', gridTemplateColumns: addingCat ? '1fr' : '1fr 1fr', gap: 14 }}>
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
                { value: '', label: 'Select…' },
                ...[...categories, ...extraCats].map(c => ({ value: c, label: c })),
                { value: ADD_NEW_SENTINEL, label: '+ Add category…' },
              ]}
            />
          )}
        </FormField>
        <FormField label="Amount (₹)">
          <PInput type="number" value={form.amount} onChange={e => set('amount', e.target.value)} placeholder="0" />
        </FormField>
      </div>

      <FormField label="Payment Mode">
        <PSelect value={form.payment_mode} onChange={e => set('payment_mode', e.target.value)} options={paymentModes} />
      </FormField>

      <div style={{ display: 'flex', gap: 16, marginBottom: 16 }}>
        <label style={{ fontSize: 13, display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer', color: '#18142E', fontWeight: 500 }}>
          <input type="checkbox" checked={form.is_credit} onChange={e => set('is_credit', e.target.checked)} />
          Credit transaction
        </label>
        <label style={{ fontSize: 13, display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer', color: '#18142E', fontWeight: 500 }}>
          <input type="checkbox" checked={form.is_loan} onChange={e => set('is_loan', e.target.checked)} />
          Track as loan
        </label>
      </div>

      {form.is_loan && (
        <FormField label="Person">
          <PInput value={form.loan_person} onChange={e => set('loan_person', e.target.value)} placeholder="Name" />
        </FormField>
      )}

      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 6 }}>
        <Btn variant="ghost2" onClick={onClose}>Cancel</Btn>
        <Btn onClick={handleSave} disabled={!valid || pending}>{pending ? 'Saving…' : initial ? 'Update' : 'Add Expense'}</Btn>
      </div>
    </Modal>
  )
}
