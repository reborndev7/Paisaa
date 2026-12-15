import { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { CATEGORY_COLORS } from '../utils/categoryColors.js'
import { Icon } from './icons.jsx'

// ── Responsive breakpoint hook ────────────────────────────────────────────────
export function useBreakpoint() {
  const [w, setW] = useState(typeof window !== 'undefined' ? window.innerWidth : 1280)
  useEffect(() => {
    const handler = () => setW(window.innerWidth)
    window.addEventListener('resize', handler)
    return () => window.removeEventListener('resize', handler)
  }, [])
  return { isMobile: w < 640, isTablet: w >= 640 && w < 1024, isDesktop: w >= 1024, w }
}

// ── 3D Tilt Hook ──────────────────────────────────────────────────────────────
// Pointer-reactive tilt + light spot. Mouse only (touch has no hover), off for reduced motion.
export function useCardTilt(maxTilt = 9) {
  const ref = useRef(null)
  const [t, setT] = useState({ rx: 0, ry: 0, gx: 50, gy: 50 })
  useEffect(() => {
    const el = ref.current
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const onMove = (e) => {
      const r = el.getBoundingClientRect()
      const x = (e.clientX - r.left) / r.width
      const y = (e.clientY - r.top) / r.height
      setT({ rx: (y - 0.5) * -maxTilt, ry: (x - 0.5) * maxTilt, gx: x * 100, gy: y * 100 })
    }
    const onLeave = () => setT({ rx: 0, ry: 0, gx: 50, gy: 50 })
    el.addEventListener('mousemove', onMove)
    el.addEventListener('mouseleave', onLeave)
    return () => {
      el.removeEventListener('mousemove', onMove)
      el.removeEventListener('mouseleave', onLeave)
    }
  }, [maxTilt])
  return {
    ref,
    tiltStyle: { transform: `perspective(900px) rotateX(${t.rx}deg) rotateY(${t.ry}deg) translateZ(4px)`, transition: 'transform 0.12s ease-out' },
    shimmer: `transparent`,
  }
}

// ── Gradient 3D KPI Card ──────────────────────────────────────────────────────
export function TiltCard({ gradient, label, value, sub, subColor, icon, children, style }) {
  const { ref, tiltStyle, shimmer } = useCardTilt(11)
  return (
    <div ref={ref} style={{
      ...tiltStyle, ...style,
      background: gradient ?? 'var(--accent)',
      borderRadius: 20, padding: '22px 20px', color: 'var(--on-accent)',
      position: 'relative', overflow: 'hidden', cursor: 'default',
      boxShadow: '0 10px 36px rgba(0,0,0,0.14)',
    }}>
      <div style={{ position: 'absolute', inset: 0, background: shimmer, borderRadius: 20, pointerEvents: 'none' }} />
      <div style={{ position: 'absolute', width: 130, height: 130, borderRadius: '50%', background: 'rgba(255,255,255,0.07)', top: -45, right: -35 }} />
      <div style={{ position: 'absolute', width: 80, height: 80, borderRadius: '50%', background: 'rgba(255,255,255,0.05)', bottom: -20, left: -18 }} />
      <div style={{ position: 'relative', zIndex: 1 }}>
        {icon && <div style={{ fontSize: 20, marginBottom: 8, opacity: 0.85 }}>{icon}</div>}
        {label && <div style={{ fontSize: 11, fontWeight: 600, opacity: 0.75, marginBottom: 5, textTransform: 'uppercase', letterSpacing: '0.07em' }}>{label}</div>}
        {value !== undefined && <div style={{ fontSize: 'clamp(16px, 4.4vw, 28px)', fontWeight: 800, lineHeight: 1.1, fontFamily: "'Bricolage Grotesque Variable','Bricolage Grotesque',sans-serif", letterSpacing: '-0.5px', minWidth: 0, overflowWrap: 'anywhere' }}>{value}</div>}
        {sub && <div style={{ fontSize: 12, marginTop: 5, fontWeight: 500, color: subColor ?? 'rgba(255,255,255,0.72)' }}>{sub}</div>}
        {children}
      </div>
    </div>
  )
}

// ── Surface Card ──────────────────────────────────────────────────────────────
export function Card({ children, style, onClick, noPad }) {
  const [hov, setHov] = useState(false)
  const { isMobile } = useBreakpoint()
  return (
    <div onClick={onClick}
      onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{
        // Frosted glass, same surface as the app's cards.
        background: 'var(--glass-bg)', WebkitBackdropFilter: 'var(--glass-blur)', backdropFilter: 'var(--glass-blur)',
        borderRadius: 'var(--r-lg)', border: '1px solid var(--glass-border)',
        boxShadow: hov ? 'var(--shadow-md), inset 0 1px 0 rgba(255,255,255,0.55)' : 'var(--shadow-sm), inset 0 1px 0 rgba(255,255,255,0.55)',
        transition: 'box-shadow 0.4s var(--ease-liquid), transform 0.4s var(--ease-liquid)',
        transform: hov && onClick ? 'translateY(-3px)' : 'none',
        padding: noPad ? 0 : isMobile ? '16px' : '22px 24px',
        cursor: onClick ? 'pointer' : 'default',
        ...style,
      }}>{children}</div>
  )
}

// ── Section Header inside a card ──────────────────────────────────────────────
export function CardTitle({ children, action }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18, gap: 12 }}>
      <span className="font-display" style={{ fontWeight: 800, fontSize: 18, color: 'var(--text)', letterSpacing: '-0.025em' }}>{children}</span>
      {action}
    </div>
  )
}

// ── Modal ─────────────────────────────────────────────────────────────────────
// Centered dialog on desktop; a native-feeling bottom sheet on mobile (slides
// up from the bottom edge, rounded top, drag-handle affordance, thumb-reachable).
export function Modal({ open, onClose, title, children, width, maxHeight, bottomOffset = 0 }) {
  const { isMobile } = useBreakpoint()
  if (!open) return null
  // Portalled to <body>: opened from inside a glass card, a fixed overlay would otherwise sit in that card's layer.
  return createPortal(
    <div style={{
      position: 'fixed', inset: 0, zIndex: 10000,
      background: 'rgba(42,44,43,0.50)',
      backdropFilter: 'blur(10px) saturate(150%)',
      WebkitBackdropFilter: 'blur(10px) saturate(150%)',
      display: 'flex',
      alignItems: isMobile ? 'flex-end' : 'center',
      justifyContent: 'center',
      padding: isMobile ? 0 : 16,
      animation: 'paisaaFadeIn 0.2s var(--ease-out)',
    }} onClick={onClose}>
      <div style={{
        background: 'var(--surface)',
        borderRadius: isMobile ? '26px 26px 0 0' : 24,
        width: isMobile ? '100%' : (width ?? 520),
        maxWidth: '100%',
        maxHeight: maxHeight ?? (isMobile ? '92vh' : '90vh'),
        overflow: 'auto',
        boxShadow: 'var(--shadow-lg)',
        animation: isMobile ? 'paisaaSheetUp 0.34s var(--ease-out)' : 'paisaaSlideUp 0.32s var(--ease-spring)',
        border: '1px solid var(--border)',
        marginBottom: isMobile && bottomOffset ? bottomOffset : 0,
        paddingBottom: isMobile && !bottomOffset ? 'var(--safe-bottom)' : 0,
        transition: 'max-height 0.28s cubic-bezier(0.22,1,0.36,1), margin-bottom 0.28s cubic-bezier(0.22,1,0.36,1)',
      }} onClick={e => e.stopPropagation()} className="modal-scroll">
        {isMobile && (
          <div aria-hidden style={{ display: 'flex', justifyContent: 'center', paddingTop: 10 }}>
            <span style={{ width: 38, height: 4, borderRadius: 999, background: 'var(--border)' }} />
          </div>
        )}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: isMobile ? '14px 20px 16px' : '20px 26px',
          borderBottom: '1px solid var(--border)',
          position: isMobile ? 'sticky' : 'static', top: 0, background: 'var(--surface)', zIndex: 1,
        }}>
          <span className="font-display" style={{ fontWeight: 800, fontSize: 19, color: 'var(--text)', letterSpacing: '-0.025em' }}>{title}</span>
          <button onClick={onClose} aria-label="Close" style={{
            background: 'var(--surface-2)', border: 'none', cursor: 'pointer',
            color: 'var(--text-2)', width: isMobile ? 40 : 34, height: isMobile ? 40 : 34, borderRadius: isMobile ? 12 : 10,
            flexShrink: 0,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            transition: 'background 0.2s, color 0.2s',
          }} onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--surface-3)'; e.currentTarget.style.color = 'var(--text)' }}
             onMouseLeave={(e) => { e.currentTarget.style.background = 'var(--surface-2)'; e.currentTarget.style.color = 'var(--text-2)' }}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
          </button>
        </div>
        <div style={{ padding: isMobile ? '20px 20px 24px' : '24px 26px' }}>{children}</div>
      </div>
    </div>,
    document.body,
  )
}

// ── Category Badge ─────────────────────────────────────────────────────────────
export function Badge({ category, size }) {
  const color = CATEGORY_COLORS[category] ?? '#6B7280'
  const r = parseInt(color.slice(1, 3), 16), g = parseInt(color.slice(3, 5), 16), b = parseInt(color.slice(5, 7), 16)
  const bg = `rgba(${r},${g},${b},0.10)`
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: size === 'lg' ? '4px 12px' : '2px 9px', borderRadius: 999, fontSize: size === 'lg' ? 13 : 11, fontWeight: 600, background: bg, color, whiteSpace: 'nowrap' }}>
      <span style={{ width: 5, height: 5, borderRadius: '50%', background: color, display: 'inline-block', flexShrink: 0 }} />
      {category}
    </span>
  )
}

// ── Payment Mode pill ─────────────────────────────────────────────────────────
export function ModePill({ mode }) {
  const map = { 'UPI': 'var(--accent)', 'Credit Card': '#EF4444', 'Cash': '#10B981', 'Scapia Rupay': '#D87840', 'Scapia Visa': '#0EA5E9', 'Rupay Credit': '#EC4899', 'ATM': '#6B7280' }
  const c = map[mode] ?? '#6B7280'
  return <span style={{ padding: '2px 9px', borderRadius: 999, fontSize: 11, fontWeight: 600, background: `${c}18`, color: c, whiteSpace: 'nowrap' }}>{mode}</span>
}

// ── Form controls ─────────────────────────────────────────────────────────────
export function FormField({ label, children }) {
  return (
    <div style={{ marginBottom: 15 }}>
      <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text)', marginBottom: 5 }}>{label}</label>
      {children}
    </div>
  )
}

export function PInput({ value, onChange, placeholder, type, style, onKeyDown, onFocus, disabled, autoFocus }) {
  const [focus, setFocus] = useState(false)
  return (
    <input type={type ?? 'text'} value={value} onChange={onChange} placeholder={placeholder}
      onKeyDown={onKeyDown} autoFocus={autoFocus}
      onFocus={e => { setFocus(true); onFocus?.(e) }} onBlur={() => setFocus(false)}
      disabled={disabled}
      style={{ width: '100%', padding: '9px 13px', fontSize: 14, border: `1.5px solid ${focus ? 'var(--accent)' : 'var(--border)'}`, borderRadius: 10, outline: 'none', color: 'var(--text)', background: 'var(--surface)', boxSizing: 'border-box', boxShadow: focus ? '0 0 0 3px rgba(26,58,58,0.10)' : 'none', transition: 'border 0.15s,box-shadow 0.15s', ...style }} />
  )
}

// Custom-styled select (avoids the ugly native macOS dropdown).
// Renders a button + animated dropdown panel. Keyboard accessible.
// `multiple`: value is the picked values joined by "|" ("" = none); the "" option clears them all.
export function PSelect({ value, onChange, options, style, placeholder, bare, align = 'left', multiple }) {
  const [open, setOpen]   = useState(false)
  const [focus, setFocus] = useState(false)
  const [hov, setHov]     = useState(-1)
  const [pos, setPos]     = useState(null)
  const ref = useRef(null)
  const listRef = useRef(null)

  const norm = (options ?? []).map(o => typeof o === 'string' ? { value: o, label: o } : o)
  const picked = multiple ? String(value ?? '').split('|').filter(Boolean) : []
  const isPicked = (o) => multiple ? (o.value === '' ? !picked.length : picked.includes(String(o.value))) : String(o.value) === String(value)
  const shown = norm.filter(o => o.value !== '' || !multiple).filter(isPicked)
  const selected = multiple
    ? (picked.length ? { label: shown[0]?.label + (picked.length > 1 ? ` +${picked.length - 1}` : '') } : norm.find(o => o.value === ''))
    : norm.find(isPicked)

  // The list is portalled to <body> with fixed positioning so a modal's scroll
  // container can't clip it; it flips upward when there's no room below.
  const openList = () => {
    const r = ref.current?.getBoundingClientRect()
    if (r) {
      const below = window.innerHeight - r.bottom
      const up = below < 280 && r.top > below
      setPos({ left: r.left, width: r.width, ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }), maxHeight: Math.max(160, Math.min(320, (up ? r.top : below) - 16)) })
    }
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return
    const inside = (t) => ref.current?.contains(t) || listRef.current?.contains(t)
    const onDoc = (e) => { if (!inside(e.target)) setOpen(false) }
    const onScroll = (e) => { if (!listRef.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', onDoc)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onScroll)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onScroll)
    }
  }, [open])

  const pick = (opt) => {
    if (multiple) {
      const v = String(opt.value)
      const next = v === '' ? [] : picked.includes(v) ? picked.filter(x => x !== v) : [...picked, v]
      return onChange?.({ target: { value: next.join('|') } })
    }
    setOpen(false)
    onChange?.({ target: { value: opt.value } })
  }

  const onKey = (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && open && hov >= 0) { e.preventDefault(); pick(norm[hov]) }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open ? setOpen(false) : openList() }
    else if (e.key === 'Escape') setOpen(false)
    else if (e.key === 'ArrowDown') { e.preventDefault(); if (!open) openList(); setHov(h => Math.min(h + 1, norm.length - 1)) }
    else if (e.key === 'ArrowUp')   { e.preventDefault(); setHov(h => Math.max(h - 1, 0)) }
  }

  return (
    <div ref={ref} style={{ position: 'relative', width: '100%', ...style }}>
      <button type="button"
        onClick={() => (open ? setOpen(false) : openList())}
        onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
        onKeyDown={onKey}
        style={{
          width: '100%', fontSize: 14,
          outline: 'none', color: selected ? 'var(--text)' : 'var(--text-3)',
          boxSizing: 'border-box', cursor: 'pointer',
          textAlign: align, position: 'relative',
          fontFamily: "'Plus Jakarta Sans Variable',sans-serif", fontWeight: 500,
          // `bare` drops the trigger's own chrome so the select can sit flush
          // inside a container that already provides the surface (e.g. MonthNav).
          ...(bare ? {
            padding: '6px 30px 6px 10px',
            border: 'none', borderRadius: 999, background: 'transparent',
            transition: 'background 0.15s',
          } : {
            padding: '9px 36px 9px 13px', borderRadius: 10,
            border: `1.5px solid ${focus || open ? 'var(--accent)' : 'var(--border)'}`,
            background: 'var(--surface)',
            boxShadow: focus || open ? '0 0 0 3px rgba(26,58,58,0.10)' : 'none',
            transition: 'border 0.15s, box-shadow 0.15s',
          }),
        }}>
        {selected?.label ?? placeholder ?? 'Select…'}
        <svg width="11" height="11" viewBox="0 0 12 12" style={{ position: 'absolute', right: 12, top: '50%', transform: `translateY(-50%) rotate(${open ? 180 : 0}deg)`, transition: 'transform 0.15s', pointerEvents: 'none' }}>
          <path d="M3 4.5L6 7.5L9 4.5" stroke="var(--text-2)" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && pos && createPortal(
        <div ref={listRef} style={{
          position: 'fixed', left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, zIndex: 20000,
          background: 'var(--surface)', borderRadius: 12, border: '1px solid var(--border)',
          boxShadow: 'var(--shadow-lg)',
          maxHeight: pos.maxHeight, overflowY: 'auto', padding: 4,
          animation: 'paisaaSlideUp 0.15s ease-out',
        }}>
          {norm.map((opt, i) => {
            const isSel = isPicked(opt)
            const isHov = hov === i
            return (
              <button type="button" key={String(opt.value) + i}
                onMouseEnter={() => setHov(i)} onMouseLeave={() => setHov(-1)}
                onClick={() => pick(opt)}
                style={{
                  width: '100%', textAlign: 'left',
                  padding: '8px 12px', fontSize: 13,
                  fontFamily: "'Plus Jakarta Sans Variable',sans-serif",
                  fontWeight: isSel ? 700 : 500,
                  background: isSel ? 'var(--accent-light)' : isHov ? 'var(--surface-2)' : 'transparent',
                  color: isSel ? 'var(--accent)' : 'var(--text)',
                  border: 'none', borderRadius: 8, cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  transition: 'background 0.1s',
                }}>
                <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{opt.label}</span>
                {isSel && (
                  <svg width="13" height="13" viewBox="0 0 14 14"><path d="M3 7.5L5.5 10L11 4" stroke="var(--accent)" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round"/></svg>
                )}
              </button>
            )
          })}
        </div>,
        document.body,
      )}
    </div>
  )
}

// ── Button ─────────────────────────────────────────────────────────────────────
export function Btn({ children, onClick, variant, size, disabled, style }) {
  const [hov, setHov] = useState(false)
  const [press, setPress] = useState(false)
  const v = variant ?? 'primary'
  const s = size ?? 'md'
  const pad = s === 'sm' ? '7px 14px' : s === 'lg' ? '14px 26px' : '10px 20px'
  const fs = s === 'sm' ? 13 : s === 'lg' ? 16 : 14
  const base = {
    border: 'none', borderRadius: 12,
    cursor: disabled ? 'not-allowed' : 'pointer',
    fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 7,
    transition: 'all 0.3s var(--ease-liquid)',
    opacity: disabled ? 0.45 : 1, padding: pad, fontSize: fs,
    letterSpacing: '-0.005em',
    transform: press ? 'scale(0.97)' : 'scale(1)',
  }
  const variants = {
    primary: {
      background: hov ? 'var(--accent-2)' : 'var(--accent-solid)',
      color: 'var(--on-accent)',
      boxShadow: hov
        ? '0 8px 20px -8px rgba(96,116,105,0.40)'
        : '0 2px 8px -4px rgba(96,116,105,0.30)',
    },
    ghost:   { background: hov ? 'var(--accent-light)' : 'transparent', color: 'var(--accent-deep)', boxShadow: 'inset 0 0 0 1px var(--border)' },
    ghost2:  { background: hov ? 'var(--surface-3)' : 'var(--surface)', color: 'var(--text-2)', boxShadow: 'inset 0 0 0 1px var(--border)' },
    danger:  { background: hov ? '#C85C41' : 'var(--danger)', color: 'var(--on-accent)', boxShadow: '0 2px 8px -4px rgba(217,105,76,0.35)' },
  }
  return (
    <button onClick={disabled ? undefined : onClick}
      onMouseEnter={() => setHov(true)} onMouseLeave={() => { setHov(false); setPress(false) }}
      onMouseDown={() => setPress(true)} onMouseUp={() => setPress(false)}
      style={{ ...base, ...variants[v], ...style }}>{children}</button>
  )
}

// ── Row action buttons ─────────────────────────────────────────────────────
// Desktop: compact icon-only square. Mobile: full-width labelled + larger tap.
export function IconBtn({ onClick, tone = 'ghost', label, children, size = 32 }) {
  const [hov, setHov] = useState(false)
  const tones = {
    ghost:  { color: hov ? 'var(--accent)' : 'var(--text-2)', bg: hov ? 'var(--accent-light)' : 'var(--surface-2)', bd: 'var(--border)' },
    danger: { color: hov ? 'var(--on-accent)' : 'var(--danger)', bg: hov ? 'var(--danger)' : 'var(--danger-light)', bd: 'transparent' },
  }
  const t = tones[tone]
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label}
      onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{
        width: size, height: size, borderRadius: 9, flexShrink: 0,
        border: `1px solid ${t.bd}`, background: t.bg, color: t.color,
        cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        transition: 'background 0.15s, color 0.15s',
      }}>
      {children}
    </button>
  )
}

export function WideActionBtn({ onClick, tone = 'ghost', icon, children }) {
  const tones = {
    ghost:  { color: 'var(--accent)', bg: 'var(--accent-light)', bd: 'transparent' },
    danger: { color: 'var(--on-accent)', bg: 'var(--danger)', bd: 'transparent' },
  }
  const t = tones[tone]
  return (
    <button type="button" onClick={onClick}
      style={{
        flex: 1, height: 32, borderRadius: 8,
        border: `1px solid ${t.bd}`, background: t.bg, color: t.color,
        cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        gap: 5, fontSize: 12, fontWeight: 600, fontFamily: 'inherit', letterSpacing: '-0.005em',
      }}>
      {icon}{children}
    </button>
  )
}

// ── Sub-tabs ──────────────────────────────────────────────────────────────────
export function SubTabs({ tabs, active, onChange }) {
  // App-style segmented control: tinted track, white glass pill for the active tab. Labels never wrap;
  // the strip scrolls sideways when it doesn't fit.
  return (
    <div style={{ maxWidth: '100%', overflowX: 'auto', scrollbarWidth: 'none' }}>
      <div role="tablist" style={{ display: 'inline-flex', gap: 2, background: 'color-mix(in srgb, var(--text) 6%, transparent)', borderRadius: 'var(--r-sm)', padding: 4 }}>
        {tabs.map(t => {
          const on = active === t
          return (
            <button key={t} role="tab" aria-selected={on} onClick={() => onChange(t)}
              style={{
                padding: '8px 18px', fontSize: 13.5, fontWeight: on ? 650 : 500, whiteSpace: 'nowrap',
                borderRadius: 'calc(var(--r-sm) - 3px)', border: 'none', cursor: 'pointer',
                background: on ? 'var(--surface)' : 'transparent', color: on ? 'var(--text)' : 'var(--text-2)',
                boxShadow: on ? 'var(--shadow-sm)' : 'none', transition: 'all 0.2s var(--ease-out)',
              }}>
              {t}
            </button>
          )
        })}
      </div>
    </div>
  )
}

// ── Empty State ────────────────────────────────────────────────────────────────
export function EmptyState({ msg }) {
  return (
    <div style={{ padding: '56px 20px', textAlign: 'center', color: 'var(--text-3)', fontSize: 14 }}>
      <svg width="56" height="56" viewBox="0 0 56 56" style={{ margin: '0 auto 14px', display: 'block', opacity: 0.6 }}>
        <defs>
          <linearGradient id="es-grad" x1="0" y1="0" x2="56" y2="56">
            <stop offset="0" stopColor="#C4BDD8"/>
            <stop offset="1" stopColor="#E5DFD6"/>
          </linearGradient>
        </defs>
        <circle cx="28" cy="28" r="20" fill="none" stroke="url(#es-grad)" strokeWidth="2.5" strokeDasharray="3 5" />
        <path d="M22 26h12M22 30h8" stroke="url(#es-grad)" strokeWidth="2.5" strokeLinecap="round" fill="none"/>
      </svg>
      <div style={{ fontSize: 14, color: 'var(--text-2)', fontWeight: 500 }}>{msg ?? 'Nothing here yet.'}</div>
    </div>
  )
}

// ── Progress Bar ───────────────────────────────────────────────────────────────
// Same style as the app: track tinted in the bar's own colour, gradient fill that grows in,
// optional target marker (0..100).
export function ProgressBar({ pct, color, height, target }) {
  const c = pct >= 100 ? 'var(--danger)' : (color ?? 'var(--accent-solid)')
  const h = height ?? 8
  return (
    <div style={{ position: 'relative', height: h, borderRadius: 999, background: `color-mix(in srgb, ${c} 14%, transparent)` }}>
      <div style={{
        height: '100%', width: `${Math.max(0, Math.min(pct, 100))}%`, minWidth: pct > 0 ? h : 0, borderRadius: 999,
        background: c,
        transition: 'width 0.7s var(--ease-out)',
      }} />
      {target != null && (
        <div style={{ position: 'absolute', top: -h * 0.35, bottom: -h * 0.35, left: `${Math.min(Math.max(target, 0), 100)}%`, width: 2, borderRadius: 2, background: c, transform: 'translateX(-1px)' }} />
      )}
    </div>
  )
}

// ── Stat number ───────────────────────────────────────────────────────────────
export function StatNum({ val, color, size }) {
  return (
    <span style={{ fontFamily: "'Bricolage Grotesque Variable','Bricolage Grotesque',sans-serif", fontWeight: 800, fontSize: size ?? 26, color: color ?? 'var(--text)', letterSpacing: '-0.4px', lineHeight: 1.1 }}>
      {val}
    </span>
  )
}

// ── Table row with hover actions ──────────────────────────────────────────────
// Actions reveal on hover on desktop, but touch has no hover — so on mobile they
// stay visible, otherwise Edit/Delete would be unreachable.
export function TableRow({ children, onEdit, onDelete }) {
  const [hov, setHov] = useState(false)
  const { isMobile } = useBreakpoint()
  return (
    <tr onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{ borderBottom: '1px solid var(--border-soft)', background: hov ? 'var(--surface-2)' : 'var(--surface)', transition: 'background 0.12s' }}>
      {children}
      {(onEdit || onDelete) && (
        <td style={{ padding: '10px 14px', textAlign: 'right' }}>
          <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', opacity: isMobile || hov ? 1 : 0, transition: 'opacity 0.15s' }}>
            {onEdit && <Btn size="sm" variant="ghost" onClick={onEdit}>Edit</Btn>}
            {onDelete && <Btn size="sm" variant="danger" onClick={onDelete}>Del</Btn>}
          </div>
        </td>
      )}
    </tr>
  )
}

// ── Table wrapper ─────────────────────────────────────────────────────────────
export function DataTable({ columns, children, emptyMsg, isEmpty, minWidth = 520 }) {
  return (
    <div style={{ borderRadius: 16, border: '1px solid var(--border)', overflow: 'hidden', background: 'var(--surface)' }}>
      <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', minWidth }}>
        <thead>
          <tr style={{ background: 'var(--surface-2)', borderBottom: '1px solid var(--border)' }}>
            {columns.map(col => (
              <th key={col.key ?? col.label} style={{ padding: '11px 16px', textAlign: col.align ?? 'left', fontSize: 11, fontWeight: 700, color: 'var(--text-2)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{col.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {isEmpty
            ? <tr><td colSpan={columns.length} style={{ padding: '48px', textAlign: 'center', color: 'var(--text-3)', fontSize: 14 }}>{emptyMsg ?? 'No data found'}</td></tr>
            : children}
        </tbody>
      </table>
      </div>
    </div>
  )
}
