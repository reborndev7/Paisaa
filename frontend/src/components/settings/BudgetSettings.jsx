import { useState, useEffect } from 'react'
import { Icon } from '../icons.jsx'
import { get, post, del } from '../../api/client.js'
import { fmtINR } from '../../utils/formatters.js'
import { toast } from '../../hooks/useToast.js'

const DEFAULT_CATEGORIES = [
  'Eve Snacks','Lunch','Grocery','Rent','Bills','Travel','Trip',
  'Investments','Credit Card Bill','For Me','For Others','Family',
  'Date','Petrol','Misc','Loan','ATM Withdrawl','House Building',
]

export function BudgetSettings() {
  const [budgets, setBudgets] = useState([])
  const [form, setForm] = useState({ category: '', monthly_limit: '', alert_pct: 80 })

  const load = async () => {
    try { setBudgets(await get('/budgets')) } catch { /* ignore */ }
  }

  useEffect(() => { load() }, [])

  const save = async (e) => {
    e.preventDefault()
    try {
      await post('/budgets', { ...form, monthly_limit: parseFloat(form.monthly_limit), alert_pct: parseInt(form.alert_pct) })
      toast('Budget saved', 'success')
      setForm({ category: '', monthly_limit: '', alert_pct: 80 })
      load()
    } catch (e) { toast(e.message, 'error') }
  }

  const remove = async (id) => {
    try { await del(`/budgets/${id}`); toast('Budget removed', 'success'); load() }
    catch (e) { toast(e.message, 'error') }
  }

  return (
    <div className="card" style={{ padding: '20px' }}>
      <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 16 }}>Budget Limits</div>
      <form onSubmit={save} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 20, alignItems: 'flex-end' }}>
        <select value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))} required
          style={{ padding: '8px 10px', fontSize: 13 }}>
          <option value="">Select category</option>
          {DEFAULT_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <input type="number" placeholder="Monthly limit (₹)" value={form.monthly_limit}
          onChange={e => setForm(f => ({ ...f, monthly_limit: e.target.value }))} required
          style={{ padding: '8px 10px', fontSize: 13, width: 180 }} />
        <input type="number" placeholder="Alert %" min={1} max={100} value={form.alert_pct}
          onChange={e => setForm(f => ({ ...f, alert_pct: e.target.value }))}
          style={{ padding: '8px 10px', fontSize: 13, width: 80 }} />
        <button className="btn-primary" type="submit" style={{ padding: '8px 18px' }}>Save</button>
      </form>

      {budgets.length > 0 && (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ background: 'var(--surface-2)' }}>
              {['Category', 'Monthly Limit', 'Alert %', ''].map(h => (
                <th key={h} style={{ padding: '9px 14px', textAlign: 'left', fontWeight: 600, fontSize: 12, color: 'var(--text-2)', borderBottom: '1px solid var(--border)' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {budgets.map(b => (
              <tr key={b.id} style={{ borderBottom: '1px solid var(--border)' }}>
                <td style={{ padding: '9px 14px' }}>{b.category}</td>
                <td style={{ padding: '9px 14px', fontFamily: 'JetBrains Mono, monospace' }}>{fmtINR(b.monthly_limit)}</td>
                <td style={{ padding: '9px 14px' }}>{b.alert_pct}%</td>
                <td style={{ padding: '9px 14px' }}>
                  <button onClick={() => remove(b.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--danger)', display: 'grid', placeItems: 'center' }} aria-label="Remove budget"><Icon.trash size={16} color="var(--danger)" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
