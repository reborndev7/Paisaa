import { useEffect, useState } from 'react'
import { get, post, del, put } from '../api/client.js'
import { fmtINR, fmtMonthKey } from '../utils/formatters.js'
import { Card, CardTitle, Badge, FormField, PInput, PSelect, ProgressBar, Btn } from '../components/ui.jsx'
import { ImportExport } from '../components/settings/ImportExport.jsx'
import { useVocabulary } from '../hooks/useVocabulary.js'
import { PageHero, SectionHeader } from '../components/PageHero.jsx'

// ── Ollama / AI Status ────────────────────────────────────────────────────────
function AIStatus() {
  const [online, setOnline] = useState(null)

  useEffect(() => {
    const check = async () => {
      try { const d = await get('/ai/ping'); setOnline(d.ok) }
      catch { setOnline(false) }
    }
    check()
    const id = setInterval(check, 5000)
    return () => clearInterval(id)
  }, [])

  return (
    <Card style={{ marginBottom: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{ width: 36, height: 36, borderRadius: 10, background: 'linear-gradient(135deg,#4B6AE0,#8BA8FA)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><circle cx="8" cy="8" r="7" stroke="#fff" strokeWidth="1.5"/><path d="M5 8h6M8 5v6" stroke="#fff" strokeWidth="1.5" strokeLinecap="round"/></svg>
        </div>
        <div style={{ flex: 1 }}>
          <div className="font-display" style={{ fontWeight: 800, fontSize: 16, color: 'var(--text)', letterSpacing: '-0.022em' }}>Qwen3 · 14B</div>
          <div style={{ fontSize: 12, color: 'var(--text-2)' }}>localhost:11434 · falls back to qwen3-vl:8b → gemma3:4b</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: online ? '#F0FDF8' : '#FFF0F0', border: `1px solid ${online ? '#A7F3D0' : '#FECDD3'}`, borderRadius: 999, padding: '5px 14px' }}>
          <div style={{ width: 7, height: 7, borderRadius: '50%', background: online ? '#3A9580' : '#D85070', animation: online ? 'paisaaPulse 2s infinite' : 'none' }} />
          <span style={{ fontSize: 12, fontWeight: 700, color: online ? '#3A9580' : '#D85070' }}>
            {online === null ? 'Checking…' : online ? 'Online' : 'Offline'}
          </span>
        </div>
        {online === false && (
          <span style={{ fontSize: 12, color: '#8B82A8' }}>Run: <code style={{ background: '#f2eff0', padding: '2px 6px', borderRadius: 5, fontSize: 11 }}>ollama serve</code></span>
        )}
      </div>
    </Card>
  )
}

// ── Budget Settings ───────────────────────────────────────────────────────────
function BudgetSection() {
  const [budgets, setBudgets] = useState([])
  const [form, setForm] = useState({ category: '', monthly_limit: '', alert_pct: 80 })
  const { categories } = useVocabulary()

  const load = () => { get('/budgets').then(setBudgets).catch(() => {}) }
  useEffect(() => { load() }, [])

  const save = async () => {
    if (!form.category || !form.monthly_limit) return
    await post('/budgets', { ...form, monthly_limit: parseFloat(form.monthly_limit), alert_pct: parseInt(form.alert_pct) })
    setForm({ category: '', monthly_limit: '', alert_pct: 80 })
    load()
  }

  const remove = async (id) => { await del(`/budgets/${id}`); load() }

  return (
    <Card>
      <CardTitle action={<span style={{ fontSize: 12, color: '#8B82A8' }}>Active limits</span>}>Monthly Budgets</CardTitle>

      {/* Existing budgets */}
      {budgets.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 20 }}>
          {budgets.map(b => {
            const pct = b.alert_pct ?? 80
            return (
              <div key={b.id} style={{ background: '#faf8f5', borderRadius: 12, padding: '14px 16px', border: '1px solid #e2dce6' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <Badge category={b.category} size="lg" />
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontFamily: "'Bricolage Grotesque Variable',sans-serif", fontWeight: 700, fontSize: 14, color: '#18142E' }}>{fmtINR(b.monthly_limit)}</span>
                    <span style={{ fontSize: 12, color: '#8B82A8' }}>· alert at {pct}%</span>
                    <button onClick={() => remove(b.id)} aria-label="Remove budget"
                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--danger)', display: 'inline-flex', padding: 4, borderRadius: 6 }}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
                    </button>
                  </div>
                </div>
                <ProgressBar pct={pct} color="#4B6AE0" />
              </div>
            )
          })}
        </div>
      )}

      {/* Add form */}
      <div style={{ background: '#faf8f5', borderRadius: 12, padding: '14px 16px', border: '1.5px dashed #a8c0fa' }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: '#4B6AE0', marginBottom: 12 }}>+ Add Budget Category</div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div style={{ flex: 2 }}>
            <FormField label="Category">
              <PSelect value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}
                options={[{ value: '', label: 'Select category…' }, ...categories.map(c => ({ value: c, label: c }))]} />
            </FormField>
          </div>
          <div style={{ flex: 1, minWidth: 130 }}>
            <FormField label="Monthly Limit (₹)">
              <PInput type="number" value={form.monthly_limit} onChange={e => setForm(f => ({ ...f, monthly_limit: e.target.value }))} placeholder="0" />
            </FormField>
          </div>
          <div style={{ flex: '0 0 80px' }}>
            <FormField label="Alert %">
              <PInput type="number" value={form.alert_pct} onChange={e => setForm(f => ({ ...f, alert_pct: e.target.value }))} placeholder="80" />
            </FormField>
          </div>
          <div style={{ paddingBottom: 15 }}>
            <Btn onClick={save} disabled={!form.category || !form.monthly_limit}>Add</Btn>
          </div>
        </div>
      </div>
    </Card>
  )
}

// ── Monthly Opening Balances ──────────────────────────────────────────────────
function MonthlyBalance({ months }) {
  const [rows, setRows]   = useState([])
  const [editing, setEditing] = useState(null)
  const [val, setVal]     = useState('')
  const [saving, setSaving] = useState(false)

  const load = () => get('/analytics/monthly-balance').then(setRows).catch(() => {})
  useEffect(() => { load() }, [])

  const allMonths = [...new Set([...months, ...rows.map(r => r.month_key)])].sort().reverse()

  const openEdit = (mk) => {
    const row = rows.find(r => r.month_key === mk)
    setEditing(mk)
    setVal(row?.opening_bal != null ? String(row.opening_bal) : '')
  }

  const save = async () => {
    if (!editing || !val) return
    setSaving(true)
    try {
      await put(`/analytics/monthly-balance/${editing}`, { opening_bal: parseFloat(val) })
      await load()
      setEditing(null)
    } finally { setSaving(false) }
  }

  return (
    <Card>
      <CardTitle action={<span style={{ fontSize: 12, color: '#8B82A8' }}>Bank balance at month start</span>}>Opening Balances</CardTitle>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {allMonths.map(mk => {
          const row = rows.find(r => r.month_key === mk)
          const isEdit = editing === mk
          return (
            <div key={mk} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', background: '#faf8f5', borderRadius: 10, border: '1px solid #e2dce6' }}>
              <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--text)', minWidth: 90 }}>{fmtMonthKey(mk)}</span>
              {isEdit ? (
                <>
                  <PInput
                    type="number"
                    value={val}
                    onChange={e => setVal(e.target.value)}
                    placeholder="Opening balance (₹)"
                    style={{ flex: 1, maxWidth: 200 }}
                    autoFocus
                    onKeyDown={e => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setEditing(null) }}
                  />
                  <Btn onClick={save} disabled={saving || !val}>Save</Btn>
                  <button onClick={() => setEditing(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-3)', fontSize: 13, padding: '4px 8px' }}>Cancel</button>
                </>
              ) : (
                <>
                  <span className="mono" style={{ flex: 1, fontSize: 13, color: row?.opening_bal != null ? 'var(--text)' : 'var(--text-3)' }}>
                    {row?.opening_bal != null ? fmtINR(row.opening_bal) : '— not set'}
                  </span>
                  <button
                    onClick={() => openEdit(mk)}
                    style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent)', background: 'var(--accent-light)', border: 'none', borderRadius: 7, padding: '4px 12px', cursor: 'pointer' }}
                  >{row?.opening_bal != null ? 'Edit' : 'Set'}</button>
                </>
              )}
            </div>
          )
        })}
      </div>
    </Card>
  )
}

// ── Database Info ─────────────────────────────────────────────────────────────
function DBInfo({ months }) {
  const [msg] = useState(null)

  return (
    <Card>
      <CardTitle>Database & Source</CardTitle>
      <div style={{ fontSize: 13, color: '#6B6080', lineHeight: 1.85 }}>
        {[
          ['Database', 'data/moneytracker.db (SQLite WAL)'],
          ['Source File', 'data/Monthly_budget.xlsx'],
          ['Months loaded', months.length ? months.join(', ') : '—'],
          ['BFF Port', '3001 (Node.js + Express)'],
          ['AI Backend', 'Ollama localhost:11434'],
        ].map(([k, v]) => (
          <div key={k} style={{ display: 'flex', gap: 8, marginBottom: 4 }}>
            <span style={{ fontWeight: 600, color: '#8B82A8', minWidth: 120 }}>{k}:</span>
            <code style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: 12, color: '#4B6AE0', background: '#f2eff0', padding: '1px 6px', borderRadius: 5 }}>{v}</code>
          </div>
        ))}
      </div>
      {msg && <div style={{ marginTop: 10, fontSize: 13, color: 'var(--success)', fontWeight: 500 }}>{msg}</div>}
      <div style={{ marginTop: 16, fontSize: 12, color: 'var(--text-2)' }}>
        To re-import, drop a new file in the upload zone above. The DB is replaced automatically.
      </div>
    </Card>
  )
}

export default function Settings() {
  const [months, setMonths] = useState([])

  const loadMonths = () => get('/analytics/available-months').then(setMonths).catch(() => {})
  useEffect(() => { loadMonths() }, [])

  return (
    <div style={{ maxWidth: 920, display: 'flex', flexDirection: 'column', gap: 40, minWidth: 0 }}>

      <PageHero
        eyebrow={`System · ${months.length} months on file`}
        title={<>Tune your<br />money brain.</>}
        subtitle="The control panel for budgets, data import, and your local AI backend. Everything here writes to your own SQLite — nothing leaves the machine."
      />

      <section>
        <SectionHeader eyebrow="Local AI" title="Inference backend" />
        <AIStatus />
      </section>

      <section>
        <SectionHeader eyebrow="Where the money should stop" title="Monthly budgets" />
        <BudgetSection />
      </section>

      <section>
        <SectionHeader eyebrow="Starting point each month" title="Opening balances" />
        <MonthlyBalance months={months} />
      </section>

      <section>
        <SectionHeader eyebrow="Source of truth" title="Import & export" />
        <ImportExport months={months} onImported={loadMonths} />
      </section>

      <section>
        <SectionHeader eyebrow="The plumbing" title="Database & runtime" />
        <DBInfo months={months} />
      </section>

    </div>
  )
}
