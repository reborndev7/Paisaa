import { useState, useRef, useLayoutEffect } from 'react'
import { Icon, BrandMark } from '../icons.jsx'

const NAV = [
  { id: 'dashboard',    label: 'Dashboard',    icon: 'dashboard'    },
  { id: 'transactions', label: 'Transactions', icon: 'transactions' },
  { id: 'investments',  label: 'Investments',  icon: 'investments'  },
  { id: 'trends',       label: 'Trends',       icon: 'trends'       },
  { id: 'people',       label: 'People',       icon: 'people'       },
  { id: 'settings',     label: 'Settings',     icon: 'settings'     },
]

/**
 * Floating dock sidebar.
 * Distinct identity comes from the BrandMark, numbered nav, and the
 * cursor-tracked liquid blob — not from rotated typography or status meters.
 */
export function Sidebar({ page, setPage, narrow, user, onLogout }) {
  const [hovered, setHovered] = useState(null)
  const itemRefs = useRef({})
  const [blob, setBlob] = useState({ y: 0, h: 0, opacity: 0 })

  const targetId = hovered ?? page

  useLayoutEffect(() => {
    const el = itemRefs.current[targetId]
    if (!el) return
    const update = () => setBlob({ y: el.offsetTop, h: el.offsetHeight, opacity: 1 })
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [targetId])

  return (
    <aside style={{
      width: narrow ? 80 : 252,
      flexShrink: 0,
      padding: 14,
      height: '100vh',
      position: 'sticky',
      top: 0,
      zIndex: 50,
      transition: 'width 0.42s var(--ease-liquid)',
    }}>
      <div
        onMouseLeave={() => setHovered(null)}
        style={{
          position: 'relative',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          background: 'rgba(255,255,255,0.74)',
          backdropFilter: 'saturate(180%) blur(22px)',
          WebkitBackdropFilter: 'saturate(180%) blur(22px)',
          border: '1px solid rgba(255,255,255,0.65)',
          borderRadius: 26,
          boxShadow:
            '0 24px 60px -20px rgba(20,16,42,0.18), ' +
            '0 8px 20px -8px rgba(20,16,42,0.08), ' +
            'inset 0 0 0 1px rgba(255,255,255,0.5)',
          overflow: 'hidden',
        }}
      >
        {/* Brand */}
        <div style={{
          padding: narrow ? '22px 0 20px' : '24px 22px 22px',
          display: 'flex',
          justifyContent: narrow ? 'center' : 'flex-start',
          alignItems: 'center',
          gap: 12,
        }}>
          <BrandMark size={narrow ? 38 : 42} />
          {!narrow && (
            <div style={{ minWidth: 0 }}>
              <div className="font-display" style={{
                fontWeight: 800, fontSize: 21, lineHeight: 1,
                color: '#14102A', letterSpacing: '-0.035em',
              }}>PAISAA</div>
            </div>
          )}
        </div>

        {/* Thin divider */}
        <div style={{
          height: 1,
          margin: narrow ? '0 18px' : '0 22px',
          background: 'linear-gradient(90deg, transparent, var(--border), transparent)',
        }} />

        {/* Nav */}
        <nav style={{
          flex: 1,
          padding: narrow ? '16px 12px' : '18px 14px',
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
        }}>
          {/* Liquid blob */}
          <div
            aria-hidden
            style={{
              position: 'absolute',
              left: narrow ? 8 : 8,
              right: narrow ? 8 : 8,
              top: blob.y,
              height: blob.h,
              opacity: blob.opacity,
              background:
                'linear-gradient(135deg, rgba(75,106,224,0.16) 0%, rgba(126,99,232,0.13) 60%, rgba(216,120,64,0.10) 100%)',
              borderRadius: 14,
              transition: 'top 0.55s var(--ease-spring), height 0.4s var(--ease-liquid), opacity 0.25s',
              boxShadow: 'inset 0 0 0 1px rgba(75,106,224,0.16)',
              pointerEvents: 'none',
              zIndex: 0,
            }}
          >
            <span style={{
              position: 'absolute', left: -2, top: '28%', bottom: '28%', width: 3,
              borderRadius: 999,
              background: 'linear-gradient(180deg, #4B6AE0, #7E63E8)',
              boxShadow: '0 0 12px rgba(75,106,224,0.5)',
            }} />
          </div>

          {NAV.map((item, idx) => (
            <NavItem
              key={item.id}
              refCb={(el) => { itemRefs.current[item.id] = el }}
              item={item}
              index={idx + 1}
              narrow={narrow}
              isActive={page === item.id}
              isHovered={hovered === item.id}
              onClick={() => setPage(item.id)}
              onHover={() => setHovered(item.id)}
            />
          ))}
        </nav>

        {/* User footer */}
        {(user || onLogout) && (
          <div style={{
            padding: narrow ? '10px 10px 14px' : '12px 14px 14px',
            borderTop: '1px solid var(--border)',
            display: 'flex', alignItems: 'center', gap: 10,
          }}>
            {user?.picture_url ? (
              <img
                src={user.picture_url}
                alt={user.name ?? 'User'}
                style={{ width: 30, height: 30, borderRadius: 999, objectFit: 'cover' }}
              />
            ) : (
              <div style={{
                width: 30, height: 30, borderRadius: 999,
                background: 'var(--accent-light)', color: 'var(--accent)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontWeight: 700, fontSize: 12,
              }}>
                {(user?.name || user?.email || 'U').slice(0, 1).toUpperCase()}
              </div>
            )}
            {!narrow && (
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{
                  fontSize: 12.5, fontWeight: 600, color: '#14102A',
                  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                }}>{user?.name || 'Signed in'}</div>
                {user?.email && (
                  <div style={{
                    fontSize: 11, color: '#8B82A8',
                    whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                  }}>{user.email}</div>
                )}
              </div>
            )}
            <button
              onClick={onLogout}
              title="Sign out"
              style={{
                border: '1px solid var(--border)', background: 'transparent',
                color: '#5B5375', cursor: 'pointer', borderRadius: 8,
                padding: '6px 8px', fontSize: 11, fontWeight: 600,
              }}
            >{narrow ? '⏻' : 'Sign out'}</button>
          </div>
        )}
      </div>
    </aside>
  )
}

function NavItem({ item, index, narrow, isActive, isHovered, onClick, onHover, refCb }) {
  const IconCmp = Icon[item.icon]
  const num = String(index).padStart(2, '0')
  const accentText = isActive ? '#4B6AE0' : isHovered ? '#14102A' : '#5B5375'

  return (
    <button
      ref={refCb}
      onClick={onClick}
      onMouseEnter={onHover}
      title={narrow ? item.label : undefined}
      style={{
        position: 'relative',
        zIndex: 1,
        width: '100%',
        display: 'grid',
        gridTemplateColumns: narrow ? '1fr' : 'auto 1fr auto',
        alignItems: 'center',
        columnGap: narrow ? 0 : 13,
        justifyItems: narrow ? 'center' : 'stretch',
        padding: narrow ? '11px 0' : '11px 14px',
        borderRadius: 12,
        border: 'none',
        background: 'transparent',
        color: accentText,
        fontSize: 14,
        fontWeight: isActive ? 700 : 500,
        cursor: 'pointer',
        textAlign: 'left',
        letterSpacing: '-0.008em',
        transition: 'color 0.3s var(--ease-liquid), transform 0.4s var(--ease-spring)',
        transform: isHovered && !isActive ? 'translateX(2px)' : 'translateX(0)',
      }}
    >
      <span style={{
        display: 'inline-flex',
        color: isActive ? '#4B6AE0' : '#8B82A8',
        transform: isActive ? 'scale(1.05)' : 'scale(1)',
        transition: 'transform 0.4s var(--ease-spring), color 0.3s',
      }}>
        <IconCmp size={20} strokeWidth={isActive ? 2.1 : 1.7} />
      </span>
      {!narrow && (
        <>
          <span style={{ justifySelf: 'start' }}>
            {item.label}
          </span>
          {/* Fixed-width mono number column so all numbers right-align cleanly */}
          <span className="mono" style={{
            width: 22,
            textAlign: 'right',
            fontSize: 10,
            color: isActive ? '#4B6AE0' : 'var(--text-3)',
            fontWeight: 600,
            letterSpacing: '0.04em',
            transition: 'color 0.3s, opacity 0.3s',
            opacity: isActive || isHovered ? 1 : 0.55,
            fontVariantNumeric: 'tabular-nums',
          }}>
            {num}
          </span>
        </>
      )}
    </button>
  )
}

// ─── Bottom Nav (mobile) ─────────────────────────────────────────────────────
export function BottomNav({ page, setPage }) {
  return (
    <div className="glass" style={{
      position: 'fixed', bottom: 'calc(12px + var(--safe-bottom))', left: 10, right: 10, zIndex: 200,
      borderRadius: 22,
      borderColor: 'var(--border)',
      // More opaque than the default glass so scrolling content behind it
      // doesn't muddy the labels.
      background: 'rgba(250,248,245,0.94)',
      display: 'flex', height: 62,
      boxShadow: '0 12px 32px -8px rgba(20,16,42,0.18), 0 4px 10px rgba(20,16,42,0.08)',
      padding: '0 2px',
    }}>
      {NAV.map(item => {
        const isA = page === item.id
        const IconCmp = Icon[item.icon]
        return (
          <button
            key={item.id}
            onClick={() => setPage(item.id)}
            className="liquid"
            style={{
              flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column',
              alignItems: 'center', justifyContent: 'center',
              border: 'none', background: 'none', cursor: 'pointer',
              color: isA ? '#4B6AE0' : '#8B82A8',
              gap: 3, padding: '6px 1px', borderRadius: 16,
            }}
          >
            <IconCmp size={20} strokeWidth={isA ? 2.1 : 1.7} />
            <span style={{ fontSize: 9, fontWeight: isA ? 700 : 500, letterSpacing: '-0.01em', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {item.label}
            </span>
          </button>
        )
      })}
    </div>
  )
}
