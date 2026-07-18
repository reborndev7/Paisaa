import { useState, useEffect } from 'react'
import { Modal, FormField, PInput, Btn } from '../ui.jsx'
import { AmountInput } from '../../components/AmountInput.jsx'
import { post, put, del, get } from '../../api/client.js'
import { fmtINR } from '../../utils/formatters.js'

export function SelfTransferModal({ open, onClose, onSaved, initial }) {
  const today = new Date().toISOString().slice(0, 10)
  const [form, setForm] = useState({ date: today, amount: '', description: 'HDFC to SBI Transfer' })
  const [pending, setPending] = useState(false)
  const [sbiBal, setSbiBal] = useState(null)

  useEffect(() => {
    if (open) {
      if (initial) {
        setForm({ date: initial.date, amount: String(initial.amount), description: initial.description })
      } else {
        setForm({ date: today, amount: '', description: 'HDFC to SBI Transfer' })
      }
      get('/self-transfers/sbi-balance').then(setSbiBal).catch(() => {})
    }
  }, [open, initial])

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const valid = form.date && +form.amount > 0

  const handleSave = async () => {
    if (!valid || pending) return
    setPending(true)
    try {
      const payload = { date: form.date, amount: parseFloat(form.amount), description: form.description || 'HDFC to SBI Transfer' }
      if (initial) {
        await put(`/self-transfers/${initial.id}`, payload)
      } else {
        await post('/self-transfers', payload)
      }
      onSaved?.()
      onClose()
    } catch (err) {
      console.error('[SelfTransferModal] Save failed:', err)
    } finally {
      setPending(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={initial ? 'Edit Self Transfer' : 'Log Self Transfer'}>
      {/* Info banner */}
      <div style={{
        background: 'linear-gradient(135deg, #e8f4fd 0%, #dff0fb 100%)',
        border: '1px solid #b3d9f5',
        borderRadius: 12,
        padding: '12px 16px',
        marginBottom: 16,
        display: 'flex',
        alignItems: 'center',
        gap: 10,
      }}>
        <span style={{ fontSize: 18 }}>🔄</span>
        <div>
          <div style={{ fontSize: 13, fontWeight: 600, color: '#1a5c8a' }}>HDFC → SBI Bank Transfer</div>
          {sbiBal && (
            <div style={{ fontSize: 12, color: '#3a7ca5', marginTop: 2 }}>
              Current SBI balance: <strong>{fmtINR(sbiBal.current_balance)}</strong>
              <span style={{ color: '#6b9ab8', marginLeft: 6 }}>
                (Initial {fmtINR(sbiBal.initial_balance)}
                {sbiBal.transfers_in > 0 && ` + ${fmtINR(sbiBal.transfers_in)} transfers`}
                {sbiBal.income_in > 0 && ` + ${fmtINR(sbiBal.income_in)} income`}
                {sbiBal.expenses_out > 0 && ` − ${fmtINR(sbiBal.expenses_out)} spent`}
              </span>
            </div>
          )}
        </div>
      </div>

      <FormField label="Date">
        <PInput type="date" value={form.date} onChange={e => set('date', e.target.value)} />
      </FormField>

      <FormField label="Amount (₹)">
        <AmountInput value={form.amount} onChange={e => set('amount', e.target.value)} />
      </FormField>

      <FormField label="Description">
        <PInput value={form.description} onChange={e => set('description', e.target.value)} placeholder="HDFC to SBI Transfer" />
      </FormField>

      <div style={{ background: 'var(--surface-2)', borderRadius: 10, padding: '10px 14px', marginBottom: 16, fontSize: 12, color: 'var(--text-2)' }}>
        <strong style={{ color: 'var(--text)' }}>Note:</strong> This transfer will reduce your HDFC balance and increase your SBI balance by the same amount.
      </div>

      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 6 }}>
        <Btn variant="ghost2" onClick={onClose}>Cancel</Btn>
        <Btn onClick={handleSave} disabled={!valid || pending} style={{ background: 'linear-gradient(135deg, #1a7bbf 0%, #2496d8 100%)' }}>
          {pending ? 'Saving…' : initial ? 'Update Transfer' : 'Log Transfer'}
        </Btn>
      </div>
    </Modal>
  )
}

export function useSelfTransfers() {
  const [rows, setRows] = useState([])
  const [sbiBal, setSbiBal] = useState(null)

  const refresh = () => {
    get('/self-transfers').then(d => setRows(d.rows ?? [])).catch(() => {})
    get('/self-transfers/sbi-balance').then(setSbiBal).catch(() => {})
  }

  useEffect(() => { refresh() }, [])

  const deleteTransfer = async (id) => {
    await del(`/self-transfers/${id}`)
    refresh()
  }

  return { rows, sbiBal, refresh, deleteTransfer }
}
