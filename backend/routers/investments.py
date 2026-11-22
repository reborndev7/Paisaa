from __future__ import annotations
import asyncio
from typing import Optional
from fastapi import APIRouter, HTTPException
from models.schemas import StockRefreshRequest, UsQuoteRequest
from services import stock_prices

router = APIRouter(prefix='/investments', tags=['investments'])


# ─── Stocks — yfinance price refresh ─────────────────────────────────────────
# The MF Central scraper was removed because mfcentral.com's captcha + Angular
# DOM made headless automation unreliable. MF holdings are now ingested via
# Groww xlsx import + manual buy/sell forms; NAVs refresh nightly via mfapi.in
# in the BFF cron.

@router.post('/prices')
async def get_prices(req: StockRefreshRequest):
    if not stock_prices.market_open():
        return {'prices': {}, 'market_open': False}
    prices = await asyncio.to_thread(stock_prices.fetch_prices, req.symbols)
    return {'prices': prices, 'market_open': True}


_ticker_cache: dict[str, str] = {}  # symbol → resolved Yahoo ticker string


def _fetch_history(yahoo_ticker: str, fetch_days: int):
    """Try hourly then daily bars. Returns DataFrame or raises."""
    import yfinance as yf
    t = yf.Ticker(yahoo_ticker)
    hist = t.history(period=f'{fetch_days}d', interval='1h')
    if hist.empty:
        hist = t.history(period=f'{fetch_days}d', interval='1d')
    return hist


def _search_nse_ticker(company_name: str) -> Optional[str]:
    """Use yf.Search to find the NSE ticker for a company name."""
    import yfinance as yf
    if not company_name:
        return None
    try:
        results = yf.Search(company_name, max_results=10).quotes
        for r in results:
            sym = r.get('symbol', '')
            # Prefer NSE (.NS) results; accept BSE (.BO) too
            if sym.endswith('.NS') or sym.endswith('.BO'):
                return sym
        # If nothing with exchange suffix found, try any Indian exchange
        for r in results:
            sym = r.get('symbol', '')
            if r.get('quoteType') == 'EQUITY' and r.get('market') in ('in_market', 'in_Equity'):
                return sym
    except Exception:
        pass
    return None


@router.get('/sparkline/stock/{symbol}')
async def stock_sparkline(symbol: str, days: int = 3, company: str = ''):
    """Return last `days` trading days of close prices for a stock.
    Tries .NS / .BO suffixes first; if both fail and company_name is provided,
    resolves the real ticker via yf.Search and retries."""
    days = min(max(days, 1), 14)
    fetch_days = days + 4

    # --- 1. Try the stored symbol directly ---
    for suffix in ('.NS', '.BO'):
        try:
            hist = await asyncio.to_thread(_fetch_history, symbol + suffix, fetch_days)
            if hist.empty:
                continue
            closes = [round(float(v), 2) for v in hist['Close'].dropna().tolist()]
            if closes:
                return {'symbol': symbol, 'prices': closes}
        except Exception:
            continue

    # --- 2. Resolve via company name using yf.Search ---
    resolved = _ticker_cache.get(symbol)
    if not resolved and company:
        resolved = await asyncio.to_thread(_search_nse_ticker, company)
        if resolved:
            _ticker_cache[symbol] = resolved

    if resolved and resolved != symbol + '.NS' and resolved != symbol + '.BO':
        try:
            hist = await asyncio.to_thread(_fetch_history, resolved, fetch_days)
            if not hist.empty:
                closes = [round(float(v), 2) for v in hist['Close'].dropna().tolist()]
                if closes:
                    return {'symbol': symbol, 'resolved_ticker': resolved, 'prices': closes}
        except Exception:
            pass

    raise HTTPException(status_code=404, detail=f'No price history for {symbol}')


# ─── US-listed stocks (RSUs) ─────────────────────────────────────────────────
@router.post('/us-quotes')
async def us_quotes(req: UsQuoteRequest):
    """Latest price per ticker plus the live USD/INR rate to value it in ₹."""
    prices = await asyncio.to_thread(stock_prices.fetch_us_quotes, req.symbols)
    fx = await asyncio.to_thread(stock_prices.usd_inr)
    return {'prices': prices, 'fx': fx}


@router.get('/fx/usdinr')
async def usdinr_on(date: str):
    """USD/INR on a given date (vest-date cost basis for RSUs)."""
    import re
    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', date):
        raise HTTPException(status_code=400, detail='date must be YYYY-MM-DD')
    rate = await asyncio.to_thread(stock_prices.usd_inr_on, date)
    if rate is None:
        raise HTTPException(status_code=404, detail=f'No USD/INR rate for {date}')
    return {'date': date, 'rate': rate}


@router.get('/sparkline/us/{symbol}')
async def us_sparkline(symbol: str, days: int = 3):
    days = min(max(days, 1), 14)
    try:
        hist = await asyncio.to_thread(_fetch_history, symbol.upper(), days + 4)
        closes = [round(float(v), 2) for v in hist['Close'].dropna().tolist()] if not hist.empty else []
    except Exception:
        closes = []
    if not closes:
        raise HTTPException(status_code=404, detail=f'No price history for {symbol}')
    return {'symbol': symbol.upper(), 'prices': closes}
