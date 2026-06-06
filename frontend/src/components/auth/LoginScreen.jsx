import { googleLoginUrl } from '../../api/client.js'
import { BrandMark } from '../icons.jsx'

export function LoginScreen() {
  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: 24,
      background:
        'radial-gradient(circle at 20% 20%, rgba(126,99,232,0.12), transparent 60%), ' +
        'radial-gradient(circle at 80% 80%, rgba(75,106,224,0.10), transparent 60%), ' +
        'var(--bg, #F4F2EE)',
    }}>
      <div style={{
        width: '100%', maxWidth: 420,
        padding: '40px 32px',
        background: 'rgba(255,255,255,0.78)',
        backdropFilter: 'saturate(180%) blur(22px)',
        WebkitBackdropFilter: 'saturate(180%) blur(22px)',
        border: '1px solid rgba(255,255,255,0.65)',
        borderRadius: 28,
        boxShadow: '0 24px 60px -20px rgba(20,16,42,0.18), 0 8px 20px -8px rgba(20,16,42,0.08)',
        textAlign: 'center',
      }}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 18 }}>
          <BrandMark size={56} />
        </div>
        <div className="font-display" style={{
          fontWeight: 800, fontSize: 28, color: '#14102A',
          letterSpacing: '-0.03em', marginBottom: 8,
        }}>
          Welcome
        </div>
        <p style={{
          fontSize: 14, color: '#5B5375', margin: '0 0 28px',
          lineHeight: 1.5,
        }}>
          Sign in to keep track of your money. Your data is encrypted on the
          server and only you can see it.
        </p>
        <a
          href={googleLoginUrl()}
          style={{
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            gap: 10, width: '100%',
            padding: '13px 18px',
            background: '#14102A', color: '#fff',
            border: 'none', borderRadius: 14,
            fontSize: 15, fontWeight: 600, letterSpacing: '-0.005em',
            textDecoration: 'none', cursor: 'pointer',
            transition: 'transform 0.25s var(--ease-spring), background 0.25s',
          }}
          onMouseEnter={(e) => { e.currentTarget.style.background = '#211B45' }}
          onMouseLeave={(e) => { e.currentTarget.style.background = '#14102A' }}
        >
          <GoogleGlyph />
          Continue with Google
        </a>
        <p style={{
          fontSize: 11.5, color: '#8B82A8', marginTop: 22, lineHeight: 1.5,
        }}>
          By signing in you agree to a per-user database, AES-256 encrypted at rest.
        </p>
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
