import { useState, useEffect } from 'react'
import { Modal, FormField, PInput, PSelect, Btn } from '../ui.jsx'
import { DEBT_TYPES, COMPOUND_FREQ, fdValue } from '../../utils/wealth.js'
import { fmtINR } from '../../utils/formatters.js'

const TYPE_OPTS = DEBT_TYPES.map(t => ({ value: t, label: t }))
const FREQ_OPTS = Object.keys(COMPOUND_FREQ).map(f => ({ value: f, label: f }))
const todayISO = () => new Date().toISOString().slice(0, 10)
const blank = { name: '', bank: '', instrument: 'FD', invested: '', current_value: '', expected_return: '', compounding: 'Quarterly', start_date: todayISO(), maturity_date: '' }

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
      compounding: asset.meta?.compounding ?? 'Quarterly',
      start_date: asset.meta?.start_date ?? todayISO(),
      maturity_date: asset.maturity_date ?? '',
    })
    else setForm(blank)
  }, [open, asset])

  const isFd = form.instrument === 'FD'
  const num = (v) => (v === '' || v == null ? null : parseFloat(v))

  // For FDs, current + maturity value are computed from the compounding inputs.
  const computedNow = isFd ? fdValue(num(form.invested), num(form.expected_return), form.compounding, form.start_date, todayISO()) : null
  const computedMat = isFd ? fdValue(num(form.invested), num(form.expected_return), form.compounding, form.start_date, form.maturity_date) : null

  const valid = form.name.trim() && (isFd
    ? (+form.invested > 0 && form.expected_return !== '' && form.start_date)
    : (form.current_value !== '' && +form.current_value >= 0))

  const handleSave = async () => {
    if (!valid || pending) return
    setPending(true)
    try {
      const current_value = isFd
        ? Math.round((computedNow ?? num(form.invested) ?? 0) * 100) / 100
        : parseFloat(form.current_value)
      await onSave({
        kind: 'fd',
        name: form.name.trim(),
        invested: num(form.invested),
        current_value,
        expected_return: num(form.expected_return),
        maturity_date: form.maturity_date || null,
        meta: {
          bucket: 'debt', counts: true,
          bank: form.bank.trim() || null,
          instrument: form.instrument,
          ...(isFd ? { compounding: form.compounding, start_date: form.start_date } : {}),
        },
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
        <FormField label={isFd ? 'Interest rate (%) *' : 'Interest rate (%)'}>
          <PInput type="number" value={form.expected_return} onChange={e => set('expected_return', e.target.value)} placeholder="e.g. 7.1" />
        </FormField>
        <FormField label={isFd ? 'Principal invested (₹) *' : 'Invested (₹)'}>
          <PInput type="number" value={form.invested} onChange={e => set('invested', e.target.value)} placeholder="0" />
        </FormField>
        {isFd ? (
          <FormField label="Compounding">
            <PSelect value={form.compounding} onChange={e => set('compounding', e.target.value)} options={FREQ_OPTS} />
          </FormField>
        ) : (
          <FormField label="Current value (₹) *">
            <PInput type="number" value={form.current_value} onChange={e => set('current_value', e.target.value)} placeholder="0" />
          </FormField>
        )}
        {isFd && (
          <FormField label="Start date *">
            <PInput type="date" value={form.start_date} onChange={e => set('start_date', e.target.value)} />
          </FormField>
        )}
        <FormField label="Maturity date">
          <PInput type="date" value={form.maturity_date} onChange={e => set('maturity_date', e.target.value)} />
        </FormField>
      </div>

      {isFd && (computedNow != null || computedMat != null) && (
        <div style={{ marginTop: 14, display: 'flex', gap: 24, padding: '12px 16px', background: 'var(--accent-light)', borderRadius: 12 }}>
          <div>
            <div style={{ fontSize: 11.5, color: 'var(--text-2)' }}>Current value (computed)</div>
            <div className="font-display" style={{ fontSize: 20, fontWeight: 800, color: 'var(--accent-deep)' }}>{computedNow != null ? fmtINR(computedNow) : '—'}</div>
          </div>
          <div>
            <div style={{ fontSize: 11.5, color: 'var(--text-2)' }}>Value at maturity</div>
            <div className="font-display" style={{ fontSize: 20, fontWeight: 800, color: 'var(--text)' }}>{computedMat != null ? fmtINR(computedMat) : '—'}</div>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 18 }}>
        <Btn variant="ghost2" onClick={onClose}>Cancel</Btn>
        <Btn onClick={handleSave} disabled={!valid || pending}>{pending ? 'Saving…' : (asset ? 'Save' : 'Add Holding')}</Btn>
      </div>
    </Modal>
  )
}
