import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { get, post, put, del } from '../api/client.js'
import { toast } from './useToast.js'
import {
  bucketTotals, projectRoadmap, computeStandings, allocationRows,
  SEED_ASSETS, DEBT_SEED, LEGACY_EQUITY_NAME,
} from '../utils/wealth.js'

const sum = (rows, k) => rows.reduce((s, r) => s + (Number(r[k]) || 0), 0)

export function useWealth() {
  const [assets, setAssets]   = useState([])
  const [plan, setPlan]       = useState(null)
  const [history, setHistory] = useState([])
  const [bankBal, setBankBal] = useState(null)   // live from ledger
  const [market, setMarket]   = useState(null)   // { mf, stocks } live holdings
  const [npsMonthly, setNpsMonthly] = useState(0)
  const [loading, setLoading] = useState(true)
  const [seeding, setSeeding] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [a, p, h, bb, mf, st, settings] = await Promise.all([
        get('/wealth/assets'), get('/wealth/plan'), get('/wealth/history'),
        get('/wealth/bank-balance').catch(() => null),
        get('/investments/mf').catch(() => []),
        get('/investments/stocks').catch(() => []),
        get('/settings').catch(() => ({})),
      ])
      // The old manual "Equity" lump double-counts real MF + Stocks; remove it.
      const lump = a.find(x => x.name === LEGACY_EQUITY_NAME)
      if (lump) {
        await del(`/wealth/assets/${lump.id}`).catch(() => {})
        toast('Equity now tracks your real MF + Stocks holdings', 'info')
      }
      setAssets(lump ? a.filter(x => x.id !== lump.id) : a)
      setPlan(p); setHistory(h); setBankBal(bb)
      setMarket({ mf, stocks: st })
      setNpsMonthly(Number(settings?.nps_monthly) || 0)
      return { a, p }
    } catch (e) {
      toast(e.message, 'error')
      return { a: [], p: null }
    } finally {
      setLoading(false)
    }
  }, [])

  // On first load, if there are no holdings yet, seed the starter holdings
  // from the sheet. The ref guard makes this fire exactly once per mount.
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
      toast(silent ? 'Loaded your starter plan' : 'Loaded your plan from the sheet', 'success')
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
  const saveNpsMonthly = async (amount) => {
    await put('/settings', { nps_monthly: Number(amount) || 0 })
    setNpsMonthly(Number(amount) || 0)
    toast('NPS monthly amount saved — added on every salary entry', 'success')
  }

  // Insert the known FD/debt locations in one go (Debt & FDs empty-state CTA).
  const prefillDebt = async () => {
    try {
      for (const body of DEBT_SEED) await post('/wealth/assets', body)
      await load(); toast('Pre-filled your FDs', 'success')
    } catch (e) { toast(e.message || 'Prefill failed', 'error') }
  }

  // Assets with live figures folded in (auto rows are read-only in the UI):
  //  • bank balance mirrors the ledger's running balance
  //  • equity = the real Mutual Fund + Stock holdings, not a manual number
  const assetsLive = useMemo(() => {
    let out = assets
    if (bankBal) {
      let hit = false
      out = out.map(a => {
        if (a.meta?.auto === 'bank' || a.name === 'Bank balance') {
          hit = true
          return { ...a, current_value: bankBal.total, meta: { ...a.meta, bucket: 'cash', counts: false, auto: 'bank' } }
        }
        return a
      })
      if (!hit && bankBal.total) {
        out = [...out, { id: 'auto-bank', kind: 'cash', name: 'Bank balance', current_value: bankBal.total, meta: { bucket: 'cash', counts: false, auto: 'bank', note: 'Synced from ledger' } }]
      }
    }
    if (market) {
      const mfVal = sum(market.mf, 'current_value'), mfInv = sum(market.mf, 'invested_amt')
      const stVal = sum(market.stocks, 'current_value'), stInv = sum(market.stocks, 'invested_amt')
      if (market.mf.length) out = [...out, { id: 'auto-mf', kind: 'other', name: 'Mutual funds', invested: mfInv, current_value: mfVal, meta: { bucket: 'equity', counts: true, auto: 'mf', note: `${market.mf.length} funds · Holdings tab` } }]
      if (market.stocks.length) out = [...out, { id: 'auto-stocks', kind: 'other', name: 'Stocks', invested: stInv, current_value: stVal, meta: { bucket: 'equity', counts: true, auto: 'stocks', note: `${market.stocks.length} stocks · Holdings tab` } }]
    }
    return out
  }, [assets, bankBal, market])

  const saveSnapshot = async () => {
    const t = bucketTotals(assetsLive)
    await post('/wealth/snapshot', { total: t.netWorth, breakdown: t.byBucket })
    toast('Net worth snapshot saved', 'success'); load()
  }

  // ── Derived (engine) ──────────────────────────────────────────────────────
  const totals   = useMemo(() => bucketTotals(assetsLive), [assetsLive])
  const roadmap  = useMemo(() => (plan ? projectRoadmap(plan, totals.goal) : []), [plan, totals.goal])
  const standings = useMemo(
    () => (plan && roadmap.length ? computeStandings(plan, totals.goal, roadmap) : null),
    [plan, totals.goal, roadmap])
  const allocation = useMemo(() => (plan ? allocationRows(plan, totals.goal) : []), [plan, totals.goal])

  return {
    assets: assetsLive, plan, history, loading, seeding, bankBal, market, npsMonthly,
    totals, roadmap, standings, allocation,
    reload: load, addAsset, editAsset, deleteAsset, savePlan, saveSnapshot, seedFromSheet,
    prefillDebt, saveNpsMonthly,
  }
}
