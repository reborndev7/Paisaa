import { useEffect, useState } from 'react'
import { Modal, FormField, PInput, Btn } from '../ui.jsx'

const empty = {
  fund_name:     '',
  amc:           '',
  folio_no:      '',
  units:         '',
  nav:           '',
  invested_amt:  '',
}

export function AddMfModal({ open, onClose, onSave }) {
  const [form, setForm] = useState(empty)
  const [busy, setBusy] = useState(false)
  const [err,  setErr]  = useState(null)

  useEffect(() => { if (!open) { setForm(empty); setErr(null); setBusy(false) } }, [open])
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const valid = form.fund_name.trim() && parseFloat(form.units) > 0

  const submit = async () => {
    if (!valid) return
    setBusy(true); setErr(null)
    try {
      const u = parseFloat(form.units)
      const nav = parseFloat(form.nav)
      const inv = parseFloat(form.invested_amt)
      const body = {
        fund_name:     form.fund_name.trim(),
        amc:           form.amc.trim() || null,
        folio_no:      form.folio_no.trim() || null,
        units:         u,
        nav:           isNaN(nav) ? null : nav,
        invested_amt:  isNaN(inv) ? null : inv,
        current_value: isNaN(nav) ? null : u * nav,
      }
      await onSave(body)
      onClose()
    } catch (e) {
      setErr(e.message || 'Failed to add fund.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Add a mutual fund" width={460}>
      <div style={{ marginTop: -6, marginBottom: 16, fontSize: 13, color: 'var(--text-2)', lineHeight: 1.55 }}>
        Add a fund manually. For bulk imports use <strong>Import from Groww</strong> — folio numbers and
        XIRR come through automatically.
      </div>

      <FormField label="Fund name">
        <PInput value={form.fund_name} onChange={e => set('fund_name', e.target.value)}
          placeholder="e.g. Parag Parikh Flexi Cap Fund" />
      </FormField>
      <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 14 }}>
        <FormField label="AMC (optional)">
          <PInput value={form.amc} onChange={e => set('amc', e.target.value)} placeholder="e.g. PPFAS Mutual Fund" />
        </FormField>
        <FormField label="Folio no (optional)">
          <PInput value={form.folio_no} onChange={e => set('folio_no', e.target.value)} placeholder="49890409" />
        </FormField>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14 }}>
        <FormField label="Units">
          <PInput type="number" value={form.units} onChange={e => set('units', e.target.value)} placeholder="0" />
        </FormField>
        <FormField label="NAV">
          <PInput type="number" value={form.nav} onChange={e => set('nav', e.target.value)} placeholder="0" />
        </FormField>
        <FormField label="Invested ₹">
          <PInput type="number" value={form.invested_amt} onChange={e => set('invested_amt', e.target.value)} placeholder="0" />
        </FormField>
      </div>

      {err && (
        <div style={{
          marginTop: 8, background: 'var(--danger-light)', border: '1px solid rgba(224,77,107,0.30)',
          borderRadius: 10, padding: '8px 12px', fontSize: 13, color: 'var(--danger)', fontWeight: 600,
        }}>{err}</div>
      )}

      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
        <Btn variant="ghost2" onClick={onClose} disabled={busy}>Cancel</Btn>
        <Btn onClick={submit} disabled={busy || !valid}>
          {busy ? 'Adding…' : 'Add fund'}
        </Btn>
      </div>
    </Modal>
  )
}
