import { useState, useEffect } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { get } from '../../api/client.js'

export function OllamaStatus() {
  const [online, setOnline] = useState(null)
  const reduced = useReducedMotion()

  useEffect(() => {
    const check = async () => {
      try { const d = await get('/ai/ping'); setOnline(d.ok) }
      catch { setOnline(false) }
    }
    check()
    const id = setInterval(check, 5000)
    return () => clearInterval(id)
  }, [])

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      {online === null ? (
        <span style={{ fontSize: 12, color: 'var(--text-3)' }}>Checking Ollama…</span>
      ) : (
        <>
          {!reduced && online ? (
            <motion.div
              animate={{ scale: [1, 1.4, 1], opacity: [1, 0.6, 1] }}
              transition={{ duration: 1.6, repeat: Infinity }}
              style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--success)' }}
            />
          ) : (
            <div style={{ width: 8, height: 8, borderRadius: '50%', background: online ? 'var(--success)' : 'var(--danger)' }} />
          )}
          <span style={{ fontSize: 13, color: online ? 'var(--success)' : 'var(--danger)', fontWeight: 500 }}>
            Ollama {online ? 'online' : 'offline'}
          </span>
          {!online && (
            <span style={{ fontSize: 12, color: 'var(--text-2)' }}>— run: <code>ollama serve</code></span>
          )}
        </>
      )}
    </div>
  )
}
