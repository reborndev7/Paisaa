import { useState } from 'react'
import { Modal, FormField, PInput, Btn } from '../ui.jsx'

export function AddStockModal({ open, onClose, onSave }) {
  const [form, setForm] = useState({ symbol: '', quantity: '', avg_buy_price: '', buy_date: '', notes: '' })
  const [pending, setPending] = useState(false)
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const valid = form.symbol.trim() && +form.quantity > 0 && +form.avg_buy_price > 0

  const handleSave = async () => {
    if (!valid || pending) return
    setPending(true)
    try {
      await onSave({ ...form, quantity: parseFloat(form.quantity), avg_buy_price: parseFloat(form.avg_buy_price) })
      onClose()
    } finally { setPending(false) }
  }

  return (
    <Modal open={open} onClose={onClose} title="Add Stock Holding">
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <FormField label="Symbol (NSE) *">
          <PInput value={form.symbol} onChange={e => set('symbol', e.target.value.toUpperCase())} placeholder="e.g. RELIANCE" />
        </FormField>
        <FormField label="Quantity *">
          <PInput type="number" value={form.quantity} onChange={e => set('quantity', e.target.value)} placeholder="10" />
        </FormField>
        <FormField label="Avg Buy Price (₹) *">
          <PInput type="number" value={form.avg_buy_price} onChange={e => set('avg_buy_price', e.target.value)} placeholder="0" />
        </FormField>
        <FormField label="Buy Date">
          <PInput type="date" value={form.buy_date} onChange={e => set('buy_date', e.target.value)} />
        </FormField>
      </div>
      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 6 }}>
        <Btn variant="ghost2" onClick={onClose}>Cancel</Btn>
        <Btn onClick={handleSave} disabled={!valid || pending}>{pending ? 'Adding…' : 'Add Stock'}</Btn>
      </div>
    </Modal>
  )
}
