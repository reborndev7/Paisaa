import { useState, useEffect } from 'react'
import { Modal, FormField, PInput, PSelect, Btn } from '../ui.jsx'
import { DEBT_TYPES } from '../../utils/wealth.js'

const TYPE_OPTS = DEBT_TYPES.map(t => ({ value: t, label: t }))
const blank = { name: '', bank: '', instrument: 'FD', invested: '', current_value: '', expected_return: '', maturity_date: '' }

export function DebtHoldingModal({ open, onClose, onSave, asset }) {
  const [form, setForm] = useState(blank)
  const [pending, setPending] = useState(false)
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  useEffect(() => {
    if (!open) return
    if (asset) setForm({
      name: asset.name,
      bank: asset.meta?.bank ?? '',
      instrument: asset.meta?.instrument ?? 'FD',
      invested: asset.invested ?? '',
      current_value: asset.current_value ?? '',
      expected_return: asset.expected_return ?? '',
      maturity_date: asset.maturity_date ?? '',
    })
    else setForm(blank)
  }, [open, asset])

  const valid = form.name.trim() && form.current_value !== '' && +form.current_value >= 0
  const num = (v) => (v === '' || v == null ? null : parseFloat(v))

  const handleSave = async () => {
    if (!valid || pending) return
    setPending(true)
    try {
      await onSave({
        kind: 'fd',
        name: form.name.trim(),
        invested: num(form.invested),
        current_value: parseFloat(form.current_value),
        expected_return: num(form.expected_return),
        maturity_date: form.maturity_date || null,
        meta: { bucket: 'debt', counts: true, bank: form.bank.trim() || null, instrument: form.instrument },
      })
      onClose()
    } finally { setPending(false) }
  }

  return (
    <Modal open={open} onClose={onClose} title={asset ? 'Edit Debt Holding' : 'Add Debt Holding'}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <FormField label="Name *">
          <PInput value={form.name} onChange={e => set('name', e.target.value)} placeholder="e.g. PNB Fixed Deposit" />
        </FormField>
        <FormField label="Bank / institution">
          <PInput value={form.bank} onChange={e => set('bank', e.target.value)} placeholder="e.g. Punjab National Bank" />
        </FormField>
        <FormField label="Type">
          <PSelect value={form.instrument} onChange={e => set('instrument', e.target.value)} options={TYPE_OPTS} />
        </FormField>
        <FormField label="Interest rate (%)">
          <PInput type="number" value={form.expected_return} onChange={e => set('expected_return', e.target.value)} placeholder="e.g. 7.1" />
        </FormField>
        <FormField label="Invested (₹)">
          <PInput type="number" value={form.invested} onChange={e => set('invested', e.target.value)} placeholder="0" />
        </FormField>
        <FormField label="Current value (₹) *">
          <PInput type="number" value={form.current_value} onChange={e => set('current_value', e.target.value)} placeholder="0" />
        </FormField>
        <FormField label="Maturity date">
          <PInput type="date" value={form.maturity_date} onChange={e => set('maturity_date', e.target.value)} />
        </FormField>
      </div>
      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 18 }}>
        <Btn variant="ghost2" onClick={onClose}>Cancel</Btn>
        <Btn onClick={handleSave} disabled={!valid || pending}>{pending ? 'Saving…' : (asset ? 'Save' : 'Add Holding')}</Btn>
      </div>
    </Modal>
  )
}
