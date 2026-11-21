import { useState } from 'react'
import { useWealth } from '../hooks/useWealth.js'
import { PageHero, StatCards, HeroStatStrip, SectionHeader } from '../components/PageHero.jsx'
import { Card, Btn, SubTabs, DataTable, TableRow, ProgressBar, EmptyState, useBreakpoint } from '../components/ui.jsx'
import { Icon } from '../components/icons.jsx'
import { InvestmentsSkeleton } from '../components/Skeletons.jsx'
import { AssetModal } from '../components/wealth/AssetModal.jsx'
import { PlanModal } from '../components/wealth/PlanModal.jsx'
import { DebtHoldingModal } from '../components/wealth/DebtHoldingModal.jsx'
import { fmtINR, fmtINRCompact, fmtPct, fmtDate } from '../utils/formatters.js'
import {
  GOAL_BUCKETS, ALL_BUCKETS, BUCKET_META, KIND_META, bucketOf, countsToGoal,
  maturityStatus, INSTRUMENTS, DEBT_PLAN, ACTION_PLAN,
  fdCurrentValue, fdMaturityValue,
} from '../utils/wealth.js'

const TONE = { green: 'var(--success)', amber: 'var(--dot-peach)', red: 'var(--danger)' }

export default function Wealth() {
  const bp = useBreakpoint()
  const {
    assets, plan, loading, seeding, totals, roadmap, standings, allocation,
    addAsset, editAsset, deleteAsset, savePlan, saveSnapshot, prefillDebt,
  } = useWealth()

  const [sub, setSub]       = useState('Overview')
  const [assetModal, setAssetModal] = useState(null)   // null | {} (new) | asset (edit)
  const [debtModal, setDebtModal]   = useState(null)   // null | {} (new) | asset (edit)
  const [planOpen, setPlanOpen]     = useState(false)

  if (loading || !plan || !standings) return <InvestmentsSkeleton />

  const s = standings
  const onTrack = s.onTrackBase

  return (
    <div className="page-stagger" style={{ display: 'flex', flexDirection: 'column', gap: 40, minWidth: 0 }}>

      <PageHero
        eyebrow={`Goal · age ${plan.current_age} → ${plan.goal_age}`}
        title={<>{plan.goal_name.split(':')[0]}.</>}
        subtitle={`Target ${fmtINRCompact(plan.target_corpus)} in ${Math.round(plan.months / 12)} years. EPF, PPF and NPS are tracked separately and not counted toward the goal.`}
        pod={
          <HeroStatStrip items={[
            { label: 'Progress', value: fmtPct(s.progressPct), accent: 'var(--accent-deep)' },
            { label: 'Projected @ goal', value: fmtINRCompact(s.projectedBase), accent: onTrack ? 'var(--success)' : 'var(--danger)', sub: onTrack ? 'on plan' : 'behind plan' },
            { label: 'Net worth', value: fmtINRCompact(totals.netWorth) },
          ]} />
        }
        chips={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Btn variant="ghost" onClick={() => setPlanOpen(true)}><Icon.edit size={13} /> Edit plan</Btn>
            <Btn variant="ghost" onClick={saveSnapshot}><Icon.history size={13} /> Snapshot net worth</Btn>
            <Btn onClick={() => setAssetModal({})}><Icon.plus size={14} strokeWidth={2.4} /> Add holding</Btn>
          </div>
        }
      />

      <SubTabs tabs={['Overview', 'Roadmap', 'Holdings', 'Debt & FDs', 'Instruments']} active={sub} onChange={setSub} />

      {sub === 'Overview'    && <Overview s={s} plan={plan} roadmap={roadmap} allocation={allocation} />}
      {sub === 'Roadmap'     && <RoadmapTab roadmap={roadmap} plan={plan} isMobile={bp.isMobile} />}
      {sub === 'Holdings'    && <Holdings assets={assets} totals={totals} onAdd={() => setAssetModal({})} onEdit={setAssetModal} onDelete={deleteAsset} seeding={seeding} />}
      {sub === 'Debt & FDs'  && <DebtFds assets={assets} onAdd={() => setDebtModal({})} onEdit={setDebtModal} onDelete={deleteAsset} onPrefill={prefillDebt} />}
      {sub === 'Instruments' && <Instruments plan={plan} />}

      <AssetModal
        open={assetModal != null}
        asset={assetModal && assetModal.id ? assetModal : null}
        onClose={() => setAssetModal(null)}
        onSave={(body) => (assetModal && assetModal.id ? editAsset(assetModal.id, body) : addAsset(body))}
      />
      <DebtHoldingModal
        open={debtModal != null}
        asset={debtModal && debtModal.id ? debtModal : null}
        onClose={() => setDebtModal(null)}
        onSave={(body) => (debtModal && debtModal.id ? editAsset(debtModal.id, body) : addAsset(body))}
      />
      <PlanModal open={planOpen} plan={plan} onClose={() => setPlanOpen(false)} onSave={savePlan} />
    </div>
  )
}

// ── Overview ─────────────────────────────────────────────────────────────────
function Overview({ s, plan, roadmap, allocation }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 40 }}>
      <StatCards items={[
        { label: 'Goal corpus today', value: fmtINR(s.goalCorpus), tint: 'sage', sub: `${fmtPct(s.progressPct)} of target` },
        { label: 'Projected at goal (base)', value: fmtINR(s.projectedBase), tint: 'blue', accent: s.onTrackBase ? 'var(--success)' : 'var(--danger)', sub: s.onTrackBase ? 'reaches target' : 'short of target' },
        { label: 'Projected (stress)', value: fmtINR(s.projectedStress), tint: 'peach', accent: s.onTrackStress ? 'var(--success)' : 'var(--danger)', sub: `equity @ ${plan.stress_equity}%` },
        { label: "Target in today's money", value: fmtINR(s.targetTodayMoney), tint: 'lavender', sub: `after ${plan.inflation_pct}% inflation` },
      ]} />

      <section>
        <SectionHeader eyebrow="Projection" title="The path to your goal" />
        <Card>
          <RoadmapChart roadmap={roadmap} target={plan.target_corpus} />
        </Card>
      </section>

      <section>
        <SectionHeader eyebrow="Allocation" title="Target vs current mix" />
        <Card>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {allocation.map(a => (
              <div key={a.bucket}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 7 }}>
                  <span style={{ fontWeight: 600, color: 'var(--text)' }}>{BUCKET_META[a.bucket].emoji} {a.label}</span>
                  <span style={{ fontSize: 13, color: 'var(--text-2)' }}>
                    <b style={{ color: a.onTrack ? 'var(--success)' : 'var(--danger)' }}>{fmtPct(a.currentPct)}</b> now · {fmtPct(a.targetPct)} target
                  </span>
                </div>
                <ProgressBar pct={a.currentPct} color={a.color} />
                <div style={{ marginTop: 5, fontSize: 12, color: 'var(--text-2)' }}>
                  {fmtINR(a.value)} of {fmtINR(a.targetValue)} · {a.gap > 0 ? `${fmtINRCompact(a.gap)} to add` : 'target met'}
                </div>
              </div>
            ))}
            <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>
              Green when within 5 points of target. Fix drift with new money, not by selling.
            </div>
          </div>
        </Card>
      </section>

      <section>
        <SectionHeader eyebrow="Playbook" title="Your action plan" />
        <Card>
          <ul style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 11 }}>
            {ACTION_PLAN.map((a, i) => (
              <li key={i} style={{ fontSize: 14, lineHeight: 1.55, color: 'var(--text)' }}>{a}</li>
            ))}
          </ul>
        </Card>
      </section>
    </div>
  )
}

// Compact projection chart: base corpus area + stress line + target rule.
function RoadmapChart({ roadmap, target }) {
  const W = 760, H = 260, padL = 54, padR = 18, padT = 18, padB = 34
  const pts = roadmap
  const maxY = Math.max(target * 1.08, ...pts.map(p => p.corpus)) || 1
  const x = (i) => padL + (i / (pts.length - 1)) * (W - padL - padR)
  const y = (v) => padT + (1 - v / maxY) * (H - padT - padB)
  const line = (key) => pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`).join(' ')
  const area = `${line('corpus')} L${x(pts.length - 1).toFixed(1)},${(H - padB).toFixed(1)} L${x(0).toFixed(1)},${(H - padB).toFixed(1)} Z`
  const ty = y(target)

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block', overflow: 'visible' }}>
      <defs>
        <linearGradient id="w-area" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--accent-solid)" stopOpacity="0.28" />
          <stop offset="1" stopColor="var(--accent-solid)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0, 0.25, 0.5, 0.75, 1].map(f => {
        const gy = padT + f * (H - padT - padB)
        return <line key={f} x1={padL} y1={gy} x2={W - padR} y2={gy} stroke="var(--border-soft)" strokeWidth="1" />
      })}
      {/* target rule */}
      <line x1={padL} y1={ty} x2={W - padR} y2={ty} stroke="var(--danger)" strokeWidth="1.4" strokeDasharray="5 4" opacity="0.8" />
      <text x={W - padR} y={ty - 6} textAnchor="end" fontSize="10.5" fill="var(--danger)" fontWeight="600">Target {fmtINRCompact(target)}</text>
      {/* base area + lines */}
      <path d={area} fill="url(#w-area)" />
      <path d={line('corpus')} fill="none" stroke="var(--accent-solid)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d={line('corpusStress')} fill="none" stroke="var(--text-3)" strokeWidth="1.6" strokeDasharray="4 4" />
      {pts.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.corpus)} r="2.6" fill="var(--accent-deep)" />)}
      {pts.map((p, i) => (i % 2 === 0 || i === pts.length - 1) && (
        <text key={i} x={x(i)} y={H - padB + 18} textAnchor="middle" fontSize="10" fill="var(--text-2)">{`'${String(p.age).slice(-2)}`}</text>
      ))}
      {[0, maxY].map((v, i) => (
        <text key={i} x={padL - 8} y={y(v) + 3} textAnchor="end" fontSize="10" fill="var(--text-2)">{fmtINRCompact(v)}</text>
      ))}
    </svg>
  )
}

// ── Roadmap table ────────────────────────────────────────────────────────────
function RoadmapTab({ roadmap, plan, isMobile }) {
  const cols = [
    { key: 'yr', label: 'Year' }, { key: 'age', label: 'Age', align: 'right' },
    { key: 'sip', label: 'SIP / mo', align: 'right' },
    { key: 'inv', label: 'Invested', align: 'right' },
    { key: 'corp', label: 'Corpus (base)', align: 'right' },
    { key: 'str', label: 'Stress', align: 'right' },
    { key: 'pct', label: '% target', align: 'right' },
  ]
  const td = (txt, align = 'left', style = {}) => <td style={{ padding: '11px 16px', fontSize: 13.5, textAlign: align, color: 'var(--text)', ...style }}>{txt}</td>
  return (
    <section>
      <SectionHeader eyebrow="Roadmap" title="Year by year" action={<span style={{ fontSize: 12.5, color: 'var(--text-2)' }}>SIPs step up {plan.stepup_pct}% every November</span>} />
      <DataTable columns={cols} minWidth={640}>
        {roadmap.map(r => {
          const met = r.pctTarget >= 100
          return (
            <tr key={r.year} style={{ borderBottom: '1px solid var(--border-soft)', background: r.year === 0 ? 'var(--surface-2)' : 'transparent' }}>
              {td(<><b>{r.year === 0 ? 'Now' : `Y${r.year}`}</b>{!isMobile && <span style={{ color: 'var(--text-3)', marginLeft: 8, fontSize: 12 }}>{r.period}</span>}</>)}
              {td(r.age, 'right')}
              {td(r.sipTotal ? fmtINRCompact(r.sipTotal) : '—', 'right')}
              {td(r.investedThisYear ? fmtINRCompact(r.investedThisYear) : '—', 'right')}
              {td(<b>{fmtINR(r.corpus)}</b>, 'right')}
              {td(fmtINRCompact(r.corpusStress), 'right', { color: 'var(--text-2)' })}
              {td(<span style={{ color: met ? 'var(--success)' : 'var(--text-2)', fontWeight: met ? 700 : 500 }}>{fmtPct(r.pctTarget)}</span>, 'right')}
            </tr>
          )
        })}
      </DataTable>
    </section>
  )
}

// ── Holdings ─────────────────────────────────────────────────────────────────
function Holdings({ assets, totals, onAdd, onEdit, onDelete, seeding }) {
  if (seeding) return <InvestmentsSkeleton />
  if (!assets.length) return <EmptyState msg="No holdings yet. Add your first." />
  const grouped = ALL_BUCKETS.map(b => ({ b, items: assets.filter(a => bucketOf(a) === b) })).filter(g => g.items.length)
  const cols = [
    { key: 'name', label: 'Holding' }, { key: 'val', label: 'Value', align: 'right' },
    { key: 'ret', label: 'Return', align: 'right' }, { key: 'goal', label: 'Goal?', align: 'center' },
    { key: 'act', label: '', align: 'right' },
  ]
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      <StatCards items={[
        { label: 'Goal corpus', value: fmtINR(totals.goalCorpus), tint: 'sage' },
        { label: 'Retirement (EPF/PPF/NPS)', value: fmtINR(totals.byBucket.retirement ?? 0), tint: 'lavender' },
        { label: 'Emergency + cash', value: fmtINR((totals.byBucket.emergency ?? 0) + (totals.byBucket.cash ?? 0)), tint: 'peach' },
        { label: 'Total net worth', value: fmtINR(totals.netWorth), tint: 'blue' },
      ]} />
      {grouped.map(({ b, items }) => (
        <section key={b}>
          <SectionHeader
            eyebrow={BUCKET_META[b].emoji + ' ' + BUCKET_META[b].label}
            title={fmtINR(items.reduce((x, a) => x + (a.current_value ?? 0), 0))}
            action={b === grouped[0].b ? <Btn size="sm" onClick={onAdd}><Icon.plus size={13} /> Add</Btn> : null}
          />
          <DataTable columns={cols} minWidth={560}>
            {items.map(a => {
              const auto = !!a.meta?.auto
              return (
              <TableRow key={a.id} onEdit={auto ? undefined : () => onEdit(a)} onDelete={auto ? undefined : () => onDelete(a.id)}>
                <td style={{ padding: '11px 16px' }}>
                  <div style={{ fontWeight: 600, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 8 }}>
                    {KIND_META[a.kind]?.emoji} {a.name}
                    {auto && <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', color: 'var(--accent-deep)', background: 'var(--accent-light)', borderRadius: 999, padding: '2px 7px' }}>⟳ Ledger</span>}
                  </div>
                  {a.meta?.note && <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>{a.meta.note}</div>}
                </td>
                <td style={{ padding: '11px 16px', textAlign: 'right', fontWeight: 700, color: 'var(--text)' }}>{fmtINR(a.current_value)}</td>
                <td style={{ padding: '11px 16px', textAlign: 'right', color: 'var(--text-2)', fontSize: 13 }}>{a.expected_return != null ? fmtPct(a.expected_return) : '—'}</td>
                <td style={{ padding: '11px 16px', textAlign: 'center' }}>{countsToGoal(a) ? '✅' : '—'}</td>
              </TableRow>
              )
            })}
          </DataTable>
        </section>
      ))}
    </div>
  )
}

// ── Debt & FDs ───────────────────────────────────────────────────────────────
const DField = ({ label, value }) => (
  <div style={{ minWidth: 0 }}>
    <div style={{ fontSize: 11.5, color: 'var(--text-2)', marginBottom: 3 }}>{label}</div>
    <div style={{ fontWeight: 700, color: 'var(--text)', fontSize: 14 }}>{value}</div>
  </div>
)

function DebtCard({ a, onEdit, onDelete }) {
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

function DebtFds({ assets, onAdd, onEdit, onDelete, onPrefill }) {
  const debt   = assets.filter(a => bucketOf(a) === 'debt')
    .sort((x, y) => fdCurrentValue(y) - fdCurrentValue(x))
  const totCur = debt.reduce((s, a) => s + fdCurrentValue(a), 0)
  const totInv = debt.reduce((s, a) => s + (a.invested ?? fdCurrentValue(a)), 0)
  const ret    = totCur - totInv
  const retPct = totInv > 0 ? (ret / totInv) * 100 : 0
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 34 }}>
      <section>
        <SectionHeader eyebrow="Debt holdings" title="Your debt, by location"
          action={<Btn size="sm" onClick={onAdd}><Icon.plus size={13} /> Add</Btn>} />
        {debt.length ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <Card>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-end', justifyContent: 'space-between' }}>
                <div>
                  <div style={{ fontSize: 13, color: 'var(--text-2)' }}>Current value</div>
                  <div className="font-display" style={{ fontSize: 30, fontWeight: 800, letterSpacing: '-0.03em', color: 'var(--text)' }}>
                    {fmtINR(totCur)}
                    <span style={{ fontSize: 14, marginLeft: 10, color: ret >= 0 ? 'var(--success)' : 'var(--danger)', fontWeight: 700 }}>{ret >= 0 ? '▲' : '▼'} {fmtPct(Math.abs(retPct))}</span>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 28 }}>
                  <DField label="Invested" value={fmtINR(totInv)} />
                  <DField label="Total returns" value={<span style={{ color: ret >= 0 ? 'var(--success)' : 'var(--danger)' }}>{ret >= 0 ? '+' : ''}{fmtINRCompact(ret)}</span>} />
                  <DField label="Locations" value={debt.length} />
                </div>
              </div>
            </Card>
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

// ── Instruments reference ────────────────────────────────────────────────────
const VERDICT_TONE = { Recommended: 'var(--success)', Optional: 'var(--text-2)', Avoid: 'var(--danger)' }
function Instruments({ plan }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 34 }}>
      <section>
        <SectionHeader eyebrow="Monthly split" title="Where each rupee goes" />
        <StatCards items={[
          { label: 'Equity SIP', value: fmtINR(plan.sip_equity), tint: 'sage', sub: 'index + flexi-cap + stocks' },
          { label: 'Debt SIP', value: fmtINR(plan.sip_debt), tint: 'peach', sub: 'arbitrage / NSC' },
          { label: 'Gold SIP', value: fmtINR(plan.sip_gold), tint: 'blue', sub: 'Gold ETF / FoF' },
          { label: 'Total / month', value: fmtINR(plan.sip_equity + plan.sip_debt + plan.sip_gold), tint: 'lavender', sub: `+${plan.stepup_pct}% every Nov` },
        ]} />
      </section>
      <section>
        <SectionHeader eyebrow="Reference" title="What to buy — rates & returns" action={<span style={{ fontSize: 12.5, color: 'var(--text-2)' }}>As of Oct 2026 · update quarterly</span>} />
        <DataTable columns={[
          { key: 'n', label: 'Option' }, { key: 'r', label: 'Rate', align: 'right' },
          { key: 'pt', label: 'Post-tax', align: 'right' }, { key: 're', label: 'Real', align: 'right' },
          { key: 'v', label: 'Verdict' }, { key: 'w', label: 'Where / watch' },
        ]} minWidth={760}>
          {INSTRUMENTS.map((x, i) => (
            <tr key={i} style={{ borderBottom: '1px solid var(--border-soft)' }}>
              <td style={{ padding: '11px 16px', fontWeight: 600, color: 'var(--text)' }}>{x.name}</td>
              <td style={{ padding: '11px 16px', textAlign: 'right', color: 'var(--text-2)' }}>{x.rate != null ? `${x.rate}%` : '—'}</td>
              <td style={{ padding: '11px 16px', textAlign: 'right', color: 'var(--text-2)' }}>{x.postTax != null ? `${x.postTax}%` : '—'}</td>
              <td style={{ padding: '11px 16px', textAlign: 'right', color: x.real != null && x.real < 1 ? 'var(--danger)' : 'var(--text-2)' }}>{x.real != null ? `${x.real}%` : '—'}</td>
              <td style={{ padding: '11px 16px' }}><span style={{ fontWeight: 700, fontSize: 12.5, color: VERDICT_TONE[x.verdict] }}>{x.verdict}</span></td>
              <td style={{ padding: '11px 16px', maxWidth: 240 }}>
                <div style={{ fontSize: 12.5, color: 'var(--text-2)' }}>{x.where}</div>
                <div style={{ fontSize: 11.5, color: 'var(--text-3)', marginTop: 2 }}>{x.watch}</div>
              </td>
            </tr>
          ))}
        </DataTable>
      </section>
    </div>
  )
}
