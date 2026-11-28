import { useState } from 'react'
import { Icon3D } from '../components/Icon3D.jsx'
import { useWealth } from '../hooks/useWealth.js'
import { PageHero, StatCards, HeroStatStrip, SectionHeader } from '../components/PageHero.jsx'
import { Card, Btn, SubTabs, DataTable, ProgressBar, useBreakpoint } from '../components/ui.jsx'
import { Icon } from '../components/icons.jsx'
import { InvestmentsSkeleton } from '../components/Skeletons.jsx'
import { PlanModal } from '../components/wealth/PlanModal.jsx'
import { TrackerView } from '../components/wealth/TrackerView.jsx'
import { DebtPlanTable } from '../components/wealth/DebtView.jsx'
import { InsightsPanel } from '../components/insights/InsightsPanel.jsx'
import { useInsights } from '../hooks/useInsights.js'
import { fmtINR, fmtINRCompact, fmtPct } from '../utils/formatters.js'
import { BUCKET_META, INSTRUMENTS, actionPlan } from '../utils/wealth.js'

export default function Wealth({ setPage }) {
  const bp = useBreakpoint()
  const w = useWealth()
  const { plan, loading, totals, roadmap, standings, allocation, savePlan, saveSnapshot } = w
  const { tracker, insights } = useInsights(w)

  const [sub, setSub]           = useState('Overview')
  const [planOpen, setPlanOpen] = useState(false)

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
            <Btn onClick={() => setPage?.('investments')}>Manage holdings <Icon.arrowRight size={14} /></Btn>
          </div>
        }
      />

      <SubTabs tabs={['Overview', 'Tracker', 'Roadmap', 'Instruments']} active={sub} onChange={setSub} />

      {sub === 'Overview'    && <><InsightsPanel insights={insights} setPage={(p) => (p === 'wealth' ? setSub('Tracker') : setPage?.(p))} limit={4} /><Overview s={s} plan={plan} roadmap={roadmap} allocation={allocation} /></>}
      {sub === 'Tracker'     && <TrackerView tracker={tracker} />}
      {sub === 'Roadmap'     && <RoadmapTab roadmap={roadmap} plan={plan} isMobile={bp.isMobile} />}
      {sub === 'Instruments' && <Instruments plan={plan} debtPool={totals.byBucket.debt ?? 0} />}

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
                  <span style={{ fontWeight: 600, color: 'var(--text)', display: 'inline-flex', alignItems: 'center', gap: 8 }}><Icon3D emoji={BUCKET_META[a.bucket].emoji} size={24} />{a.label}</span>
                  <span style={{ fontSize: 13, color: 'var(--text-2)' }}>
                    <b style={{ color: a.onTrack ? 'var(--success)' : 'var(--danger)' }}>{fmtPct(a.currentPct)}</b> now · {fmtPct(a.targetPct)} target
                  </span>
                </div>
                <ProgressBar pct={a.currentPct} color={a.color} target={a.targetPct} />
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
            {actionPlan(plan).map((a, i) => (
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

// ── Instruments reference ────────────────────────────────────────────────────
const VERDICT_TONE = { Recommended: 'var(--success)', Optional: 'var(--text-2)', Avoid: 'var(--danger)' }
function Instruments({ plan, debtPool }) {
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
      <DebtPlanTable debtPool={debtPool} />
    </div>
  )
}
