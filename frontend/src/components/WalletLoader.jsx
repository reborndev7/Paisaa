import { useState, useEffect } from 'react'
import './WalletLoader.css'

export function WalletLoader() {
  return (
    <div className="wallet-loader">
      <div className="wallet-back" />
      <div className="bill bill-1" />
      <div className="bill bill-2" />
      <div className="bill bill-3" />
      <div className="wallet-front">
        <div className="wl-text">
          <span className="wl-dot">.</span>
          <span className="wl-dot">.</span>
          <span className="wl-dot">.</span>
        </div>
      </div>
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
