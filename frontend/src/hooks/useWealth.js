import { useState, useEffect, useMemo, useCallback } from 'react'
import { get, post, put, del } from '../api/client.js'
import { toast } from './useToast.js'
import {
  bucketTotals, projectRoadmap, computeStandings, allocationRows,
  LEGACY_EQUITY_NAME,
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

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [a, p, h, bb, mf, st, settings, rsu] = await Promise.all([
        get('/wealth/assets'), get('/wealth/plan'), get('/wealth/history'),
        get('/wealth/bank-balance').catch(() => null),
        get('/investments/mf').catch(() => []),
        get('/investments/stocks').catch(() => []),
        get('/settings').catch(() => ({})),
        get('/investments/rsu').catch(() => []),
      ])
      // The old manual "Equity" lump double-counts real MF + Stocks; remove it.
      const lump = a.find(x => x.name === LEGACY_EQUITY_NAME)
      if (lump) {
        await del(`/wealth/assets/${lump.id}`).catch(() => {})
        toast('Equity now tracks your real MF + Stocks holdings', 'info')
      }
      setAssets(lump ? a.filter(x => x.id !== lump.id) : a)
      setPlan(p); setHistory(h); setBankBal(bb)
      setMarket({ mf, stocks: st, rsu })
      setNpsMonthly(Number(settings?.nps_monthly) || 0)
      return { a, p }
    } catch (e) {
      toast(e.message, 'error')
      return { a: [], p: null }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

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
      // Real RSU vest lots supersede any manually entered RSU value.
      if (market.rsu?.length) {
        out = out.filter(a => a.kind !== 'rsu')
        const rVal = sum(market.rsu.map(r => ({ v: r.current_value ?? r.invested_amt })), 'v'), rInv = sum(market.rsu, 'invested_amt')
        out = [...out, { id: 'auto-rsu', kind: 'rsu', name: 'RSUs', invested: rInv, current_value: rVal, meta: { bucket: 'equity', counts: false, auto: 'rsu', note: `${market.rsu.length} vests · sell on vest, reinvest in equity funds` } }]
      }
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
    assets: assetsLive, plan, history, loading, bankBal, market, npsMonthly,
    totals, roadmap, standings, allocation,
    reload: load, addAsset, editAsset, deleteAsset, savePlan, saveSnapshot, saveNpsMonthly,
  }
}
