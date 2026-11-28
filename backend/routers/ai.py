import json
from datetime import date
from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from models.schemas import ChatRequest
from models.prompts import MONTHLY_SUMMARY, ANOMALY, CHAT_SYSTEM, INVESTMENT_ANALYSIS, MEME_ROAST
import logging
import os
import asyncio
from services import ollama_client, llm as llm_client, memes, grok_client, statements

log = logging.getLogger(__name__)
# Optional separate model for memes: any OpenAI-compatible endpoint (defaults to the main LLM's).
MEME_MODEL    = os.getenv('MEME_MODEL', '').strip()
MEME_BASE_URL = os.getenv('MEME_BASE_URL', '').strip()
MEME_API_KEY  = os.getenv('MEME_API_KEY', '').strip()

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
    """Meme for a money fact: the LLM picks a template and fills its slots; we return the image URL.

    line1/line2 stay in the response for app builds that still assemble their own URL.
    """
    intent = body.get('intent', 'overview')
    fact   = body.get('fact', '')
    if not fact:
        raise HTTPException(status_code=400, detail='fact is required')
    question = body.get('question') or f'(about their {intent})'
    prompt = MEME_ROAST.format(catalog=memes.catalog_text(), question=str(question)[:200], fact=fact[:500])
    messages = [{'role': 'user', 'content': prompt}]
    content = None
    if MEME_MODEL or MEME_API_KEY:
        # A separate (funnier) model for memes; any failure falls back to the main LLM.
        try:
            content = await grok_client.complete(messages, max_tokens=2000, model=MEME_MODEL or None,
                                                 base=MEME_BASE_URL or None, key=MEME_API_KEY or None)
        except Exception as e:
            log.warning(f'meme model failed ({e}), using the main LLM')
    if not memes.parse(content or ''):
        try:
            # gpt-oss reasons before answering (often 700+ tokens); too small a cap returns empty content.
            content = await llm_client.complete(messages, thinking=False, max_tokens=2000)
        except Exception as e:
            raise HTTPException(status_code=503, detail=str(e))
    parsed = memes.parse(content or '')
    if not parsed:
        # The clients substitute a curated fallback meme on any error.
        raise HTTPException(status_code=502, detail='roast was not a valid meme')
    template, lines = parsed
    filled = [l for l in lines if l]
    return {'template': template, 'lines': lines, 'url': memes.build_url(template, lines),
            'line1': filled[0], 'line2': filled[1] if len(filled) > 1 else ''}


@router.post('/pdf-text')
async def pdf_text(body: dict):
    """Text of a (possibly password-protected) PDF statement. 423 means a password is needed or was wrong."""
    try:
        return {'text': statements.pdf_text(body.get('file_b64', ''), body.get('password') or None)}
    except statements.PdfLocked as e:
        raise HTTPException(status_code=423, detail=str(e))
    except Exception:
        raise HTTPException(status_code=400, detail="Couldn't read that PDF")


@router.post('/parse-statement')
async def parse_statement(body: dict):
    """Statement text -> transactions, chunk by chunk. Numbers are masked before the text reaches the LLM."""
    text = statements.mask(str(body.get('text', ''))[:statements.MAX_CHARS])
    parts = statements.chunks(text)
    if not parts:
        raise HTTPException(status_code=400, detail='The statement looks empty')
    fmt = dict(kind=str(body.get('kind', 'bank'))[:10], year=date.today().year,
               expense=', '.join(map(str, body.get('categories', [])[:60])),
               income=', '.join(map(str, body.get('income_categories', [])[:30])))
    rows, failed = [], 0
    for part in parts:
        msgs = [{'role': 'user', 'content': statements.PROMPT.format(text=part, **fmt)}]
        for attempt in range(2):          # one retry: the free LLM tier rate-limits bursts
            try:
                rows += statements.parse_rows(await llm_client.complete(msgs, thinking=False, max_tokens=6000))
                break
            except Exception as e:
                log.warning(f'statement chunk failed ({e})')
                if attempt == 0:
                    await asyncio.sleep(8)
                else:
                    failed += 1
    return {'rows': rows, 'chunks': len(parts), 'failed_chunks': failed}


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
