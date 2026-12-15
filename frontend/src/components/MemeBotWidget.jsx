import { useEffect, useRef, useState } from 'react'
import { stripEmoji, privacy } from '../utils/formatters.js'
import { buildMemeFromRoast } from './MemeBot.jsx'
import { monthKeyNow } from '../utils/formatters.js'
import { Icon, CoinSpinner } from './icons.jsx'
import { useBreakpoint } from './ui.jsx'
import { useTheme } from '../hooks/useTheme.js'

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
  s = stripEmoji(s)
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

/* macOS-style window control. Glyph only reveals on hover of the whole cluster. */
const GLYPHS = {
  close: 'M3.2 3.2 L6.8 6.8 M6.8 3.2 L3.2 6.8',
  min:   'M2.8 5 H7.2',
  max:   'M2.6 5 H7.4 M5 2.6 V7.4',
}

function TrafficLight({ color, label, glyph, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      style={{
        width: 13, height: 13, borderRadius: '50%', padding: 0,
        border: 'none', background: color, cursor: 'pointer',
        display: 'grid', placeItems: 'center', flexShrink: 0,
        boxShadow: 'inset 0 0 0 0.5px rgba(0,0,0,0.16)',
        transition: 'filter 0.15s var(--ease-out)',
      }}
      onMouseEnter={(e) => { e.currentTarget.style.filter = 'brightness(0.92)' }}
      onMouseLeave={(e) => { e.currentTarget.style.filter = 'none' }}
    >
      <svg className="tl-glyph" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
        <path d={GLYPHS[glyph]} stroke="rgba(0,0,0,0.55)" strokeWidth="1.3" strokeLinecap="round" fill="none" />
      </svg>
    </button>
  )
}

// Opening line, one picked at random each time the widget mounts.
const GREETINGS = [
  "Ask me where your money went. Spoiler: you were there.",
  "I've seen your transactions. We need to talk. You go first.",
  "Bhai, your bank balance called. It wants answers. Ask away.",
  "Ask me anything about your money. I'll be honest. Brutally honest.",
  "Your salary came in and left like a guest who didn't like the food. Want to know where it went?",
  "I read your ledger so your CA doesn't have to cry. What's the question?",
  "Kharcha ho gaya, ab hisaab bhi ho jaaye? Ask me anything.",
  "Every rupee leaves a trail. I follow it. Where do we start?",
  "Your cards have been busy. Want the highlights or the full horror?",
  "Real numbers, no judgement. Okay, a little judgement. Ask away.",
  "I've got your spends, your SIPs and your excuses. Ask me anything.",
  "Month-end crisis or mid-month crisis? Either way, I've got the numbers.",
]

// Shown while the answer loads: starts on a random line, moves to the next every 2.5s.
const LOADING_LINES = [
  "digging through your money…",
  "asking your cards what happened…",
  "reconciling your excuses…",
  "auditing the damage…",
  "counting the chai-sutta budget…",
  "calculating regret, please wait…",
]

function LoadingLine() {
  const [i, setI] = useState(() => Math.floor(Math.random() * LOADING_LINES.length))
  useEffect(() => {
    const t = setInterval(() => setI(n => (n + 1) % LOADING_LINES.length), 2500)
    return () => clearInterval(t)
  }, [])
  return (
    <span style={{ marginLeft: 6, fontSize: 12, color: 'var(--text-2)', fontWeight: 500 }}>
      {LOADING_LINES[i]}
    </span>
  )
}

export function MemeBotWidget() {
  const bp = useBreakpoint()
  const { theme } = useTheme()
  const isDark = theme === 'dark'
  const [open, setOpen] = useState(false)
  const [view, setView] = useState('normal')   // 'normal' | 'min' | 'max'
  const [messages, setMessages] = useState([
    { role: 'bot', type: 'text', content: GREETINGS[Math.floor(Math.random() * GREETINGS.length)] },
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

  // On first open, ask for a personal opening line from the user's data; keep the canned one if it
  // isn't back in ~4s, hide amounts is on, or the user already started typing to the bot.
  const greetedRef = useRef(false)
  useEffect(() => {
    if (!open || greetedRef.current || privacy.hidden) return
    greetedRef.current = true
    fetch(`${BFF}/api/ai/greeting`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
      body: JSON.stringify({ private: privacy.hidden }), signal: AbortSignal.timeout(4500),
    }).then(r => (r.ok ? r.json() : null)).then(d => {
      if (d?.line) setMessages(prev => (prev.length === 1 ? [{ ...prev[0], content: d.line }] : prev))
    }).catch(() => {})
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
          private: privacy.hidden,
        }),
        signal: ctrl.signal,
      })

      // Show the server's reason (e.g. daily AI limit) instead of a bare status code.
      if (!resp.ok) throw new Error((await resp.json().catch(() => null))?.error ?? `HTTP ${resp.status}`)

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
        setMessages(prev => [...prev, { role: 'bot', type: 'text', content: 'The AI stepped out for chai. Try again in a moment.' }])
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
      // Server reasons (daily AI limit, rate limit) are worth showing; network noise is not.
      const text = /^HTTP \d|fetch|network/i.test(err.message ?? '') ? 'Could not reach the AI right now.' : err.message
      setMessages(prev => {
        // If bubble was already inserted, update it; otherwise append a new error message
        const exists = prev.some(m => m.id === botIdx)
        if (exists) {
          return prev.map(m =>
            m.id === botIdx
              ? { ...m, type: 'text', content: text }
              : m
          )
        }
        return [...prev, { role: 'bot', type: 'text', content: text }]
      })
    } finally {
      setLoading(false)
      setStreaming(false)
      abortRef.current = null
    }
  }

  // Panel geometry per window state. Minimised keeps the header only (height auto).
  const geometry = bp.isMobile
    ? {
        normal: { left: 8, right: 8, top: 12, bottom: 'calc(84px + var(--safe-bottom))' },
        max:    { left: 0, right: 0, top: 0, bottom: 0, borderRadius: 0 },
        min:    { left: 8, right: 8, bottom: 'calc(84px + var(--safe-bottom))' },
      }[view]
    : {
        normal: { right: 28, bottom: 100, width: 440, maxWidth: 480, height: 620 },
        max:    { right: 24, bottom: 24, top: 24, width: 'min(820px, calc(100vw - 48px))' },
        min:    { right: 28, bottom: 100, width: 440, maxWidth: 480 },
      }[view]

  return (
    <>
      {/* Floating launcher. Hidden on mobile while the panel is up: it would sit
          on top of the panel's own input row, and the traffic lights close it. */}
      {!(open && bp.isMobile) && (
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        aria-label={open ? 'Close meme bot' : 'Open meme bot'}
        style={{
          position: 'fixed',
          // Phones: sits at the end of the bottom nav, same height, like the app's pig button.
          right: bp.isMobile ? 10 : 28,
          bottom: bp.isMobile ? 'calc(12px + var(--safe-bottom))' : 28,
          zIndex: 9998,
          width: bp.isMobile ? 62 : 68, height: bp.isMobile ? 62 : 68,
          borderRadius: 18,
          border: 'none', padding: 0,
          cursor: 'pointer',
          color: 'var(--on-accent)',
          background: open ? 'var(--fab-bg)' : 'transparent',
          boxShadow: '0 14px 30px -10px rgba(47,116,224,0.45)',
          display: 'grid', placeItems: 'center',
          transition: 'transform 0.4s var(--ease-spring), box-shadow 0.3s var(--ease-liquid)',
          // No rotation on open — the glyph is already an X, and rotating an X
          // by 45° turns it back into a plus.
          transform: open ? 'scale(0.95)' : 'scale(1)',
          animation: 'paisaaFabPop 0.6s var(--ease-out) 0.35s backwards',
        }}
      >
        {open
          ? <Icon.close size={22} color="var(--fab-fg)" strokeWidth={2.2} />
          : <img src="/ai-pig.webp" alt="" aria-hidden style={{ width: '100%', height: '100%', borderRadius: 18, display: 'block' }} />
        }
      </button>
      )}

      {/* Panel */}
      {open && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            zIndex: 9997,
            background: 'var(--surface)',
            borderRadius: 24,
            ...geometry,
            border: '1px solid var(--border)',
            boxShadow: '0 32px 80px -16px rgba(42,44,43,0.30), 0 10px 28px -8px rgba(42,44,43,0.14)',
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
            background: 'var(--accent-solid)',
            color: 'var(--on-accent)',
          }}>
            <div style={{ position: 'absolute', width: 220, height: 220, borderRadius: '50%', background: 'transparent', top: -110, right: -70, pointerEvents: 'none' }} />
            <div style={{ position: 'absolute', width: 180, height: 180, borderRadius: '50%', background: 'transparent', bottom: -110, left: -60, pointerEvents: 'none' }} />

            <div style={{ display: 'flex', alignItems: 'center', gap: 14, position: 'relative', zIndex: 2 }}>
              <div style={{
                width: 44, height: 44, borderRadius: 14,
                background: 'rgba(255,255,255,0.20)',
                backdropFilter: 'blur(8px)',
                display: 'grid', placeItems: 'center',
                boxShadow: 'inset 0 0 0 1.5px rgba(255,255,255,0.35)',
                flexShrink: 0,
              }}>
                <img src="/mascot.webp" alt="" aria-hidden style={{ width: 38, height: 38 }} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="font-display" style={{ fontWeight: 800, fontSize: 18, letterSpacing: '-0.022em', lineHeight: 1.1 }}>
                  paisaa bolega
                </div>
                <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.88)', marginTop: 3, letterSpacing: '0.005em' }}>
                  Ask anything about your money
                </div>
              </div>
              <div className="tl-lights" style={{ display: 'flex', gap: 8, flexShrink: 0, alignSelf: 'flex-start' }}>
                <TrafficLight color="#FF5F57" label="Close" glyph="close"
                  onClick={() => { setOpen(false); setView('normal') }} />
                <TrafficLight color="#FEBC2E" label={view === 'min' ? 'Restore' : 'Minimise'} glyph="min"
                  onClick={() => setView(view === 'min' ? 'normal' : 'min')} />
                <TrafficLight color="#28C840" label={view === 'max' ? 'Restore' : 'Maximise'} glyph="max"
                  onClick={() => setView(view === 'max' ? 'normal' : 'max')} />
              </div>
            </div>
          </div>

          {view !== 'min' && <>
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
                <div style={{
                  display: 'flex', gap: 6, padding: '13px 17px',
                  background: 'var(--surface)', borderRadius: '18px 18px 18px 6px',
                  border: '1px solid var(--border)', alignItems: 'center',
                }}>
                  {[0, 1, 2].map(i => (
                    <div key={i} style={{
                      width: 7, height: 7, borderRadius: '50%',
                      background: 'var(--accent)',
                      animation: `paisaaBounce 1.3s ${i * 0.18}s infinite`,
                    }} />
                  ))}
                  <LoadingLine />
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
            background: 'var(--surface)',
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
            padding: '10px 12px 12px',
            borderTop: '1px solid var(--border)',
            display: 'flex', gap: 8, background: 'var(--surface)',
          }}>
            <input
              ref={inputRef}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && send()}
              placeholder="Ask about a category, merchant, or budget…"
              style={{
                flex: 1, padding: '6px 12px', lineHeight: '1.2',
                border: '1.5px solid var(--border)', borderRadius: 10,
                outline: 'none', color: 'var(--text)', background: 'var(--surface-2)',
                transition: 'border 0.2s, box-shadow 0.2s',
                minWidth: 0, height: 36, boxSizing: 'border-box',
                fontSize: 13,
              }}
              onFocus={(e) => {
                e.currentTarget.style.borderColor = 'var(--accent)'
                e.currentTarget.style.boxShadow = 'var(--shadow-glow)'
                e.currentTarget.style.background = 'var(--on-accent)'
                setTimeout(() => e.currentTarget.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 300)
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
                background: 'transparent',
                border: 'none', borderRadius: 10,
                padding: 0, cursor: 'pointer',
                display: 'grid', placeItems: 'center',
                opacity: (loading || !input.trim()) ? 0.35 : 1,
                transition: 'opacity 0.2s, transform 0.2s',
                width: 30, height: 30, flexShrink: 0,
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
                    borderTopColor: 'var(--on-accent)',
                    display: 'inline-block',
                    animation: 'spinSlow 0.75s linear infinite',
                  }} />
                : <svg width="30" height="30" viewBox="0 0 30 30" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <circle cx="15" cy="15" r="15" fill={isDark ? '#ffffff' : '#000000'} />
                    <path d="M15 21V9M15 9L10 14M15 9L20 14" stroke={isDark ? '#000000' : '#ffffff'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>}
            </button>
          </div>
          </>}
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
          background: 'var(--accent)',
          borderRadius: '18px 18px 6px 18px',
          padding: '12px 16px',
          fontSize: 13.5, lineHeight: 1.55,
          color: 'var(--on-accent)',
          boxShadow: '0 6px 16px -4px rgba(26,58,58,0.35)',
          letterSpacing: '-0.005em',
          wordBreak: 'break-word',
        }}>
          {stripEmoji(m.content)}
        </div>
      </div>
    )
  }

  return (
    <div style={{
      alignSelf: 'flex-start',
      width: m.type === 'llm' ? '94%' : '88%',
      display: 'flex', gap: 8, alignItems: 'flex-end',
      animation: 'paisaaSlideUp 0.3s var(--ease-spring)',
    }}>
      <img src="/mascot.webp" alt="" aria-hidden style={{ width: 30, height: 30, flexShrink: 0 }} />
      <div style={{ minWidth: 0, flex: 1 }}>

        {/* Plain text — error / greeting */}
        {m.type === 'text' && (
          <div style={{
            background: 'var(--surface)',
            borderRadius: '18px 18px 18px 6px',
            padding: '13px 16px',
            border: '1px solid var(--border)',
            boxShadow: '0 2px 6px rgba(42,44,43,0.04)',
            fontSize: 13.5, lineHeight: 1.55, color: 'var(--text)',
            letterSpacing: '-0.005em',
          }}>
            {stripEmoji(m.content)}
          </div>
        )}

        {/* Streaming in-progress — content + blinking cursor */}
        {m.type === 'stream' && (
          <div style={{
            background: 'var(--surface)',
            borderRadius: '18px 18px 18px 6px',
            padding: '13px 16px',
            border: '1px solid var(--border)',
            boxShadow: '0 2px 6px rgba(42,44,43,0.04)',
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
            background: 'var(--surface)', borderRadius: '18px 18px 18px 6px',
            overflow: 'hidden', border: '1px solid var(--border)',
            boxShadow: '0 8px 22px -10px rgba(42,44,43,0.18)',
          }}>
            <div style={{ padding: '12px 14px 14px' }}>
              {renderRich(m.content)}
            </div>
            {m.memeUrl && (
              <div style={{ background: 'var(--text)', borderTop: '1px solid var(--border)' }}>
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
