import { useState, useEffect, useRef } from 'react'
import { useAI } from '../../hooks/useAI.js'
import { generateContextualMeme } from '../MemeBot.jsx'
import { WalletLoader } from '../WalletLoader.jsx'

const CHIPS = ['Analyse my spending', 'Best savings month?', 'Where can I cut costs?', 'Portfolio health?', 'Unusual expenses?']

function ThinkingDots() {
  return (
    <div style={{ display: 'flex', gap: 4 }}>
      {[0, 1, 2].map(i => (
        <div key={i} style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--accent)', animation: `paisaaBounce 1.2s ${i * 0.2}s infinite` }} />
      ))}
    </div>
  )
}

export function AIInsightPanel({ monthKey }) {
  const { report, loading, messages, streaming, fetchReport, sendMessage } = useAI(monthKey)
  const [expanded, setExpanded] = useState(false)
  const [input, setInput] = useState('')
  const bottomRef = useRef(null)

  useEffect(() => { if (monthKey) fetchReport() }, [monthKey])
  useEffect(() => {
    if (bottomRef.current) bottomRef.current.parentElement.scrollTop = bottomRef.current.offsetTop
  }, [messages])

  const [meme, setMeme] = useState(null)

  const send = async (msg) => {
    const text = (msg ?? input).trim()
    if (!text || streaming) return
    setInput('')
    setExpanded(true)
    setMeme(null)
    const memePromise = generateContextualMeme(text, monthKey)
    await sendMessage(text)
    try { setMeme(await memePromise) } catch {}
  }

  return (
    <div style={{ background: 'var(--surface)', borderRadius: 16, border: '1px solid #e2dce6', borderLeft: '3px solid #7D9585', overflow: 'hidden', boxShadow: '0 2px 8px rgba(125,149,133,0.06)' }}>
      {/* Header */}
      <div style={{ padding: '14px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #e2dce6' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ width: 28, height: 28, borderRadius: 8, background: 'linear-gradient(135deg,#7D9585,#8BA8FA)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M7 1C3.686 1 1 3.239 1 6c0 1.5.716 2.843 1.857 3.786L2.5 12l2.5-1.25A7.2 7.2 0 0 0 7 11c3.314 0 6-2.239 6-5s-2.686-5-6-5Z" fill="#fff"/></svg>
          </div>
          <span style={{ fontFamily: "'Bricolage Grotesque Variable','Bricolage Grotesque',sans-serif", fontWeight: 700, fontSize: 15, color: 'var(--text)' }}>PAISAA Bolega</span>
          <span style={{ background: 'var(--accent-light)', color: 'var(--accent)', fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 999 }}>Gemma</span>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {loading && <ThinkingDots />}
          <button onClick={() => fetchReport(true)}
            style={{ background: 'none', border: '1.5px solid #e2dce6', borderRadius: 8, padding: '4px 12px', cursor: 'pointer', fontSize: 12, color: 'var(--text-2)', fontWeight: 600 }}>
            ↺ Regenerate
          </button>
          <button onClick={() => setExpanded(e => !e)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-2)', fontSize: 18, lineHeight: 1 }}>
            {expanded ? '−' : '+'}
          </button>
        </div>
      </div>

      {/* Report summary */}
      <div style={{ padding: '12px 18px', fontSize: 13, color: '#6B6080', lineHeight: 1.65, minHeight: 48, borderBottom: expanded ? '1px solid #e2dce6' : 'none' }}>
        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '12px 0' }}><WalletLoader /></div>
        ) : (
          <p style={{ color: 'var(--text)' }}>{report ?? 'No report yet — click Regenerate.'}</p>
        )}
      </div>

      {/* Chat messages */}
      {expanded && (
        <div style={{ maxHeight: 340, overflowY: 'auto', padding: '12px 18px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {messages.map((m, i) => (
            <div key={i} style={{
              alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
              background: m.role === 'user' ? 'var(--accent-light)' : 'var(--bg)',
              borderRadius: 12, padding: '9px 14px', maxWidth: '82%', fontSize: 13,
              color: 'var(--text)', lineHeight: 1.55, border: '1px solid #e2dce6',
            }}>
              {m.content || (streaming && i === messages.length - 1 ? <ThinkingDots /> : null)}
            </div>
          ))}
          {meme && !streaming && (
            <div style={{ alignSelf: 'flex-start', maxWidth: '82%', background: 'var(--bg)', borderRadius: 12, overflow: 'hidden', border: '1px solid #e2dce6' }}>
              <img src={meme.url} alt={meme.caption} style={{ width: '100%', display: 'block', borderRadius: '12px 12px 0 0' }} onError={e => { e.target.style.display = 'none' }} />
              <div style={{ padding: '8px 12px', fontSize: 12, color: 'var(--text)', lineHeight: 1.4 }}>{meme.text}</div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      )}

      {/* Input */}
      <div style={{ padding: '10px 18px', borderTop: '1px solid #e2dce6', display: 'flex', gap: 8 }}>
        <input
          value={input} onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && send()}
          onFocus={() => setExpanded(true)}
          placeholder="Ask about your finances…"
          className='fs-13'
          style={{ flex: 1, padding: '8px 13px', border: '1.5px solid #e2dce6', borderRadius: 10, outline: 'none', color: 'var(--text)', background: 'var(--surface)' }} />
        <button onClick={() => send()} disabled={streaming || !input.trim()}
          style={{ background: 'var(--accent)', color: 'var(--on-accent)', border: 'none', borderRadius: 10, padding: '8px 16px', cursor: 'pointer', fontSize: 14, fontWeight: 600, opacity: (streaming || !input.trim()) ? 0.5 : 1 }}>
          →
        </button>
      </div>

      {/* Chips */}
      <div style={{ padding: '8px 18px 14px', display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {CHIPS.map(chip => (
          <button key={chip} onClick={() => send(chip)}
            style={{ background: 'var(--accent-light)', border: 'none', borderRadius: 999, padding: '4px 12px', fontSize: 11, color: 'var(--accent)', cursor: 'pointer', fontWeight: 600 }}>
            {chip}
          </button>
        ))}
      </div>
    </div>
  )
}
