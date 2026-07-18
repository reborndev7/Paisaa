import { useEffect, useRef, useState } from 'react'
import { useBreakpoint } from './ui.jsx'

/**
 * Amount field + numpad, per Figma `paisaa-add-expense-numpad` (13:851).
 *
 * Drop-in for `<PInput type="number" />` — emits the same `{ target: { value } }`
 * so call sites keep `onChange={e => set('amount', e.target.value)}`.
 *
 * The field stays a real input so hardware keyboards, paste and desktop typing
 * all still work. On mobile it is readOnly to stop the OS keypad fighting the
 * custom pad for screen space.
 */

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back']

/** Guards decimal-money input: one dot, at most two decimals, no '007'. */
export function applyKey(current, key) {
  const v = String(current ?? '')
  if (key === 'back') return v.slice(0, -1)
  if (key === '.') return v.includes('.') ? v : (v === '' ? '0.' : v + '.')
  const [, dec] = v.split('.')
  if (dec !== undefined && dec.length >= 2) return v
  if (v === '0') return key            // replace a lone leading zero
  return v + key
}

export function AmountInput({ value, onChange, placeholder = '0', autoFocus, onNumpadToggle }) {
  const { isMobile } = useBreakpoint()
  const [open, setOpen] = useState(false)
  const setNumpad = (v) => { setOpen(v); onNumpadToggle?.(v) }
  const wrapRef = useRef(null)
  const padRef = useRef(null)

  const emit = (next) => onChange?.({ target: { value: next } })
  const press = (key) => {
    emit(applyKey(value, key))
  }

  // Mobile only: close sheet on Escape + scroll field into view when numpad opens.
  useEffect(() => {
    if (!open || !isMobile) return
    const onKey = (e) => { if (e.key === 'Escape') setNumpad(false) }
    // Tap anywhere that isn't the pad or the amount field itself → close it.
    const onDown = (e) => {
      if (padRef.current?.contains(e.target)) return
      if (wrapRef.current?.contains(e.target)) return
      setNumpad(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    // Scroll the field into view after the sheet lifts + resizes (~300ms)
    const timer = setTimeout(() => {
      wrapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 320)
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onDown); clearTimeout(timer) }
  }, [open, isMobile])

  const pad = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {[0, 3, 6, 9].map(start => (
        <div key={start} style={{ display: 'flex', gap: 12 }}>
          {KEYS.slice(start, start + 3).map(k => (
            <NumKey key={k} k={k} onPress={press} />
          ))}
        </div>
      ))}
    </div>
  )

  return (
    <div ref={wrapRef} style={{ position: 'relative' }}>
      <div
        onClick={() => { if (isMobile) setNumpad(true) }}
        style={{
          display: 'flex', alignItems: 'center', gap: 6,
          background: 'var(--surface)',
          border: `1.5px solid ${open ? 'var(--accent)' : 'var(--border)'}`,
          boxShadow: open ? '0 0 0 3px rgba(125,149,133,0.10)' : 'none',
          transition: 'border 0.15s, box-shadow 0.15s',
          borderRadius: 10,
          padding: '9px 13px',
          cursor: 'text',
        }}>
        <span style={{ fontSize: 15, fontWeight: 500, color: value ? 'var(--text)' : 'var(--text-3)' }}>₹</span>
        <input
          value={value ?? ''}
          onChange={e => emit(e.target.value.replace(/[^0-9.]/g, ''))}
          onFocus={() => { if (isMobile) setNumpad(true) }}
          placeholder={placeholder}
          inputMode={isMobile ? 'none' : 'decimal'}
          readOnly={isMobile}
          autoFocus={autoFocus}
          style={{
            flex: 1, minWidth: 0, border: 'none', outline: 'none', background: 'transparent',
            fontSize: 15, color: 'var(--text)', padding: 0,
            fontFamily: "'Plus Jakarta Sans Variable',sans-serif",
          }}
        />
        {/* Figma's pad has no backspace; without one a typo is uncorrectable on
            mobile, where the field is readOnly. Kept out of the 3x4 grid so the
            pad still matches the design exactly. */}
        {value ? (
          <button
            type="button" aria-label="Delete last digit"
            onClick={(e) => { e.stopPropagation(); emit(applyKey(value, 'back')) }}
            style={{
              border: 'none', background: 'transparent', cursor: 'pointer',
              color: 'var(--text-3)', display: 'grid', placeItems: 'center', padding: 2,
              flexShrink: 0,
            }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z" />
              <line x1="18" y1="9" x2="12" y2="15" />
              <line x1="12" y1="9" x2="18" y2="15" />
            </svg>
          </button>
        ) : null}
      </div>

      {open && isMobile && (
        <>
          <div ref={padRef} style={{
            position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 10002,
            background: 'var(--bg)',
            borderTop: '1px solid var(--border)',
            boxShadow: '0 -4px 8px rgba(0,0,0,0.08)',
            padding: `12px 16px calc(12px + var(--safe-bottom))`,
            animation: 'paisaaSheetUp 0.25s var(--ease-out)',
          }}>
            <div style={{ padding: '0 24px' }}>{pad}</div>
          </div>
        </>
      )}
    </div>
  )
}

function NumKey({ k, onPress }) {
  const isBack = k === 'back'
  return (
    <button
      type="button"
      onClick={() => onPress(k)}
      aria-label={isBack ? 'Backspace' : k}
      style={{
        flex: 1, minWidth: 0, height: 64,
        display: 'grid', placeItems: 'center',
        borderRadius: 16, cursor: 'pointer',
        background: isBack ? 'var(--surface-2)' : 'var(--surface)',
        border: '1px solid var(--border)',
        color: isBack ? 'var(--text-2)' : 'var(--text)',
        fontSize: 24, fontWeight: 600,
        fontFamily: "'Plus Jakarta Sans Variable',sans-serif",
        transition: 'filter 0.12s var(--ease-out)',
      }}
      onMouseDown={(e) => { e.currentTarget.style.filter = 'brightness(0.93)' }}
      onMouseUp={(e) => { e.currentTarget.style.filter = 'none' }}
      onMouseLeave={(e) => { e.currentTarget.style.filter = 'none' }}
    >
      {isBack ? (
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z" />
          <line x1="18" y1="9" x2="12" y2="15" />
          <line x1="12" y1="9" x2="18" y2="15" />
        </svg>
      ) : k}
    </button>
  )
}
