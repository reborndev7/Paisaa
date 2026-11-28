import { useState, useEffect } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { get, post } from '../../api/client.js'
import { fmtINR, fmtDate } from '../../utils/formatters.js'
import { toast } from '../../hooks/useToast.js'

export function LoanTracker() {
  const [loans, setLoans] = useState([])
  const reduced = useReducedMotion()

  const load = async () => {
    try { setLoans(await get('/loans')) } catch { /* ignore */ }
  }

  useEffect(() => { load() }, [])

  const settle = async (id) => {
    try {
      await post(`/loans/${id}/settle`)
      toast('Loan settled', 'success')
      load()
    } catch (e) { toast(e.message, 'error') }
  }

  return (
    <div className="card" style={{ padding: '18px 20px' }}>
      <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 12 }}>Loans Outstanding</div>
      {loans.length === 0 && <div style={{ color: 'var(--text-3)', fontSize: 13 }}>Nobody owes you anything. Rare. Cherish it.</div>}
      <AnimatePresence>
        {loans.map(loan => (
          <motion.div
            key={loan.id}
            initial={reduced ? false : { opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduced ? undefined : { opacity: 0, x: -40 }}
            transition={{ duration: 0.2 }}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--border)', gap: 10 }}
          >
            <div>
              <div style={{ fontWeight: 600, fontSize: 13 }}>{loan.person}</div>
              <div style={{ fontSize: 11, color: 'var(--text-2)' }}>{loan.direction === 'lent' ? 'Lent' : 'Borrowed'} · {fmtDate(loan.date)}</div>
            </div>
            <div style={{ fontWeight: 700, color: loan.direction === 'lent' ? 'var(--success)' : 'var(--danger)', fontSize: 14 }}>
              {fmtINR(loan.amount)}
            </div>
            <button className="btn-ghost" style={{ fontSize: 12, padding: '5px 12px', color: 'var(--success)' }} onClick={() => settle(loan.id)}>
              Settle
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}
