import { useEffect, useRef, useState } from 'react'
import { useBreakpoint } from './ui.jsx'
import { Icon } from './icons.jsx'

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

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'ok']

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

export function AmountInput({ value, onChange, placeholder = '0', autoFocus }) {
  const { isMobile } = useBreakpoint()
  const [open, setOpen] = useState(false)
  const wrapRef = useRef(null)

  const emit = (next) => onChange?.({ target: { value: next } })
  const press = (key) => {
    if (key === 'ok') return setOpen(false)
    emit(applyKey(value, key))
  }

  // Mobile only: close sheet on Escape + scroll field into view when numpad opens.
  useEffect(() => {
    if (!open || !isMobile) return
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('keydown', onKey)
    // Scroll the field into view after the sheet slides in (~250ms animation)
    const timer = setTimeout(() => {
      wrapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 280)
    return () => { document.removeEventListener('keydown', onKey); clearTimeout(timer) }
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
        onClick={() => { if (isMobile) setOpen(true) }}
        style={{
          display: 'flex', alignItems: 'center', gap: 6,
          background: 'var(--surface)',
          border: `${open ? 2 : 1}px solid ${open ? 'var(--accent-solid)' : 'var(--border)'}`,
          borderRadius: 12,
          padding: open ? '11px 13px' : '12px 14px',
          cursor: 'text',
        }}>
        <span style={{ fontSize: 15, fontWeight: 500, color: value ? 'var(--text)' : 'var(--text-3)' }}>₹</span>
        <input
          value={value ?? ''}
          onChange={e => emit(e.target.value.replace(/[^0-9.]/g, ''))}
          onFocus={() => { if (isMobile) setOpen(true) }}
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
            }}>
            <Icon.close size={14} strokeWidth={2.2} />
          </button>
        ) : null}
      </div>

      {/* Spacer: pushes the modal scroll area up so numpad doesn't overlap field */}
      {open && isMobile && <div style={{ height: 340 }} aria-hidden />}

      {open && isMobile && (
        <>
          <div onClick={() => setOpen(false)}
            style={{ position: 'fixed', inset: 0, zIndex: 10001 }} />
          <div style={{
            position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 10002,
            background: 'var(--bg)',
            borderTop: '1px solid var(--border)',
            borderTopLeftRadius: 24, borderTopRightRadius: 24,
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
  const isOk = k === 'ok'
  return (
    <button
      type="button"
      onClick={() => onPress(k)}
      aria-label={isOk ? 'Done' : k}
      style={{
        flex: 1, minWidth: 0, height: 64,
        display: 'grid', placeItems: 'center',
        borderRadius: 16, cursor: 'pointer',
        background: isOk ? 'var(--accent-solid)' : 'var(--surface)',
        border: isOk ? 'none' : '1px solid var(--border)',
        color: isOk ? 'var(--on-accent)' : 'var(--text)',
        fontSize: 24, fontWeight: 600,
        fontFamily: "'Plus Jakarta Sans Variable',sans-serif",
        transition: 'filter 0.12s var(--ease-out)',
      }}
      onMouseDown={(e) => { e.currentTarget.style.filter = 'brightness(0.96)' }}
      onMouseUp={(e) => { e.currentTarget.style.filter = 'none' }}
      onMouseLeave={(e) => { e.currentTarget.style.filter = 'none' }}
    >
      {isOk ? <Icon.check size={22} strokeWidth={2.4} color="var(--on-accent)" /> : k}
    </button>
  )
}
