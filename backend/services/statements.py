"""Bank and card statements: PDF text, masking, and AI extraction of transactions.

The BFF sends the statement text (from a PDF via pdf_text, or a spreadsheet it read itself). Long account and card
numbers are masked to their last 4 digits before any text reaches the LLM. The LLM returns rows as JSON; they are
validated here and the user reviews every row before anything is saved.
"""
from __future__ import annotations

import base64
import io
import json
import re
from datetime import date

MAX_CHARS = 120_000          # a few months of a busy account
CHUNK_CHARS = 3_500          # small enough for the LLM's per-minute token budget


class PdfLocked(Exception):
    """The PDF needs a password (or the one given was wrong)."""


def pdf_text(b64: str, password: str | None = None) -> str:
    from pypdf import PdfReader
    reader = PdfReader(io.BytesIO(base64.b64decode(b64)))
    if reader.is_encrypted:
        if not password or not reader.decrypt(password):
            raise PdfLocked('wrong password' if password else 'password required')
    return '\n'.join((p.extract_text() or '') for p in reader.pages)[:MAX_CHARS]


def mask(text: str) -> str:
    """Account, card and reference numbers (9+ digits) keep only their last 4."""
    def hide(m):
        digits = re.sub(r'\D', '', m.group(0))
        return 'XXXX' + digits[-4:] if len(digits) >= 9 else m.group(0)
    # Plain runs of 9+ digits, or card-style groups of four ("4321 5678 9012 3456"). Never across wider gaps, so a
    # reference number next to an amount column can't swallow the amount.
    return re.sub(r'\b\d{9,}\b|\b\d{4}(?:[ \-]\d{4}){2,3}\b', hide, text)


def chunks(text: str, size: int = CHUNK_CHARS) -> list[str]:
    """Split on line boundaries so no transaction row is cut in half."""
    out, cur = [], []
    n = 0
    for line in text.splitlines():
        if n + len(line) > size and cur:
            out.append('\n'.join(cur)); cur, n = [], 0
        cur.append(line); n += len(line) + 1
    if cur:
        out.append('\n'.join(cur))
    return [c for c in out if c.strip()]


PROMPT = """\
You read Indian bank and credit-card statements and list the transactions. Reply with ONLY a JSON array.

Each transaction: {{"date": "YYYY-MM-DD", "description": "short merchant or purpose, max 60 chars", "amount": 123.45,
"direction": "debit" or "credit", "category": one of CATEGORIES or null, "card_payment": true or false}}

Rules:
- One object per real transaction. Skip opening/closing balance, totals, summaries, reward points, interest tables, headers.
- amount is always positive; direction says whether money left the account (debit) or came in (credit).
  On a credit-card statement, purchases are debits; payments to the card and refunds are credits.
- card_payment is true only for a payment made TO a credit card (e.g. "PAYMENT RECEIVED", "BBPS PAYMENT", "CC BILL PAYMENT" on a card statement, or "CREDIT CARD BILL" paid from a bank account).
- Dates are usually DD/MM/YY or DD MMM YYYY. If the year is missing use {year}.
- description: clean it up (merchant name, UPI payee or purpose); drop reference numbers.
- category: pick the closest from the list for debits (EXPENSE) or credits (INCOME); null if nothing fits.
- Never invent transactions. If this chunk has none, reply [].

This is a {kind} statement.
EXPENSE CATEGORIES: {expense}
INCOME CATEGORIES: {income}

STATEMENT TEXT:
{text}
"""


def parse_rows(content: str) -> list[dict]:
    """LLM text -> validated rows. Drops anything malformed rather than guessing."""
    m = re.search(r'\[.*\]', content or '', re.S)
    if not m:
        return []
    try:
        raw = json.loads(m.group(0))
    except ValueError:
        return []
    rows = []
    for r in raw if isinstance(raw, list) else []:
        if not isinstance(r, dict):
            continue
        try:
            d = date.fromisoformat(str(r.get('date', ''))[:10]).isoformat()
            amt = round(abs(float(str(r.get('amount', '')).replace(',', ''))), 2)
        except ValueError:
            continue
        direction = r.get('direction')
        desc = re.sub(r'\s+', ' ', str(r.get('description') or '')).strip()[:60]
        if amt <= 0 or direction not in ('debit', 'credit') or not desc:
            continue
        cat = r.get('category')
        rows.append({'date': d, 'description': desc, 'amount': amt, 'direction': direction,
                     'category': cat if isinstance(cat, str) and cat.strip() else None,
                     'card_payment': bool(r.get('card_payment'))})
    return rows


if __name__ == '__main__':
    assert mask('A/c 50100123456789 card 4321 5678 9012 3456 ref 12345678') == 'A/c XXXX6789 card XXXX3456 ref 12345678'
    assert mask('on 12/11/2026 Rs 1,23,456.00') == 'on 12/11/2026 Rs 1,23,456.00'
    assert mask('UPI-SWIGGY-REF 612345678901         640.00') == 'UPI-SWIGGY-REF XXXX8901         640.00'
    txt = '\n'.join(f'line {i} ' + 'x' * 100 for i in range(100))
    cs = chunks(txt, 1000)
    assert all(len(c) <= 1100 for c in cs) and sum(c.count('\n') + 1 for c in cs) == 100
    got = parse_rows('```json\n[{"date":"2026-11-03","description":"Swiggy","amount":"1,240.50","direction":"debit","category":"Food","card_payment":false},'
                     '{"date":"bad","description":"x","amount":1,"direction":"debit"},{"date":"2026-11-04","description":"Pay","amount":500,"direction":"sideways"}]```')
    assert got == [{'date': '2026-11-03', 'description': 'Swiggy', 'amount': 1240.5, 'direction': 'debit', 'category': 'Food', 'card_payment': False}]
    print('ok')
