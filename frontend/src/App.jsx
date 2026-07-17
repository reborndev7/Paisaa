import { useState, useEffect, lazy, Suspense } from 'react'
import { Sidebar, BottomNav } from './components/layout/Sidebar.jsx'
import { ToastProvider } from './components/layout/ToastProvider.jsx'
import { ErrorBoundary } from './components/layout/ErrorBoundary.jsx'
import { useBreakpoint } from './components/ui.jsx'
import { monthKeyNow, fmtMonthKey, fmtINRCompact } from './utils/formatters.js'
import { get } from './api/client.js'
import { useAuth } from './hooks/useAuth.js'
import { LoginScreen } from './components/auth/LoginScreen.jsx'
import { MemeBotWidget } from './components/MemeBotWidget.jsx'
import { BrandMark } from './components/icons.jsx'

const Dashboard   = lazy(() => import('./tabs/Dashboard.jsx'))
const Transactions = lazy(() => import('./tabs/Transactions.jsx'))
const Investments = lazy(() => import('./tabs/Investments.jsx'))
const Trends      = lazy(() => import('./tabs/Trends.jsx'))
const Settings    = lazy(() => import('./tabs/Settings.jsx'))
const People      = lazy(() => import('./tabs/People.jsx'))

const PAGE_COMPONENTS = {
  dashboard: Dashboard, transactions: Transactions,
  investments: Investments, trends: Trends, settings: Settings,
  people: People,
}

const PAGE_META = {
  dashboard:    { title: 'Dashboard',    sub: () => `${fmtMonthKey(monthKeyNow())} · Personal Finance` },
  transactions: { title: 'Transactions', sub: () => 'Expenses & Income' },
  investments:  { title: 'Investments',  sub: () => 'Portfolio overview' },
  trends:       { title: 'Trends',       sub: () => 'Spending analysis' },
  settings:     { title: 'Settings',     sub: () => 'Budgets, import & system' },
  people:       { title: 'People',       sub: () => 'Loans, splits & balances' },
}

function PageFallback() {
  return (
    <div style={{ padding: 32, display: 'flex', flexDirection: 'column', gap: 16 }}>
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="skeleton" style={{ height: 80, borderRadius: 16 }} />
      ))}
    </div>
  )
}

function FullScreenLoader() {
  return (
    <div style={{
      minHeight: '100vh', display: 'flex',
      alignItems: 'center', justifyContent: 'center',
    }}>
      <div className="skeleton" style={{ width: 220, height: 56, borderRadius: 16 }} />
    </div>
  )
}

export default function App() {
  const [page, setPage] = useState('dashboard')
  const [headerStats, setHeaderStats] = useState(null)
  const bp = useBreakpoint()
  const { user, status, logout } = useAuth()
  const meta = PAGE_META[page] ?? PAGE_META.dashboard
  const ActivePage = PAGE_COMPONENTS[page] ?? Dashboard

  useEffect(() => {
    if (status !== 'authenticated') return
    get(`/analytics/summary/${monthKeyNow()}`).then(d => {
      const bal = d.balance?.closing_bal ?? d.balance?.closing_balance ?? 0
      const rate = d.savings_rate ?? 0
      setHeaderStats({ balance: bal, savings: rate })
    }).catch(() => {})
  }, [status])

  if (status === 'loading')   return <FullScreenLoader />
  if (status === 'anonymous') return <LoginScreen />

  return (
    <ToastProvider>
      <div style={{ display: 'flex', minHeight: '100vh' }}>

        {!bp.isMobile && (
          <Sidebar page={page} setPage={setPage} narrow={bp.isTablet} user={user} onLogout={logout} />
        )}

        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, overflow: 'hidden' }}>

          {bp.isMobile && (
            <div className="glass" style={{
              padding: '12px 16px',
              display: 'flex', alignItems: 'center', gap: 12,
              position: 'sticky', top: 0, zIndex: 100,
              borderTop: 'none', borderLeft: 'none', borderRight: 'none',
              borderBottom: '1px solid var(--border)',
              background: 'rgba(244,242,238,0.78)',
            }}>
              <BrandMark size={34} />
              <div className="font-display" style={{ fontWeight: 800, fontSize: 18, color: 'var(--text)', letterSpacing: '-0.025em' }}>
                {meta.title}
              </div>
              <div style={{ flex: 1 }} />
              {headerStats && (
                <div className="mono" style={{
                  fontSize: 11, fontWeight: 700,
                  padding: '5px 10px', borderRadius: 999,
                  background: 'var(--accent-light)', color: 'var(--accent)',
                }}>
                  {fmtINRCompact(headerStats.balance)}
                </div>
              )}
              {user?.picture_url ? (
                <img
                  src={user.picture_url}
                  alt={user.name ?? 'User'}
                  onClick={logout}
                  title="Sign out"
                  style={{ width: 28, height: 28, borderRadius: 999, cursor: 'pointer', objectFit: 'cover' }}
                />
              ) : (
                <button
                  onClick={logout}
                  title="Sign out"
                  style={{
                    fontSize: 11, padding: '5px 10px', borderRadius: 999,
                    border: '1px solid var(--border)', background: 'transparent',
                    color: 'var(--text)', cursor: 'pointer',
                  }}
                >Sign out</button>
              )}
            </div>
          )}

          <main style={{
            flex: 1,
            padding: bp.isMobile ? '18px 14px calc(104px + var(--safe-bottom))' : bp.isTablet ? '28px 22px 48px' : '36px 36px 56px',
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            WebkitOverflowScrolling: 'touch',
          }}>
            <div key={page} style={{ animation: bp.isMobile ? 'paisaaPageIn 0.30s var(--ease-liquid)' : 'paisaaFadeIn 0.34s var(--ease-liquid)' }}>
              <ErrorBoundary resetKey={page}>
                <Suspense fallback={<PageFallback />}>
                  <ActivePage />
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
