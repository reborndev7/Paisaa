import { lazy, Suspense } from 'react'
import { googleLoginUrl } from '../../api/client.js'
import { FloatingBadge } from '../paisaa.jsx'
import { useBreakpoint } from '../ui.jsx'

// three.js only loads on the login page, in its own chunk.
const ArcanAvatar = lazy(() => import('./ArcanAvatar.jsx'))

// Live 3D Arcan in a soft circle, ringed by floating badges.
function Illustration({ size }) {
  return (
    <div style={{ position: 'relative', width: size, height: size, margin: '0 auto' }}>
      <div style={{
        position: 'absolute', inset: 0, borderRadius: '50%', overflow: 'hidden',
        background: '#EFE9D8', boxShadow: '0 30px 70px -30px rgba(42,44,43,0.25)',
      }}>
        <Suspense fallback={<img src="/arcan-portrait.png" alt="" aria-hidden style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}>
          <ArcanAvatar />
        </Suspense>
      </div>
      <FloatingBadge emoji="₹" label="Balance" style={{ position: 'absolute', top: '4%', left: '-6%' }} />
      <FloatingBadge emoji="🌱" label="Savings" tint="sage" style={{ position: 'absolute', top: '-2%', right: '-8%' }} />
      <FloatingBadge emoji="✨" label="Splurges" tint="lavender" style={{ position: 'absolute', bottom: '2%', left: '-8%' }} />
      <FloatingBadge emoji="✈️" label="Travel" tint="peach" style={{ position: 'absolute', bottom: '6%', right: '-6%' }} />
    </div>
  )
}

function Cta() {
  return (
    <>
      <a href={googleLoginUrl()} style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 10,
        width: '100%', padding: '16px 18px', background: 'var(--cta-bg)', color: 'var(--cta-fg)',
        border: 'none', borderRadius: 999, fontSize: 15.5, fontWeight: 700,
        letterSpacing: '-0.005em', textDecoration: 'none', cursor: 'pointer',
        boxShadow: '0 12px 30px -12px rgba(42,44,43,0.5)',
        transition: 'transform 0.2s var(--ease-out), opacity 0.2s',
      }}
        onMouseEnter={(e) => { e.currentTarget.style.opacity = '0.92' }}
        onMouseLeave={(e) => { e.currentTarget.style.opacity = '1' }}>
        <GoogleGlyph /> let's get started
      </a>
    </>
  )
}

export function LoginScreen() {
  const { isMobile } = useBreakpoint()

  if (isMobile) {
    return (
      <div style={{
        minHeight: '100dvh', background: 'var(--bg)', display: 'flex', flexDirection: 'column',
        padding: '32px 28px calc(28px + var(--safe-bottom))',
        animation: 'paisaaFadeIn 0.5s var(--ease-out) both',
      }}>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 40 }}>
          <Illustration size={230} />
          <div style={{ textAlign: 'center' }}>
            <div className="font-display" style={{ fontSize: 'clamp(46px, 15vw, 60px)', fontWeight: 700, color: 'var(--text)', letterSpacing: '-0.045em', lineHeight: 1 }}>paisaa</div>
            <div style={{ marginTop: 14, fontSize: 16, color: 'var(--text-2)' }}>your money, on one page.</div>
          </div>
        </div>
        <div style={{ textAlign: 'center' }}><Cta /></div>
      </div>
    )
  }

  return (
    <div style={{
      minHeight: '100dvh', background: 'var(--bg)', display: 'grid',
      gridTemplateColumns: '1fr 1fr', alignItems: 'center', gap: 40,
      padding: '48px clamp(48px, 7vw, 120px)',
      animation: 'paisaaFadeIn 0.6s var(--ease-out) both',
    }}>
      <div style={{ maxWidth: 460 }}>
        <h1 className="font-display" style={{ marginTop: 56, fontSize: 'clamp(64px, 7vw, 104px)', fontWeight: 700, color: 'var(--text)', letterSpacing: '-0.05em', lineHeight: 0.95 }}>paisaa</h1>
        <div style={{ marginTop: 20, fontSize: 20, color: 'var(--text-2)', fontWeight: 500 }}>your money, on one page.</div>
        <p style={{ marginTop: 22, fontSize: 15.5, color: 'var(--text-2)', lineHeight: 1.6, maxWidth: 420 }}>
          The simple, mindful way to track your balance, organize your savings goals,
          and manage your daily splurges without the complexity.
        </p>
        <div style={{ marginTop: 36, maxWidth: 360 }}><Cta /></div>
      </div>
      <div style={{ display: 'grid', placeItems: 'center' }}>
        <Illustration size={380} />
      </div>
    </div>
  )
}

function GoogleGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      <path fill="#FFC107" d="M17.64 9.2a10.34 10.34 0 0 0-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92a8.78 8.78 0 0 0 2.68-6.62Z"/>
      <path fill="#4CAF50" d="M9 18a8.55 8.55 0 0 0 5.96-2.18l-2.92-2.26a5.4 5.4 0 0 1-8.04-2.83H.98v2.32A9 9 0 0 0 9 18Z"/>
      <path fill="#1976D2" d="M3.96 10.73a5.4 5.4 0 0 1 0-3.46V4.95H.98a9 9 0 0 0 0 8.1l2.98-2.32Z"/>
      <path fill="#E53935" d="M9 3.58a4.87 4.87 0 0 1 3.45 1.35l2.59-2.59A8.66 8.66 0 0 0 9 0 9 9 0 0 0 .98 4.95l2.98 2.32A5.4 5.4 0 0 1 9 3.58Z"/>
    </svg>
  )
}
