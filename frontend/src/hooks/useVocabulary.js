import { useEffect, useState } from 'react'
import { get } from '../api/client.js'

let _cache = null
let _inflight = null
const _listeners = new Set()

function notify(v) {
  for (const l of _listeners) {
    try { l(v) } catch {}
  }
}

const EMPTY = { categories: [], incomeCategories: [], paymentModes: [], categoryObjects: [], incomeCategoryObjects: [], paymentModeObjects: [] }

function buildCache(v) {
  // API returns [{label, emoji}, ...] objects
  const expObjs = v.expenseCategories ?? []
  const incObjs = v.incomeCategories  ?? []
  const modObjs = v.paymentModes      ?? []
  return {
    categories:            expObjs.map(o => o.label ?? o),
    incomeCategories:      incObjs.map(o => o.label ?? o),
    paymentModes:          modObjs.map(o => o.label ?? o),
    categoryObjects:       expObjs,
    incomeCategoryObjects: incObjs,
    paymentModeObjects:    modObjs,
  }
}

async function load() {
  if (_cache) return _cache
  if (_inflight) return _inflight
  _inflight = get('/analytics/vocabulary')
    .then((v) => {
      _cache = buildCache(v)
      _inflight = null
      notify(_cache)
      return _cache
    })
    .catch(() => {
      _cache = { ...EMPTY }
      _inflight = null
      notify(_cache)
      return _cache
    })
  return _inflight
}

/** Subscribe to user vocabulary (categories + payment modes from their data). */
export function useVocabulary() {
  const [vocab, setVocab] = useState(_cache ?? { ...EMPTY })
  useEffect(() => {
    let mounted = true
    load().then(v => { if (mounted) setVocab(v) })
    const sub = (v) => { if (mounted) setVocab(v) }
    _listeners.add(sub)
    return () => { mounted = false; _listeners.delete(sub) }
  }, [])
  return vocab
}

/** Invalidate the cache (e.g. after import or adding a new category). */
export function refreshVocabulary() {
  _cache = null
  return load()
}

/** Synchronous read of the current cache — returns null if not yet loaded. */
export function getVocabCache() {
  return _cache
}
