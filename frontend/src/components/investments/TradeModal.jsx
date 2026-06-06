import { useEffect, useMemo, useState } from 'react'
import { Modal, FormField, PInput, Btn, SubTabs } from '../ui.jsx'
import { Icon } from '../icons.jsx'
import { fmtINR } from '../../utils/formatters.js'

/**
 * One modal for both BUY and SELL across stocks AND mutual funds.
 * Caller supplies `kind: 'stock' | 'mf'` and the row being traded. On submit
 * we call back with { type, quantity|units, price|nav, date, notes } and the
 * parent's `onSubmit` does the API call.
 *
 * Shows a live preview of "what your position will look like after this trade"
 * so the user can verify before clicking confirm.
 */
export function TradeModal({ open, onClose, onSubmit, row, kind = 'stock' }) {
  const [type, setType]   = useState('BUY')
  const [qty,  setQty]    = useState('')
  const [px,   setPx]     = useState('')
  const [date, setDate]   = useState(() => new Date().toISOString().slice(0, 10))
  const [busy, setBusy]   = useState(false)
  const [err,  setErr]    = useState(null)

  useEffect(() => {
    if (!open) {
      setType('BUY'); setQty(''); setPx(''); setErr(null); setBusy(false)
      setDate(new Date().toISOString().slice(0, 10))
    }
  }, [open])

  if (!row) return null

  const isMf       = kind === 'mf'
  const qtyLabel   = isMf ? 'Units'    : 'Quantity'
  const pxLabel    = isMf ? 'NAV (₹)'  : 'Price per share (₹)'
  const heldQty    = isMf ? row.units  : row.quantity
  const heldAvg    = isMf ? (row.nav ?? 0) : row.avg_buy_price
  const displayName = isMf
    ? (row.fund_name || 'Fund')
    : (row.company_name || row.symbol || row.isin || 'Stock')

  // Live preview
  const preview = useMemo(() => {
    const q = parseFloat(qty), p = parseFloat(px)
    if (isNaN(q) || isNaN(p) || q <= 0 || p <= 0) return null
    if (type === 'BUY') {
      const newQty = heldQty + q
      const newAvg = isMf
        ? p   // for MFs we don't track avg buy NAV; use latest NAV
        : ((heldQty * heldAvg) + (q * p)) / newQty
      return { newQty, newAvg, delta: q * p, invested: newQty * (isMf ? heldAvg || p : newAvg) }
    } else {
      const newQty = heldQty - q
      if (newQty < 0) return { error: `Cannot ${isMf ? 'redeem' : 'sell'} more than you hold (${heldQty})` }
      return { newQty, newAvg: heldAvg, delta: q * p, invested: newQty * heldAvg }
    }
  }, [type, qty, px, heldQty, heldAvg, isMf])

  const submit = async () => {
    if (!preview || preview.error) return
    setBusy(true); setErr(null)
    try {
      const body = isMf
        ? { type, units: parseFloat(qty), nav:   parseFloat(px), date }
        : { type, quantity: parseFloat(qty), price: parseFloat(px), date }
      await onSubmit(body)
      onClose()
    } catch (e) {
      setErr(e.message || 'Trade failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Record a trade" width={500}>
      <div style={{ marginTop: -6, marginBottom: 18 }}>
        <div className="mono" style={{
          fontSize: 10, fontWeight: 700, letterSpacing: '0.2em',
          color: 'var(--text-2)', textTransform: 'uppercase', marginBottom: 6,
        }}>
          {isMf ? 'Mutual fund' : 'Stock'}
        </div>
        <div className="font-display" style={{
          fontWeight: 800, fontSize: 18, color: 'var(--text)', letterSpacing: '-0.022em',
          lineHeight: 1.25,
        }}>{displayName}</div>
        <div className="mono" style={{ marginTop: 5, fontSize: 11.5, color: 'var(--text-3)', letterSpacing: '0.02em' }}>
          Held: <strong style={{ color: 'var(--text-2)' }}>{heldQty}</strong>
          {!isMf && <> @ {fmtINR(heldAvg)} avg</>}
          {isMf  && heldAvg > 0 && <> @ {fmtINR(heldAvg)} NAV</>}
        </div>
      </div>

      <SubTabs tabs={['BUY', 'SELL']} active={type} onChange={setType} />

      <div style={{ marginTop: 16, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <FormField label={qtyLabel}>
          <PInput type="number" value={qty} onChange={e => setQty(e.target.value)} placeholder="0" />
        </FormField>
        <FormField label={pxLabel}>
          <PInput type="number" value={px} onChange={e => setPx(e.target.value)} placeholder="0" />
        </FormField>
      </div>
      <FormField label="Trade date">
        <PInput type="date" value={date} onChange={e => setDate(e.target.value)} />
      </FormField>

      {/* Live preview */}
      <div style={{
        borderRadius: 14, padding: '14px 16px', marginTop: 6,
        background: preview?.error ? 'var(--danger-light)' : 'var(--surface-2)',
        border: `1px solid ${preview?.error ? 'rgba(224,77,107,0.30)' : 'var(--border-soft)'}`,
      }}>
        {!preview && (
          <div style={{ fontSize: 12.5, color: 'var(--text-3)' }}>
            Enter {qtyLabel.toLowerCase()} and {isMf ? 'NAV' : 'price'} to preview the trade.
          </div>
        )}
        {preview?.error && (
          <div style={{ fontSize: 13, color: 'var(--danger)', fontWeight: 600 }}>
            {preview.error}
          </div>
        )}
        {preview && !preview.error && (
          <>
            <div className="mono" style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.2em', color: 'var(--text-2)', textTransform: 'uppercase', marginBottom: 8 }}>
              After this trade
            </div>
            <div style={{ display: 'flex', gap: 22, flexWrap: 'wrap' }}>
              <PreviewStat label={isMf ? 'New units' : 'New qty'} value={preview.newQty} fmt="num" />
              <PreviewStat label={isMf ? 'NAV' : 'New avg price'} value={preview.newAvg} fmt="inr" />
              <PreviewStat label={type === 'BUY' ? 'Added' : 'Realised'} value={preview.delta} fmt="inr"
                accent={type === 'BUY' ? 'var(--accent)' : 'var(--success)'} />
              {!isMf && <PreviewStat label="Invested" value={preview.invested} fmt="inr" />}
            </div>
            {preview.newQty <= 0 && (
              <div style={{ marginTop: 10, fontSize: 12, color: 'var(--warning)', fontWeight: 600 }}>
                This will close the position — the row will be removed.
              </div>
            )}
          </>
        )}
      </div>

      {err && (
        <div style={{
          marginTop: 12,
          background: 'var(--danger-light)', border: '1px solid rgba(224,77,107,0.30)',
          borderRadius: 10, padding: '8px 12px', fontSize: 13, color: 'var(--danger)', fontWeight: 600,
        }}>{err}</div>
      )}

      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 18 }}>
        <Btn variant="ghost2" onClick={onClose} disabled={busy}>Cancel</Btn>
        <Btn
          onClick={submit}
          disabled={busy || !preview || preview.error}
          variant={type === 'SELL' ? 'danger' : 'primary'}
        >
          <Icon.arrowRight size={14} strokeWidth={2.4} /> Confirm {type === 'BUY' ? 'buy' : 'sell'}
        </Btn>
      </div>
    </Modal>
  )
}

function PreviewStat({ label, value, fmt, accent }) {
  const display = fmt === 'inr'
    ? fmtINR(value)
    : Number(value).toLocaleString('en-IN', { maximumFractionDigits: 3 })
  return (
    <div>
      <div className="mono" style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: '0.18em', color: 'var(--text-3)', textTransform: 'uppercase' }}>
        {label}
      </div>
      <div className="font-display" style={{
        marginTop: 3, fontSize: 16, fontWeight: 800,
        letterSpacing: '-0.022em', color: accent || 'var(--text)',
      }}>
        {display}
      </div>
    </div>
  )
}
