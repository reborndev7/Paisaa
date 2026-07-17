import { useState, useRef, useEffect } from 'react'

/**
 * A text input with a dropdown suggestion list.
 * - Filters suggestions as the user types.
 * - Closes on click-outside, Escape, or after picking a suggestion.
 * - `suggestions` — full list of strings to filter from.
 * - `inputStyle` — optional style override for the <input>.
 * - All other props (value, onChange, placeholder, etc.) pass through to <input>.
 */
export function AutocompleteInput({ suggestions = [], inputStyle = {}, onSelect, ...inputProps }) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef(null)

  const query = (inputProps.value ?? '').toLowerCase().trim()
  const filtered = query.length === 0
    ? suggestions.slice(0, 8)
    : suggestions.filter(s => s.toLowerCase().includes(query)).slice(0, 8)

  useEffect(() => {
    if (!open) return
    const handler = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  const pick = (name) => {
    onSelect?.(name)
    setOpen(false)
  }

  const baseInput = {
    width: '100%',
    padding: '9px 12px',
    borderRadius: 10,
    border: '1px solid var(--border)',
    background: 'var(--surface)',
    color: 'var(--text)',
    fontSize: 14,
    boxSizing: 'border-box',
    outline: 'none',
    ...inputStyle,
  }

  return (
    <div ref={wrapRef} style={{ position: 'relative', width: '100%' }}>
      <input
        {...inputProps}
        style={baseInput}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          inputProps.onChange?.(e)
          setOpen(true)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false)
          inputProps.onKeyDown?.(e)
        }}
        autoComplete="off"
      />
      {open && filtered.length > 0 && (
        <div style={{
          position: 'absolute',
          top: 'calc(100% + 4px)',
          left: 0, right: 0,
          background: 'var(--surface)',
          border: '1px solid var(--border)',
          borderRadius: 10,
          zIndex: 200,
          boxShadow: '0 8px 24px rgba(20,16,42,0.12)',
          overflow: 'hidden',
        }}>
          {filtered.map((s, i) => (
            <div
              key={i}
              onMouseDown={(e) => { e.preventDefault(); pick(s) }}
              style={{
                padding: '9px 13px',
                fontSize: 13,
                color: 'var(--text)',
                cursor: 'pointer',
                borderBottom: i < filtered.length - 1 ? '1px solid var(--border)' : 'none',
              }}
              onMouseEnter={e => e.currentTarget.style.background = 'var(--accent-light)'}
              onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
            >
              {s}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
