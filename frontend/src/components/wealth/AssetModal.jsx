import { useState, useEffect } from 'react'
import { Modal, FormField, PInput, PSelect, Btn } from '../ui.jsx'
import { ASSET_KINDS, ALL_BUCKETS, KIND_META, BUCKET_META, bucketOf, countsToGoal } from '../../utils/wealth.js'

const KIND_OPTS   = ASSET_KINDS.map(k => ({ value: k, label: `${KIND_META[k].emoji}  ${KIND_META[k].label}` }))
const BUCKET_OPTS = ALL_BUCKETS.map(b => ({ value: b, label: `${BUCKET_META[b].emoji}  ${BUCKET_META[b].label}` }))

const blank = { kind: 'fd', name: '', current_value: '', invested: '', monthly_contribution: '', expected_return: '', maturity_date: '', bucket: 'debt', counts: true, note: '' }

export function AssetModal({ open, onClose, onSave, asset, preset }) {
  const [form, setForm] = useState(blank)
  const [pending, setPending] = useState(false)
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  useEffect(() => {
    if (!open) return
    if (asset) setForm({
      kind: asset.kind, name: asset.name,
      current_value: asset.current_value ?? '', invested: asset.invested ?? '',
      monthly_contribution: asset.monthly_contribution ?? '', expected_return: asset.expected_return ?? '',
      maturity_date: asset.maturity_date ?? '',
      bucket: bucketOf(asset), counts: countsToGoal(asset), note: asset.meta?.note ?? '',
    })
    else setForm({ ...blank, ...(preset || {}) })
  }, [open, asset])  // eslint-disable-line react-hooks/exhaustive-deps

  // When kind changes, follow its default bucket + counts (unless editing).
  const onKind = (k) => setForm(f => ({ ...f, kind: k, bucket: KIND_META[k].bucket, counts: KIND_META[k].counts }))

  const valid = form.name.trim() && form.current_value !== '' && +form.current_value >= 0
  const num = (v) => (v === '' || v == null ? null : parseFloat(v))

  const handleSave = async () => {
    if (!valid || pending) return
    setPending(true)
    try {
      await onSave({
        kind: form.kind, name: form.name.trim(),
        current_value: parseFloat(form.current_value),
        invested: num(form.invested),
        monthly_contribution: num(form.monthly_contribution),
        expected_return: num(form.expected_return),
        maturity_date: form.maturity_date || null,
        meta: { bucket: form.bucket, counts: !!form.counts, ...(form.note ? { note: form.note } : {}) },
      })
      onClose()
    } finally { setPending(false) }
  }

  return (
    <Modal open={open} onClose={onClose} title={asset ? 'Edit Holding' : 'Add Holding'}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <FormField label="Type">
          <PSelect value={form.kind} onChange={e => onKind(e.target.value)} options={KIND_OPTS} />
        </FormField>
        <FormField label="Name *">
          <PInput value={form.name} onChange={e => set('name', e.target.value)} placeholder="e.g. SBI FD 2028" />
        </FormField>
        <FormField label="Current value (₹) *">
          <PInput type="number" value={form.current_value} onChange={e => set('current_value', e.target.value)} placeholder="0" />
        </FormField>
        <FormField label="Invested (₹)">
          <PInput type="number" value={form.invested} onChange={e => set('invested', e.target.value)} placeholder="optional" />
        </FormField>
        <FormField label="Monthly contribution (₹)">
          <PInput type="number" value={form.monthly_contribution} onChange={e => set('monthly_contribution', e.target.value)} placeholder="optional" />
        </FormField>
        <FormField label="Expected return (%)">
          <PInput type="number" value={form.expected_return} onChange={e => set('expected_return', e.target.value)} placeholder="optional" />
        </FormField>
        <FormField label="Bucket">
          <PSelect value={form.bucket} onChange={e => set('bucket', e.target.value)} options={BUCKET_OPTS} />
        </FormField>
        <FormField label="Maturity date">
          <PInput type="date" value={form.maturity_date} onChange={e => set('maturity_date', e.target.value)} />
        </FormField>
      </div>

      <label style={{ display: 'flex', alignItems: 'center', gap: 9, marginTop: 14, cursor: 'pointer', fontSize: 14, color: 'var(--text)' }}>
        <input type="checkbox" checked={form.counts} onChange={e => set('counts', e.target.checked)} style={{ width: 16, height: 16, accentColor: 'var(--accent)' }} />
        Counts toward the ₹1 Cr goal corpus
      </label>

      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 18 }}>
        <Btn variant="ghost2" onClick={onClose}>Cancel</Btn>
        <Btn onClick={handleSave} disabled={!valid || pending}>{pending ? 'Saving…' : (asset ? 'Save' : 'Add Holding')}</Btn>
      </div>
    </Modal>
  )
}
