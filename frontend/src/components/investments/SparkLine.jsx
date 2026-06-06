import { useEffect, useId, useRef, useState } from 'react'
import { get } from '../../api/client.js'

const W = 80
const H = 32
const CACHE_TTL_MS = 5 * 60 * 1000

const sparkCache = new Map()
const inflight = new Map()

function readCache(url) {
  const hit = sparkCache.get(url)
  if (!hit) return null
  if (Date.now() - hit.ts > CACHE_TTL_MS) {
    sparkCache.delete(url)
    return null
  }
  return hit.prices
}

async function fetchSpark(url) {
  const cached = readCache(url)
  if (cached) return cached
  if (inflight.has(url)) return inflight.get(url)
  const p = get(url)
    .then((d) => {
      const prices = Array.isArray(d?.prices) ? d.prices : []
      sparkCache.set(url, { prices, ts: Date.now() })
      return prices
    })
    .finally(() => {
      inflight.delete(url)
    })
  inflight.set(url, p)
  return p
}

function SparkSvg({ prices, isUp, uid }) {
  if (!prices || prices.length < 2) return (
    <svg width={W} height={H} style={{ display: 'block', opacity: 0.3 }}>
      <line x1={4} y1={H / 2} x2={W - 4} y2={H / 2} stroke="var(--text-3)" strokeWidth={1.5} strokeDasharray="3 3" />
    </svg>
  )

  const min = Math.min(...prices)
  const max = Math.max(...prices)
  const range = max - min || 1
  const pad = 3

  const pts = prices.map((p, i) => {
    const x = pad + (i / (prices.length - 1)) * (W - pad * 2)
    const y = pad + (1 - (p - min) / range) * (H - pad * 2)
    return `${x.toFixed(1)},${y.toFixed(1)}`
  })

  const color = isUp ? '#22c55e' : '#ef4444'
  const gid = `sg-${uid}`
  const areaPath = `M${pts[0]} L${pts.join(' L')} L${(W - pad).toFixed(1)},${H} L${pad},${H} Z`

  return (
    <svg width={W} height={H} style={{ display: 'block', overflow: 'visible' }}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.25" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gid})`} />
      <polyline points={pts.join(' ')} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}

export function SparkLine({ url, detailUrl, isUp, label }) {
  const uid = useId().replace(/:/g, '')
  const ref = useRef(null)
  const [state, setState] = useState('idle') // idle | loading | done | error
  const [prices, setPrices] = useState(null)
  const activeUrl = useRef(null)

  useEffect(() => {
    // Reset when URL changes
    activeUrl.current = url
    const cached = readCache(url)
    if (cached) {
      setPrices(cached)
      setState('done')
      return
    }
    setState('idle')
    setPrices(null)

    const el = ref.current
    if (!el) return

    let cancelled = false
    const doFetch = () => {
      if (cancelled || activeUrl.current !== url) return
      setState('loading')
      fetchSpark(url)
        .then((resolvedPrices) => {
          if (cancelled || activeUrl.current !== url) return
          setPrices(resolvedPrices)
          setState('done')
        })
        .catch(() => {
          if (!cancelled) setState('error')
        })
    }

    const obs = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        obs.disconnect()
        doFetch()
      }
    }, { rootMargin: '120px' })
    obs.observe(el)
    return () => { cancelled = true; obs.disconnect() }
  }, [url])

  const handleClick = (e) => {
    e.stopPropagation()
    if (detailUrl) window.open(detailUrl, '_blank', 'noopener')
  }

  return (
    <div
      ref={ref}
      onClick={handleClick}
      title={detailUrl ? `View ${label} chart` : undefined}
      style={{
        cursor: detailUrl ? 'pointer' : 'default',
        display: 'inline-flex',
        alignItems: 'center',
        borderRadius: 6,
        padding: '2px 4px',
        transition: 'background 0.15s',
      }}
      onMouseEnter={e => { if (detailUrl) e.currentTarget.style.background = 'var(--surface-2)' }}
      onMouseLeave={e => { e.currentTarget.style.background = '' }}
    >
      {state === 'loading' && (
        <svg width={W} height={H} style={{ display: 'block', opacity: 0.25 }}>
          <rect x={4} y={H / 2 - 1} width={W - 8} height={2} rx={1} fill="var(--text-3)" />
        </svg>
      )}
      {state === 'error' && (
        <span style={{ fontSize: 10, color: 'var(--text-3)', width: W, textAlign: 'center', display: 'block' }}>—</span>
      )}
      {(state === 'done' || state === 'idle') && (
        <SparkSvg prices={prices} isUp={isUp} uid={uid} />
      )}
    </div>
  )
}
