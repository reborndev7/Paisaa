import { useTheme } from '../hooks/useTheme'

/** Figma `theme-toggle` (42:64) — segmented Light | Dark pill. */
export function ThemeToggle() {
  const { theme, choose } = useTheme()

  return (
    <div
      role="radiogroup"
      aria-label="Colour theme"
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 4,
        background: 'var(--surface)',
        border: '1px solid var(--border)',
        borderRadius: 100,
        padding: 3,
        flexShrink: 0,
      }}>
      {['light', 'dark'].map(t => {
        const active = theme === t
        return (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => choose(t)}
            style={{
              border: 'none', cursor: 'pointer',
              borderRadius: 100,
              padding: '3px 10px',
              fontSize: 10,
              fontWeight: active ? 700 : 500,
              letterSpacing: '0.01em',
              background: active ? 'var(--accent)' : 'transparent',
              color: active ? 'var(--on-accent)' : 'var(--text-3)',
              transition: 'background 0.2s var(--ease-out), color 0.2s var(--ease-out)',
            }}
          >
            {t === 'light' ? 'Light' : 'Dark'}
          </button>
        )
      })}
    </div>
  )
}
