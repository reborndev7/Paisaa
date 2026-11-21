import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { get, post, put, del } from '../api/client.js'
import { toast } from './useToast.js'
import {
  bucketTotals, projectRoadmap, computeStandings, allocationRows,
  SEED_ASSETS, DEBT_SEED,
} from '../utils/wealth.js'

export function useWealth() {
  const [assets, setAssets]   = useState([])
  const [plan, setPlan]       = useState(null)
  const [history, setHistory] = useState([])
  const [bankBal, setBankBal]     = useState(null)   // live from ledger
  const [ledgerInv, setLedgerInv] = useState(null)   // live from ledger
  const [loading, setLoading] = useState(true)
  const [seeding, setSeeding] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [a, p, h, bb, li] = await Promise.all([
        get('/wealth/assets'), get('/wealth/plan'), get('/wealth/history'),
        get('/wealth/bank-balance').catch(() => null),
        get('/wealth/ledger-investments').catch(() => null),
      ])
      setAssets(a); setPlan(p); setHistory(h); setBankBal(bb); setLedgerInv(li)
      return { a, p }
    } catch (e) {
      toast(e.message, 'error')
      return { a: [], p: null }
    } finally {
      setLoading(false)
    }
  }, [])

  // On first load, if there are no holdings yet, pull the starter plan + holdings
  // from the sheet so the tab opens populated. The ref guard makes this fire
  // exactly once per mount — without it, React StrictMode's double-invoke (and
  // any re-entrancy) races two empty-checks and seeds twice.
  const didInit = useRef(false)
  useEffect(() => {
    if (didInit.current) return
    didInit.current = true
    ;(async () => {
      const { a } = await load()
      if (a.length === 0) await seedFromSheet(true)
    })()
  }, [])  // eslint-disable-line react-hooks/exhaustive-deps

  const seedFromSheet = async (silent = false) => {
    setSeeding(true)
    try {
      for (const body of SEED_ASSETS) await post('/wealth/assets', body)
      await load()
      if (!silent) toast('Loaded your plan from the sheet', 'success')
      else toast('Loaded your starter plan', 'success')
    } catch (e) {
      toast(e.message || 'Seed failed', 'error')
    } finally {
      setSeeding(false)
    }
  }

  const addAsset = async (body) => {
    await post('/wealth/assets', body); toast('Holding added', 'success'); load()
  }
  const editAsset = async (id, body) => {
    await put(`/wealth/assets/${id}`, body); toast('Holding updated', 'success'); load()
  }
  const deleteAsset = async (id) => {
    await del(`/wealth/assets/${id}`); toast('Holding removed', 'success'); load()
  }
  const savePlan = async (body) => {
    await put('/wealth/plan', body); setPlan(body); toast('Plan saved', 'success')
  }

  // Insert the known FD/debt locations in one go (Debt & FDs empty-state CTA).
  const prefillDebt = async () => {
    try {
      for (const body of DEBT_SEED) await post('/wealth/assets', body)
      await load(); toast('Pre-filled your FDs', 'success')
    } catch (e) { toast(e.message || 'Prefill failed', 'error') }
  }

  const saveSnapshot = async () => {
    const t = bucketTotals(assets)
    await post('/wealth/snapshot', { total: t.netWorth, breakdown: t.byBucket })
    toast('Net worth snapshot saved', 'success'); load()
  }

  // Assets with the two ledger-synced figures folded in:
  //  • the bank-balance holding mirrors the ledger's live running balance
  //  • a read-only "Invested via ledger" row sums investment-category expenses
  // Both are auto (meta.auto) so the UI shows a badge and hides edit/delete.
  const assetsLive = useMemo(() => {
    let out = assets
    if (bankBal) {
      let hit = false
      out = out.map(a => {
        if (a.meta?.auto === 'bank' || a.name === 'Bank balance') {
          hit = true
          return { ...a, current_value: bankBal.total, meta: { ...a.meta, bucket: a.meta?.bucket ?? 'cash', counts: false, auto: 'bank' } }
        }
        return a
      })
      if (!hit && bankBal.total) {
        out = [...out, { id: 'auto-bank', kind: 'cash', name: 'Bank balance', current_value: bankBal.total, meta: { bucket: 'cash', counts: false, auto: 'bank', note: 'Synced from ledger' } }]
      }
    }
    if (ledgerInv && ledgerInv.total > 0) {
      out = [...out, { id: 'auto-ledger-inv', kind: 'other', name: 'Invested via ledger', current_value: ledgerInv.total, expected_return: plan?.equity_return ?? null, meta: { bucket: 'equity', counts: true, auto: 'ledger', note: 'Auto-summed from investment expenses' } }]
    }
    return out
  }, [assets, bankBal, ledgerInv, plan])

  // ── Derived (engine) ──────────────────────────────────────────────────────
  const totals   = useMemo(() => bucketTotals(assetsLive), [assetsLive])
  const roadmap  = useMemo(() => (plan ? projectRoadmap(plan, totals.goal) : []), [plan, totals.goal])
  const standings = useMemo(
    () => (plan && roadmap.length ? computeStandings(plan, totals.goal, roadmap) : null),
    [plan, totals.goal, roadmap])
  const allocation = useMemo(() => (plan ? allocationRows(plan, totals.goal) : []), [plan, totals.goal])

  return {
    assets: assetsLive, plan, history, loading, seeding, bankBal, ledgerInv,
    totals, roadmap, standings, allocation,
    reload: load, addAsset, editAsset, deleteAsset, savePlan, saveSnapshot, seedFromSheet, prefillDebt,
  }
}
