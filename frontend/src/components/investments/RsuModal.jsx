import { useState, useEffect } from 'react'
import { Modal, FormField, PInput, Btn } from '../ui.jsx'

const blank = () => ({ symbol: '', quantity: '', vest_price: '', vest_date: new Date().toISOString().slice(0, 10), notes: '' })

// One RSU vest lot. The ₹ cost basis is computed server-side from the vest
// price × USD/INR on the vest date.
export function RsuModal({ open, onClose, onSave, lot }) {
  const [f, setF] = useState(blank)
  const [pending, setPending] = useState(false)
  const set = (k, v) => setF(x => ({ ...x, [k]: v }))
  useEffect(() => {
    if (!open) return
    setF(lot ? { symbol: lot.symbol, quantity: String(lot.quantity), vest_price: String(lot.vest_price), vest_date: lot.vest_date, notes: lot.notes ?? '' } : blank())
  }, [open, lot])

  const valid = /^[A-Za-z][A-Za-z.-]{0,11}$/.test(f.symbol.trim()) && +f.quantity > 0 && +f.vest_price > 0 && f.vest_date
  const save = async () => {
    if (!valid || pending) return
    setPending(true)
    try {
      await onSave({ symbol: f.symbol.trim().toUpperCase(), quantity: +f.quantity, vest_price: +f.vest_price, vest_date: f.vest_date, notes: f.notes.trim() || null })
      onClose()
    } finally { setPending(false) }
  }

  return (
    <Modal open={open} onClose={onClose} title={lot ? 'Edit RSU vest' : 'Add RSU vest'}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <FormField label="Ticker (NASDAQ / NYSE) *">
          <PInput value={f.symbol} onChange={e => set('symbol', e.target.value.toUpperCase())} placeholder="e.g. ENPH" autoFocus />
        </FormField>
        <FormField label="Quantity vested *">
          <PInput type="number" value={f.quantity} onChange={e => set('quantity', e.target.value)} placeholder="e.g. 40" />
        </FormField>
        <FormField label="Vesting price (USD) *">
          <PInput type="number" value={f.vest_price} onChange={e => set('vest_price', e.target.value)} placeholder="e.g. 32.50" />
        </FormField>
        <FormField label="Vest date *">
          <PInput type="date" value={f.vest_date} onChange={e => set('vest_date', e.target.value)} />
        </FormField>
      </div>
      <FormField label="Notes">
        <PInput value={f.notes} onChange={e => set('notes', e.target.value)} placeholder="optional" />
      </FormField>
      <div style={{ fontSize: 12, color: 'var(--text-2)', marginTop: -4 }}>
        Your ₹ cost uses the USD/INR rate on the vest date. Live value uses today's price and rate.
      </div>
      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
        <Btn variant="ghost2" onClick={onClose}>Cancel</Btn>
        <Btn onClick={save} disabled={!valid || pending}>{pending ? 'Saving…' : lot ? 'Save' : 'Add vest'}</Btn>
      </div>
    </Modal>
  )
}
