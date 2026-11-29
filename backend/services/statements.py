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


_ROW_KEY = re.compile(r'^(\d{2}-\d{2}-\d{4}·\d{2}:\d{2})')


def _row_logos(page) -> list[str]:
    """Which small image sits on each transaction row (Scapia draws a Visa or RuPay logo ~1pt below the row's text).
    Returned as marker lines 'ROWLOGO|<date·time>|<image name>' that parse_scapia_pdf reads; other layouts ignore them."""
    xo = (page.get('/Resources') or {}).get('/XObject') or {}
    imgs, frags = [], []

    def mul(a, b):
        return [a[0]*b[0]+a[1]*b[2], a[0]*b[1]+a[1]*b[3], a[2]*b[0]+a[3]*b[2], a[2]*b[1]+a[3]*b[3], a[4]*b[0]+a[5]*b[2]+b[4], a[4]*b[1]+a[5]*b[3]+b[5]]

    def before(op, args, cm, tm):
        if op == b'Do' and args and args[0] in xo and xo[args[0]].get_object().get('/Subtype') == '/Image':
            imgs.append((cm[5], str(args[0])))

    def text(t, cm, tm, *_):
        if t.strip():
            m = mul(tm, cm)
            frags.append((round(m[5], 1), m[4], t.strip()))

    try:
        page.extract_text(visitor_operand_before=before, visitor_text=text)
    except Exception:
        return []
    lines = {}
    for y, x, t in frags:
        lines.setdefault(y, []).append((x, t))
    out = []
    for y, parts in lines.items():
        row = ' '.join(t for _, t in sorted(parts))
        key = _ROW_KEY.match(row.replace(' ·', '·').replace('· ', '·'))
        hit = next((n for iy, n in imgs if 0 <= y - iy <= 3), None) if key else None
        if hit:
            out.append(f'ROWLOGO|{key.group(1)}|{hit}')
    return out


def pdf_text(b64: str, password: str | None = None) -> str:
    from pypdf import PdfReader
    reader = PdfReader(io.BytesIO(base64.b64decode(b64)))
    if reader.is_encrypted:
        if not password or not reader.decrypt(password):
            raise PdfLocked('wrong password' if password else 'password required')
    text = '\n'.join((p.extract_text() or '') for p in reader.pages)
    logos = [m for p in reader.pages for m in _row_logos(p)] if 'scapia' in text.lower() else []
    return (text + ('\n' + '\n'.join(logos) if logos else ''))[:MAX_CHARS]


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


# ── Known layouts: read exactly, no LLM ─────────────────────────────────────────────────────────────────────────
# Each returns rows (date, description, amount, direction, category=None, card_payment) or None if the text isn't
# that layout. Unknown layouts fall back to the LLM.

_PAYMENT_RE = re.compile(r'(cc payment|payment received|bill ?payment|bppy|autopay|neft.*payment)', re.I)


def _money(s: str) -> float:
    return round(float(s.replace(',', '').replace('₹', '').strip()), 2)


def _row(d: str, desc: str, amt: float, credit: bool, card_hint: str | None = None, card_sure: bool = True) -> dict:
    desc = re.sub(r'\s+', ' ', desc).strip()[:60]
    return {'date': d, 'description': desc, 'amount': amt, 'direction': 'credit' if credit else 'debit',
            'category': None, 'card_payment': credit and bool(_PAYMENT_RE.search(desc)),
            'card_hint': card_hint, 'card_sure': card_sure}


def parse_hdfc_card_csv(text: str) -> list[dict] | None:
    """HDFC credit-card 'Billed Statements' CSV: header 'Transaction type, …, Date & Time, …, Description, …, AMT, …, Debit / Credit'."""
    import csv
    lines = text.splitlines()
    head = next((i for i, l in enumerate(lines) if l.startswith('Transaction type') and 'Date & Time' in l), None)
    if head is None:
        return None
    hdr = next(csv.reader([lines[head]]))
    col = {h.strip(): i for i, h in enumerate(hdr) if h.strip()}
    try:
        di, de, am, dc = col['Date & Time'], col['Description'], col['AMT'], col['Debit / Credit']
    except KeyError:
        return None
    rows = []
    for rec in csv.reader(lines[head + 1:]):
        if len(rec) <= max(di, de, am) or not re.match(r'\d{2}/\d{2}/\d{4}', rec[di].strip()):
            if rows and not any(x.strip() for x in rec):
                break                                    # blank line ends the transaction table
            continue
        dd, mm, yy = rec[di].strip()[:10].split('/')
        try:
            amt = _money(rec[am])
        except ValueError:
            continue
        credit = len(rec) > dc and rec[dc].strip().lower().startswith('cr')
        rows.append(_row(f'{yy}-{mm}-{dd}', rec[de].title(), amt, credit))
    return rows or None


_SCAPIA_LINE = re.compile(r'^(\d{2})-(\d{2})-(\d{4})·\d{2}:\d{2} (.+?) (\+?)₹([\d,]+\.\d{2})(?: [\d,]+)?$')


def _spaced(name: str) -> str:
    """'AvonCarSpa' -> 'Avon Car Spa' (Scapia's PDF drops spaces inside merchant names)."""
    return re.sub(r'(?<=[a-z0-9])(?=[A-Z])', ' ', name)


def _scapia_card(amount: float, coins) -> tuple[str, bool]:
    """Which Scapia card from the reward coins: Visa earns 10% (20% on Scapia travel), RuPay 5% and only above ₹500.
    No coins under ₹500 means RuPay; no coins at ₹500+ (fuel, excluded on both) is a guess."""
    if coins:
        rate = int(coins.group(1).replace(',', '')) / amount
        return ('visa' if rate >= 0.075 else 'rupay'), True
    return 'rupay', amount < 500


def parse_scapia_pdf(text: str) -> list[dict] | None:
    """Scapia card PDF: 'DD-MM-YYYY·HH:MM Merchant ₹amount [coins]'; credits are '+₹…' and end in Payment/Refund."""
    if 'scapia' not in text.lower():
        return None
    logo = {}
    for line in text.splitlines():
        if line.startswith('ROWLOGO|'):
            _, key, name = line.split('|', 2)
            logo.setdefault(key, name)
    rows = []
    for line in text.splitlines():
        m = _SCAPIA_LINE.match(line.strip())
        if not m:
            continue
        dd, mm, yy, desc, plus, amt = m.groups()
        coins = re.search(r'₹[\d,]+\.\d{2} ([\d,]+)$', line.strip())
        value = _money(amt)
        r = _row(f'{yy}-{mm}-{dd}', _spaced(desc), value, plus == '+', *(_scapia_card(value, coins) if not plus else (None, True)))
        r['_logo'] = logo.get(line.strip()[:16]) if not plus else None
        r['_coins'] = bool(coins)
        rows.append(r)
    # Each row's card logo is the real answer. Learn which logo is Visa/RuPay from rows whose coins prove it, then
    # apply it to every row (including fuel and small spends the coins can't decide).
    votes = {}
    for r in rows:
        if r['_logo'] and r['_coins']:
            votes.setdefault(r['_logo'], []).append(r['card_hint'])
    network = {n: max(set(v), key=v.count) for n, v in votes.items()}
    if len(network) == 1 and len({r['_logo'] for r in rows if r['_logo']}) == 2:   # only one logo had coins: the other is the other card
        (known, net), = network.items()
        other = next(n for n in {r['_logo'] for r in rows if r['_logo']} if n != known)
        network[other] = 'rupay' if net == 'visa' else 'visa'
    for r in rows:
        if r['_logo'] in network:
            r['card_hint'], r['card_sure'] = network[r['_logo']], True
        del r['_logo'], r['_coins']
    return rows or None


_ACCT_START = re.compile(r'^(\d{2})/(\d{2})/(\d{2}) (.*)$')
_ACCT_AMTS = re.compile(r'(?:^|(?<= ))([A-Z0-9]{10,22}) (\d{2}/\d{2}/\d{2}) ([\d,]+\.\d{2}) ([\d,]+\.\d{2})')
_NOISE_REMARK = re.compile(r'^(paid ?via ?cred|payment ?from ?phone|pay|upi|mandate ?execute|pay ?via ?razorpay|payment ?on ?cred|sent ?using ?paytm ?upi|na|\d+)$', re.I)


def _acct_desc(narr: str) -> str:
    """'UPI-ABHILASH THAKUR-abhi@okaxis-UTIB…-RENT' -> 'Abhilash Thakur · Rent'; ACH/NEFT/IMPS -> the counterparty."""
    n = re.sub(r'\s+', ' ', narr).strip()
    if n.upper().startswith('UPI-'):
        parts = [p.strip() for p in n[4:].split('-') if p.strip()]
        payee = parts[1] if parts and parts[0].upper() == 'AUTOPAY' and len(parts) > 1 else (parts[0] if parts else n)
        if payee.isdigit():
            return f'UPI transfer to …{payee[-4:]}'           # paid straight to an account number
        remark = parts[-1] if len(parts) > 2 else ''
        if '@' in remark or _NOISE_REMARK.match(remark) or _NOISE_REMARK.match(re.sub(r'\s', '', remark)) or re.search(r'\d', remark):
            remark = ''
        return payee.title() + (f' · {remark.title()}' if remark else '')
    m = re.match(r'^ACH [DC]- ?(.*)$', n, re.I)
    if m:
        parts = [p.strip() for p in m.group(1).split('-') if p.strip()]
        name = parts[0] if parts else n
        if name.upper() == 'SAL' and len(parts) > 1:          # 'SAL-ENPHASE…' -> 'Salary · Enphase…'
            return 'Salary · ' + parts[1].title()
        return name.title()
    if re.match(r'^(NEFT|RTGS) (CR|DR)-', n, re.I):
        parts = n.split('-')
        return (parts[2] if len(parts) > 2 else n).strip().title()
    if n.upper().startswith('IMPS-'):
        parts = n.split('-')
        return (parts[2] if len(parts) > 2 else n).strip().title()
    return n.title()


def parse_hdfc_account_pdf(text: str) -> list[dict] | None:
    """HDFC savings/current account PDF: 'Date Narration Chq./Ref.No. Value Dt Withdrawal Amt. Deposit Amt. Closing Balance'.
    Only one amount is printed per row, so in/out comes from the closing balance moving down or up."""
    if 'Withdrawal Amt.' not in text or 'STATEMENT SUMMARY' not in text:
        return None
    m = re.search(r'Opening Balance Dr Count Cr Count Debits Credits Closing Bal\s+([\d,]+\.\d{2})', text)
    if not m:
        return None
    balance = _money(m.group(1))
    txns, cur, skipping = [], None, False
    for line in text.splitlines():
        line = line.strip()
        if line.startswith('STATEMENT SUMMARY'):
            break
        if line.startswith('Page No'):
            skipping = True                               # repeated page header/footer until the next dated row
            continue
        start = _ACCT_START.match(line)
        if start and not _ACCT_AMTS.match(line):
            skipping = False
            dd, mm, yy, rest = start.groups()
            cur = {'date': f'20{yy}-{mm}-{dd}', 'narr': [], 'amt': None, 'bal': None}
            txns.append(cur)
            line = rest
        if skipping or cur is None:
            continue
        a = _ACCT_AMTS.search(line)
        if a and cur['amt'] is None:
            cur['narr'].append(line[:a.start()].strip())
            cur['amt'], cur['bal'] = _money(a.group(3)), _money(a.group(4))
            line = line[a.end():].strip()
        if line:
            cur['narr'].append(line)
    rows, last = [], ''
    for t in txns:
        if t['amt'] is None:
            continue
        credit = t['bal'] > balance
        balance = t['bal']
        # HDFC cuts the narration column at a fixed width: a full-width piece continues mid-word, a short one ended at a space.
        narr = ''
        for x in (p for p in t['narr'] if p):
            narr += x if (not narr or x.startswith('-') or len(last) >= 36) else ' ' + x
            last = x
        narr = narr.strip()
        r = _row(t['date'], _acct_desc(narr), t['amt'], credit)
        r['card_payment'] = (not credit) and bool(re.search(r'CRED ?CLUB|CREDIT CARD|CC ?BILL', narr, re.I))
        rows.append(r)
    return rows or None


def mark_offsets(rows: list[dict]) -> list[dict]:
    """A charge and a later credit of the same amount within 3 days, where one names the other (fuel surcharge and
    its waiver, a purchase and its return), cancel out: both get offset=True so they start unticked."""
    from datetime import date as _d
    for r in rows:
        r.setdefault('offset', False)
    debits = [r for r in rows if r['direction'] == 'debit']
    for c in (r for r in rows if r['direction'] == 'credit' and not r['card_payment']):
        cd = _d.fromisoformat(c['date'])
        words = set(re.findall(r'[a-z]{4,}', c['description'].lower())) - {'refund', 'waiver', 'surcharge', 'payment'}
        for d in debits:
            if d['offset'] or abs(d['amount'] - c['amount']) > 0.01:
                continue
            gap = (cd - _d.fromisoformat(d['date'])).days
            same = words & set(re.findall(r'[a-z]{4,}', d['description'].lower())) or 'surcharge' in d['description'].lower()
            if 0 <= gap <= 3 and same:
                d['offset'] = c['offset'] = True
                break
    return rows


def parse_known(text: str) -> tuple[str, list[dict]] | None:
    for name, fn in (('HDFC card CSV', parse_hdfc_card_csv), ('Scapia card PDF', parse_scapia_pdf), ('HDFC account PDF', parse_hdfc_account_pdf)):
        rows = fn(text)
        if rows:
            return name, mark_offsets(rows)
    return None


CATEGORY_PROMPT = """Assign each Indian card/bank transaction a category. Reply with ONLY a JSON object mapping the given id to a category
from the list, or null if nothing fits. Use the merchant name; "Swiggy"/"Zomato" are food, "Uber" travel, etc.
EXPENSE CATEGORIES: {expense}
INCOME CATEGORIES (for credits): {income}
TRANSACTIONS (id | direction | description):
{lines}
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
