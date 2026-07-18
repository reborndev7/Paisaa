import { useState, useEffect } from 'react'
import { get, post, del } from '../api/client.js'
import { fmtINR, fmtINRCompact } from '../utils/formatters.js'
import { useVocabulary } from '../hooks/useVocabulary.js'
import { TiltCard, Card, CardTitle, Badge, FormField, PInput, PSelect, Btn } from '../components/ui.jsx'
import { PageLoader } from '../components/WalletLoader.jsx'
import { AmountInput } from '../components/AmountInput.jsx'

function daysUntilNext(dayOfMonth) {
  if (!dayOfMonth) return 999
  const today = new Date()
  const thisMonth = new Date(today.getFullYear(), today.getMonth(), dayOfMonth)
  if (thisMonth >= today) return Math.ceil((thisMonth - today) / 86400000)
  const nextMonth = new Date(today.getFullYear(), today.getMonth() + 1, dayOfMonth)
  return Math.ceil((nextMonth - today) / 86400000)
}

function ordinal(n) {
  if (n === 1) return '1st'; if (n === 2) return '2nd'; if (n === 3) return '3rd'
  return `${n}th`
}

function RecurringCard({ item, onPost, onDelete }) {
  const [hov, setHov] = useState(false)
  const [posting, setPosting] = useState(false)
  const days = daysUntilNext(item.day_of_month)
  const isUrgent = days <= 3
  const isSoon = days <= 7 && days > 3

  const statusColor = isUrgent ? '#D85070' : isSoon ? '#E09040' : '#3A9580'
  const statusBg = isUrgent ? '#FFF0F0' : isSoon ? '#FFFAED' : '#F0FDF8'
  const statusText = isUrgent ? `Due in ${days}d` : isSoon ? `In ${days} days` : `In ${days} days`

  const handlePost = async () => {
    setPosting(true)
    try { await onPost(item.id) } finally { setPosting(false) }
  }

  return (
    <div onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{
        background: 'var(--surface)', borderRadius: 16,
        border: `1px solid ${isUrgent ? '#f7c5cf' : '#e2dce6'}`,
        padding: '16px 18px', display: 'flex', alignItems: 'center', gap: 14,
        boxShadow: hov ? '0 6px 20px rgba(125,149,133,0.09)' : '0 1px 4px rgba(0,0,0,0.04)',
        transition: 'all 0.18s',
      }}>

      {/* Icon circle */}
      <div style={{ width: 44, height: 44, borderRadius: 12, background: 'var(--accent-light)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, border: '1.5px solid #a8c0fa' }}>
        <span style={{ fontSize: 18, fontWeight: 900, color: 'var(--accent)', fontFamily: "'Bricolage Grotesque Variable',sans-serif" }}>
          {item.name.charAt(0)}
        </span>
      </div>

      {/* Info */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontFamily: "'Bricolage Grotesque Variable','Bricolage Grotesque',sans-serif", fontWeight: 700, fontSize: 15, color: 'var(--text)', marginBottom: 2 }}>{item.name}</div>
        <div style={{ fontSize: 12, color: 'var(--text-2)', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {item.day_of_month && <span>Monthly · {ordinal(item.day_of_month)} of month</span>}
          {item.category && <><span>·</span><Badge category={item.category} /></>}
          {item.payment_mode && <span style={{ color: '#AAA5BE' }}>· {item.payment_mode}</span>}
        </div>
      </div>

      {/* Amount */}
      <div style={{ textAlign: 'right', flexShrink: 0 }}>
        <div style={{ fontFamily: "'Bricolage Grotesque Variable','Bricolage Grotesque',sans-serif", fontWeight: 800, fontSize: 16, color: 'var(--text)' }}>{fmtINR(item.amount)}</div>
        <div style={{ fontSize: 11, color: 'var(--text-2)' }}>/mo</div>
      </div>

      {/* Status badge */}
      {item.day_of_month && (
        <div style={{ background: statusBg, borderRadius: 999, padding: '4px 12px', fontSize: 11, fontWeight: 700, color: statusColor, flexShrink: 0, border: `1px solid ${statusColor}30` }}>
          {statusText}
        </div>
      )}

      {/* Actions */}
      <div style={{ display: 'flex', gap: 6, flexShrink: 0, opacity: hov ? 1 : 0, transition: 'opacity 0.15s' }}>
        <button onClick={handlePost} disabled={posting}
          style={{ background: '#F0FDF8', border: 'none', borderRadius: 8, padding: '6px 11px', cursor: 'pointer', fontSize: 12, fontWeight: 600, color: '#3A9580' }}>
          {posting ? '…' : '+ Post'}
        </button>
        <button onClick={() => onDelete(item.id)} aria-label="Delete"
          style={{ background: 'none', border: '1.5px solid var(--border)', borderRadius: 8, padding: 6, cursor: 'pointer', color: 'var(--text-2)', display: 'inline-flex' }}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
        </button>
      </div>
    </div>
  )
}

export default function Recurring() {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [showAdd, setShowAdd] = useState(false)
  const { categories, paymentModes } = useVocabulary()
  const [form, setForm] = useState({
    name: '', amount: '',
    category:     categories[0] ?? 'Bills',
    payment_mode: paymentModes[0] ?? 'UPI',
    day_of_month: '1',
  })
  const [toast, setToast] = useState(null)

  const load = () => {
    setLoading(true)
    get('/recurring').then(setItems).catch(() => {}).finally(() => setLoading(false))
  }
  useEffect(() => { load() }, [])

  const showMsg = (msg) => { setToast(msg); setTimeout(() => setToast(null), 2500) }

  const addItem = async () => {
    if (!form.name.trim() || !+form.amount) return
    await post('/recurring', { ...form, amount: +form.amount, day_of_month: +form.day_of_month })
    setForm({
      name: '', amount: '',
      category:     categories[0] ?? 'Bills',
      payment_mode: paymentModes[0] ?? 'UPI',
      day_of_month: '1',
    })
    setShowAdd(false)
    showMsg('Recurring template added')
    load()
  }

  const postNow = async (id) => {
    await post(`/recurring/${id}/post`, {})
    showMsg('Expense posted for today')
  }

  const deleteItem = async (id) => {
    await del(`/recurring/${id}`)
    showMsg('Template removed')
    load()
  }

  const monthlyTotal = items.reduce((s, i) => s + i.amount, 0)
  const upcoming = [...items].sort((a, b) => daysUntilNext(a.day_of_month) - daysUntilNext(b.day_of_month))
  const urgentItems = upcoming.filter(i => daysUntilNext(i.day_of_month) <= 7)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Summary */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 16 }}>
        <TiltCard gradient="linear-gradient(135deg,#E0708A 0%,#F0A878 100%)" label="Monthly Recurring" value={fmtINRCompact(monthlyTotal)} sub={`${items.length} active templates`} style={{ padding: '18px 20px' }} />
        <TiltCard gradient="linear-gradient(135deg,#7D9585 0%,#8BA8FA 100%)" label="Next Due" value={upcoming[0] ? upcoming[0].name : '—'} sub={upcoming[0] ? `${fmtINR(upcoming[0].amount)} · ${ordinal(upcoming[0].day_of_month ?? 1)}` : 'None upcoming'} style={{ padding: '18px 20px' }} />
        <TiltCard gradient="linear-gradient(135deg,#D87840 0%,#F0A060 100%)" label="Due This Week" value={String(urgentItems.length)} sub={urgentItems.length ? urgentItems.map(i => i.name).join(', ').slice(0, 28) : 'Nothing due soon'} style={{ padding: '18px 20px' }} />
      </div>

      {/* Urgent banner */}
      {urgentItems.length > 0 && (
        <div style={{ background: 'linear-gradient(90deg,#FFF3CD,#FFF9E6)', border: '1px solid #FFE082', borderRadius: 14, padding: '12px 18px', display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ width: 28, height: 28, borderRadius: 9, background: 'rgba(224,144,64,0.18)', color: '#92400E', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/></svg>
          </span>
          <div>
            <span style={{ fontWeight: 700, color: '#92400E', fontSize: 14 }}>Upcoming this week: </span>
            <span style={{ color: '#78350F', fontSize: 13 }}>
              {urgentItems.map(i => `${i.name} (${fmtINR(i.amount)})`).join(' · ')}
            </span>
          </div>
        </div>
      )}

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontFamily: "'Bricolage Grotesque Variable','Bricolage Grotesque',sans-serif", fontWeight: 700, fontSize: 18, color: 'var(--text)' }}>
          Templates <span style={{ color: 'var(--accent)' }}>({items.length})</span>
        </span>
        <Btn onClick={() => setShowAdd(s => !s)}>+ Add Recurring</Btn>
      </div>

      {/* Add form */}
      {showAdd && (
        <Card style={{ background: 'var(--bg)', border: '1.5px dashed #a8c0fa' }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div style={{ flex: '2 1 160px' }}>
              <FormField label="Name">
                <PInput value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Netflix, Gym…" />
              </FormField>
            </div>
            <div style={{ flex: '1 1 100px' }}>
              <FormField label="Amount (₹)">
                <AmountInput value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} />
              </FormField>
            </div>
            <div style={{ flex: '1 1 80px' }}>
              <FormField label="Day of month">
                <PSelect value={form.day_of_month} onChange={e => setForm(f => ({ ...f, day_of_month: e.target.value }))}
                  options={Array.from({ length: 28 }, (_, i) => String(i + 1))} />
              </FormField>
            </div>
            <div style={{ flex: '1 1 130px' }}>
              <FormField label="Category">
                <PSelect value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}
                  options={categories.length ? categories : ['Bills', 'Misc']} />
              </FormField>
            </div>
            <div style={{ flex: '1 1 120px' }}>
              <FormField label="Payment Mode">
                <PSelect value={form.payment_mode} onChange={e => setForm(f => ({ ...f, payment_mode: e.target.value }))}
                  options={paymentModes.length ? paymentModes : ['UPI', 'Cash']} />
              </FormField>
            </div>
            <div style={{ paddingBottom: 15 }}>
              <Btn onClick={addItem}>Add</Btn>
            </div>
          </div>
        </Card>
      )}

      {/* List */}
      {loading ? (
        <PageLoader minHeight={200} />
      ) : items.length === 0 ? (
        <Card>
          <div style={{ padding: '40px 16px', textAlign: 'center', color: '#AAA5BE', fontSize: 14 }}>
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" style={{ margin: '0 auto 12px', display: 'block', color: 'var(--text-3)' }}><path d="M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0z"/><path d="M12 7v5l3 2"/></svg>
            No recurring templates yet. Add one above.
          </div>
        </Card>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {items.map(item => (
            <RecurringCard key={item.id} item={item} onPost={postNow} onDelete={deleteItem} />
          ))}
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div style={{ position: 'fixed', bottom: 24, right: 24, zIndex: 2000, background: 'var(--text)', color: 'var(--on-accent)', padding: '10px 18px', borderRadius: 12, fontSize: 14, fontWeight: 500, boxShadow: '0 8px 24px rgba(0,0,0,0.18)', animation: 'paisaaSlideUp 0.2s ease' }}>
          {toast}
        </div>
      )}
    </div>
  )
}
