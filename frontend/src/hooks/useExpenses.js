import { useState, useEffect, useCallback } from 'react'
import { get, post, put, del } from '../api/client.js'
import { toast } from './useToast.js'

export function useExpenses(filters = {}) {
  const [data, setData]     = useState({ rows: [], total: 0 })
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = { ...filters, with_balance: 1 }
      const d = await get('/expenses', params)
      setData(d)
    } catch (e) {
      toast(e.message, 'error')
    } finally {
      setLoading(false)
    }
  }, [JSON.stringify(filters)])

  useEffect(() => { load() }, [load])

  const addExpense = async (body) => {
    await post('/expenses', body)
    toast('Expense added', 'success')
    load()
  }

  const updateExpense = async (id, body) => {
    await put(`/expenses/${id}`, body)
    toast('Expense updated', 'success')
    load()
  }

  const deleteExpense = async (id) => {
    await del(`/expenses/${id}`)
    toast('Expense deleted', 'success')
    load()
  }

  return { ...data, loading, reload: load, addExpense, updateExpense, deleteExpense }
}
