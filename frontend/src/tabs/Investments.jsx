import { useState, useEffect } from 'react'
import { useInvestments } from '../hooks/useInvestments.js'
import { get } from '../api/client.js'
import { MFHoldingsTable } from '../components/investments/MFHoldingsTable.jsx'
import { StocksTable } from '../components/investments/StocksTable.jsx'
import { AddStockModal } from '../components/investments/AddStockModal.jsx'
import { AddMfModal } from '../components/investments/AddMfModal.jsx'
import { GrowwImportModal } from '../components/investments/GrowwImportModal.jsx'
import { SubTabs, Btn, Card, EmptyState } from '../components/ui.jsx'
import { fmtINR, fmtINRCompact, fmtPct, fmtDate } from '../utils/formatters.js'
import { Icon } from '../components/icons.jsx'
import { PageHero, StatCards } from '../components/PageHero.jsx'
import { InvestmentsSkeleton } from '../components/Skeletons.jsx'
import { bucketOf, BUCKET_META, KIND_META, maturityStatus, fdCurrentValue, fdMaturityValue } from '../utils/wealth.js'

const TONE = { green: 'var(--success)', amber: 'var(--dot-peach)', red: 'var(--danger)' }

// Generic card for a wealth "other asset" (FD, gold, NPS, EPF, RSU, cash…).
function AssetCard({ a }) {
  const cur    = fdCurrentValue(a)
  const mat    = fdMaturityValue(a)
  const inv    = a.invested ?? null
  const ret    = inv != null ? cur - inv : null
  const retPct = inv ? (ret / inv) * 100 : null
  const m      = maturityStatus(a.maturity_date)
  const emoji  = a.meta?.auto ? '⟳' : (KIND_META[a.kind]?.emoji ?? BUCKET_META[bucketOf(a)]?.emoji ?? '📊')
  const tag    = a.meta?.instrument || a.meta?.bank || KIND_META[a.kind]?.label || BUCKET_META[bucketOf(a)]?.label
  return (
    <Card>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <span style={{ width: 34, height: 34, borderRadius: 10, background: 'var(--tint-sage)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 17, flexShrink: 0 }}>{emoji}</span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontWeight: 700, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</div>
          {tag && <span style={{ display: 'inline-block', marginTop: 3, fontSize: 10.5, fontWeight: 700, color: 'var(--accent-deep)', background: 'var(--accent-light)', borderRadius: 6, padding: '2px 7px' }}>{tag}</span>}
        </div>
      </div>
      <div style={{ height: 1, background: 'var(--border-soft)', margin: '0 0 12px' }} />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px 16px' }}>
        <Fld label="Current value" value={fmtINR(cur)} />
        {ret != null
          ? <Fld label="Returns" value={<span style={{ color: ret >= 0 ? 'var(--success)' : 'var(--danger)' }}>{ret >= 0 ? '+' : ''}{fmtINRCompact(ret)} [{fmtPct(retPct)}]</span>} />
          : <Fld label="Counts to goal" value={a.meta?.counts ? 'Yes' : 'No'} />}
        {inv != null && <Fld label="Invested" value={fmtINR(inv)} />}
        {mat != null && <Fld label="Value at maturity" value={fmtINR(mat)} />}
        {a.maturity_date && <Fld label="Maturity" value={<>{fmtDate(a.maturity_date)}{m && <span style={{ marginLeft: 6, fontSize: 11, fontWeight: 700, color: TONE[m.tone] }}>{m.days < 0 ? `${-m.days}d over` : `${m.days}d`}</span>}</>} />}
        {a.expected_return != null && <Fld label="Rate / return" value={`${a.expected_return}%`} />}
      </div>
    </Card>
  )
}
const Fld = ({ label, value }) => (
  <div style={{ minWidth: 0 }}>
    <div style={{ fontSize: 11.5, color: 'var(--text-2)', marginBottom: 3 }}>{label}</div>
    <div style={{ fontWeight: 700, color: 'var(--text)', fontSize: 14 }}>{value}</div>
  </div>
)

function AssetGrid({ items }) {
  if (!items.length) return <EmptyState msg="Nothing here yet. Add it in the Wealth Plan tab." />
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 16 }}>
      {items.map(a => <AssetCard key={a.id} a={a} />)}
    </div>
  )
}

const OTHER_SUBS = ['Fixed Deposits', 'Gold', 'Retirement', 'Other']
const SUB_FILTER = {
  'Fixed Deposits': a => bucketOf(a) === 'debt',
  'Gold':           a => bucketOf(a) === 'gold',
  'Retirement':     a => bucketOf(a) === 'retirement',
  'Other':          a => !['debt', 'gold', 'retirement'].includes(bucketOf(a)),
}

export default function Investments() {
  const [sub, setSub]               = useState('Mutual Funds')
  const [addStock, setAddStock]     = useState(false)
  const [addMf, setAddMf]           = useState(false)
  const [growwOpen, setGrowwOpen]   = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [navRefreshing, setNavRefreshing] = useState(false)
  const [other, setOther]           = useState([])   // wealth other_assets

  const {
    mf, stocks, loading, reload,
    addStock: saveStock, refreshPrices,
    addMf: saveMf, refreshNavs,
    portfolioTotals,
  } = useInvestments()

  // Pull the wealth holdings so this tab shows everything the user owns.
  // Direct fetch (not useWealth) to avoid that hook's auto-seed side-effect.
  useEffect(() => { get('/wealth/assets').then(setOther).catch(() => {}) }, [])

  const totals = portfolioTotals()
  const totalPnl = totals.total - totals.invested
  const pnlPct = totals.invested > 0 ? ((totalPnl / totals.invested) * 100) : 0
  const otherTotal = other.reduce((s, a) => s + fdCurrentValue(a), 0)
  const grandTotal = totals.total + otherTotal

  const isMfStock = sub === 'Mutual Funds' || sub === 'Stocks'

  return (
    <div className="page-stagger" style={{ display: 'flex', flexDirection: 'column', gap: 40, minWidth: 0 }}>

      <PageHero
        title={<>Everything you hold.</>}
        subtitle="Mutual funds, stocks, deposits, gold and retirement — all your holdings in one place."
        pod={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {sub === 'Mutual Funds' && <>
              <Btn variant="ghost" onClick={() => setGrowwOpen(true)}>Import from Groww</Btn>
              <Btn variant="ghost" onClick={async () => { setNavRefreshing(true); await refreshNavs(); setNavRefreshing(false) }} disabled={navRefreshing}>{navRefreshing ? 'Refreshing…' : 'Refresh NAVs'}</Btn>
              <Btn onClick={() => setAddMf(true)}><Icon.plus size={14} strokeWidth={2.4} /> Add Fund</Btn>
            </>}
            {sub === 'Stocks' && <>
              <Btn variant="ghost" onClick={async () => { setRefreshing(true); await refreshPrices(); setRefreshing(false) }} disabled={refreshing}>{refreshing ? 'Refreshing…' : 'Live prices'}</Btn>
              <Btn onClick={() => setAddStock(true)}><Icon.plus size={14} strokeWidth={2.4} /> Add Stock</Btn>
            </>}
          </div>
        }
      />

      <StatCards minCol={240} items={[
        { label: 'Total Holdings', value: fmtINRCompact(grandTotal), tint: 'lavender', sub: `${mf.length + stocks.length + other.length} holdings` },
        { label: 'Market Investments', value: fmtINRCompact(totals.total), tint: 'sage', sub: 'MF + stocks',
          accent: totalPnl >= 0 ? 'var(--accent-deep)' : 'var(--danger)' },
        { label: 'MF + Stocks Return',
          value: `${totalPnl >= 0 ? '+' : ''}${fmtINRCompact(totalPnl)} (${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(1)}%)`,
          tint: 'peach', accent: totalPnl >= 0 ? 'var(--accent-deep)' : 'var(--danger)' },
        { label: 'Other Assets', value: fmtINRCompact(otherTotal), tint: 'blue', sub: 'FDs, gold, retirement…' },
      ]} />

      <section>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, marginBottom: 18, flexWrap: 'wrap' }}>
          <SubTabs tabs={['Mutual Funds', 'Stocks', ...OTHER_SUBS]} active={sub} onChange={setSub} />
          <span style={{ fontSize: 13, color: 'var(--text-2)' }}>
            {sub === 'Mutual Funds' ? `${mf.length} funds`
              : sub === 'Stocks' ? `${stocks.length} stocks`
              : `${other.filter(SUB_FILTER[sub]).length} holdings`}
          </span>
        </div>
        {loading && isMfStock ? <InvestmentsSkeleton rows={5} /> : (
          sub === 'Mutual Funds' ? <MFHoldingsTable holdings={mf} />
          : sub === 'Stocks'     ? <StocksTable stocks={stocks} />
          : <AssetGrid items={other.filter(SUB_FILTER[sub])} />
        )}
      </section>

      <AddStockModal open={addStock} onClose={() => setAddStock(false)} onSave={saveStock} />
      <AddMfModal    open={addMf}    onClose={() => setAddMf(false)}    onSave={saveMf} />
      <GrowwImportModal open={growwOpen} onClose={() => setGrowwOpen(false)} onSync={reload} />
    </div>
  )
}
