import { useState, useEffect } from 'react'
import { Modal, FormField, PInput, Btn } from '../ui.jsx'

const Group = ({ title, children }) => (
  <div style={{ marginTop: 18 }}>
    <div className="mono" style={{ fontSize: 10, fontWeight: 600, letterSpacing: '0.2em', textTransform: 'uppercase', color: 'var(--text-2)', marginBottom: 10 }}>{title}</div>
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>{children}</div>
  </div>
)

export function PlanModal({ open, onClose, onSave, plan }) {
  const [f, setF] = useState(plan)
  const [pending, setPending] = useState(false)
  useEffect(() => { if (open) setF(plan) }, [open, plan])
  if (!f) return null
  const set = (k, v) => setF(p => ({ ...p, [k]: v }))
  const n = (k) => ({ type: 'number', value: f[k], onChange: e => set(k, e.target.value) })

  const allocSum = +f.target_equity_pct + +f.target_debt_pct + +f.target_gold_pct
  const allocOk = Math.abs(allocSum - 100) < 0.5

  const handleSave = async () => {
    if (pending || !allocOk || !f.goal_name?.trim()) return
    setPending(true)
    try {
      const months = f.months ? +f.months : (f.goal_age - f.current_age) * 12
      await onSave({
        goal_name: f.goal_name.trim(),
        target_corpus: +f.target_corpus, start_month: f.start_month, months,
        current_age: +f.current_age, goal_age: +f.goal_age,
        stepup_pct: +f.stepup_pct, inflation_pct: +f.inflation_pct,
        equity_return: +f.equity_return, debt_return: +f.debt_return, gold_return: +f.gold_return,
        stress_equity: +f.stress_equity,
        sip_equity: +f.sip_equity, sip_debt: +f.sip_debt, sip_gold: +f.sip_gold,
        target_equity_pct: +f.target_equity_pct, target_debt_pct: +f.target_debt_pct, target_gold_pct: +f.target_gold_pct,
      })
      onClose()
    } finally { setPending(false) }
  }

  return (
    <Modal open={open} onClose={onClose} title="Edit Goal Plan" width={640} maxHeight="86vh">
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 12 }}>
        <FormField label="Goal name"><PInput value={f.goal_name} onChange={e => set('goal_name', e.target.value)} /></FormField>
        <FormField label="Target corpus (₹)"><PInput {...n('target_corpus')} /></FormField>
        <FormField label="Start month"><PInput value={f.start_month} onChange={e => set('start_month', e.target.value)} placeholder="2026-11" /></FormField>
      </div>

      <Group title="Timeline">
        <FormField label="Current age"><PInput {...n('current_age')} /></FormField>
        <FormField label="Goal age"><PInput {...n('goal_age')} /></FormField>
        <FormField label="Months"><PInput {...n('months')} /></FormField>
      </Group>

      <Group title="Year-1 monthly SIP (₹)">
        <FormField label="Equity"><PInput {...n('sip_equity')} /></FormField>
        <FormField label="Debt"><PInput {...n('sip_debt')} /></FormField>
        <FormField label="Gold"><PInput {...n('sip_gold')} /></FormField>
      </Group>

      <Group title="Return assumptions (% / yr)">
        <FormField label="Equity"><PInput {...n('equity_return')} /></FormField>
        <FormField label="Debt"><PInput {...n('debt_return')} /></FormField>
        <FormField label="Gold"><PInput {...n('gold_return')} /></FormField>
        <FormField label="Equity (stress)"><PInput {...n('stress_equity')} /></FormField>
        <FormField label="Step-up / yr"><PInput {...n('stepup_pct')} /></FormField>
        <FormField label="Inflation"><PInput {...n('inflation_pct')} /></FormField>
      </Group>

      <Group title="Target allocation (%)">
        <FormField label="Equity"><PInput {...n('target_equity_pct')} /></FormField>
        <FormField label="Debt"><PInput {...n('target_debt_pct')} /></FormField>
        <FormField label="Gold"><PInput {...n('target_gold_pct')} /></FormField>
      </Group>
      {!allocOk && (
        <div style={{ marginTop: 8, fontSize: 12.5, color: 'var(--danger)' }}>
          Allocation must sum to 100% (now {allocSum}%).
        </div>
      )}

      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
        <Btn variant="ghost2" onClick={onClose}>Cancel</Btn>
        <Btn onClick={handleSave} disabled={pending || !allocOk}>{pending ? 'Saving…' : 'Save Plan'}</Btn>
      </div>
    </Modal>
  )
}
