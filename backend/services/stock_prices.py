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
