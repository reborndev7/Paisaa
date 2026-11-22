from __future__ import annotations
from typing import Optional, List
from pydantic import BaseModel, field_validator, constr
import bleach


class ChatRequest(BaseModel):
    message:       constr(min_length=1, max_length=2000)
    session_id:    constr(pattern=r'^[a-zA-Z0-9\-]{8,64}$')
    month_key:     Optional[str] = None
    context_block: Optional[str] = None

    @field_validator('message')
    @classmethod
    def sanitize(cls, v):
        return bleach.clean(v, tags=[], strip=True)


class MonthlyReportRequest(BaseModel):
    month_key: constr(pattern=r'^\d{4}-\d{2}$')


class StockRefreshRequest(BaseModel):
    symbols: List[constr(pattern=r'^[A-Z]{1,20}$')]




class UsQuoteRequest(BaseModel):
    symbols: List[constr(pattern=r'^[A-Z][A-Z.\-]{0,11}$')]
