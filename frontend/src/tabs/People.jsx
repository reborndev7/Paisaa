import { useState, useEffect, useCallback } from 'react'
import { get, post, del } from '../api/client.js'
import { fmtINR, fmtINRCompact } from '../utils/formatters.js'
import { useToast } from '../hooks/useToast.js'
import { AutocompleteInput } from '../components/AutocompleteInput.jsx'
import { PageHero, StatCards } from '../components/PageHero.jsx'
import { SubTabs } from '../components/ui.jsx'
import { PageLoader } from '../components/WalletLoader.jsx'

// ── helpers ──────────────────────────────────────────────────────────────────
const today = () => new Date().toISOString().slice(0, 10)

function SectionHeader({ title, sub, action }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 16 }}>
      <div>
        <div className="font-display" style={{ fontSize: 20, fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.03em' }}>{title}</div>
        {sub && <div style={{ fontSize: 13, color: 'var(--text-2)', marginTop: 2 }}>{sub}</div>}
      </div>
      {action}
    </div>
  )
}

function Pill({ children, color = 'var(--accent-light)', textColor = 'var(--accent)' }) {
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center',
      padding: '2px 9px', borderRadius: 999, fontSize: 11, fontWeight: 700,
      background: color, color: textColor, whiteSpace: 'nowrap',
    }}>{children}</span>
  )
}

function Card({ children, style = {} }) {
  return (
    <div style={{
      background: 'var(--surface)',
      border: '1px solid var(--border)',
      borderRadius: 18,
      padding: '18px 20px',
      ...style,
    }}>
      {children}
    </div>
  )
}

function Modal({ title, onClose, children }) {
  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 1000,
      background: 'rgba(42,44,43,0.45)', backdropFilter: 'blur(4px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: 16,
    }} onClick={e => e.target === e.currentTarget && onClose()}>
      <div style={{
        background: 'var(--surface)', borderRadius: 22,
        width: '100%', maxWidth: 480,
        boxShadow: '0 24px 60px -12px rgba(42,44,43,0.35)',
        border: '1px solid var(--border)',
        overflow: 'hidden',
      }}>
        <div style={{
          padding: '18px 22px', borderBottom: '1px solid var(--border)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        }}>
          <div className="font-display" style={{ fontWeight: 800, fontSize: 17, color: 'var(--text)' }}>{title}</div>
          <button onClick={onClose} style={{
            border: 'none', background: 'none', cursor: 'pointer',
            color: 'var(--text-3)', fontSize: 20, lineHeight: 1, padding: 4,
          }}>✕</button>
        </div>
        <div style={{ padding: '20px 22px' }}>{children}</div>
      </div>
    </div>
  )
}

const inputStyle = {
  width: '100%', padding: '9px 12px', borderRadius: 10,
  border: '1px solid var(--border)', background: 'var(--surface)',
  color: 'var(--text)', fontSize: 14, boxSizing: 'border-box',
  outline: 'none',
}
const labelStyle = { fontSize: 12, fontWeight: 600, color: 'var(--text-2)', marginBottom: 4, display: 'block' }

// ── Loans section ────────────────────────────────────────────────────────────
function LoanCard({ loan, onSettle, onDelete, onPartialSettle }) {
  const isLent = loan.direction === 'lent'
  const amtPaid = loan.amount_paid ?? 0
  const remaining = loan.remaining ?? loan.amount
  const pct = Math.min(100, loan.amount > 0 ? Math.round((amtPaid / loan.amount) * 100) : 0)
  const displayAmt = remaining
  return (
    <Card style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
          <div style={{
            width: 36, height: 36, borderRadius: 10, flexShrink: 0,
            background: isLent ? 'rgba(143,168,155,0.15)' : 'rgba(233,197,178,0.3)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16,
          }}>
            {isLent ? '↑' : '↓'}
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: 15, color: 'var(--text)', letterSpacing: '-0.01em' }}>{loan.person}</div>
            <div style={{ fontSize: 12, color: 'var(--text-2)', marginTop: 1 }}>
              {loan.description || loan.date}
              {loan.description && <span style={{ color: 'var(--text-3)' }}> · {loan.date}</span>}
            </div>
          </div>
        </div>
        <div style={{ textAlign: 'right', flexShrink: 0 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: isLent ? 'var(--accent)' : 'var(--warning)', marginBottom: 2 }}>
            {isLent ? 'owes you' : 'you owe'}
          </div>
          <div className="font-display" style={{
            fontWeight: 800, fontSize: 20, letterSpacing: '-0.025em',
            color: 'var(--text)', fontVariantNumeric: 'tabular-nums',
          }}>
            {fmtINR(displayAmt)}
          </div>
        </div>
      </div>
      {/* Progress bar */}
      <div>
        <div style={{ height: 6, borderRadius: 3, background: 'var(--surface-2)', overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${pct}%`, background: isLent ? 'var(--accent)' : '#e9c5b2', borderRadius: 3, transition: 'width 0.4s' }} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4, fontSize: 11, color: 'var(--text-3)' }}>
          <span>{fmtINR(amtPaid)} paid</span>
          <span>{fmtINR(loan.amount)} total</span>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
        {!loan.settled && (
          <button onClick={() => onPartialSettle(loan)} style={{
            padding: '5px 12px', borderRadius: 8, fontSize: 12, fontWeight: 600,
            border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)',
            cursor: 'pointer',
          }}>Partial</button>
        )}
        {!loan.settled && (
          <button onClick={() => onSettle(loan.id)} style={{
            padding: '5px 14px', borderRadius: 8, fontSize: 12, fontWeight: 600,
            border: 'none', background: 'var(--accent)', color: 'var(--on-accent)',
            cursor: 'pointer',
          }}>Settle</button>
        )}
        <button onClick={() => onDelete(loan.id)} style={{
          padding: '5px 10px', borderRadius: 8, fontSize: 12, fontWeight: 600,
          border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-3)',
          cursor: 'pointer',
        }}>✕</button>
      </div>
    </Card>
  )
}

function PartialSettleLoanModal({ loan, onClose, onDone }) {
  const { toast } = useToast()
  const remaining = loan.remaining ?? (loan.amount - (loan.amount_paid ?? 0))
  const [amount, setAmount] = useState('')
  const [loading, setLoading] = useState(false)

  const submit = async () => {
    const amt = parseFloat(amount)
    if (!(amt > 0)) return toast('Enter a valid amount', 'error')
    if (amt > remaining + 0.01) return toast(`Cannot exceed remaining ${fmtINR(remaining)}`, 'error')
    setLoading(true)
    try {
      const res = await post(`/loans/${loan.id}/partial-settle`, { amount: amt })
      toast(
        res.remaining > 0
          ? `Recorded ${fmtINR(amt)} · ${fmtINR(res.remaining)} still remaining`
          : `Fully settled!`,
        'success'
      )
      onDone()
      onClose()
    } catch { toast('Failed to record payment', 'error') } finally { setLoading(false) }
  }

  return (
    <Modal title={`Partial payment — ${loan.person}`} onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div style={{
            background: 'rgba(125,149,133,0.06)', borderRadius: 10, padding: '10px 14px',
          }}>
            <div style={{ fontSize: 11, color: 'var(--text-3)', fontWeight: 600, marginBottom: 4 }}>ORIGINAL</div>
            <div style={{ fontWeight: 800, fontSize: 16, fontVariantNumeric: 'tabular-nums', color: 'var(--text)' }}>{fmtINR(loan.amount)}</div>
          </div>
          <div style={{
            background: 'rgba(245,158,11,0.07)', borderRadius: 10, padding: '10px 14px',
          }}>
            <div style={{ fontSize: 11, color: 'var(--text-3)', fontWeight: 600, marginBottom: 4 }}>REMAINING</div>
            <div style={{ fontWeight: 800, fontSize: 16, fontVariantNumeric: 'tabular-nums', color: 'var(--gold)' }}>{fmtINR(remaining)}</div>
          </div>
        </div>
        {(loan.amount_paid ?? 0) > 0 && (
          <div style={{ fontSize: 12, color: 'var(--text-2)', padding: '6px 10px', background: 'rgba(22,163,74,0.06)', borderRadius: 8 }}>
            Already received: <strong>{fmtINR(loan.amount_paid)}</strong>
          </div>
        )}
        <div>
          <label style={labelStyle}>Amount received now (₹)</label>
          <input
            style={inputStyle}
            type="number"
            placeholder="0"
            value={amount}
            onChange={e => setAmount(e.target.value)}
            autoFocus
          />
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={() => setAmount(String(remaining))} style={{
            flex: 1, padding: '9px 0', borderRadius: 10, fontSize: 13, fontWeight: 600,
            border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', cursor: 'pointer',
          }}>Full remaining</button>
          <button onClick={submit} disabled={loading} style={{
            flex: 2, padding: '9px 0', borderRadius: 10, fontSize: 13, fontWeight: 700,
            background: 'var(--accent)', color: 'var(--on-accent)', border: 'none', cursor: 'pointer',
            opacity: loading ? 0.6 : 1,
          }}>{loading ? 'Saving…' : 'Record payment'}</button>
        </div>
      </div>
    </Modal>
  )
}

function AddLoanModal({ onClose, onAdded, peopleNames = [] }) {
  const { toast } = useToast()
  const [form, setForm] = useState({ person: '', direction: 'lent', amount: '', description: '', date: today() })
  const [loading, setLoading] = useState(false)

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const submit = async () => {
    if (!form.person || !form.amount) return toast('Person and amount are required', 'error')
    setLoading(true)
    try {
      await post('/loans', { ...form, amount: parseFloat(form.amount) })
      toast('Loan added', 'success')
      onAdded()
      onClose()
    } catch { toast('Failed to add loan', 'error') } finally { setLoading(false) }
  }

  return (
    <Modal title="Add Loan" onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div>
            <label style={labelStyle}>Person</label>
            <AutocompleteInput
              placeholder="Name"
              value={form.person}
              suggestions={peopleNames}
              onChange={e => set('person', e.target.value)}
              onSelect={s => set('person', s)}
            />
          </div>
          <div>
            <label style={labelStyle}>Amount (₹)</label>
            <input style={inputStyle} type="number" placeholder="0" value={form.amount} onChange={e => set('amount', e.target.value)} />
          </div>
        </div>
        <div>
          <label style={labelStyle}>Direction</label>
          <div style={{ display: 'flex', gap: 8 }}>
            {[['lent', 'I lent them'], ['borrowed', 'I borrowed']].map(([v, l]) => (
              <button key={v} onClick={() => set('direction', v)} style={{
                flex: 1, padding: '9px 0', borderRadius: 10, fontSize: 13, fontWeight: 600,
                border: '1px solid var(--border)', cursor: 'pointer',
                background: form.direction === v ? 'var(--accent)' : 'transparent',
                color: form.direction === v ? 'var(--on-accent)' : 'var(--text)',
              }}>{l}</button>
            ))}
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div>
            <label style={labelStyle}>Date</label>
            <input style={inputStyle} type="date" value={form.date} onChange={e => set('date', e.target.value)} />
          </div>
          <div>
            <label style={labelStyle}>Note (optional)</label>
            <input style={inputStyle} placeholder="Reason" value={form.description} onChange={e => set('description', e.target.value)} />
          </div>
        </div>
        <button onClick={submit} disabled={loading} style={{
          width: '100%', padding: '11px 0', borderRadius: 12, fontSize: 14, fontWeight: 700,
          background: 'var(--accent)', color: 'var(--on-accent)', border: 'none', cursor: 'pointer', marginTop: 4,
          opacity: loading ? 0.6 : 1,
        }}>{loading ? 'Adding…' : 'Add Loan'}</button>
      </div>
    </Modal>
  )
}

// ── Splits section ────────────────────────────────────────────────────────────
function SplitCard({ split, onSettlePart, onDelete }) {
  const [expanded, setExpanded] = useState(false)
  const pending = split.participants.filter(p => !p.settled)
  const pendingTotal = pending.reduce((s, p) => s + p.share, 0)
  const allSettled = split.settled

  return (
    <Card>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
        <div style={{
          width: 40, height: 40, borderRadius: 12, flexShrink: 0,
          background: allSettled ? 'rgba(148,163,184,0.15)' : 'rgba(125,149,133,0.12)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 18,
        }}>⚖</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 700, fontSize: 15, color: 'var(--text)' }}>{split.description}</span>
            {allSettled
              ? <Pill color="rgba(148,163,184,0.15)" textColor="var(--text-3)">Settled</Pill>
              : <Pill>{pending.length} pending</Pill>}
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 3 }}>
            {split.date} · {split.paid_by === 'me' ? 'You paid' : `${split.paid_by} paid`}
          </div>
        </div>
        <div style={{ textAlign: 'right', flexShrink: 0 }}>
          <div style={{
            fontWeight: 800, fontSize: 17, letterSpacing: '-0.02em',
            color: allSettled ? 'var(--text-3)' : 'var(--accent)',
            fontVariantNumeric: 'tabular-nums',
          }}>
            {fmtINR(split.total_amount)}
          </div>
          {!allSettled && pendingTotal > 0 && (
            <div style={{ fontSize: 11, color: 'var(--gold)', marginTop: 2 }}>
              {fmtINR(pendingTotal)} pending
            </div>
          )}
          <div style={{ display: 'flex', gap: 6, marginTop: 8, justifyContent: 'flex-end' }}>
            <button onClick={() => setExpanded(e => !e)} style={{
              padding: '5px 10px', borderRadius: 8, fontSize: 12, fontWeight: 600,
              border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)',
              cursor: 'pointer',
            }}>{expanded ? 'Hide' : 'Details'}</button>
            <button onClick={() => onDelete(split.id)} style={{
              padding: '5px 10px', borderRadius: 8, fontSize: 12, fontWeight: 600,
              border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-3)',
              cursor: 'pointer',
            }}>✕</button>
          </div>
        </div>
      </div>

      {expanded && (
        <div style={{ marginTop: 14, borderTop: '1px solid var(--border)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {split.participants.map(p => (
            <div key={p.id} style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              padding: '8px 12px', borderRadius: 10,
              background: p.settled ? 'rgba(148,163,184,0.08)' : 'rgba(125,149,133,0.06)',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{
                  width: 28, height: 28, borderRadius: 999,
                  background: p.settled ? 'rgba(148,163,184,0.2)' : 'var(--accent-light)',
                  color: p.settled ? 'var(--text-3)' : 'var(--accent)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontWeight: 700, fontSize: 11,
                }}>{p.name[0].toUpperCase()}</div>
                <div>
                  <span style={{ fontSize: 14, fontWeight: 600, color: p.settled ? 'var(--text-3)' : 'var(--text)' }}>{p.name}</span>
                  {p.settled
                    ? <Pill color="rgba(148,163,184,0.15)" textColor="var(--text-3)">paid</Pill>
                    : p.amount_paid > 0 && (
                      <div style={{ fontSize: 11, color: 'var(--gold)', marginTop: 1 }}>
                        {fmtINR(p.amount_paid)} paid · {fmtINR(p.share - p.amount_paid)} left
                      </div>
                    )
                  }
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{
                  fontWeight: 700, fontSize: 14, color: p.settled ? 'var(--text-3)' : 'var(--text)',
                  fontVariantNumeric: 'tabular-nums',
                }}>{fmtINR(p.share)}</span>
                {!p.settled && (
                  <button onClick={() => onSettlePart(split.id, p.id)} style={{
                    padding: '4px 10px', borderRadius: 8, fontSize: 11, fontWeight: 700,
                    background: 'var(--accent)', color: 'var(--on-accent)', border: 'none', cursor: 'pointer',
                  }}>Mark paid</button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}

function AddSplitModal({ onClose, onAdded, peopleNames = [] }) {
  const { toast } = useToast()
  const [form, setForm] = useState({ description: '', total_amount: '', date: today(), paid_by: 'me' })
  const [participants, setParticipants] = useState([{ name: '', share: '' }])
  const [loading, setLoading] = useState(false)

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const setP = (i, k, v) => setParticipants(ps => ps.map((p, idx) => idx === i ? { ...p, [k]: v } : p))
  const addParticipant = () => setParticipants(ps => [...ps, { name: '', share: '' }])
  const removeParticipant = i => setParticipants(ps => ps.filter((_, idx) => idx !== i))

  const totalShares = participants.reduce((s, p) => s + (parseFloat(p.share) || 0), 0)
  const splitEvenly = () => {
    const amt = parseFloat(form.total_amount)
    if (!amt || participants.length === 0) return
    const share = Math.round((amt / participants.length) * 100) / 100
    setParticipants(ps => ps.map(p => ({ ...p, share: String(share) })))
  }

  const submit = async () => {
    if (!form.description || !form.total_amount) return toast('Description and amount required', 'error')
    const parts = participants.filter(p => p.name && p.share > 0)
    if (parts.length === 0) return toast('Add at least one participant', 'error')
    setLoading(true)
    try {
      await post('/splits', {
        ...form,
        total_amount: parseFloat(form.total_amount),
        participants: parts.map(p => ({ name: p.name, share: parseFloat(p.share) })),
      })
      toast('Split added', 'success')
      onAdded()
      onClose()
    } catch { toast('Failed to add split', 'error') } finally { setLoading(false) }
  }

  return (
    <Modal title="Add Split" onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <label style={labelStyle}>Description</label>
          <input style={inputStyle} placeholder="e.g. Dinner at Smoke House" value={form.description} onChange={e => set('description', e.target.value)} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div>
            <label style={labelStyle}>Total Amount (₹)</label>
            <input style={inputStyle} type="number" placeholder="0" value={form.total_amount} onChange={e => set('total_amount', e.target.value)} />
          </div>
          <div>
            <label style={labelStyle}>Date</label>
            <input style={inputStyle} type="date" value={form.date} onChange={e => set('date', e.target.value)} />
          </div>
        </div>
        <div>
          <label style={labelStyle}>Paid by</label>
          <AutocompleteInput
              placeholder="You (leave 'me') or person's name"
              value={form.paid_by}
              suggestions={peopleNames}
              onChange={e => set('paid_by', e.target.value)}
              onSelect={s => set('paid_by', s)}
              inputStyle={inputStyle}
            />
        </div>

        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <label style={{ ...labelStyle, marginBottom: 0 }}>Participants</label>
            <div style={{ display: 'flex', gap: 6 }}>
              <button onClick={splitEvenly} style={{
                fontSize: 11, fontWeight: 600, padding: '4px 10px', borderRadius: 7,
                border: '1px solid var(--border)', background: 'transparent', color: 'var(--accent)', cursor: 'pointer',
              }}>Split evenly</button>
              <button onClick={addParticipant} style={{
                fontSize: 11, fontWeight: 600, padding: '4px 10px', borderRadius: 7,
                border: '1px solid var(--border)', background: 'var(--accent)', color: 'var(--on-accent)', cursor: 'pointer',
              }}>+ Add</button>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {participants.map((p, i) => (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 100px 32px', gap: 8, alignItems: 'center' }}>
                <AutocompleteInput
                  placeholder="Name"
                  value={p.name}
                  suggestions={peopleNames}
                  onChange={e => setP(i, 'name', e.target.value)}
                  onSelect={s => setP(i, 'name', s)}
                  inputStyle={inputStyle}
                />
                <input style={inputStyle} type="number" placeholder="₹ share" value={p.share} onChange={e => setP(i, 'share', e.target.value)} />
                <button onClick={() => removeParticipant(i)} style={{
                  width: 32, height: 32, borderRadius: 8, border: '1px solid var(--border)',
                  background: 'transparent', color: 'var(--text-3)', cursor: 'pointer', fontSize: 14,
                }}>✕</button>
              </div>
            ))}
          </div>
          {totalShares > 0 && (
            <div style={{ marginTop: 6, fontSize: 12, color: 'var(--text-2)' }}>
              Total shares: <strong>{fmtINR(totalShares)}</strong>
              {form.total_amount && Math.abs(totalShares - parseFloat(form.total_amount)) > 0.5 && (
                <span style={{ color: 'var(--gold)', marginLeft: 8 }}>
                  (differs from total by {fmtINR(Math.abs(totalShares - parseFloat(form.total_amount)))})
                </span>
              )}
            </div>
          )}
        </div>

        <button onClick={submit} disabled={loading} style={{
          width: '100%', padding: '11px 0', borderRadius: 12, fontSize: 14, fontWeight: 700,
          background: 'var(--accent)', color: 'var(--on-accent)', border: 'none', cursor: 'pointer', marginTop: 4,
          opacity: loading ? 0.6 : 1,
        }}>{loading ? 'Adding…' : 'Add Split'}</button>
      </div>
    </Modal>
  )
}

// ── Per-person settlement modal ─────────────────────────────────────────────
function PersonSettleModal({ name, totalDue, onClose, onSettled }) {
  const { toast } = useToast()
  const [amount, setAmount] = useState(String(totalDue))
  const [loading, setLoading] = useState(false)

  const submit = async () => {
    const amt = parseFloat(amount)
    if (!(amt > 0)) return toast('Enter a valid amount', 'error')
    if (amt > totalDue + 0.01) return toast(`Cannot exceed total due of ${fmtINR(totalDue)}`, 'error')
    setLoading(true)
    try {
      const res = await post('/splits/person-settle', { name, amount: amt })
      toast(`Settled ${fmtINR(res.applied)} from ${name}`, 'success')
      onSettled()
      onClose()
    } catch { toast('Failed to settle', 'error') } finally { setLoading(false) }
  }

  return (
    <Modal title={`Settle with ${name}`} onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{
          background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.25)',
          borderRadius: 12, padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        }}>
          <span style={{ fontSize: 13, color: 'var(--text-2)', fontWeight: 600 }}>Total pending</span>
          <span style={{ fontWeight: 800, fontSize: 18, color: 'var(--gold)', fontVariantNumeric: 'tabular-nums' }}>{fmtINR(totalDue)}</span>
        </div>
        <div>
          <label style={labelStyle}>Amount received (₹)</label>
          <input
            style={inputStyle}
            type="number"
            value={amount}
            onChange={e => setAmount(e.target.value)}
            autoFocus
          />
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={() => setAmount(String(totalDue))} style={{
            flex: 1, padding: '9px 0', borderRadius: 10, fontSize: 13, fontWeight: 600,
            border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', cursor: 'pointer',
          }}>Full amount</button>
          <button onClick={submit} disabled={loading} style={{
            flex: 2, padding: '9px 0', borderRadius: 10, fontSize: 13, fontWeight: 700,
            background: 'var(--accent)', color: 'var(--on-accent)', border: 'none', cursor: 'pointer',
            opacity: loading ? 0.6 : 1,
          }}>{loading ? 'Settling…' : 'Confirm settlement'}</button>
        </div>
      </div>
    </Modal>
  )
}

// ── Main tab ──────────────────────────────────────────────────────────────────
export default function People() {
  const { toast } = useToast()
  const [loans, setLoans] = useState([])
  const [splits, setSplits] = useState([])
  const [loadingLoans, setLoadingLoans] = useState(true)
  const [loadingSplits, setLoadingSplits] = useState(true)
  const [showAddLoan, setShowAddLoan] = useState(false)
  const [showAddSplit, setShowAddSplit] = useState(false)
  const [showSettled, setShowSettled] = useState(false)
  const [activeTab, setActiveTab] = useState('loans')
  const [peopleNames, setPeopleNames] = useState([])
  const [settlingPerson, setSettlingPerson] = useState(null) // { name, totalDue }
  const [partialSettlingLoan, setPartialSettlingLoan] = useState(null) // loan object

  useEffect(() => {
    get('/loans/people-names').then(setPeopleNames).catch(() => {})
  }, [])

  const fetchLoans = useCallback(async () => {
    setLoadingLoans(true)
    try {
      const data = await get(`/loans${showSettled ? '?include_settled=1' : ''}`)
      setLoans(Array.isArray(data) ? data : [])
    } catch { toast('Failed to load loans', 'error') } finally { setLoadingLoans(false) }
  }, [showSettled])

  const fetchSplits = useCallback(async () => {
    setLoadingSplits(true)
    try {
      const data = await get('/splits')
      setSplits(Array.isArray(data) ? data : [])
    } catch { toast('Failed to load splits', 'error') } finally { setLoadingSplits(false) }
  }, [])

  useEffect(() => { fetchLoans() }, [fetchLoans])
  useEffect(() => { fetchSplits() }, [fetchSplits])

  const settleLoan = async (id) => {
    try {
      await post(`/loans/${id}/settle`, {})
      toast('Marked as settled', 'success')
      fetchLoans()
    } catch { toast('Failed to settle', 'error') }
  }

  const deleteLoan = async (id) => {
    try {
      await del(`/loans/${id}`)
      toast('Deleted', 'success')
      fetchLoans()
    } catch { toast('Failed to delete', 'error') }
  }

  const settleParticipant = async (splitId, partId) => {
    try {
      await post(`/splits/${splitId}/participants/${partId}/settle`, {})
      toast('Marked as paid', 'success')
      fetchSplits()
    } catch { toast('Failed to mark paid', 'error') }
  }

  const deleteSplit = async (id) => {
    try {
      await del(`/splits/${id}`)
      toast('Deleted', 'success')
      fetchSplits()
    } catch { toast('Failed to delete', 'error') }
  }

  const lent     = loans.filter(l => l.direction === 'lent')
  const borrowed = loans.filter(l => l.direction === 'borrowed')
  const totalLent     = lent.reduce((s, l) => s + (l.remaining ?? l.amount), 0)
  const totalBorrowed = borrowed.reduce((s, l) => s + (l.remaining ?? l.amount), 0)

  const pendingSplits   = splits.filter(s => !s.settled)
  const pendingSplitAmt = pendingSplits.reduce((s, sp) =>
    s + sp.participants.filter(p => !p.settled).reduce((a, p) => a + p.share, 0), 0)

  const personDuesMap = {}
  for (const sp of pendingSplits) {
    for (const p of sp.participants) {
      if (!p.settled) {
        const key = p.name.trim()
        personDuesMap[key] = (personDuesMap[key] ?? 0) + p.share
      }
    }
  }
  const personDueEntries = Object.entries(personDuesMap).sort((a, b) => b[1] - a[1])

  return (
    <div className="page-stagger" style={{ display: 'flex', flexDirection: 'column', gap: 24, minWidth: 0 }}>

      <PageHero
        title={<>People &amp; Balances</>}
        subtitle="Keep track of direct friendly loans, communal splits, and settlements."
      />

      {/* Summary banner - Figma style */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12, minWidth: 0 }}>
        <div style={{ background: 'var(--tint-sage)', border: '1px solid #8fa89b', borderRadius: 20, padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-2)' }}>Others Owe You</div>
          <div className="font-display" style={{ fontSize: 24, fontWeight: 800, letterSpacing: '-0.03em', color: 'var(--text)' }}>{fmtINRCompact(totalLent)}</div>
        </div>
        <div style={{ background: 'var(--tint-peach)', border: '1px solid #e9c5b2', borderRadius: 20, padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-2)' }}>You Owe Others</div>
          <div className="font-display" style={{ fontSize: 24, fontWeight: 800, letterSpacing: '-0.03em', color: 'var(--text)' }}>{fmtINRCompact(totalBorrowed)}</div>
        </div>
        <div style={{ background: 'var(--tint-lavender)', border: '1px solid #c8b8e8', borderRadius: 20, padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-2)' }}>Splits Pending</div>
          <div className="font-display" style={{ fontSize: 24, fontWeight: 800, letterSpacing: '-0.03em', color: 'var(--text)' }}>{fmtINRCompact(pendingSplitAmt)}</div>
        </div>
      </div>

      {/* Tab switcher */}
      <SubTabs tabs={['Loans', 'Splits']} active={activeTab === 'loans' ? 'Loans' : 'Splits'} onChange={t => setActiveTab(t === 'Loans' ? 'loans' : 'splits')} />


      {/* Loans tab */}
      {activeTab === 'loans' && (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
            <div>
              <div className="font-display" style={{ fontSize: 20, fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.03em' }}>Direct Loans &amp; Debts</div>
              <div style={{ fontSize: 13, color: 'var(--text-2)', marginTop: 2 }}>{lent.length} lent · {borrowed.length} borrowed</div>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-2)', cursor: 'pointer' }}>
                <input type="checkbox" checked={showSettled} onChange={e => setShowSettled(e.target.checked)} />
                Show settled
              </label>
              <button onClick={() => setShowAddLoan(true)} style={{
                padding: '8px 16px', borderRadius: 12, fontSize: 13, fontWeight: 600,
                background: 'var(--accent)', color: 'var(--on-accent)', border: 'none', cursor: 'pointer',
              }}>+ Add Loan Record</button>
            </div>
          </div>

          {loadingLoans ? (
            <PageLoader minHeight={200} />
          ) : loans.length === 0 ? (
            <Card style={{ textAlign: 'center', padding: '36px 20px', color: 'var(--text-3)' }}>
              No loans yet. Add one to start tracking.
            </Card>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {lent.length > 0 && (
                <>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-deep)', textTransform: 'uppercase', letterSpacing: '0.08em', padding: '0 4px' }}>
                    They owe you
                  </div>
                  {lent.map(l => <LoanCard key={l.id} loan={l} onSettle={settleLoan} onDelete={deleteLoan} onPartialSettle={setPartialSettlingLoan} />)}
                </>
              )}
              {borrowed.length > 0 && (
                <>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--danger)', textTransform: 'uppercase', letterSpacing: '0.08em', padding: '0 4px', marginTop: lent.length > 0 ? 8 : 0 }}>
                    You owe them
                  </div>
                  {borrowed.map(l => <LoanCard key={l.id} loan={l} onSettle={settleLoan} onDelete={deleteLoan} onPartialSettle={setPartialSettlingLoan} />)}
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* Splits tab */}
      {activeTab === 'splits' && (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
            <div>
              <div className="font-display" style={{ fontSize: 20, fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.03em' }}>Recent Shared Splits</div>
              <div style={{ fontSize: 13, color: 'var(--text-2)', marginTop: 2 }}>{pendingSplits.length} active · {splits.length - pendingSplits.length} settled</div>
            </div>
            <button onClick={() => setShowAddSplit(true)} style={{
              padding: '8px 16px', borderRadius: 12, fontSize: 13, fontWeight: 600,
              background: 'var(--accent)', color: 'var(--on-accent)', border: 'none', cursor: 'pointer',
            }}>+ Add Split</button>
          </div>

          {personDueEntries.length > 0 && (
            <Card style={{ marginBottom: 16, padding: '14px 18px' }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 10 }}>
                Owes you
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {personDueEntries.map(([name, amt]) => (
                  <div key={name} style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '8px 10px', borderRadius: 10,
                    background: 'rgba(245,158,11,0.05)',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div style={{
                        width: 30, height: 30, borderRadius: 999, flexShrink: 0,
                        background: 'var(--accent-light)', color: 'var(--accent)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontWeight: 700, fontSize: 12,
                      }}>{name[0]?.toUpperCase()}</div>
                      <span style={{ fontWeight: 600, fontSize: 14, color: 'var(--text)' }}>{name}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{
                        fontWeight: 800, fontSize: 15, color: 'var(--gold)',
                        fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em',
                      }}>{fmtINR(amt)}</span>
                      <button
                        onClick={() => setSettlingPerson({ name, totalDue: amt })}
                        style={{
                          padding: '4px 12px', borderRadius: 8, fontSize: 12, fontWeight: 700,
                          background: 'var(--accent)', color: 'var(--on-accent)', border: 'none', cursor: 'pointer',
                        }}
                      >Settle</button>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {loadingSplits ? (
            <PageLoader minHeight={200} />
          ) : splits.length === 0 ? (
            <Card style={{ textAlign: 'center', padding: '36px 20px', color: 'var(--text-3)' }}>
              No splits yet. Add one to split a bill with friends.
            </Card>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {splits.map(s => (
                <SplitCard key={s.id} split={s} onSettlePart={settleParticipant} onDelete={deleteSplit} />
              ))}
            </div>
          )}
        </div>
      )}

      {showAddLoan  && <AddLoanModal  onClose={() => setShowAddLoan(false)}  onAdded={fetchLoans}  peopleNames={peopleNames} />}
      {showAddSplit && <AddSplitModal onClose={() => setShowAddSplit(false)} onAdded={fetchSplits} peopleNames={peopleNames} />}
      {partialSettlingLoan && (
        <PartialSettleLoanModal
          loan={partialSettlingLoan}
          onClose={() => setPartialSettlingLoan(null)}
          onDone={fetchLoans}
        />
      )}
      {settlingPerson && (
        <PersonSettleModal
          name={settlingPerson.name}
          totalDue={settlingPerson.totalDue}
          onClose={() => setSettlingPerson(null)}
          onSettled={fetchSplits}
        />
      )}
    </div>
  )
}
