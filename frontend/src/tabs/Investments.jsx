import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { useInvestments } from '../hooks/useInvestments.js'
import { MFHoldingsTable } from '../components/investments/MFHoldingsTable.jsx'
import { StocksTable } from '../components/investments/StocksTable.jsx'
import { AddStockModal } from '../components/investments/AddStockModal.jsx'
import { AddMfModal } from '../components/investments/AddMfModal.jsx'
import { GrowwImportModal } from '../components/investments/GrowwImportModal.jsx'
import { TiltCard, SubTabs, Btn, useBreakpoint } from '../components/ui.jsx'
import { fmtINRCompact, fmtINR2, monthKeyNow } from '../utils/formatters.js'
import { Icon } from '../components/icons.jsx'
import { PageHero, HeroStatStrip, SectionHeader } from '../components/PageHero.jsx'
import { get } from '../api/client.js'

export default function Investments() {
  const [sub, setSub]               = useState('Mutual Funds')
  const [addStock, setAddStock]     = useState(false)
  const [addMf, setAddMf]           = useState(false)
  const [growwOpen, setGrowwOpen]   = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [navRefreshing, setNavRefreshing] = useState(false)
  const [accountBal, setAccountBal] = useState(null)

  const {
    mf, stocks, loading, reload,
    addStock: saveStock, refreshPrices,
    addMf: saveMf, refreshNavs,
    portfolioTotals,
  } = useInvestments()
  const bp = useBreakpoint()

  // Live account balance for the hero strip
  useEffect(() => {
    get(`/analytics/summary/${monthKeyNow()}`)
      .then(d => setAccountBal(d?.balance?.closing_bal ?? null))
      .catch(() => {})
  }, [])

  const totals = portfolioTotals()
  const totalPnl = totals.total - totals.invested
  const pnlPct = totals.invested > 0 ? ((totalPnl / totals.invested) * 100) : 0

  // Tab-filtered totals for the KPI bento cards
  const isMfTab = sub === 'Mutual Funds'
  const tabValue    = isMfTab ? totals.mfValue    : totals.stkValue
  const tabInvested = isMfTab ? totals.mfInvested : totals.stkInvested
  const tabPnl      = tabValue - tabInvested
  const tabPnlPct   = tabInvested > 0 ? ((tabPnl / tabInvested) * 100) : 0

  // 1-day movement — sum across all stocks that have prev_close populated
  const dayChange = stocks.reduce((s, h) => s + (h.day_change ?? 0), 0)
  const dayBase   = stocks.reduce((s, h) => s + ((h.prev_close ?? 0) * (h.quantity ?? 0)), 0)
  const dayChangePct = dayBase > 0 ? (dayChange / dayBase) * 100 : 0
  const hasDayData = stocks.some(h => h.prev_close != null)

  const cols = bp.isMobile ? 'repeat(2,1fr)' : bp.isTablet ? 'repeat(2,1fr)' : 'repeat(4,1fr)'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 40, minWidth: 0 }}>

      <PageHero
        eyebrow={`Portfolio · ${stocks.length + mf.length} holdings`}
        title={<>Your wealth,<br />in motion.</>}
        subtitle="Live prices, XIRR, profit-and-loss — across mutual funds and equities. One pane for the long game."
        pod={
          <HeroStatStrip items={[
            { label: 'Account',  value: accountBal != null ? fmtINRCompact(accountBal) : '—', accent: 'var(--accent)' },
            { label: 'Portfolio', value: fmtINRCompact(totals.total), accent: 'var(--text)' },
            { label: 'Total return',
              value: `${totalPnl >= 0 ? '+' : ''}${fmtINRCompact(totalPnl)}`,
              sub:   `${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(2)}%`,
              accent: totalPnl >= 0 ? 'var(--success)' : 'var(--danger)' },
            { label: '1D return',
              value: hasDayData ? `${dayChange >= 0 ? '+' : ''}${fmtINRCompact(dayChange)}` : '—',
              sub:   hasDayData ? `${dayChangePct >= 0 ? '+' : ''}${dayChangePct.toFixed(2)}%` : 'Refresh prices',
              accent: hasDayData ? (dayChange >= 0 ? 'var(--success)' : 'var(--danger)') : 'var(--text-3)' },
          ]} />
        }
        chips={
          <>
            <SubTabs tabs={['Mutual Funds', 'Stocks']} active={sub} onChange={setSub} />
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {sub === 'Mutual Funds' && (
                <>
                  <Btn variant="ghost" onClick={async () => { setNavRefreshing(true); await refreshNavs(); setNavRefreshing(false) }} disabled={navRefreshing}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ animation: navRefreshing ? 'spinSlow 1s linear infinite' : 'none', flexShrink: 0 }}>
                      <path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M3 21v-5h5"/>
                    </svg>
                    {navRefreshing ? 'Refreshing…' : 'Refresh NAVs'}
                  </Btn>
                  <Btn onClick={() => setAddMf(true)}><Icon.plus size={14} strokeWidth={2.4} /> Add fund</Btn>
                </>
              )}
              <Btn variant="ghost" onClick={() => setGrowwOpen(true)}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
                  <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z" fill="#00D09C" opacity=".2"/>
                  <path d="M12 6v6l4 2" stroke="#00D09C" strokeWidth="2" strokeLinecap="round"/>
                </svg>
                Import from Groww
              </Btn>
              {sub === 'Stocks' && (
                <>
                  <Btn variant="ghost" onClick={async () => { setRefreshing(true); await refreshPrices(); setRefreshing(false) }} disabled={refreshing}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ animation: refreshing ? 'spinSlow 1s linear infinite' : 'none', flexShrink: 0 }}>
                      <path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M3 21v-5h5"/>
                    </svg>
                    {refreshing ? 'Refreshing…' : 'Live prices'}
                  </Btn>
                  <Btn onClick={() => setAddStock(true)}><Icon.plus size={14} strokeWidth={2.4} /> Add stock</Btn>
                </>
              )}
            </div>
          </>
        }
      />

      {/* KPI bento — Total return + 1D + Stocks/MF splits */}
      <section>
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          style={{
            display: 'grid',
            gridAutoFlow: 'dense',
            gridTemplateColumns: cols,
            gap: bp.isMobile ? 12 : 16,
          }}>
          <TiltCard gradient="linear-gradient(150deg,#1E2E8C 0%,#4868D8 60%,#7898F0 100%)"
            label="Portfolio value" value={fmtINR2(tabValue)}
            sub={`Invested ${fmtINR2(tabInvested)}`} />
          <TiltCard
            gradient={tabPnl >= 0
              ? 'linear-gradient(150deg,#0C5E3C 0%,#2A9870 55%,#58C49A 100%)'
              : 'linear-gradient(150deg,#9E1840 0%,#D04E70 55%,#EE90A0 100%)'}
            label="Total return"
            value={`${tabPnl >= 0 ? '+' : ''}${fmtINR2(tabPnl)}`}
            sub={`${tabPnlPct >= 0 ? '+' : ''}${tabPnlPct.toFixed(2)}% overall`} />
          <TiltCard
            gradient={!hasDayData
              ? 'linear-gradient(150deg,#3F3D5A 0%,#6E6C8E 100%)'
              : dayChange >= 0
                ? 'linear-gradient(150deg,#1B5470 0%,#3F87B0 55%,#74B7DA 100%)'
                : 'linear-gradient(150deg,#7A2A50 0%,#B04A78 55%,#E090B0 100%)'}
            label="1-day return"
            value={hasDayData ? `${dayChange >= 0 ? '+' : ''}${fmtINRCompact(dayChange)}` : '—'}
            sub={hasDayData ? `${dayChangePct >= 0 ? '+' : ''}${dayChangePct.toFixed(2)}% today` : 'Hit "Live prices" to fetch'} />
          <TiltCard gradient="linear-gradient(150deg,#8C4A08 0%,#C87830 55%,#E8A858 100%)"
            label={isMfTab ? 'Mutual funds' : 'Equities'}
            value={fmtINR2(isMfTab ? totals.mfValue : totals.stkValue)}
            sub={isMfTab
              ? `${mf.length} fund${mf.length === 1 ? '' : 's'}`
              : `${stocks.length} stock${stocks.length === 1 ? '' : 's'}`} />
        </motion.div>
      </section>

      {/* Holdings table */}
      <section>
        <SectionHeader
          eyebrow={sub === 'Mutual Funds' ? 'Fund-level performance' : 'Equity book'}
          title={sub === 'Mutual Funds' ? `MF holdings · ${mf.length}` : `Stock holdings · ${stocks.length}`}
        />
        {loading ? (
          <div style={{ display: 'grid', gap: 12 }}>
            {[1,2,3].map(i => <div key={i} className="skeleton" style={{ height: 64, borderRadius: 14 }} />)}
          </div>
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
