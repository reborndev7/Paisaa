import { useState, useRef, useEffect, useReducer, lazy, Suspense } from 'react'
import { privacy } from './utils/formatters.js'
import { Sidebar, BottomNav } from './components/layout/Sidebar.jsx'
import { ToastProvider } from './components/layout/ToastProvider.jsx'
import { ThemeToggle } from './components/ThemeToggle'
import { ErrorBoundary } from './components/layout/ErrorBoundary.jsx'
import { useBreakpoint } from './components/ui.jsx'
import { useAuth } from './hooks/useAuth.js'
import { useTheme } from './hooks/useTheme.js'
import { LoginScreen } from './components/auth/LoginScreen.jsx'
import { MemeBotWidget } from './components/MemeBotWidget.jsx'
import { PageLoader, WalletLoader } from './components/WalletLoader.jsx'

const Dashboard   = lazy(() => import('./tabs/Dashboard.jsx'))
const Transactions = lazy(() => import('./tabs/Transactions.jsx'))
const Investments = lazy(() => import('./tabs/Investments.jsx'))
const Wealth      = lazy(() => import('./tabs/Wealth.jsx'))
const Trends      = lazy(() => import('./tabs/Trends.jsx'))
const Settings    = lazy(() => import('./tabs/Settings.jsx'))
const People      = lazy(() => import('./tabs/People.jsx'))
const Recurring   = lazy(() => import('./tabs/Recurring.jsx'))
const Admin       = lazy(() => import('./tabs/Admin.jsx'))

const PAGE_COMPONENTS = {
  dashboard: Dashboard, transactions: Transactions,
  investments: Investments, wealth: Wealth, trends: Trends, settings: Settings,
  people: People, recurring: Recurring, admin: Admin,
}

function PageFallback() {
  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 8000,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'var(--bg)',
    }}>
      <WalletLoader />
    </div>
  )
}

function FullScreenLoader() {
  return (
    <div style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <WalletLoader />
    </div>
  )
}

export default function App() {
  const [page, setPage] = useState('dashboard')
  // Privacy eye: re-render the whole tree so every amount masks/unmasks at once.
  const [, rerender] = useReducer(x => x + 1, 0)
  useEffect(() => privacy.subscribe(rerender), [])
  const bp = useBreakpoint()
  const { user, status, logout } = useAuth()
  useTheme()  // activate saved/OS theme app-wide (login + all screens)
  const ActivePage = (page === 'admin' && !user?.is_admin) ? Dashboard : (PAGE_COMPONENTS[page] ?? Dashboard)
  const mainRef = useRef(null)

  // The <main> scroll region persists across tab switches — reset it to the top
  // whenever the page changes so each tab opens at its header.
  useEffect(() => { mainRef.current?.scrollTo({ top: 0 }) }, [page])

  if (status === 'loading')   return <FullScreenLoader />
  if (status === 'anonymous') return <LoginScreen />

  return (
    <ToastProvider>
      <div style={{ display: 'flex', height: '100dvh', overflow: 'hidden' }}>

        {!bp.isMobile && (
          <Sidebar page={page} setPage={setPage} narrow={bp.isTablet} user={user} onLogout={logout} />
        )}

        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, overflow: 'hidden' }}>

          {bp.isMobile && (
            <div style={{
              padding: '12px 16px',
              display: 'flex', alignItems: 'center', gap: 10,
              position: 'sticky', top: 0, zIndex: 100,
              borderBottom: '1px solid var(--border)',
              background: 'var(--bg-blur)',
              backdropFilter: 'saturate(180%) blur(14px)',
              WebkitBackdropFilter: 'saturate(180%) blur(14px)',
            }}>
              <span className="font-display" style={{ fontWeight: 700, fontSize: 20, color: 'var(--accent-deep)', letterSpacing: '-0.03em' }}>paisaa</span>
              <div style={{ flex: 1 }} />
              <ThemeToggle />
              <button
                onClick={logout}
                aria-label="Sign out"
                title="Sign out"
                style={{
                  width: 34, height: 34, borderRadius: 11, flexShrink: 0,
                  border: '1px solid var(--border)', background: 'var(--surface-2)',
                  color: 'var(--text-2)', cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
              </button>
            </div>
          )}

          <main ref={mainRef} style={{
            flex: 1,
            padding: bp.isMobile ? '18px 14px calc(104px + var(--safe-bottom))' : bp.isTablet ? '28px 22px 48px' : '36px 36px 56px',
            overflowY: 'auto',
            WebkitOverflowScrolling: 'touch',
          }}>
            <div key={page} style={{ animation: bp.isMobile ? 'paisaaPageIn 0.30s var(--ease-liquid)' : 'none' }}>
              <ErrorBoundary resetKey={page}>
                <Suspense fallback={<PageFallback />}>
                  <ActivePage user={user} setPage={setPage} />
                </Suspense>
              </ErrorBoundary>
            </div>
          </main>
        </div>

        {bp.isMobile && <BottomNav page={page} setPage={setPage} />}

        <MemeBotWidget />

      </div>
    </ToastProvider>
  )
}
