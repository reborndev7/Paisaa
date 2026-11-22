from __future__ import annotations
import yfinance as yf
from datetime import datetime, timezone, timedelta

IST = timezone(timedelta(hours=5, minutes=30))


def market_open() -> bool:
    now    = datetime.now(IST)
    if now.weekday() >= 5:
        return False
    open_  = now.replace(hour=9,  minute=15, second=0, microsecond=0)
    close_ = now.replace(hour=15, minute=30, second=0, microsecond=0)
    return open_ <= now <= close_


def fetch_prices(symbols: list[str]) -> dict[str, dict | None]:
    """For each symbol, return { price, prev_close } so the BFF can compute
    1-day movement. Falls back to None if yfinance can't resolve the ticker
    on either NSE (.NS) or BSE (.BO)."""
    out: dict[str, dict | None] = {}
    for sym in symbols:
        result = None
        for suffix in ('.NS', '.BO'):
            try:
                ticker = yf.Ticker(sym + suffix)
                fast = ticker.fast_info
                price = float(fast.last_price) if fast.last_price else None
                prev  = None
                try:
                    prev = float(fast.previous_close) if fast.previous_close else None
                except Exception:
                    prev = None
                if price:
                    result = {
                        'price':      round(price, 2),
                        'prev_close': round(prev, 2) if prev else None,
                    }
                    break
            except Exception:
                continue
        out[sym] = result
    return out


# ── US-listed tickers (RSUs) ────────────────────────────────────────────────
# No exchange suffix and no Indian market-hours gate: NASDAQ trades overnight
# IST, and the last traded price is what an RSU is worth right now.

def _quote(yahoo_ticker: str) -> dict | None:
    try:
        fast = yf.Ticker(yahoo_ticker).fast_info
        price = float(fast.last_price) if fast.last_price else None
        try:
            prev = float(fast.previous_close) if fast.previous_close else None
        except Exception:
            prev = None
        if price:
            return {'price': round(price, 4), 'prev_close': round(prev, 4) if prev else None}
    except Exception:
        pass
    return None


def fetch_us_quotes(symbols: list[str]) -> dict[str, dict | None]:
    return {sym: _quote(sym) for sym in symbols}


def usd_inr() -> dict | None:
    return _quote('USDINR=X')


def usd_inr_on(day: str) -> float | None:
    """USD/INR close on `day` (YYYY-MM-DD), or the last close before it
    (weekends / holidays). Used to value an RSU vest in rupees."""
    start = datetime.strptime(day, '%Y-%m-%d') - timedelta(days=7)
    end   = datetime.strptime(day, '%Y-%m-%d') + timedelta(days=1)
    hist = yf.Ticker('USDINR=X').history(start=start.strftime('%Y-%m-%d'), end=end.strftime('%Y-%m-%d'), interval='1d')
    closes = hist['Close'].dropna() if not hist.empty else []
    return round(float(closes.iloc[-1]), 4) if len(closes) else None
