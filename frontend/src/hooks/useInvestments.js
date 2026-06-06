import { useState, useEffect } from 'react'
import { get, post, put, del } from '../api/client.js'
import { toast } from './useToast.js'

export function useInvestments() {
  const [mf, setMf]         = useState([])
  const [stocks, setStocks] = useState([])
  const [loading, setLoading] = useState(true)

  const load = async () => {
    setLoading(true)
    try {
      const [m, s] = await Promise.all([get('/investments/mf'), get('/investments/stocks')])
      setMf(m); setStocks(s)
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

  return {
    mf, stocks, loading, reload: load,
    addStock, editStock, deleteStock, tradeStock, refreshPrices,
    addMf, editMf, deleteMf, tradeMf, refreshNavs,
    portfolioTotals,
  }
}
