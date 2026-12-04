import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon3D } from '../Icon3D.jsx'

/** Pages that live under the profile picture instead of the main nav (same as the app's menu). */
export const MENU_PAGES = [
  { id: 'trends',    label: 'Trends',    icon: 'tile_trends' },
  { id: 'people',    label: 'People',    icon: 'tile_people' },
  { id: 'recurring', label: 'Recurring', icon: 'tile_recurring' },
  { id: 'settings',  label: 'Settings',  icon: 'tile_settings' },
]

/** Profile picture with a small hamburger badge, so it reads as "this opens a menu". */
export function ProfileAvatar({ user, size = 40, active = false }) {
  const badge = Math.max(16, Math.round(size * 0.42))
  return (
    <span style={{ position: 'relative', display: 'inline-block', width: size, height: size, flexShrink: 0 }}>
      <img src={user?.picture_url || '/avatar-illustration.png'} alt="" referrerPolicy="no-referrer"
        onError={(e) => { if (!e.currentTarget.src.includes('avatar-illustration')) e.currentTarget.src = '/avatar-illustration.png' }}
        style={{ width: size, height: size, borderRadius: 999, objectFit: 'cover', display: 'block',
          border: `1.5px solid ${active ? 'var(--accent)' : 'var(--border)'}`, background: 'var(--surface-2)' }} />
      <span aria-hidden style={{
        position: 'absolute', top: -2, right: -4, width: badge, height: badge, borderRadius: 999,
        background: 'var(--surface)', border: '1px solid var(--border)', boxShadow: '0 2px 6px rgba(0,0,0,0.12)',
        display: 'grid', placeItems: 'center', color: 'var(--text)',
      }}>
        <svg width={badge * 0.6} height={badge * 0.6} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M5 7h14M5 12h14M5 17h14" /></svg>
      </span>
    </span>
  )
}

/**
 * The profile picture as a menu button: Trends, People, Recurring, Settings, and Sign out.
 * `children` renders inside the button next to the avatar (e.g. name and email in the sidebar).
 * `place` is where the menu opens relative to the button: 'above' | 'below', aligned 'left' | 'right'.
 */
export function ProfileMenuButton({ user, page, setPage, onLogout, size = 40, place = 'below', align = 'right', children, style }) {
  const [open, setOpen] = useState(false)
  const [rect, setRect] = useState(null)
  const ref = useRef(null)
  const menuRef = useRef(null)
  useEffect(() => {
    if (!open) return
    const close = (e) => { if (!ref.current?.contains(e.target) && !menuRef.current?.contains(e.target)) setOpen(false) }
    const esc = (e) => { if (e.key === 'Escape') setOpen(false) }
    const shut = () => setOpen(false)
    document.addEventListener('mousedown', close); document.addEventListener('keydown', esc)
    window.addEventListener('resize', shut); window.addEventListener('scroll', shut, true)
    return () => {
      document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc)
      window.removeEventListener('resize', shut); window.removeEventListener('scroll', shut, true)
    }
  }, [open])
  const toggle = () => { setRect(ref.current?.getBoundingClientRect() ?? null); setOpen(o => !o) }
  const active = page === 'admin' || MENU_PAGES.some(m => m.id === page)
  const go = (id) => { setOpen(false); setPage?.(id) }

  return (
    <div ref={ref} style={{ position: 'relative', ...style }}>
      <button type="button" onClick={toggle} aria-haspopup="menu" aria-expanded={open} aria-label="Open menu"
        style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: 0, border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left', color: 'inherit' }}>
        <ProfileAvatar user={user} size={size} active={active} />
        {children}
      </button>
      {/* Portalled to <body> with fixed position: page cards (glass/animated) form their own layers and would cover it. */}
      {open && rect && createPortal(
        <div ref={menuRef} role="menu" className="glass" style={{
          position: 'fixed', zIndex: 1000, minWidth: 220, padding: 6, borderRadius: 18,
          background: 'var(--surface)', border: '1px solid var(--border)', boxShadow: '0 18px 40px -12px rgba(0,0,0,0.28)',
          ...(align === 'right' ? { right: window.innerWidth - rect.right } : { left: rect.left }),
          ...(place === 'above' ? { bottom: window.innerHeight - rect.top + 10 } : { top: rect.bottom + 10 }),
        }}>
          {[...MENU_PAGES, ...(user?.is_admin ? [{ id: 'admin', label: 'Admin', icon: 'tile_settings' }] : [])].map(m => (
            <button key={m.id} role="menuitem" type="button" onClick={() => go(m.id)}
              style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '9px 12px', borderRadius: 12, border: 'none', cursor: 'pointer',
                background: page === m.id ? 'var(--accent-light)' : 'transparent', color: 'var(--text)', fontSize: 14.5, fontWeight: page === m.id ? 700 : 500, textAlign: 'left' }}
              onMouseEnter={(e) => { if (page !== m.id) e.currentTarget.style.background = 'var(--surface-2)' }}
              onMouseLeave={(e) => { if (page !== m.id) e.currentTarget.style.background = 'transparent' }}>
              <Icon3D name={m.icon} size={30} />{m.label}
            </button>
          ))}
          {onLogout && (
            <>
              <div style={{ height: 1, background: 'var(--border)', margin: '6px 8px' }} />
              <button role="menuitem" type="button" onClick={() => { setOpen(false); onLogout() }}
                style={{ width: '100%', padding: '9px 12px', borderRadius: 12, border: 'none', cursor: 'pointer', background: 'transparent', color: 'var(--danger)', fontSize: 14, fontWeight: 600, textAlign: 'left' }}>
                Sign out
              </button>
            </>
          )}
        </div>,
        document.body,
      )}
    </div>
  )
}
