import { useState, useEffect, useMemo } from 'react'
import { get } from '../api/client.js'
import { monthKeyNow } from '../utils/formatters.js'
import { trackerRows } from '../utils/wealth.js'
import { buildInsights } from '../utils/insights.js'

// Plan tracker + insights, built on top of an existing useWealth() result.
export function useInsights(w) {
  const [mom, setMom]         = useState(null)
  const [actuals, setActuals] = useState([])
  const nowMk = monthKeyNow()

  useEffect(() => {
    get('/analytics/mom', { months: 6 }).then(setMom).catch(() => {})
    get('/wealth/actuals').then(setActuals).catch(() => {})
  }, [])

  const tracker = useMemo(() => (w?.plan ? trackerRows(w.plan, actuals, nowMk) : []), [w?.plan, actuals, nowMk])

  const insights = useMemo(() => {
    if (!w?.plan || !mom) return []
    return buildInsights({
      plan: w.plan, tracker, mom, nowMk,
      totals: w.totals, allocation: w.allocation, assets: w.assets, bankBal: w.bankBal,
    })
  }, [w?.plan, w?.totals, w?.allocation, w?.assets, w?.bankBal, tracker, mom, nowMk])

  return { tracker, insights, ready: !!mom && !!w?.plan }
}
