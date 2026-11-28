import { useState } from 'react'
import { Icon } from '../icons.jsx'
import { ThemeToggle } from '../ThemeToggle.jsx'
import { ProfileMenuButton } from './ProfileMenu.jsx'

const NAV = [
  { id: 'dashboard',    label: 'Home',         icon: 'dashboard'    },
  { id: 'transactions', label: 'Ledger',       icon: 'transactions' },
  { id: 'investments',  label: 'Holdings',     icon: 'investments'  },
  { id: 'wealth',       label: 'Wealth Plan',  icon: 'wealth'       },
]
// Trends, People, Recurring and Settings sit under the profile picture (ProfileMenu.jsx), like the app.

/**
 * Flat editorial sidebar — a full-height white column flush to the left edge.
 * Calm sage palette: active items get a soft pill, everything else is quiet.
 */
export function Sidebar({ page, setPage, narrow, user, onLogout }) {
  return (
    <aside style={{
      width: narrow ? 78 : 248,
      flexShrink: 0,
      height: '100vh',
      position: 'sticky',
      top: 0,
      zIndex: 50,
      background: 'var(--surface)',
      borderRight: '1px solid var(--border)',
      display: 'flex',
      flexDirection: 'column',
      animation: 'paisaaSidebarIn 0.5s var(--ease-out) both',
    }}>
      {/* Brand */}
      <div style={{
        padding: narrow ? '26px 0 22px' : '26px 24px 22px',
        display: 'flex',
        justifyContent: narrow ? 'center' : 'flex-start',
        alignItems: 'center',
        gap: 11,
      }}>
        {!narrow && (
          <span className="font-display" style={{
            fontWeight: 700, fontSize: 25, lineHeight: 1,
            color: 'var(--accent-deep)', letterSpacing: '-0.03em',
          }}>paisaa</span>
        )}
      </div>

      {/* Nav */}
      <nav style={{
        flex: 1,
        padding: narrow ? '8px 12px' : '8px 16px',
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
      }}>
        {NAV.map((item) => (
          <NavItem
            key={item.id}
            item={item}
            narrow={narrow}
            isActive={page === item.id}
            onClick={() => setPage(item.id)}
          />
        ))}
      </nav>

      {!narrow && (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '0 16px' }}>
          <ThemeToggle />
        </div>
      )}

      {/* User footer */}
      {(user || onLogout) && (
        <div style={{
          margin: narrow ? '10px' : '14px 16px 18px',
          padding: narrow ? '10px 8px' : '10px 12px',
          borderRadius: 16,
          background: 'var(--surface-2)',
          border: '1px solid var(--border)',
          display: 'flex', alignItems: 'center', gap: 10,
        }}>
          <ProfileMenuButton user={user} page={page} setPage={setPage} onLogout={onLogout} size={34} place="above" align="left" style={{ flex: 1, minWidth: 0 }}>
            {!narrow && (
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{user?.name || 'Signed in'}</div>
                <div style={{ fontSize: 11.5, color: 'var(--text-2)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Menu, settings, sign out</div>
              </div>
            )}
          </ProfileMenuButton>
        </div>
      )}
    </aside>
  )
}

function NavItem({ item, narrow, isActive, onClick }) {
  const [hov, setHov] = useState(false)
  const IconCmp = Icon[item.icon]
  const tint = isActive ? 'var(--text)' : hov ? 'var(--text)' : 'var(--text-2)'

  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      title={narrow ? item.label : undefined}
      style={{
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: narrow ? 'center' : 'flex-start',
        gap: narrow ? 0 : 13,
        padding: narrow ? '12px 0' : '11px 13px',
        borderRadius: 12,
        border: 'none',
        background: isActive ? 'var(--accent-light)' : hov ? 'var(--surface-2)' : 'transparent',
        color: tint,
        fontSize: 14.5,
        fontWeight: isActive ? 700 : 500,
        cursor: 'pointer',
        textAlign: 'left',
        letterSpacing: '-0.01em',
        transition: 'background 0.2s var(--ease-liquid), color 0.2s',
      }}
    >
      <span style={{ display: 'inline-flex', color: isActive ? 'var(--accent-deep)' : tint }}>
        <IconCmp size={20} strokeWidth={isActive ? 2 : 1.7} />
      </span>
      {!narrow && <span>{item.label}</span>}
    </button>
  )
}

// ─── Bottom Nav (mobile) ─────────────────────────────────────────────────────
export function BottomNav({ page, setPage }) {
  return (
    <div className="glass" style={{
      // Leaves room on the right for the AI button, which sits in line with the bar.
      position: 'fixed', bottom: 'calc(12px + var(--safe-bottom))', left: 10, right: 82, zIndex: 200,
      borderRadius: 22,
      borderColor: 'var(--border)',
      background: 'var(--bg-blur)',
      display: 'flex', height: 62,
      boxShadow: '0 12px 32px -8px rgba(42,44,43,0.14), 0 4px 10px rgba(42,44,43,0.06)',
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
              color: isA ? 'var(--accent-deep)' : 'var(--text-2)',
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
