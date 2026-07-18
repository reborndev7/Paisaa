import { AnimatePresence, motion } from 'motion/react'
import { useToastProvider } from '../../hooks/useToast.js'

const TYPE_STYLES = {
  success: { background: 'var(--success)', color: 'var(--on-accent)' },
  error:   { background: 'var(--danger)',  color: 'var(--on-accent)' },
  info:    { background: 'var(--accent)',  color: 'var(--on-accent)' },
  warning: { background: 'var(--warning)', color: 'var(--on-accent)' },
}

export function ToastProvider({ children }) {
  const toasts = useToastProvider()

  return (
    <>
      {children}
      <div style={{ position: 'fixed', bottom: 24, right: 24, zIndex: 9999, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <AnimatePresence>
          {toasts.map(t => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16 }}
              transition={{ duration: 0.2 }}
              style={{
                ...TYPE_STYLES[t.type] ?? TYPE_STYLES.info,
                padding: '10px 18px',
                borderRadius: 'var(--r-pill)',
                fontSize: 14,
                fontWeight: 500,
                boxShadow: 'var(--shadow-md)',
                maxWidth: 320,
              }}
            >
              {t.message}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </>
  )
}
