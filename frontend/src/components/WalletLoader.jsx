import { useState, useEffect } from 'react'
import './WalletLoader.css'

/** Loading state: a ₹ coin dropping into the PAISAA piggy bank. Name kept so every existing caller picks it up. */
export function WalletLoader({ size = 120 }) {
  return (
    <div className="pig-loader" role="status" aria-label="Loading" style={{ '--s': `${size}px` }}>
      <span className="coin" aria-hidden>₹</span>
      <img className="pig" src="/mascot.webp" alt="" aria-hidden />
    </div>
  )
}

export function PageLoader({ minHeight = 180, delay = 500 }) {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setVisible(true), delay)
    return () => clearTimeout(t)
  }, [delay])

  const containerStyle = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    // Use dvh so browser chrome doesn't cause overflow on mobile;
    // min() ensures we never exceed the actual dynamic viewport height.
    minHeight: `min(${minHeight}px, 60dvh)`,
  }

  if (!visible) return <div style={{ minHeight: `min(${minHeight}px, 60dvh)` }} />

  return (
    <div style={containerStyle}>
      <WalletLoader />
    </div>
  )
}
