import { useState, useEffect } from 'react'
import { Icon } from '../icons.jsx'
import { get, post, del } from '../../api/client.js'
import { fmtINR } from '../../utils/formatters.js'
import { toast } from '../../hooks/useToast.js'

export function RecurringTemplates() {
  const [templates, setTemplates] = useState([])
  const [open, setOpen] = useState(false)
  const [posted, setPosted] = useState(new Set())

  const load = async () => {
    try { setTemplates(await get('/recurring')) } catch { /* ignore */ }
  }

  useEffect(() => { load() }, [])

  const postThisMonth = async (id) => {
    try {
      await post(`/recurring/${id}/post`)
      toast('Posted to this month', 'success')
      setPosted(p => new Set([...p, id]))
    } catch (e) { toast(e.message, 'error') }
  }

  const remove = async (id) => {
    try {
      await del(`/recurring/${id}`)
      toast('Template removed', 'success')
      load()
    } catch (e) { toast(e.message, 'error') }
  }

  return (
    <div style={{ marginTop: 24 }}>
      <button
        onClick={() => setOpen(o => !o)}
        className="btn-ghost"
        style={{ fontSize: 13, marginBottom: open ? 12 : 0 }}
      >
        {open ? '▾' : '▸'} Recurring Templates ({templates.length})
      </button>

      {open && (
        <div className="card" style={{ overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ background: 'var(--surface-2)' }}>
                {['Name', 'Category', 'Amount', 'Mode', ''].map(h => (
                  <th key={h} style={{ padding: '9px 14px', textAlign: 'left', fontWeight: 600, fontSize: 12, color: 'var(--text-2)', borderBottom: '1px solid var(--border)' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {templates.map(t => (
                <tr key={t.id} style={{ borderBottom: '1px solid var(--border)' }}>
                  <td style={{ padding: '9px 14px' }}>{t.name}</td>
                  <td style={{ padding: '9px 14px', color: 'var(--text-2)' }}>{t.category}</td>
                  <td style={{ padding: '9px 14px', fontFamily: 'JetBrains Mono, monospace', fontWeight: 600 }}>{fmtINR(t.amount)}</td>
                  <td style={{ padding: '9px 14px', color: 'var(--text-2)' }}>{t.payment_mode}</td>
                  <td style={{ padding: '9px 14px', display: 'flex', gap: 8 }}>
                    <button
                      onClick={() => postThisMonth(t.id)}
                      className={posted.has(t.id) ? 'btn-ghost' : 'btn-primary'}
                      style={{ fontSize: 12, padding: '4px 12px' }}
                      disabled={posted.has(t.id)}
                    >
                      {posted.has(t.id) ? '✓ Posted' : 'Post This Month'}
                    </button>
                    <button onClick={() => remove(t.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--danger)', display: 'grid', placeItems: 'center' }} aria-label="Delete template"><Icon.trash size={16} color="var(--danger)" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {templates.length === 0 && (
            <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-3)', fontSize: 13 }}>No recurring payments yet. Lucky you.</div>
          )}
        </div>
      )}
    </div>
  )
}
