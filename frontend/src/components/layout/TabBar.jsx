import { motion } from 'motion/react'
import { useReducedMotion } from 'motion/react'
import { TABS } from '../../utils/constants.js'

export function TabBar({ active, onChange }) {
  const reduced = useReducedMotion()

  return (
    <nav style={{
      background: 'var(--surface)',
      borderBottom: '1px solid var(--border)',
      display: 'flex',
      padding: '0 24px',
      position: 'sticky',
      top: 0,
      zIndex: 100,
    }}>
      {TABS.map(tab => (
        <button
          key={tab.id}
          onClick={() => onChange(tab.id)}
          style={{
            position: 'relative',
            background: 'none',
            border: 'none',
            padding: '14px 18px',
            cursor: 'pointer',
            fontFamily: 'inherit',
            fontSize: 14,
            fontWeight: active === tab.id ? 600 : 400,
            color: active === tab.id ? 'var(--accent)' : 'var(--text-2)',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            transition: 'color 0.15s',
          }}
        >
          <span>{tab.icon}</span>
          <span>{tab.label}</span>
          {active === tab.id && !reduced && (
            <motion.div
              layoutId="tab-indicator"
              style={{
                position: 'absolute',
                bottom: 0,
                left: 0,
                right: 0,
                height: 2,
                background: 'var(--accent)',
                borderRadius: '2px 2px 0 0',
              }}
              transition={{ type: 'spring', stiffness: 500, damping: 40 }}
            />
          )}
          {active === tab.id && reduced && (
            <div style={{
              position: 'absolute', bottom: 0, left: 0, right: 0,
              height: 2, background: 'var(--accent)', borderRadius: '2px 2px 0 0',
            }} />
          )}
        </button>
      ))}
    </nav>
  )
}
