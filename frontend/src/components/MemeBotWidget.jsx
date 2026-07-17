import { useEffect, useRef, useState } from 'react'
import { buildMemeFromRoast } from './MemeBot.jsx'
import { monthKeyNow } from '../utils/formatters.js'
import { Icon, BrandMark, CoinSpinner } from './icons.jsx'
import { useBreakpoint } from './ui.jsx'

const BFF = import.meta.env.VITE_BFF_URL ?? 'http://localhost:3001'

function makeSessionId() {
  return `meme-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

const CHIPS = [
  'Top 5 merchants this month',
  'Compare with last month',
  'Where can I cut costs?',
  'Weekend vs weekday spend',
  'How am I paying — UPI vs card?',
  'Biggest single expense',
  'How is my budget looking?',
  'What can I invest this month?',
  'Show my Zomato spend',
]


// Render LLM markdown response as HTML — handles ###/## headings, **bold**, bullet lists.
function renderRich(text) {
  if (!text) return null
  const lines = text.split('\n')
  const out = []
  let listBuf = []

  const flushList = () => {
    if (!listBuf.length) return
    out.push(
      <ul key={`u-${out.length}`} style={{ margin: '4px 0 4px', padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 4 }}>
        {listBuf.map((line, i) => (
          <li key={i} style={{ display: 'flex', gap: 8, fontSize: 13.25, lineHeight: 1.6, color: 'var(--text)' }}>
            <span style={{ color: 'var(--accent)', flexShrink: 0, marginTop: 1 }}>•</span>
            <span style={{ flex: 1 }} dangerouslySetInnerHTML={{ __html: boldify(line.replace(/^[•\-]\s*/, '').replace(/^#+\s*/, '')) }} />
          </li>
        ))}
      </ul>
    )
    listBuf = []
  }

  for (const raw of lines) {
    const line = raw.trim()
    if (!line) { flushList(); continue }
    if (line.startsWith('•') || line.startsWith('- ')) { listBuf.push(line); continue }
    flushList()

    // ### H3
    if (line.startsWith('### ')) {
      out.push(
        <div key={`h3-${out.length}`} style={{
          fontSize: 12, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase',
          color: 'var(--accent)', marginTop: out.length ? 10 : 0,
        }}>
          {line.replace(/^###\s*/, '')}
        </div>
      )
    // ## H2
    } else if (line.startsWith('## ')) {
      out.push(
        <div key={`h2-${out.length}`} className="font-display" style={{
          fontSize: 14, fontWeight: 800, color: 'var(--text)',
          letterSpacing: '-0.015em', marginTop: out.length ? 10 : 0,
        }}>
          {line.replace(/^##\s*/, '')}
        </div>
      )
    // **entire line bold** → section header
    } else if (/^\*\*[^*]+\*\*$/.test(line)) {
      out.push(
        <div key={`h-${out.length}`} className="font-display" style={{
          fontSize: 13.5, fontWeight: 800, color: 'var(--text)',
          letterSpacing: '-0.015em', marginTop: out.length ? 8 : 0,
        }}>
          {line.replace(/\*\*/g, '')}
        </div>
      )
    } else {
      out.push(
        <p key={`p-${out.length}`} style={{
          fontSize: 13.25, lineHeight: 1.55, color: 'var(--text)', margin: 0,
        }} dangerouslySetInnerHTML={{ __html: boldify(line) }} />
      )
    }
  }
  flushList()
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>{out}</div>
}
function boldify(s) {
  // Escape FIRST so any HTML the LLM emits becomes inert. Then add the only
  // markup we want — <strong> from **bold** markdown. The replacement target
  // captures the inner text from the escaped string, which is itself already
  // free of <, >, &, " and ' — so no XSS can sneak through the substitution.
  const escaped = String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
  return escaped.replace(
    /\*\*([^*]+)\*\*/g,
    '<strong style="color:var(--text);font-weight:700;">$1</strong>',
  )
}

export function MemeBotWidget() {
  const bp = useBreakpoint()
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState([
    { role: 'bot', type: 'text', content: "Hey — ask anything about your money. I'll dig into your actual transactions and give you a real answer." },
  ])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [streaming, setStreaming] = useState(false)
  const sessionId = useRef(makeSessionId())
  const bottomRef = useRef(null)
  const inputRef = useRef(null)
  const abortRef = useRef(null)

  useEffect(() => {
    if (bottomRef.current) bottomRef.current.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading])

  useEffect(() => {
    if (open && inputRef.current) setTimeout(() => inputRef.current?.focus(), 240)
  }, [open])

  const send = async (text) => {
    const msg = (text ?? input).trim()
    if (!msg || loading) return
    setInput('')
    setMessages(prev => [...prev, { role: 'user', type: 'text', content: msg }])
    setLoading(true)

    // Meme is generated AFTER the LLM answers, so it uses the actual answer as context
    let memeResolve
    const memePromise = new Promise(res => { memeResolve = res })

    setStreaming(false)

    // Unique ID for this bot message — inserted on first chunk
    const botIdx = Date.now()
    let botInserted = false

    try {
      const ctrl = new AbortController()
      abortRef.current = ctrl

      const resp = await fetch(`${BFF}/api/ai/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          message: msg,
          session_id: sessionId.current,
          month_key: monthKeyNow(),
        }),
        signal: ctrl.signal,
      })

      if (!resp.ok) throw new Error(`HTTP ${resp.status}`)

      const reader = resp.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let rawAccum = ''  // all raw LLM output (may contain <think> blocks)

      // Strip completed and partial think blocks for display
      function stripThink(s) {
        // Remove complete blocks
        let r = s.replace(/<think>[\s\S]*?<\/think>/g, '')
        // Hide everything from an unclosed <think> onwards
        const openIdx = r.indexOf('<think>')
        if (openIdx !== -1) r = r.slice(0, openIdx)
        return r.trim()
      }

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })

        // SSE: split on double-newline
        const parts = buffer.split('\n\n')
        buffer = parts.pop() ?? ''

        for (const part of parts) {
          const line = part.trim()
          if (!line.startsWith('data:')) continue
          const raw = line.slice(5).trim()
          if (raw === '[DONE]') break
          try {
            const parsed = JSON.parse(raw)
            rawAccum += (parsed.content ?? '')
            const visible = stripThink(rawAccum)
            if (visible) {
              if (!botInserted) {
                // Insert the bubble on the first real content chunk — hide the digging pill
                setStreaming(true)
                setMessages(prev => [...prev, { role: 'bot', type: 'stream', id: botIdx, content: visible, done: false }])
                botInserted = true
              } else {
                setMessages(prev => prev.map(m =>
                  m.id === botIdx ? { ...m, content: visible } : m
                ))
              }
            }
          } catch { /* malformed SSE chunk */ }
        }
      }

      const fullText = stripThink(rawAccum)

      // Generate meme from the actual LLM answer — contextually relevant
      const memeGen = buildMemeFromRoast(msg, fullText).catch(() => null)
      memeResolve(memeGen)
      const meme = await memeGen
      if (!botInserted) {
        setMessages(prev => [...prev, { role: 'bot', type: 'text', content: '(No response — is Ollama running?)' }])
      } else {
        setMessages(prev => prev.map(m =>
          m.id === botIdx
            ? {
                ...m, type: 'llm', done: true,
                content:      fullText || '(No response — is Ollama running?)',
                memeUrl:      meme?.url ?? null,
                memeFallback: meme?.fallback_url ?? null,
                memeCaption:  meme?.caption ?? null,
              }
            : m
        ))
      }
    } catch (err) {
      if (err.name === 'AbortError') return
      setMessages(prev => {
        // If bubble was already inserted, update it; otherwise append a new error message
        const exists = prev.some(m => m.id === botIdx)
        if (exists) {
          return prev.map(m =>
            m.id === botIdx
              ? { ...m, type: 'text', content: 'Could not reach the AI right now. Is Ollama running?' }
              : m
          )
        }
        return [...prev, { role: 'bot', type: 'text', content: 'Could not reach the AI right now. Is Ollama running?' }]
      })
    } finally {
      setLoading(false)
      setStreaming(false)
      abortRef.current = null
    }
  }

  const panelW = bp.isMobile ? 'calc(100vw - 16px)' : 440
  const panelH = bp.isMobile ? 'calc(100vh - 100px)' : 620

  return (
    <>
      {/* Floating launcher */}
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        aria-label={open ? 'Close meme bot' : 'Open meme bot'}
        style={{
          position: 'fixed',
          right: bp.isMobile ? 16 : 28,
          bottom: bp.isMobile ? 'calc(86px + var(--safe-bottom))' : 28,
          zIndex: 9998,
          width: 62, height: 62,
          borderRadius: '50%',
          border: 'none',
          cursor: 'pointer',
          color: '#fff',
          background: 'conic-gradient(from 200deg, #4B6AE0 0%, #7E63E8 35%, #D87840 70%, #4B6AE0 100%)',
          boxShadow: '0 16px 36px -8px rgba(75,106,224,0.55), inset 0 0 0 1.5px rgba(255,255,255,0.5)',
          display: 'grid', placeItems: 'center',
          transition: 'transform 0.4s var(--ease-spring), box-shadow 0.3s var(--ease-liquid)',
          transform: open ? 'rotate(45deg) scale(0.95)' : 'rotate(0deg) scale(1)',
        }}
      >
        <span style={{
          position: 'absolute', inset: -4, borderRadius: '50%',
          background: 'conic-gradient(from 0deg, transparent, rgba(75,106,224,0.4), transparent)',
          animation: 'spinSlow 6s linear infinite', filter: 'blur(8px)', zIndex: -1, opacity: open ? 0 : 1,
        }} />
        {open
          ? <Icon.close size={22} color="#fff" strokeWidth={2.2} />
          : <Icon.sparkles size={26} color="#fff" strokeWidth={2.1} />
        }
      </button>

      {/* Panel */}
      {open && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            right: bp.isMobile ? 8 : 28,
            bottom: bp.isMobile ? 158 : 100,
            zIndex: 9997,
            width: panelW,
            maxWidth: 480,
            height: panelH,
            background: '#fff',
            borderRadius: 24,
            border: '1px solid var(--border)',
            boxShadow: '0 32px 80px -16px rgba(20,16,42,0.30), 0 10px 28px -8px rgba(20,16,42,0.14)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            animation: 'paisaaSlideUp 0.34s var(--ease-spring)',
          }}>

          {/* Header */}
          <div style={{
            padding: '20px 22px',
            position: 'relative',
            overflow: 'hidden',
            background: 'linear-gradient(135deg, #1E2E8C 0%, #4B6AE0 40%, #7E63E8 80%, #C45A8E 100%)',
            color: '#fff',
          }}>
            <div style={{ position: 'absolute', width: 220, height: 220, borderRadius: '50%', background: 'radial-gradient(circle, rgba(255,255,255,0.22) 0%, transparent 60%)', top: -110, right: -70, pointerEvents: 'none' }} />
            <div style={{ position: 'absolute', width: 180, height: 180, borderRadius: '50%', background: 'radial-gradient(circle, rgba(216,120,64,0.35) 0%, transparent 60%)', bottom: -110, left: -60, pointerEvents: 'none' }} />

            <div style={{ display: 'flex', alignItems: 'center', gap: 14, position: 'relative', zIndex: 2 }}>
              <div style={{
                width: 44, height: 44, borderRadius: 14,
                background: 'rgba(255,255,255,0.18)',
                backdropFilter: 'blur(8px)',
                display: 'grid', placeItems: 'center',
                boxShadow: 'inset 0 0 0 1.5px rgba(255,255,255,0.35)',
                flexShrink: 0,
              }}>
                <Icon.sparkles size={22} color="#fff" strokeWidth={2} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="font-display" style={{ fontWeight: 800, fontSize: 18, letterSpacing: '-0.022em', lineHeight: 1.1 }}>
                  PAISAA Memes
                </div>
                <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.85)', marginTop: 3, letterSpacing: '0.005em' }}>
                  Deep money search · Indian roasts
                </div>
              </div>
              <button
                onClick={() => setOpen(false)}
                aria-label="Close"
                style={{
                  width: 32, height: 32, borderRadius: 10, border: 'none',
                  background: 'rgba(255,255,255,0.15)', color: '#fff',
                  cursor: 'pointer', display: 'grid', placeItems: 'center',
                  flexShrink: 0,
                  transition: 'background 0.2s',
                }}
                onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.28)'}
                onMouseLeave={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.15)'}
              >
                <Icon.close size={16} color="#fff" strokeWidth={2.1} />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="modal-scroll" style={{
            flex: 1, overflowY: 'auto',
            padding: '18px 18px 12px',
            display: 'flex', flexDirection: 'column', gap: 16,
            height: 0, background: 'var(--surface-2)',
          }}>
            {messages.map((m, i) => (
              <Message key={i} m={m} />
            ))}
            {loading && !streaming && (
              <div style={{ alignSelf: 'flex-start', display: 'flex', gap: 10, alignItems: 'center' }}>
                <BrandMark size={30} />
                <div style={{
                  display: 'flex', gap: 6, padding: '13px 17px',
                  background: '#fff', borderRadius: '18px 18px 18px 6px',
                  border: '1px solid var(--border)', alignItems: 'center',
                }}>
                  {[0, 1, 2].map(i => (
                    <div key={i} style={{
                      width: 7, height: 7, borderRadius: '50%',
                      background: 'linear-gradient(135deg, #4B6AE0, #7E63E8)',
                      animation: `paisaaBounce 1.3s ${i * 0.18}s infinite`,
                    }} />
                  ))}
                  <span style={{ marginLeft: 6, fontSize: 12, color: 'var(--text-2)', fontWeight: 500 }}>
                    digging through your money…
                  </span>
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Chips */}
          <div style={{
            padding: '12px 16px 10px',
            display: 'flex', gap: 8, overflowX: 'auto',
            borderTop: '1px solid var(--border)',
            background: '#fff',
            scrollbarWidth: 'none',
          }}>
            {CHIPS.map(chip => (
              <button
                key={chip}
                type="button"
                onClick={() => send(chip)}
                disabled={loading}
                style={{
                  background: 'var(--surface-3)',
                  border: '1px solid var(--border)',
                  borderRadius: 999,
                  padding: '7px 14px',
                  fontSize: 11.5, color: 'var(--text)',
                  cursor: 'pointer', fontWeight: 600,
                  whiteSpace: 'nowrap', flexShrink: 0,
                  transition: 'all 0.25s var(--ease-liquid)',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = 'var(--accent-light)'
                  e.currentTarget.style.color = 'var(--accent)'
                  e.currentTarget.style.borderColor = 'transparent'
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = 'var(--surface-3)'
                  e.currentTarget.style.color = 'var(--text)'
                  e.currentTarget.style.borderColor = 'var(--border)'
                }}
              >
                {chip}
              </button>
            ))}
          </div>

          {/* Input */}
          <div style={{
            padding: '14px 16px 16px',
            borderTop: '1px solid var(--border)',
            display: 'flex', gap: 10, background: '#fff',
          }}>
            <input
              ref={inputRef}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && send()}
              placeholder="Ask about a category, merchant, or budget…"
              style={{
                flex: 1, padding: '12px 16px', fontSize: 13.5,
                border: '1.5px solid var(--border)', borderRadius: 14,
                outline: 'none', color: 'var(--text)', background: 'var(--surface-2)',
                transition: 'border 0.2s, box-shadow 0.2s',
                minWidth: 0,
              }}
              onFocus={(e) => {
                e.currentTarget.style.borderColor = 'var(--accent)'
                e.currentTarget.style.boxShadow = 'var(--shadow-glow)'
                e.currentTarget.style.background = '#fff'
              }}
              onBlur={(e) => {
                e.currentTarget.style.borderColor = 'var(--border)'
                e.currentTarget.style.boxShadow = 'none'
                e.currentTarget.style.background = 'var(--surface-2)'
              }}
            />
            <button
              type="button"
              onClick={() => send()}
              disabled={loading || !input.trim()}
              style={{
                background: 'linear-gradient(135deg, #4B6AE0 0%, #7E63E8 100%)',
                color: '#fff', border: 'none', borderRadius: 14,
                padding: '0 18px', cursor: 'pointer',
                display: 'grid', placeItems: 'center',
                opacity: (loading || !input.trim()) ? 0.5 : 1,
                transition: 'opacity 0.2s, transform 0.2s',
                boxShadow: '0 6px 14px -4px rgba(75,106,224,0.45)',
                minWidth: 48, flexShrink: 0,
              }}
              onMouseDown={(e) => e.currentTarget.style.transform = 'scale(0.94)'}
              onMouseUp={(e) => e.currentTarget.style.transform = 'scale(1)'}
              onMouseLeave={(e) => e.currentTarget.style.transform = 'scale(1)'}
              aria-label="Send"
            >
              {loading
                ? <span style={{
                    width: 18, height: 18, borderRadius: '50%', flexShrink: 0,
                    border: '2.5px solid rgba(255,255,255,0.35)',
                    borderTopColor: '#fff',
                    display: 'inline-block',
                    animation: 'spinSlow 0.75s linear infinite',
                  }} />
                : <Icon.send size={18} color="#fff" strokeWidth={2} />}
            </button>
          </div>
        </div>
      )}
    </>
  )
}

function Message({ m }) {
  const isUser = m.role === 'user'

  if (isUser) {
    return (
      <div style={{ alignSelf: 'flex-end', maxWidth: '82%' }}>
        <div style={{
          background: 'linear-gradient(135deg, #4B6AE0 0%, #6E8BFF 100%)',
          borderRadius: '18px 18px 6px 18px',
          padding: '12px 16px',
          fontSize: 13.5, lineHeight: 1.55,
          color: '#fff',
          boxShadow: '0 6px 16px -4px rgba(75,106,224,0.35)',
          letterSpacing: '-0.005em',
          wordBreak: 'break-word',
        }}>
          {m.content}
        </div>
      </div>
    )
  }

  return (
    <div style={{
      alignSelf: 'flex-start',
      width: m.type === 'llm' ? '94%' : '88%',
      display: 'flex', gap: 10, alignItems: 'flex-start',
      animation: 'paisaaSlideUp 0.3s var(--ease-spring)',
    }}>
      <div style={{ flexShrink: 0, marginTop: 2 }}>
        <BrandMark size={30} />
      </div>
      <div style={{ minWidth: 0, flex: 1 }}>

        {/* Plain text — error / greeting */}
        {m.type === 'text' && (
          <div style={{
            background: '#fff',
            borderRadius: '18px 18px 18px 6px',
            padding: '13px 16px',
            border: '1px solid var(--border)',
            boxShadow: '0 2px 6px rgba(20,16,42,0.04)',
            fontSize: 13.5, lineHeight: 1.55, color: 'var(--text)',
            letterSpacing: '-0.005em',
          }}>
            {m.content}
          </div>
        )}

        {/* Streaming in-progress — content + blinking cursor */}
        {m.type === 'stream' && (
          <div style={{
            background: '#fff',
            borderRadius: '18px 18px 18px 6px',
            padding: '13px 16px',
            border: '1px solid var(--border)',
            boxShadow: '0 2px 6px rgba(20,16,42,0.04)',
            fontSize: 13.5, lineHeight: 1.55, color: 'var(--text)',
            letterSpacing: '-0.005em',
          }}>
            {renderRich(m.content)}
            <span style={{ display: 'inline-block', width: 2, height: '1em', background: 'var(--accent)', marginLeft: 2, verticalAlign: 'text-bottom', animation: 'paisaaBounce 1s 0s infinite' }} />
          </div>
        )}

        {/* LLM final answer + meme below */}
        {m.type === 'llm' && (
          <div style={{
            background: '#fff', borderRadius: '18px 18px 18px 6px',
            overflow: 'hidden', border: '1px solid var(--border)',
            boxShadow: '0 8px 22px -10px rgba(20,16,42,0.18)',
          }}>
            <div style={{ padding: '12px 14px 14px' }}>
              {renderRich(m.content)}
            </div>
            {m.memeUrl && (
              <div style={{ background: '#14102A', borderTop: '1px solid var(--border)' }}>
                <img
                  src={m.memeUrl}
                  alt={m.memeCaption ?? ''}
                  style={{ width: '100%', display: 'block', maxHeight: 320, objectFit: 'contain' }}
                  onError={e => {
                    if (m.memeFallback && e.target.src !== m.memeFallback) e.target.src = m.memeFallback
                    else e.target.style.display = 'none'
                  }}
                />
              </div>
            )}
          </div>
        )}

      </div>
    </div>
  )
}
