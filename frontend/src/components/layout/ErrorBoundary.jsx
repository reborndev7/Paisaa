import { Component } from 'react'

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { err: null, info: null }
  }
  static getDerivedStateFromError(err) { return { err } }
  componentDidCatch(err, info) {
    console.error('[ErrorBoundary]', err, info)
    this.setState({ err, info })
  }
  reset = () => this.setState({ err: null, info: null })

  componentDidUpdate(prevProps) {
    // Reset error state when navigation key changes
    if (prevProps.resetKey !== this.props.resetKey && this.state.err) this.reset()
  }

  render() {
    if (this.state.err) {
      return (
        <div style={{ padding: 32, maxWidth: 720, margin: '0 auto' }}>
          <div style={{ background: 'var(--surface)', borderRadius: 16, border: '1px solid #F7B8C5', padding: 24, boxShadow: '0 8px 28px rgba(216,80,112,0.10)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
              <span style={{ width: 32, height: 32, borderRadius: 10, background: 'var(--danger-light)', color: 'var(--danger)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/></svg>
              </span>
              <div className="font-display" style={{ fontWeight: 800, fontSize: 19, color: 'var(--danger)', letterSpacing: '-0.025em' }}>
                This page crashed
              </div>
            </div>
            <div style={{ fontSize: 13, color: '#6B6080', marginBottom: 14 }}>
              {this.state.err.message ?? String(this.state.err)}
            </div>
            <pre style={{ background: 'var(--bg)', padding: 12, borderRadius: 8, fontSize: 11, fontFamily: 'JetBrains Mono, monospace', color: 'var(--text-2)', overflow: 'auto', maxHeight: 220, whiteSpace: 'pre-wrap' }}>
              {this.state.err.stack ?? ''}
            </pre>
            <button onClick={this.reset}
              style={{ marginTop: 14, padding: '8px 18px', background: 'var(--accent)', color: 'var(--on-accent)', border: 'none', borderRadius: 10, cursor: 'pointer', fontWeight: 600, fontSize: 13 }}>
              Try again
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
