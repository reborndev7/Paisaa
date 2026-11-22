import { useState, useEffect } from 'react'
import { get, post, put, del } from '../api/client.js'
import { toast } from './useToast.js'

export function useInvestments() {
  const [mf, setMf]         = useState([])
  const [stocks, setStocks] = useState([])
  const [rsu, setRsu]       = useState([])
  const [loading, setLoading] = useState(true)

  const load = async () => {
    setLoading(true)
    try {
      const [m, s, u] = await Promise.all([get('/investments/mf'), get('/investments/stocks'), get('/investments/rsu').catch(() => [])])
      setMf(m); setStocks(s); setRsu(u)
    } catch (e) {
      toast(e.message, 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  // ─── Stocks ────────────────────────────────────────────────────────────────
  const addStock = async (body) => {
    await post('/investments/stocks', body)
    toast('Stock added', 'success')
    load()
  }
  const editStock = async (id, body) => {
    await put(`/investments/stocks/${id}`, body)
    toast('Stock updated', 'success')
    load()
  }
  const deleteStock = async (id) => {
    await del(`/investments/stocks/${id}`)
    toast('Stock removed', 'success')
    load()
  }
  const tradeStock = async (id, body) => {
    await post(`/investments/stocks/${id}/trade`, body)
    toast(`${body.type === 'BUY' ? 'Bought' : 'Sold'} ${body.quantity} units`, 'success')
    load()
  }
  const refreshPrices = async () => {
    try {
      const res = await post('/investments/stocks/refresh', {})
      if (res.market_open === false) toast('Market is closed — prices not updated', 'info')
      else { toast(`Live prices updated for ${res.updated} stock${res.updated !== 1 ? 's' : ''}`, 'success'); load() }
    } catch (e) { toast(e.message || 'Failed to refresh prices', 'error') }
  }

  // ─── Mutual Funds ──────────────────────────────────────────────────────────
  const addMf = async (body) => {
    await post('/investments/mf', body)
    toast('Fund added', 'success')
    load()
  }
  const editMf = async (id, body) => {
    await put(`/investments/mf/${id}`, body)
    toast('Fund updated', 'success')
    load()
  }
  const deleteMf = async (id) => {
    await del(`/investments/mf/${id}`)
    toast('Fund removed', 'success')
    load()
  }
  const tradeMf = async (id, body) => {
    await post(`/investments/mf/${id}/trade`, body)
    toast(`${body.type === 'BUY' ? 'Purchased' : 'Redeemed'} ${body.units} units`, 'success')
    load()
  }
  const refreshNavs = async () => {
    try {
      const r = await post('/investments/mf/refresh-nav', {})
      toast(`NAVs refreshed for ${r.updated} of ${r.total} funds`, 'success')
      load()
    } catch (e) { toast(e.message || 'NAV refresh failed', 'error') }
  }

  // ─── Portfolio totals ──────────────────────────────────────────────────────
  const portfolioTotals = () => {
    const mfInvested  = mf.reduce((s, h) => s + (h.invested_amt ?? 0), 0)
    const mfValue     = mf.reduce((s, h) => s + (h.current_value ?? 0), 0)
    const stkInvested = stocks.reduce((s, h) => s + (h.invested_amt ?? 0), 0)
    const stkValue    = stocks.reduce((s, h) => s + (h.current_value ?? h.invested_amt ?? 0), 0)
    const total       = mfValue + stkValue
    const invested    = mfInvested + stkInvested
    return { mfInvested, mfValue, stkInvested, stkValue, total, invested,
             retPct: invested > 0 ? ((total - invested) / invested * 100) : 0 }
  }

  // ─── RSUs (US-listed vest lots, valued in ₹ at live USD/INR) ─────────────
  const addRsu = async (body) => { await post('/investments/rsu', body); toast('RSU vest added', 'success'); load() }
  const editRsu = async (id, body) => { await put(`/investments/rsu/${id}`, body); toast('RSU vest updated', 'success'); load() }
  const deleteRsu = async (id) => { await del(`/investments/rsu/${id}`); toast('RSU vest removed', 'success'); load() }
  const refreshRsu = async () => {
    try {
      const r = await post('/investments/rsu/refresh', {})
      toast(`RSU prices updated${r.fx ? ` · $1 = ₹${r.fx.toFixed(2)}` : ''}`, 'success'); load()
    } catch (e) { toast(e.message || 'Could not refresh RSU prices', 'error') }
  }

  return {
    mf, stocks, rsu, loading, reload: load,
    addRsu, editRsu, deleteRsu, refreshRsu,
    addStock, editStock, deleteStock, tradeStock, refreshPrices,
    addMf, editMf, deleteMf, tradeMf, refreshNavs,
    portfolioTotals,
  }
}
