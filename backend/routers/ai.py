import json
from datetime import date
from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from models.schemas import ChatRequest
from models.prompts import MONTHLY_SUMMARY, ANOMALY, CHAT_SYSTEM, INVESTMENT_ANALYSIS, MEME_ROAST
from services import ollama_client, llm as llm_client

router = APIRouter(prefix='/ai', tags=['ai'])


@router.post('/monthly-report')
async def monthly_report(body: dict):
    month_key = body.get('month_key', '')
    return {'content': f'AI summary for {month_key} — connect Ollama (ollama serve) and pull your configured model to enable live reports.'}


@router.post('/chat')
async def chat(req: ChatRequest):
    context_block = req.context_block or 'No pre-queried data available — answer based on general knowledge only.'
    messages = [
        {
            'role':    'system',
            'content': CHAT_SYSTEM.format(
                start='Dec 2023', today=str(date.today()),
                month=req.month_key or str(date.today())[:7],
                context_block=context_block,
                summary='See dashboard for current month summary.',
                loans='N/A', portfolio='N/A',
            ),
        },
        {'role': 'user', 'content': req.message},
    ]

    async def event_stream():
        async for chunk in llm_client.stream(messages, thinking=False):
            yield f'data: {json.dumps({"content": chunk})}\n\n'
        yield 'data: [DONE]\n\n'

    return StreamingResponse(event_stream(), media_type='text/event-stream')


@router.get('/anomalies/{month_key}')
async def anomalies(month_key: str):
    # Placeholder — real anomaly detection uses pandas z-score
    return {'anomalies': [], 'narration': ''}


@router.post('/roast')
async def roast(body: dict):
    """Generate a 2-line Hinglish roast for a money fact. Used by the MemeBot.

    Strict output discipline — short, savage, two lines max. Any prefatory text
    ("Sure!", "Here is", "Here's a roast") is stripped before the lines are
    extracted, so the LLM cannot pad its response.
    """
    intent = body.get('intent', 'overview')
    fact   = body.get('fact', '')
    if not fact:
        raise HTTPException(status_code=400, detail='fact is required')
    prompt = MEME_ROAST.format(intent=intent, fact=fact[:500])
    messages = [{'role': 'user', 'content': prompt}]
    try:
        # Two short Hinglish lines need little, but Qwen3 needs headroom so the
        # punchline isn't cut off. Thinking is disabled in the client via
        # /no_think, so these tokens go to the actual roast.
        content = await llm_client.complete(messages, thinking=False, max_tokens=160)
    except Exception as e:
        raise HTTPException(status_code=503, detail=str(e))

    line1, line2 = _extract_two_lines(content or '')
    if not line1 or _looks_like_data_dump(line1) or _looks_like_data_dump(line2):
        # Model returned a data dump instead of a roast. Surface as 502 so the
        # frontend can substitute a curated Hinglish fallback.
        raise HTTPException(status_code=502, detail='roast was a data dump, not a joke')
    return {'line1': line1, 'line2': line2}


def _looks_like_data_dump(s: str) -> bool:
    """A roast line should be a joke, not numbers. Reject lines that quote ₹,
    percentages, big-number suffixes (1.7L, 68K), or DB category names."""
    if not s:
        return False
    low = s.lower()
    # Currency / number signals
    if '₹' in s or 'rs.' in low or 'rs ' in low or 'rupees' in low:
        return True
    if _re.search(r'\d[\d,]*\s*(l|lakh|k|cr|crore)\b', low):
        return True
    if '%' in s:
        return True
    # Quoted DB-style structures: "txns", "data not available"
    if 'txn' in low or 'data not available' in low or 'category' in low:
        return True
    return False


# ─── helpers ─────────────────────────────────────────────────────────────
import re as _re

# Lines that mean the model is talking ABOUT the roast rather than writing it.
_PREFACE_RE = _re.compile(
    r'^(sure|okay|ok|here\s*(?:is|are|you go)|alright|got it|hinglish|line\s*\d+|setup|punch|caption)\b',
    _re.IGNORECASE,
)
_MARKDOWN_RE = _re.compile(r'^(#+\s*|[*_-]+\s*)')


def _clean(line: str) -> str:
    """Strip quotes, markdown, leading bullets, trailing punctuation runs."""
    s = line.strip()
    s = s.strip('"“”\'‘’`')
    s = _MARKDOWN_RE.sub('', s)
    s = s.strip('-* •').strip()
    return s


def _extract_two_lines(content: str):
    """Pull exactly two short lines from arbitrary LLM output.

    Filters preface chatter, picks the first two substantive lines, caps each to
    80 chars. If only one line returned, second is blank.
    """
    candidates = []
    for raw in content.splitlines():
        cleaned = _clean(raw)
        if not cleaned:
            continue
        if _PREFACE_RE.match(cleaned):
            continue
        # Skip lines that are just labels like "Setup:" or "Punchline:"
        if _re.match(r'^(setup|punch\w*|line\s*\d+)\s*[:\-—]', cleaned, _re.IGNORECASE):
            continue
        candidates.append(cleaned[:80])
        if len(candidates) == 2:
            break

    if not candidates:
        return '', ''
    return candidates[0], candidates[1] if len(candidates) > 1 else ''


@router.post('/investment-analysis')
async def investment_analysis(body: dict):
    mf     = body.get('mf', [])
    stocks = body.get('stocks', [])
    invested = body.get('invested', 0)
    value    = body.get('value', 0)
    ret_pct  = round((value - invested) / invested * 100, 2) if invested > 0 else 0

    prompt = INVESTMENT_ANALYSIS.format(
        today=str(date.today()),
        mf=json.dumps(mf[:5]),
        stocks=json.dumps(stocks[:5]),
        invested=f'{invested:,.0f}',
        value=f'{value:,.0f}',
        ret_pct=ret_pct,
    )
    messages = [{'role': 'user', 'content': prompt}]
    content  = await llm_client.complete(messages, thinking=True)
    return {'content': content}
