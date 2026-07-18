import Skeleton, { SkeletonTheme } from 'react-loading-skeleton'
import { useTheme } from '../hooks/useTheme.js'

function useSkelColors() {
  const { theme } = useTheme()
  return theme === 'dark'
    ? { base: '#2A2A2A', highlight: '#333333' }
    : { base: '#EDE8E0', highlight: '#F5F1EB' }
}

export function SkelWrap({ children }) {
  const { base, highlight } = useSkelColors()
  return (
    <SkeletonTheme baseColor={base} highlightColor={highlight}>
      {children}
    </SkeletonTheme>
  )
}

/* ─── Dashboard ───────────────────────────────────────────────── */
export function DashboardSkeleton() {
  return (
    <SkelWrap>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
        {/* Balance hero */}
        <div>
          <Skeleton width={120} height={14} borderRadius={6} />
          <Skeleton width={220} height={44} borderRadius={8} style={{ marginTop: 8 }} />
        </div>
        {/* Stat cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12 }}>
          {[0,1,2].map(i => (
            <div key={i} style={{ borderRadius: 16, overflow: 'hidden' }}>
              <Skeleton height={80} borderRadius={16} />
            </div>
          ))}
        </div>
        {/* Charts row */}
        <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: 16 }}>
          <Skeleton height={240} borderRadius={16} />
          <Skeleton height={240} borderRadius={16} />
        </div>
        {/* Recent activity rows */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Skeleton width={140} height={20} borderRadius={6} />
          {[0,1,2,3].map(i => (
            <Skeleton key={i} height={56} borderRadius={12} />
          ))}
        </div>
      </div>
    </SkelWrap>
  )
}

/* ─── Expense table rows ──────────────────────────────────────── */
export function ExpenseTableSkeleton({ rows = 6, isMobile = false }) {
  return (
    <SkelWrap>
      <div style={{ display: 'flex', flexDirection: 'column', gap: isMobile ? 10 : 0 }}>
        {Array.from({ length: rows }).map((_, i) => (
          isMobile
            ? <Skeleton key={i} height={70} borderRadius={12} />
            : <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 2fr 1fr 1fr 1fr', gap: 12, padding: '12px 0', borderBottom: '1px solid transparent', alignItems: 'center' }}>
                <Skeleton height={14} borderRadius={6} />
                <Skeleton height={14} borderRadius={6} />
                <Skeleton height={14} borderRadius={6} />
                <Skeleton height={14} borderRadius={6} />
                <Skeleton height={14} width={80} borderRadius={6} style={{ marginLeft: 'auto' }} />
              </div>
        ))}
      </div>
    </SkelWrap>
  )
}

/* ─── Recurring card list ─────────────────────────────────────── */
export function RecurringSkeleton({ rows = 4 }) {
  return (
    <SkelWrap>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderRadius: 14, overflow: 'hidden' }}>
            <Skeleton circle width={36} height={36} />
            <div style={{ flex: 1 }}>
              <Skeleton height={13} width="55%" borderRadius={6} />
              <Skeleton height={11} width="35%" borderRadius={6} style={{ marginTop: 6 }} />
            </div>
            <Skeleton height={16} width={64} borderRadius={6} />
          </div>
        ))}
      </div>
    </SkelWrap>
  )
}

/* ─── Investments table ───────────────────────────────────────── */
export function InvestmentsSkeleton({ rows = 5 }) {
  return (
    <SkelWrap>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr 1fr', gap: 12, padding: '13px 0', alignItems: 'center' }}>
            <div>
              <Skeleton height={13} width="70%" borderRadius={6} />
              <Skeleton height={11} width="40%" borderRadius={6} style={{ marginTop: 5 }} />
            </div>
            {[0,1,2,3].map(j => <Skeleton key={j} height={13} borderRadius={6} />)}
          </div>
        ))}
      </div>
    </SkelWrap>
  )
}

/* ─── People — loan/split cards ──────────────────────────────── */
export function PeopleSkeleton({ rows = 4 }) {
  return (
    <SkelWrap>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '16px', borderRadius: 14, overflow: 'hidden' }}>
            <Skeleton circle width={40} height={40} />
            <div style={{ flex: 1 }}>
              <Skeleton height={13} width="50%" borderRadius={6} />
              <Skeleton height={11} width="30%" borderRadius={6} style={{ marginTop: 6 }} />
            </div>
            <Skeleton height={18} width={80} borderRadius={8} />
          </div>
        ))}
      </div>
    </SkelWrap>
  )
}

/* ─── Income table rows ───────────────────────────────────────── */
export function IncomeSkeleton({ rows = 6 }) {
  return (
    <SkelWrap>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 2fr 1fr 1fr 1fr', gap: 12, padding: '12px 0', alignItems: 'center' }}>
            <Skeleton height={13} borderRadius={6} />
            <Skeleton height={13} borderRadius={6} />
            <Skeleton height={13} borderRadius={6} />
            <Skeleton height={13} borderRadius={6} />
            <Skeleton height={13} width={80} borderRadius={6} style={{ marginLeft: 'auto' }} />
          </div>
        ))}
      </div>
    </SkelWrap>
  )
}

/* ─── Transactions income list (mobile cards) ─────────────────── */
export function TransactionIncomeSkeleton({ rows = 5 }) {
  return (
    <SkelWrap>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {Array.from({ length: rows }).map((_, i) => (
          <Skeleton key={i} height={64} borderRadius={12} />
        ))}
      </div>
    </SkelWrap>
  )
}

/* ─── AI Insight panel ────────────────────────────────────────── */
export function AIInsightSkeleton() {
  return (
    <SkelWrap>
      <div style={{ padding: '4px 0' }}>
        <Skeleton height={13} borderRadius={6} />
        <Skeleton height={13} width="85%" borderRadius={6} style={{ marginTop: 6 }} />
        <Skeleton height={13} width="60%" borderRadius={6} style={{ marginTop: 6 }} />
      </div>
    </SkelWrap>
  )
}
