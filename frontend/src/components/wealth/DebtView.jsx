import { Card, Btn, DataTable } from '../ui.jsx'
import { SectionHeader } from '../PageHero.jsx'
import { Icon } from '../icons.jsx'
import { fmtINR, fmtINRCompact, fmtPct, fmtDate } from '../../utils/formatters.js'
import { bucketOf, maturityStatus, fdCurrentValue, fdMaturityValue, DEBT_PLAN } from '../../utils/wealth.js'

const TONE = { green: 'var(--success)', amber: 'var(--dot-peach)', red: 'var(--danger)' }

export const DField = ({ label, value }) => (
  <div style={{ minWidth: 0 }}>
    <div style={{ fontSize: 11.5, color: 'var(--text-2)', marginBottom: 3 }}>{label}</div>
    <div style={{ fontWeight: 700, color: 'var(--text)', fontSize: 14 }}>{value}</div>
  </div>
)

export function DebtCard({ a, onEdit, onDelete }) {
  const cur    = fdCurrentValue(a)
  const mat    = fdMaturityValue(a)
  const inv    = a.invested ?? cur ?? 0
  const ret    = cur - inv
  const retPct = inv > 0 ? (ret / inv) * 100 : 0
  const m      = maturityStatus(a.maturity_date)
  const auto   = !!a.meta?.auto
  return (
    <Card>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <span style={{ width: 34, height: 34, borderRadius: 10, background: 'var(--tint-sage)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 17, flexShrink: 0 }}>🏦</span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontWeight: 700, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.meta?.bank || a.name}</div>
          <span style={{ display: 'inline-block', marginTop: 3, fontSize: 10.5, fontWeight: 700, color: 'var(--accent-deep)', background: 'var(--accent-light)', borderRadius: 6, padding: '2px 7px' }}>{a.meta?.instrument || 'FD'}</span>
        </div>
        {!auto && (
          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
            <Btn size="sm" variant="ghost" onClick={() => onEdit(a)}>Edit</Btn>
            <Btn size="sm" variant="danger" onClick={() => onDelete(a.id)}>Del</Btn>
          </div>
        )}
      </div>
      <div style={{ height: 1, background: 'var(--border-soft)', margin: '0 0 12px' }} />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px 16px' }}>
        <DField label="Current value" value={fmtINR(cur)} />
        <DField label="Returns" value={<span style={{ color: ret >= 0 ? 'var(--success)' : 'var(--danger)' }}>{ret >= 0 ? '+' : ''}{fmtINRCompact(ret)} [{fmtPct(retPct)}]</span>} />
        <DField label="Invested" value={fmtINR(inv)} />
        {mat != null && <DField label="Value at maturity" value={fmtINR(mat)} />}
        <DField label="Maturity" value={a.maturity_date
          ? <>{fmtDate(a.maturity_date)}{m && <span style={{ marginLeft: 6, fontSize: 11, fontWeight: 700, color: TONE[m.tone] }}>{m.days < 0 ? `${-m.days}d over` : `${m.days}d`}</span>}</>
          : '—'} />
        {a.expected_return != null && <DField label={a.meta?.compounding ? `Rate · ${a.meta.compounding}` : 'Interest rate'} value={`${a.expected_return}%`} />}
      </div>
    </Card>
  )
}

// Summary strip shared by every Holdings subtab: value, return %, invested,
// absolute return and a count. Hidden when there's nothing in the tab.
export function HoldingSummary({ current, invested, count, countLabel = 'Holdings' }) {
  if (!count) return null
  const ret    = current - invested
  const retPct = invested > 0 ? (ret / invested) * 100 : 0
  const tone   = ret >= 0 ? 'var(--success)' : 'var(--danger)'
  return (
    <Card>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <div>
          <div style={{ fontSize: 13, color: 'var(--text-2)' }}>Current value</div>
          <div className="font-display" style={{ fontSize: 30, fontWeight: 800, letterSpacing: '-0.03em', color: 'var(--text)' }}>
            {fmtINR(current)}
            {invested > 0 && <span style={{ fontSize: 14, marginLeft: 10, color: tone, fontWeight: 700 }}>{ret >= 0 ? '▲' : '▼'} {fmtPct(Math.abs(retPct))}</span>}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap' }}>
          <DField label="Invested" value={invested > 0 ? fmtINR(invested) : '—'} />
          <DField label="Total returns" value={invested > 0 ? <span style={{ color: tone }}>{ret >= 0 ? '+' : '−'}{fmtINRCompact(Math.abs(ret))}</span> : '—'} />
          <DField label={countLabel} value={count} />
        </div>
      </div>
    </Card>
  )
}

export function DebtFds({ assets, onAdd, onEdit, onDelete, onPrefill }) {
  const debt   = assets.filter(a => bucketOf(a) === 'debt')
    .sort((x, y) => fdCurrentValue(y) - fdCurrentValue(x))
  const totCur = debt.reduce((s, a) => s + fdCurrentValue(a), 0)
  const totInv = debt.reduce((s, a) => s + (a.invested ?? fdCurrentValue(a)), 0)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 34 }}>
      <section>
        <SectionHeader eyebrow="Debt holdings" title="Your debt, by location"
          action={<Btn size="sm" onClick={onAdd}><Icon.plus size={13} /> Add</Btn>} />
        {debt.length ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <HoldingSummary current={totCur} invested={totInv} count={debt.length} countLabel="Locations" />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 16 }}>
              {debt.map(a => <DebtCard key={a.id} a={a} onEdit={onEdit} onDelete={onDelete} />)}
            </div>
          </div>
        ) : (
          <Card>
            <div style={{ textAlign: 'center', padding: '14px 0' }}>
              <div style={{ fontSize: 14, color: 'var(--text-2)', marginBottom: 16 }}>No debt holdings yet. Add your FDs & bonds, or pre-fill from your records.</div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
                <Btn variant="ghost" onClick={onPrefill}>Pre-fill my FDs</Btn>
                <Btn onClick={onAdd}><Icon.plus size={13} /> Add holding</Btn>
              </div>
            </div>
          </Card>
        )}
      </section>

      <section>
        <SectionHeader eyebrow="Debt plan" title="Restructure as FDs mature" action={<span style={{ fontSize: 12.5, color: 'var(--text-2)' }}>Move money only at maturity — never break early</span>} />
        <DataTable columns={[
          { key: 'n', label: 'Instrument' }, { key: 'a', label: 'Amount', align: 'right' },
          { key: 'r', label: 'Rate', align: 'right' }, { key: 'm', label: 'Matures', align: 'right' },
          { key: 'p', label: 'At maturity', align: 'right' },
        ]} minWidth={620}>
          {DEBT_PLAN.map((d, i) => (
            <tr key={i} style={{ borderBottom: '1px solid var(--border-soft)' }}>
              <td style={{ padding: '11px 16px' }}>
                <div style={{ fontWeight: 600, color: 'var(--text)' }}>{d.name}</div>
                <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>{d.notes}</div>
              </td>
              <td style={{ padding: '11px 16px', textAlign: 'right', fontWeight: 700 }}>{fmtINR(d.amount)}</td>
              <td style={{ padding: '11px 16px', textAlign: 'right', color: 'var(--text-2)' }}>{d.rate}%</td>
              <td style={{ padding: '11px 16px', textAlign: 'right', color: 'var(--text-2)', fontSize: 13 }}>{d.matures}</td>
              <td style={{ padding: '11px 16px', textAlign: 'right', color: 'var(--success)', fontWeight: 600 }}>{fmtINRCompact(d.projected)}</td>
            </tr>
          ))}
        </DataTable>
      </section>
    </div>
  )
}

