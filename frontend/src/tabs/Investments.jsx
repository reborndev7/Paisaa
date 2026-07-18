import { useState } from 'react'
import { useInvestments } from '../hooks/useInvestments.js'
import { MFHoldingsTable } from '../components/investments/MFHoldingsTable.jsx'
import { StocksTable } from '../components/investments/StocksTable.jsx'
import { AddStockModal } from '../components/investments/AddStockModal.jsx'
import { AddMfModal } from '../components/investments/AddMfModal.jsx'
import { GrowwImportModal } from '../components/investments/GrowwImportModal.jsx'
import { SubTabs, Btn, useBreakpoint } from '../components/ui.jsx'
import { fmtINRCompact } from '../utils/formatters.js'
import { Icon } from '../components/icons.jsx'
import { PageHero, StatCards } from '../components/PageHero.jsx'
import { PageLoader } from '../components/WalletLoader.jsx'

export default function Investments() {
  const [sub, setSub]               = useState('Mutual Funds')
  const [addStock, setAddStock]     = useState(false)
  const [addMf, setAddMf]           = useState(false)
  const [growwOpen, setGrowwOpen]   = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [navRefreshing, setNavRefreshing] = useState(false)

  const {
    mf, stocks, loading, reload,
    addStock: saveStock, refreshPrices,
    addMf: saveMf, refreshNavs,
    portfolioTotals,
  } = useInvestments()

  const totals = portfolioTotals()
  const totalPnl = totals.total - totals.invested
  const pnlPct = totals.invested > 0 ? ((totalPnl / totals.invested) * 100) : 0

  // 1-day movement — sum across all stocks that have prev_close populated
  const dayChange = stocks.reduce((s, h) => s + (h.day_change ?? 0), 0)
  const dayBase   = stocks.reduce((s, h) => s + ((h.prev_close ?? 0) * (h.quantity ?? 0)), 0)
  const dayChangePct = dayBase > 0 ? (dayChange / dayBase) * 100 : 0
  const hasDayData = stocks.some(h => h.prev_close != null)

  return (
    <div className="page-stagger" style={{ display: 'flex', flexDirection: 'column', gap: 40, minWidth: 0 }}>

      <PageHero
        title={<>Your wealth, in motion.</>}
        subtitle="Real-time performance indicators and asset mapping."
        pod={
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <div style={{ gridColumn: '1 / -1' }}>
              <Btn variant="ghost" onClick={() => setGrowwOpen(true)} style={{ width: '100%' }}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
                  <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z" fill="#00D09C" opacity=".2"/>
                  <path d="M12 6v6l4 2" stroke="#00D09C" strokeWidth="2" strokeLinecap="round"/>
                </svg>
                Import from Groww
              </Btn>
            </div>
            {sub === 'Mutual Funds' ? (
              <>
                <Btn variant="ghost" onClick={async () => { setNavRefreshing(true); await refreshNavs(); setNavRefreshing(false) }} disabled={navRefreshing} style={{ width: '100%' }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ animation: navRefreshing ? 'spinSlow 1s linear infinite' : 'none', flexShrink: 0 }}>
                    <path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M3 21v-5h5"/>
                  </svg>
                  {navRefreshing ? 'Refreshing…' : 'Refresh NAVs'}
                </Btn>
                <Btn onClick={() => setAddMf(true)} style={{ width: '100%' }}><Icon.plus size={14} strokeWidth={2.4} /> Add Fund</Btn>
              </>
            ) : (
              <>
                <Btn variant="ghost" onClick={async () => { setRefreshing(true); await refreshPrices(); setRefreshing(false) }} disabled={refreshing} style={{ width: '100%' }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ animation: refreshing ? 'spinSlow 1s linear infinite' : 'none', flexShrink: 0 }}>
                    <path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M3 21v-5h5"/>
                  </svg>
                  {refreshing ? 'Refreshing…' : 'Live prices'}
                </Btn>
                <Btn onClick={() => setAddStock(true)} style={{ width: '100%' }}><Icon.plus size={14} strokeWidth={2.4} /> Add Stock</Btn>
              </>
            )}
          </div>
        }
      />

      {/* Tinted portfolio stat cards */}
      <StatCards minCol={260} items={[
        { label: 'Portfolio Market Value', value: fmtINRCompact(totals.total), tint: 'lavender' },
        { label: 'Total Unrealized Return',
          value: `${totalPnl >= 0 ? '+' : ''}${fmtINRCompact(totalPnl)} (${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(1)}%)`,
          tint: 'sage', accent: totalPnl >= 0 ? 'var(--accent-deep)' : 'var(--danger)' },
        { label: '1-Day Performance',
          value: hasDayData ? `${dayChange >= 0 ? '+' : ''}${fmtINRCompact(dayChange)}` : '—',
          sub: hasDayData ? `${dayChangePct >= 0 ? '+' : ''}${dayChangePct.toFixed(2)}% today` : 'Refresh prices',
          tint: 'blue', accent: hasDayData ? (dayChange >= 0 ? 'var(--accent-deep)' : 'var(--danger)') : 'var(--text-3)' },
      ]} />

      {/* Holdings table */}
      <section>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, marginBottom: 18, flexWrap: 'wrap' }}>
          <SubTabs tabs={['Mutual Funds', 'Stocks']} active={sub} onChange={setSub} />
          <span style={{ fontSize: 13, color: 'var(--text-2)' }}>
            Showing {sub === 'Mutual Funds' ? mf.length : stocks.length} active investments
          </span>
        </div>
        {loading ? (
          <PageLoader minHeight={200} />
        ) : sub === 'Mutual Funds' ? (
          <MFHoldingsTable
            holdings={mf}
          />
        ) : (
          <StocksTable
            stocks={stocks}
          />
        )}
      </section>

      <AddStockModal open={addStock} onClose={() => setAddStock(false)} onSave={saveStock} />
      <AddMfModal    open={addMf}    onClose={() => setAddMf(false)}    onSave={saveMf} />
      <GrowwImportModal open={growwOpen} onClose={() => setGrowwOpen(false)} onSync={reload} />
    </div>
  )
}
