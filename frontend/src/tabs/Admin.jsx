import { useState, useEffect, useMemo } from 'react'
import { get, post } from '../api/client.js'
import { PageHero, StatCards, SectionHeader } from '../components/PageHero.jsx'
import { DataTable, TableRow, Modal, FormField, PInput, PSelect, Btn } from '../components/ui.jsx'
import { WalletLoader } from '../components/WalletLoader.jsx'

const td = { padding: '10px 16px', fontSize: 13.5, color: 'var(--text)', whiteSpace: 'nowrap' }
const muted = { ...td, color: 'var(--text-2)' }

/** SQLite "YYYY-MM-DD HH:MM:SS" (UTC) → local "4 Dec, 14:05". */
function when(s) {
  if (!s) return '—'
  const d = new Date(s.includes('T') ? s : s.replace(' ', 'T') + 'Z')
  return isNaN(d) ? s : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' })
}

/** Support view: ask for a reason, then show that user's decrypted tables. */
function SupportModal({ user, onClose, onAccessed }) {
  const [reason, setReason] = useState('')
  const [data, setData] = useState(null)
  const [table, setTable] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const open = async () => {
    setBusy(true); setErr('')
    try {
      const d = await post(`/admin/users/${user.id}/data`, { reason })
      setData(d)
      setTable(Object.keys(d.tables).includes('expenses') ? 'expenses' : Object.keys(d.tables)[0] ?? '')
      onAccessed()
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  const t = data?.tables[table]
  const cols = useMemo(() => (t?.rows[0] ? Object.keys(t.rows[0]) : []), [t])

  return (
    <Modal open onClose={onClose} title={`Support · ${user.email}`} width={data ? 1100 : 520}>
      {!data ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <p style={{ margin: 0, fontSize: 14, color: 'var(--text-2)', lineHeight: 1.5 }}>
            This decrypts {user.name ?? 'this user'}’s data. Every access is logged with your account, the time and the reason below.
            Open it only for a ticket they raised.
          </p>
          <FormField label="Reason (ticket id + what you’re checking)">
            <PInput value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. #42 — card dues show wrong total" autoFocus
              onKeyDown={(e) => { if (e.key === 'Enter' && reason.trim().length >= 8) open() }} />
          </FormField>
          {err && <div style={{ color: 'var(--danger)', fontSize: 13 }}>{err}</div>}
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <Btn variant="ghost" onClick={onClose}>Cancel</Btn>
            <Btn onClick={open} disabled={busy || reason.trim().length < 8}>{busy ? 'Decrypting…' : 'Log access & decrypt'}</Btn>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {Object.keys(data.tables).length === 0 ? (
            <div style={{ color: 'var(--text-2)', fontSize: 14 }}>This user has no data yet.</div>
          ) : (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <PSelect value={table} onChange={e => setTable(e.target.value)} style={{ minWidth: 240 }}
                  options={Object.entries(data.tables).map(([k, v]) => ({ value: k, label: `${k} (${v.count})` }))} />
                {t && t.count > t.rows.length && (
                  <span style={{ fontSize: 12.5, color: 'var(--text-3)' }}>Newest {t.rows.length} of {t.count}</span>
                )}
              </div>
              <DataTable columns={cols.map(c => ({ key: c, label: c }))} isEmpty={!t?.rows.length} minWidth={cols.length * 120}>
                {t?.rows.map((row, i) => (
                  <TableRow key={row.id ?? i}>
                    {cols.map(c => (
                      <td key={c} style={{ ...td, maxWidth: 320, overflow: 'hidden', textOverflow: 'ellipsis' }} title={String(row[c] ?? '')}>
                        {row[c] == null ? <span style={{ color: 'var(--text-3)' }}>—</span> : String(row[c])}
                      </td>
                    ))}
                  </TableRow>
                ))}
              </DataTable>
            </>
          )}
        </div>
      )}
    </Modal>
  )
}

export default function Admin() {
  const [stats, setStats] = useState(null)
  const [err, setErr] = useState('')
  const [q, setQ] = useState('')
  const [target, setTarget] = useState(null)

  const load = () => get('/admin/stats').then(setStats).catch(e => setErr(e.message))
  useEffect(() => { load() }, [])

  if (err) return <div style={{ color: 'var(--danger)', padding: 24 }}>{err}</div>
  if (!stats) return <div style={{ display: 'flex', justifyContent: 'center', padding: 80 }}><WalletLoader /></div>

  const needle = q.trim().toLowerCase()
  const users = needle
    ? stats.users.filter(u => `${u.email} ${u.name ?? ''} ${u.id}`.toLowerCase().includes(needle))
    : stats.users

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      <PageHero eyebrow="Owner only" title="Admin" subtitle="Accounts and usage. Nothing here is decrypted until you open a user for a ticket." />

      <StatCards items={[
        { label: 'Users', value: stats.totals.users },
        { label: 'New this week', value: stats.totals.new_7d },
        { label: 'Signed in this week', value: stats.totals.active_7d },
        { label: 'Entries (all users)', value: stats.totals.entries.toLocaleString('en-IN') },
      ]} />

      <section>
        <SectionHeader title="Users" action={
          <PInput value={q} onChange={e => setQ(e.target.value)} placeholder="Search email, name or id" style={{ width: 260 }} />
        } />
        <DataTable minWidth={980} isEmpty={!users.length} emptyMsg="No users match" columns={[
          { label: 'User' }, { label: 'Joined' }, { label: 'Last login' }, { label: 'Entries', align: 'right' },
          { label: 'Last entry' }, { label: 'Storage', align: 'right' }, { label: 'AI today', align: 'right' }, { label: '' },
        ]}>
          {users.map(u => (
            <TableRow key={u.id}>
              <td style={td}>
                <div style={{ fontWeight: 600 }}>{u.name ?? '—'}</div>
                <div style={{ fontSize: 12.5, color: 'var(--text-2)' }}>{u.email}</div>
              </td>
              <td style={muted}>{when(u.created_at)}</td>
              <td style={muted}>{when(u.last_login_at)}{u.sessions > 0 && <span style={{ color: 'var(--text-3)' }}> · {u.sessions} live</span>}</td>
              <td style={{ ...td, textAlign: 'right' }}>{(u.expenses + u.income).toLocaleString('en-IN')}</td>
              <td style={muted}>{when(u.last_entry)}</td>
              <td style={{ ...muted, textAlign: 'right' }}>{u.db_mb} MB</td>
              <td style={{ ...muted, textAlign: 'right' }}>{u.ai_today}</td>
              <td style={{ ...td, textAlign: 'right' }}><Btn size="sm" variant="ghost" onClick={() => setTarget(u)}>Open for ticket</Btn></td>
            </TableRow>
          ))}
        </DataTable>
      </section>

      <section>
        <SectionHeader title="Access log" />
        <DataTable minWidth={720} isEmpty={!stats.log.length} emptyMsg="No one has opened a user's data yet" columns={[
          { label: 'When' }, { label: 'Admin' }, { label: 'User opened' }, { label: 'Reason' },
        ]}>
          {stats.log.map(l => (
            <TableRow key={l.id}>
              <td style={muted}>{when(l.created_at)}</td>
              <td style={td}>{l.admin_email ?? '—'}</td>
              <td style={td}>{l.user_email ?? l.target_user_id}</td>
              <td style={{ ...td, whiteSpace: 'normal' }}>{l.reason}</td>
            </TableRow>
          ))}
        </DataTable>
      </section>

      {target && <SupportModal user={target} onClose={() => setTarget(null)} onAccessed={load} />}
    </div>
  )
}
