import { useEffect, useState } from 'react'
import { get } from '../api/client.js'
import { CATEGORIES_LIST, PAYMENT_MODES } from '../utils/constants.js'

let _cache = null
let _inflight = null
const _listeners = new Set()

function notify(v) {
  for (const l of _listeners) {
    try { l(v) } catch {}
  }
}

function mergeUnique(primary, fallback) {
  const seen = new Set()
  const out  = []
  for (const list of [primary, fallback]) {
    for (const v of list ?? []) {
      if (v == null) continue
      const s = String(v).trim()
      if (!s || seen.has(s)) continue
      seen.add(s)
      out.push(s)
    }
  }
  return out
}

async function load() {
  if (_cache) return _cache
  if (_inflight) return _inflight
  _inflight = get('/analytics/vocabulary')
    .then((v) => {
      _cache = {
        // Data-driven first (user's actual usage), then static seeds for
        // discoverability in fresh databases. Dedupe preserves order.
        categories:        mergeUnique(v.expenseCategories, CATEGORIES_LIST),
        incomeCategories:  mergeUnique(v.incomeCategories,  []),
        paymentModes:      mergeUnique(v.paymentModes,      PAYMENT_MODES),
      }
      _inflight = null
      notify(_cache)
      return _cache
    })
    .catch(() => {
      _cache = {
        categories:       [...CATEGORIES_LIST],
        incomeCategories: [],
        paymentModes:     [...PAYMENT_MODES],
      }
      _inflight = null
      notify(_cache)
      return _cache
    })
  return _inflight
}

/** Subscribe to user vocabulary (categories + payment modes from their data). */
export function useVocabulary() {
  const [vocab, setVocab] = useState(_cache ?? {
    categories: [...CATEGORIES_LIST],
    incomeCategories: [],
    paymentModes: [...PAYMENT_MODES],
  })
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
