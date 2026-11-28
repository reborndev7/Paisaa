import { useState, useEffect } from 'react'
import { Icon3D } from '../components/Icon3D.jsx'
import { DonutChart } from '../components/charts.jsx'
import { useInvestments } from '../hooks/useInvestments.js'
import { useWealth } from '../hooks/useWealth.js'
import { MFHoldingsTable } from '../components/investments/MFHoldingsTable.jsx'
import { StocksTable } from '../components/investments/StocksTable.jsx'
import { AddStockModal } from '../components/investments/AddStockModal.jsx'
import { AddMfModal } from '../components/investments/AddMfModal.jsx'
import { RsuModal } from '../components/investments/RsuModal.jsx'
import { GrowwImportModal } from '../components/investments/GrowwImportModal.jsx'
import { AssetModal } from '../components/wealth/AssetModal.jsx'
import { DebtHoldingModal } from '../components/wealth/DebtHoldingModal.jsx'
import { DebtFds, HoldingSummary } from '../components/wealth/DebtView.jsx'
import { SubTabs, Btn, Card, EmptyState, PInput } from '../components/ui.jsx'
import { fmtINR, fmtINRCompact, fmtPct, fmtDate, fmtUSD } from '../utils/formatters.js'
import { Icon } from '../components/icons.jsx'
import { PageHero, StatCards, SectionHeader } from '../components/PageHero.jsx'
import { InvestmentsSkeleton } from '../components/Skeletons.jsx'
import { bucketOf, BUCKET_META, KIND_META, maturityStatus, fdCurrentValue, fdMaturityValue } from '../utils/wealth.js'

const TONE = { green: 'var(--success)', amber: 'var(--dot-peach)', red: 'var(--danger)' }

const Fld = ({ label, value }) => (
  <div style={{ minWidth: 0 }}>
    <div style={{ fontSize: 11.5, color: 'var(--text-2)', marginBottom: 3 }}>{label}</div>
    <div style={{ fontWeight: 700, color: 'var(--text)', fontSize: 14 }}>{value}</div>
  </div>
)

// Card for a non-MF/stock holding. Auto rows (bank balance) are read-only.
function AssetCard({ a, onEdit, onDelete }) {
  const cur    = fdCurrentValue(a)
  const mat    = fdMaturityValue(a)
  const inv    = a.invested ?? null
  const ret    = inv ? cur - inv : null
  const retPct = inv ? (ret / inv) * 100 : null
  const m      = maturityStatus(a.maturity_date)
  const auto   = !!a.meta?.auto
  const emoji  = KIND_META[a.kind]?.emoji ?? BUCKET_META[bucketOf(a)]?.emoji ?? '📊'
  const tag    = auto ? '⟳ Synced from ledger' : (a.meta?.instrument || a.meta?.bank || KIND_META[a.kind]?.label)
  return (
    <Card>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <Icon3D emoji={emoji} size={34} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontWeight: 700, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</div>
          {tag && <span style={{ display: 'inline-block', marginTop: 3, fontSize: 10.5, fontWeight: 700, color: 'var(--accent-deep)', background: 'var(--accent-light)', borderRadius: 6, padding: '2px 7px' }}>{tag}</span>}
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
        <Fld label="Current value" value={fmtINR(cur)} />
        {ret != null
          ? <Fld label="Returns" value={<span style={{ color: ret >= 0 ? 'var(--success)' : 'var(--danger)' }}>{ret >= 0 ? '+' : ''}{fmtINRCompact(ret)} [{fmtPct(retPct)}]</span>} />
          : <Fld label="Counts to goal" value={a.meta?.counts ? 'Yes' : 'No'} />}
        {inv != null && <Fld label="Invested" value={fmtINR(inv)} />}
        {mat != null && <Fld label="Value at maturity" value={fmtINR(mat)} />}
        {a.maturity_date && <Fld label="Maturity" value={<>{fmtDate(a.maturity_date)}{m && <span style={{ marginLeft: 6, fontSize: 11, fontWeight: 700, color: TONE[m.tone] }}>{m.days < 0 ? `${-m.days}d over` : `${m.days}d`}</span>}</>} />}
      </div>
    </Card>
  )
}

function AssetGrid({ items, onEdit, onDelete }) {
  if (!items.length) return <EmptyState msg="Nothing here yet. Every empire starts with one entry." />
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 16 }}>
      {items.map(a => <AssetCard key={a.id} a={a} onEdit={onEdit} onDelete={onDelete} />)}
    </div>
  )
}

// NPS is deducted from salary, so it accrues automatically on each Salary income.
function NpsSetting({ value, onSave }) {
  const [v, setV] = useState(value || '')
  useEffect(() => { setV(value || '') }, [value])
  return (
    <Card>
      <div style={{ display: 'flex', gap: 16, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ fontWeight: 700, color: 'var(--text)' }}>NPS monthly contribution</div>
          <div style={{ fontSize: 12.5, color: 'var(--text-2)', marginTop: 3 }}>Auto-added to your NPS holding every time you log a Salary income.</div>
        </div>
        <div style={{ width: 160 }}><PInput type="number" value={v} onChange={e => setV(e.target.value)} placeholder="₹ / month" /></div>
        <Btn onClick={() => onSave(v)} disabled={String(v) === String(value || '')}>Save</Btn>
      </div>
    </Card>
  )
}

// Asset subtabs → which wealth holdings they show + how "Add" is preset.
const ASSET_SUBS = {
  'Commodities': { filter: a => bucketOf(a) === 'gold',       preset: { kind: 'gold', bucket: 'gold', counts: true } },
  'Retirement':  { filter: a => bucketOf(a) === 'retirement', preset: { kind: 'epf',  bucket: 'retirement', counts: false } },
  'Other':       {
    // Equity lives in the MF / Stocks tabs; synthetic MF/stock rows are skipped.
    filter: a => !['debt', 'gold', 'retirement'].includes(bucketOf(a)) && !['mf', 'stocks'].includes(a.meta?.auto),
    preset: { kind: 'cash', bucket: 'cash', counts: false },
  },
}
const SUBS = ['Mutual Funds', 'Stocks', 'RSUs', 'Debt & FDs', ...Object.keys(ASSET_SUBS)]

export default function Investments() {
  const [sub, setSub]               = useState('Mutual Funds')
  const [addStock, setAddStock]     = useState(false)
  const [addMf, setAddMf]           = useState(false)
  const [growwOpen, setGrowwOpen]   = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [navRefreshing, setNavRefreshing] = useState(false)
  const [assetModal, setAssetModal] = useState(null)   // null | {} new | asset edit
  const [debtModal, setDebtModal]   = useState(null)
  const [rsuModal, setRsuModal]     = useState(null)   // null | {} new | lot edit

  const {
    mf, stocks, rsu, loading, reload,
    addRsu, editRsu, deleteRsu, refreshRsu,
    addStock: saveStock, refreshPrices,
    addMf: saveMf, refreshNavs,
    portfolioTotals,
  } = useInvestments()
  const w = useWealth()

  // Wealth holdings minus the synthetic MF/stock rows (shown in their own tabs).
  const other = w.assets.filter(a => !['mf', 'stocks', 'rsu'].includes(a.meta?.auto))
  const rsuTotal = rsu.reduce((s, r) => s + (r.current_value ?? r.invested_amt ?? 0), 0)
  const totals = portfolioTotals()
  const totalPnl = totals.total - totals.invested
  const pnlPct = totals.invested > 0 ? ((totalPnl / totals.invested) * 100) : 0
  const otherTotal = other.reduce((s, a) => s + fdCurrentValue(a), 0)
  const grandTotal = totals.total + rsuTotal + otherTotal


  // Every subtab shares one layout: header (with its actions) → summary → content.
  const sumOf = (rows, cur, inv) => ({ current: rows.reduce((s, r) => s + (cur(r) || 0), 0), invested: rows.reduce((s, r) => s + (inv(r) || 0), 0), count: rows.length })
  const summary = sub === 'Mutual Funds' ? { ...sumOf(mf, r => r.current_value, r => r.invested_amt), countLabel: 'Funds' }
    : sub === 'Stocks' ? { ...sumOf(stocks, r => r.current_value, r => r.invested_amt), countLabel: 'Stocks' }
    : sub === 'RSUs' ? { ...sumOf(rsu, r => r.current_value ?? r.invested_amt, r => r.invested_amt), countLabel: 'Vests' }
    : sub === 'Debt & FDs' ? { ...sumOf(other.filter(a => bucketOf(a) === 'debt'), fdCurrentValue, a => a.invested ?? fdCurrentValue(a)), countLabel: 'Locations' }
    : { ...sumOf(other.filter(ASSET_SUBS[sub].filter), fdCurrentValue, a => a.invested ?? fdCurrentValue(a)), countLabel: 'Holdings' }

  const TAB_HEAD = {
    'Mutual Funds': { eyebrow: 'Mutual funds', title: 'Your mutual funds' },
    'Stocks':       { eyebrow: 'Stocks',       title: 'Your stocks' },
    'RSUs':         { eyebrow: 'RSUs',         title: 'Your vested RSUs' },
    'Debt & FDs':   { eyebrow: 'Debt & FDs',   title: 'Your debt, by location' },
    'Commodities':  { eyebrow: 'Commodities',  title: 'Your commodities' },
    'Retirement':   { eyebrow: 'Retirement',   title: 'Your retirement savings' },
    'Other':        { eyebrow: 'Other',        title: 'Cash, RSUs and the rest' },
  }
  const addLabel = { 'Mutual Funds': 'Add fund', 'Stocks': 'Add stock', 'RSUs': 'Add vest', 'Debt & FDs': 'Add FD / bond', 'Commodities': 'Add commodity', 'Retirement': 'Add retirement', 'Other': 'Add holding' }
  const onAdd = { 'Mutual Funds': () => setAddMf(true), 'Stocks': () => setAddStock(true), 'RSUs': () => setRsuModal({}), 'Debt & FDs': () => setDebtModal({}) }[sub] ?? (() => setAssetModal({}))
  const tabActions = (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
      {sub === 'Mutual Funds' && <>
        <Btn size="sm" variant="ghost" onClick={() => setGrowwOpen(true)}>Import from Groww</Btn>
        <Btn size="sm" variant="ghost" onClick={async () => { setNavRefreshing(true); await refreshNavs(); setNavRefreshing(false) }} disabled={navRefreshing}>{navRefreshing ? 'Refreshing…' : 'Refresh NAVs'}</Btn>
      </>}
      {sub === 'Stocks' && <Btn size="sm" variant="ghost" onClick={async () => { setRefreshing(true); await refreshPrices(); setRefreshing(false) }} disabled={refreshing}>{refreshing ? 'Refreshing…' : 'Live prices'}</Btn>}
      {sub === 'RSUs' && <Btn size="sm" variant="ghost" onClick={async () => { setRefreshing(true); await refreshRsu(); setRefreshing(false) }} disabled={refreshing}>{refreshing ? 'Refreshing…' : 'Live prices'}</Btn>}
      <Btn size="sm" onClick={onAdd}><Icon.plus size={13} /> {addLabel[sub]}</Btn>
    </div>
  )

  const saveAsset = (body) => (assetModal?.id ? w.editAsset(assetModal.id, body) : w.addAsset(body))
  const saveDebt  = (body) => (debtModal?.id ? w.editAsset(debtModal.id, body) : w.addAsset(body))

  return (
    <div className="page-stagger" style={{ display: 'flex', flexDirection: 'column', gap: 40, minWidth: 0 }}>

      <PageHero
        title={<>Everything you hold.</>}
        subtitle="Funds, stocks, FDs, gold and retirement. Everything you have promised not to touch, in one place."
      />

      <StatCards minCol={240} items={[
        { label: 'Total Holdings', value: fmtINRCompact(grandTotal), tint: 'lavender', sub: `${mf.length + stocks.length + other.length} holdings` },
        { label: 'Market Investments', value: fmtINRCompact(totals.total), tint: 'sage', sub: 'MF + stocks' },
        { label: 'MF + Stocks Return',
          value: `${totalPnl >= 0 ? '+' : ''}${fmtINRCompact(totalPnl)} (${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(1)}%)`,
          tint: 'peach', accent: totalPnl >= 0 ? 'var(--accent-deep)' : 'var(--danger)' },
        { label: 'Other Assets', value: fmtINRCompact(otherTotal), tint: 'blue', sub: 'FDs, commodities, retirement…' },
      ]} />

      {grandTotal > 0 && (
        <Card>
          <div className="font-display" style={{ fontWeight: 800, fontSize: 18, letterSpacing: '-0.025em', marginBottom: 18 }}>Where it's held</div>
          <div style={{ maxWidth: 880, margin: '0 auto' }}>
            <DonutChart centerLabel="total value" size={200} data={[
              { category: 'Mutual Funds', emoji: '📈', color: '#2F74E0', amount: mf.reduce((s, r) => s + (r.current_value || 0), 0) },
              { category: 'Stocks', emoji: '📊', color: '#7C8CF0', amount: stocks.reduce((s, r) => s + (r.current_value || 0), 0) },
              { category: 'RSUs', emoji: '📜', color: '#D9A441', amount: rsuTotal },
              { category: 'Debt & FDs', emoji: '🏦', color: '#5C7FB8', amount: other.filter(a => bucketOf(a) === 'debt').reduce((s, a) => s + fdCurrentValue(a), 0) },
              { category: 'Commodities', emoji: '🪙', color: '#E8B94A', amount: other.filter(a => bucketOf(a) === 'gold').reduce((s, a) => s + fdCurrentValue(a), 0) },
              { category: 'Retirement', emoji: '🪺', color: '#8C7BEA', amount: other.filter(a => bucketOf(a) === 'retirement').reduce((s, a) => s + fdCurrentValue(a), 0) },
              { category: 'Other', emoji: '📦', color: '#94A1B8', amount: other.filter(ASSET_SUBS.Other.filter).reduce((s, a) => s + fdCurrentValue(a), 0) },
            ]} />
          </div>
        </Card>
      )}

      <section>
        <div style={{ marginBottom: 24 }}><SubTabs tabs={SUBS} active={sub} onChange={setSub} /></div>

        <SectionHeader eyebrow={TAB_HEAD[sub].eyebrow} title={TAB_HEAD[sub].title} action={tabActions} />
        <div style={{ marginBottom: 16 }}><HoldingSummary {...summary} /></div>
        {sub === 'Mutual Funds' && (loading ? <InvestmentsSkeleton rows={5} /> : <MFHoldingsTable holdings={mf} />)}
        {sub === 'Stocks'       && (loading ? <InvestmentsSkeleton rows={5} /> : <StocksTable stocks={stocks} />)}
        {sub === 'RSUs'         && (loading ? <InvestmentsSkeleton rows={3} /> : (
          // Same table as stocks; per-share prices in USD, totals in ₹.
          <StocksTable
            stocks={rsu.map(r => ({ ...r, company_name: `${r.symbol} · RSU`, subline: `Vested ${fmtDate(r.vest_date)}` }))}
            unitFmt={fmtUSD} unitHead="Current $"
            sparkUrl={r => `/investments/sparkline/rsu/${encodeURIComponent(r.symbol)}`}
            chartUrl={r => `https://finance.yahoo.com/chart/${encodeURIComponent(r.symbol)}`}
            empty="No RSUs yet. Add a vest with its ticker, quantity and price, then watch it swing."
            onEdit={setRsuModal}
            onDelete={r => deleteRsu(r.id)}
          />
        ))}
        {sub === 'Debt & FDs'   && <DebtFds assets={other} onAdd={() => setDebtModal({})} onEdit={setDebtModal} onDelete={w.deleteAsset} />}
        {sub === 'Retirement'   && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <NpsSetting value={w.npsMonthly} onSave={w.saveNpsMonthly} />
            <AssetGrid items={other.filter(ASSET_SUBS.Retirement.filter)} onEdit={setAssetModal} onDelete={w.deleteAsset} />
          </div>
        )}
        {(sub === 'Commodities' || sub === 'Other') && (
          <AssetGrid items={other.filter(ASSET_SUBS[sub].filter)} onEdit={setAssetModal} onDelete={w.deleteAsset} />
        )}
      </section>

      <AddStockModal open={addStock} onClose={() => setAddStock(false)} onSave={saveStock} />
      <AddMfModal    open={addMf}    onClose={() => setAddMf(false)}    onSave={saveMf} />
      <GrowwImportModal open={growwOpen} onClose={() => setGrowwOpen(false)} onSync={reload} />
      <AssetModal
        open={assetModal != null}
        asset={assetModal?.id ? assetModal : null}
        preset={ASSET_SUBS[sub]?.preset}
        onClose={() => setAssetModal(null)}
        onSave={saveAsset}
      />
      <RsuModal open={rsuModal != null} lot={rsuModal?.id ? rsuModal : null} onClose={() => setRsuModal(null)}
        onSave={body => (rsuModal?.id ? editRsu(rsuModal.id, body) : addRsu(body))} />
      <DebtHoldingModal
        open={debtModal != null}
        asset={debtModal?.id ? debtModal : null}
        onClose={() => setDebtModal(null)}
        onSave={saveDebt}
      />
    </div>
  )
}
