import { useEffect, useState } from 'react'
import { get, post, del } from '../api/client.js'
import { fmtINR } from '../utils/formatters.js'
import { Card, CardTitle, Badge, FormField, PInput, PSelect, ProgressBar, Btn, useBreakpoint } from '../components/ui.jsx'
import { ImportExport } from '../components/settings/ImportExport.jsx'
import { StatementImport } from '../components/settings/StatementImport.jsx'
import { CategoryManager } from '../components/settings/CategoryManager.jsx'
import { PaymentModeManager } from '../components/settings/PaymentModeManager.jsx'
import { useVocabulary } from '../hooks/useVocabulary.js'
import { PageHero } from '../components/PageHero.jsx'
import { useUserSettings } from '../hooks/useUserSettings.js'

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
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <img src="/ai-pig.webp" alt="" aria-hidden width={36} height={36} style={{ borderRadius: 10, flexShrink: 0 }} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: 15, color: 'var(--text)', letterSpacing: '-0.01em' }}>Inference Backend Sync</div>
            <div style={{ fontSize: 12, color: 'var(--text-2)', marginTop: 1 }}>Qwen3 · 14B · localhost:11434</div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {online === false && (
            <span style={{ fontSize: 12, color: 'var(--text-2)' }}>Run: <code style={{ background: 'var(--surface-2)', padding: '2px 6px', borderRadius: 5, fontSize: 11 }}>ollama serve</code></span>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: online ? 'rgba(26,58,58,0.15)' : 'rgba(216,80,112,0.1)', border: `1px solid ${online ? 'var(--accent)' : 'var(--danger)'}`, borderRadius: 999, padding: '5px 14px' }}>
            <div style={{ width: 7, height: 7, borderRadius: '50%', background: online ? 'var(--accent)' : 'var(--danger)', animation: online ? 'paisaaPulse 2s infinite' : 'none' }} />
            <span style={{ fontSize: 12, fontWeight: 600, color: online ? 'var(--accent)' : 'var(--danger)' }}>
              {online === null ? 'Checking…' : online ? 'Online' : 'Offline'}
            </span>
          </div>
        </div>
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
      <CardTitle action={<span style={{ fontSize: 12, color: 'var(--text-2)' }}>Active limits</span>}>Monthly Budgets</CardTitle>

      {/* Existing budgets */}
      {budgets.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 20 }}>
          {budgets.map(b => {
            const pct = b.alert_pct ?? 80
            return (
              <div key={b.id} style={{ background: 'var(--surface-2)', borderRadius: 12, padding: '14px 16px', border: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <Badge category={b.category} size="lg" />
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontFamily: "'Bricolage Grotesque Variable',sans-serif", fontWeight: 700, fontSize: 14, color: 'var(--text)' }}>{fmtINR(b.monthly_limit)}</span>
                    <span style={{ fontSize: 12, color: 'var(--text-2)' }}>· alert at {pct}%</span>
                    <button onClick={() => remove(b.id)} aria-label="Remove budget"
                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--danger)', display: 'inline-flex', padding: 4, borderRadius: 6 }}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
                    </button>
                  </div>
                </div>
                <ProgressBar pct={pct} color="var(--accent)" />
              </div>
            )
          })}
        </div>
      )}

      {/* Add form */}
      <div style={{ background: 'var(--surface-2)', borderRadius: 12, padding: '14px 16px', border: '1.5px dashed var(--border)' }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--accent)', marginBottom: 12 }}>+ Add Budget Category</div>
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

// ── Database Info ─────────────────────────────────────────────────────────────
function DBInfo({ months }) {
  return (
    <Card>
      <div style={{ marginBottom: 10 }}>
        <CardTitle>Local Database Engine</CardTitle>
      </div>
      <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', fontSize: 13, color: 'var(--text-2)' }}>
        {[
          ['Engine', 'SQLite WAL (Direct Local)'],
          ['Last Saved', 'Live — BFF port 3001'],
          ['Privacy', 'End-to-end Local Encrypted'],
          ['Months loaded', months.length ? `${months.length} months` : '—'],
          ['AI Backend', 'Ollama localhost:11434'],
        ].map(([k, v]) => (
          <span key={k}>
            <strong style={{ color: 'var(--text)', fontWeight: 600 }}>{k}:</strong>{' '}
            <span>{v}</span>
          </span>
        ))}
      </div>
    </Card>
  )
}

// ── Shared helpers ────────────────────────────────────────────────────────────
const RemoveBtn = ({ onClick }) => (
  <button onClick={onClick} title="Remove"
    style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--danger)', padding: '4px 6px', borderRadius: 6, flexShrink: 0, display: 'inline-flex', alignItems: 'center' }}>
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
  </button>
)

const AddRowBtn = ({ onClick, label }) => (
  <button onClick={onClick}
    style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--accent)', background: 'var(--accent-light)', border: '1px dashed var(--accent)', borderRadius: 9, padding: '6px 14px', cursor: 'pointer' }}>
    + {label}
  </button>
)

const ROLE_OPTIONS = [
  { value: 'primary',   label: 'Primary (balance tracked)' },
  { value: 'secondary', label: 'Secondary (balance tracked)' },
  { value: 'other',     label: 'Other / reference only' },
]

// ── Bank & Credit Card Settings ───────────────────────────────────────────────
const DAY_OPTIONS = Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))

function BankSettings() {
  const { settings, loading, save } = useUserSettings()
  const { paymentModes } = useVocabulary()
  const [error, setError] = useState(null)
  const [banks, setBanks] = useState(null)
  const [groups, setGroups] = useState(null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (!loading && banks === null) {
      setBanks(settings.banks.map(b => ({ ...b })))
      // Older entries were regex-only; they start with no modes and the default cycle until edited.
      setGroups(settings.credit_groups.map(g => ({ statement_day: 1, due_day: 20, ...g, modes: g.modes ?? [] })))
    }
  }, [loading, settings, banks])

  if (banks === null) return null

  // ── Banks ──
  const updateBank = (i, field, val) =>
    setBanks(prev => prev.map((b, j) => j === i ? { ...b, [field]: val } : b))
  const addBank = () =>
    setBanks(prev => [...prev, { id: `bank_${Date.now()}`, name: '', role: 'other' }])
  const removeBank = (i) => setBanks(prev => prev.filter((_, j) => j !== i))

  // ── Credit groups ──
  const updateGroup = (i, field, val) =>
    setGroups(prev => prev.map((g, j) => j === i ? { ...g, [field]: val } : g))
  const addGroup = () =>
    setGroups(prev => [...prev, { key: `card_${Date.now()}`, label: '', modes: [], statement_day: 1, due_day: 20 }])
  const toggleMode = (i, mode) =>
    setGroups(prev => prev.map((g, j) => j !== i ? g : { ...g, modes: g.modes.includes(mode) ? g.modes.filter(m => m !== mode) : [...g.modes, mode] }))
  // A mode can belong to one card only.
  const takenBy = (mode, i) => groups.find((g, j) => j !== i && g.modes.includes(mode))?.label
  const removeGroup = (i) => setGroups(prev => prev.filter((_, j) => j !== i))

  const submit = async () => {
    setSaving(true); setError(null)
    try {
      await save({ banks, credit_groups: groups.filter(g => g.label.trim()).map(g => ({ ...g, statement_day: +g.statement_day, due_day: +g.due_day })) })
      setSaved(true)
      setTimeout(() => setSaved(false), 2500)
    } catch (e) { setError(e.message) } finally { setSaving(false) }
  }

  const primaryCount = banks.filter(b => b.role === 'primary').length
  const secondaryCount = banks.filter(b => b.role === 'secondary').length

  return (
    <Card>
      <CardTitle action={<span style={{ fontSize: 12, color: 'var(--text-2)' }}>Affects table column headers & balance tracking</span>}>Banks & Credit Cards</CardTitle>

      {/* ── Bank accounts ── */}
      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)', marginBottom: 4 }}>Bank accounts</div>
      <div style={{ fontSize: 12, color: 'var(--text-2)', marginBottom: 12 }}>
        Add as many banks as you have. The <strong>Primary</strong> and <strong>Secondary</strong> roles are used for balance columns — only one bank of each role is tracked.
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
        {banks.map((b, i) => (
          <div key={b.id} style={{ display: 'flex', gap: 8, alignItems: 'center', background: 'var(--surface-2)', borderRadius: 12, padding: '10px 14px', border: '1px solid var(--border)' }}>
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <FormField label="Bank name">
                <PInput value={b.name} onChange={e => updateBank(i, 'name', e.target.value)} placeholder="e.g. HDFC, SBI, Axis" />
              </FormField>
              <FormField label="Role">
                <PSelect
                  value={b.role}
                  onChange={e => updateBank(i, 'role', e.target.value)}
                  options={ROLE_OPTIONS}
                />
              </FormField>
            </div>
            <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center' }}><RemoveBtn onClick={() => removeBank(i)} /></div>
          </div>
        ))}
      </div>

      {(primaryCount > 1 || secondaryCount > 1) && (
        <div style={{ marginBottom: 12, padding: '8px 12px', background: 'var(--warning-light)', borderRadius: 8, border: '1px solid var(--warning)', fontSize: 12, color: 'var(--text-2)' }}>
          Only the first Primary and first Secondary bank are used for balance columns. Others with the same role are ignored.
        </div>
      )}

      <div style={{ marginBottom: 28 }}>
        <AddRowBtn onClick={addBank} label="Add bank" />
      </div>

      {/* ── Credit cards ── */}
      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)', marginBottom: 4 }}>Credit cards</div>
      <div style={{ fontSize: 12, color: 'var(--text-2)', marginBottom: 12, lineHeight: 1.5 }}>
        Every card runs its own cycle. Pick the payment modes that belong to this card; those spends pile up on the card,
        not your bank. Paying the bill? Log it as <strong>Credit Card Bill</strong> and say which card, so nobody gets confused. Mainly you.
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
        {groups.map((g, i) => (
          <div key={g.key} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', background: 'var(--surface-2)', borderRadius: 12, padding: '12px 14px', border: '1px solid var(--border)' }}>
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <FormField label="Card name">
                <PInput value={g.label} onChange={e => updateGroup(i, 'label', e.target.value)} placeholder="e.g. Scapia, HDFC Millennia" />
              </FormField>
              <FormField label="Payment modes on this card">
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {paymentModes.map(m => {
                    const on = g.modes.includes(m), other = takenBy(m, i)
                    return (
                      <button key={m} type="button" disabled={!!other} onClick={() => toggleMode(i, m)} title={other ? `Already on ${other}` : undefined}
                        style={{ padding: '5px 11px', borderRadius: 999, fontSize: 12, fontWeight: 600, cursor: other ? 'not-allowed' : 'pointer',
                          border: `1.5px solid ${on ? 'var(--accent)' : 'var(--border)'}`, background: on ? 'color-mix(in srgb, var(--accent) 12%, transparent)' : 'transparent',
                          color: on ? 'var(--accent)' : other ? 'var(--text-3)' : 'var(--text-2)', opacity: other ? 0.5 : 1 }}>
                        {m}
                      </button>
                    )
                  })}
                </div>
              </FormField>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
                <FormField label="Billing cycle ends on">
                  <PSelect value={String(g.statement_day)} onChange={e => updateGroup(i, 'statement_day', e.target.value)} options={DAY_OPTIONS} />
                </FormField>
                <FormField label="Payment due day">
                  <PSelect value={String(g.due_day)} onChange={e => updateGroup(i, 'due_day', e.target.value)} options={DAY_OPTIONS} />
                </FormField>
              </div>
            </div>
            <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center' }}><RemoveBtn onClick={() => removeGroup(i)} /></div>
          </div>
        ))}
      </div>

      <div style={{ marginBottom: 24 }}>
        <AddRowBtn onClick={addGroup} label="Add credit card" />
      </div>

      {/* ── Save ── */}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <Btn onClick={submit} disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</Btn>
        {saved && <span style={{ fontSize: 12, color: 'var(--success)', fontWeight: 600 }}>Saved</span>}
        {error && <span style={{ fontSize: 12, color: 'var(--danger)', fontWeight: 600 }}>{error}</span>}
      </div>

      <div style={{ marginTop: 16, padding: '10px 14px', background: 'var(--surface-2)', borderRadius: 10, border: '1px solid var(--border)', fontSize: 12, color: 'var(--text-3)' }}>
        Changes apply right away: bank names update column headers, and cards update balances and upcoming dues.
      </div>
    </Card>
  )
}

const SUPPORT_EMAIL = 'mail.debjyotisaha@gmail.com'
const COFFEE_UPI = 'reborndev7@okhdfcbank'

// ── Help & support: where anyone using PAISAA can send questions, bugs and ideas ──
function SupportCard() {
  return (
    <Card>
      <CardTitle>Kuch toota? Batao</CardTitle>
      <div style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.55, marginBottom: 12 }}>
        Bug mila, idea aaya, ya bas paise dekh ke rona aa raha hai? Mail karo. Reply aayega, therapy nahi.
      </div>
      <div className="mono" style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)', marginBottom: 14, wordBreak: 'break-all' }}>{SUPPORT_EMAIL}</div>
      <a href={`mailto:${SUPPORT_EMAIL}?subject=PAISAA%20mein%20gadbad`} style={{ textDecoration: 'none' }}>
        <Btn variant="ghost">Mail thok do</Btn>
      </a>
    </Card>
  )
}

// ── Buy me a coffee: UPI with the amount filled in. Phones open a UPI app; computers show a QR to scan. ──
function CoffeeCard() {
  const [amount, setAmount] = useState(99)
  const [qr, setQr] = useState(null)
  const { isMobile } = useBreakpoint()
  const link = `upi://pay?pa=${COFFEE_UPI}&pn=PAISAA&am=${amount}.00&cu=INR&tn=Coffee%20for%20PAISAA`
  useEffect(() => {
    if (isMobile) return
    let live = true
    import('qrcode').then(({ toDataURL }) => toDataURL(link, { margin: 1, width: 360, color: { dark: '#111111', light: '#FFFFFF' } }))
      .then(url => { if (live) setQr(url) }).catch(() => {})
    return () => { live = false }
  }, [link, isMobile])

  return (
    <Card>
      <CardTitle>Chai-paani ka scene</CardTitle>
      <div style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.55, marginBottom: 14 }}>
        App free hai, developer nahi. Ek coffee pila do, warna agla feature bhi muft mein banana padega.
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8, marginBottom: 14 }}>
        {[49, 99, 199, 499].map(a => (
          <button key={a} type="button" onClick={() => setAmount(a)} className="mono"
            style={{ height: 42, borderRadius: 12, cursor: 'pointer', fontSize: 14, fontWeight: 700,
              border: `1.5px solid ${a === amount ? 'var(--accent)' : 'var(--border)'}`,
              background: a === amount ? 'color-mix(in srgb, var(--accent) 12%, transparent)' : 'var(--surface-2)',
              color: a === amount ? 'var(--accent)' : 'var(--text)' }}>
            ₹{a}
          </button>
        ))}
      </div>
      {isMobile ? (
        <a href={link} style={{ textDecoration: 'none', display: 'block' }}>
          <Btn style={{ width: '100%' }}>₹{amount} bhejo, dua lo</Btn>
        </a>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ width: 132, height: 132, flexShrink: 0, borderRadius: 14, background: '#fff', padding: 8, border: '1px solid var(--border)' }}>
            {qr && <img src={qr} alt={`UPI QR for ₹${amount}`} style={{ width: '100%', height: '100%', display: 'block' }} />}
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.55 }}>
            <div style={{ fontWeight: 700, color: 'var(--text)', marginBottom: 4 }}>Phone nikalo, scan karo, karma kamao.</div>
            Kisi bhi UPI app se scan karo, ₹{amount} pehle se bhara hai. No pressure. Maybe a little.
            <div style={{ marginTop: 6, fontSize: 12 }}>UPI ID: <span className="mono" style={{ color: 'var(--text)' }}>{COFFEE_UPI}</span></div>
          </div>
        </div>
      )}
    </Card>
  )
}

export default function Settings() {
  const [months, setMonths] = useState([])

  const loadMonths = () => get('/analytics/available-months').then(setMonths).catch(() => {})
  useEffect(() => { loadMonths() }, [])

  return (
    <div className="page-stagger" style={{ maxWidth: 960, display: 'flex', flexDirection: 'column', gap: 32, minWidth: 0 }}>

      <PageHero
        title={<>Tune your money brain.</>}
        subtitle="Budgets, categories, cards and imports. The boring knobs that make everything else work."
      />

      {/* Row 1: Categories + Payment Modes */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(340px, 100%), 1fr))', gap: 20, alignItems: 'start' }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-2)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>Categories</div>
          <CategoryManager />
        </div>
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-2)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>Payment Modes</div>
          <PaymentModeManager />
        </div>
      </div>

      {/* Row 2: Your Accounts + Budgets side by side */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(340px, 100%), 1fr))', gap: 20, alignItems: 'start' }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-2)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>Your Accounts</div>
          <BankSettings />
        </div>
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-2)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>Budgets &amp; Limits</div>
          <BudgetSection />
        </div>
      </div>

      {/* Row 3: Import & Export — full width */}
      <div>
        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-2)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>Import &amp; Export Ledger</div>
        <ImportExport months={months} onImported={loadMonths} />
        <div style={{ height: 20 }} />
        <StatementImport />
      </div>

      {/* Row 4: Help & support + Buy me a coffee */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(340px, 100%), 1fr))', gap: 20, alignItems: 'start' }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-2)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>Help &amp; Support</div>
          <SupportCard />
        </div>
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-2)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>Buy me a coffee</div>
          <CoffeeCard />
        </div>
      </div>

    </div>
  )
}
