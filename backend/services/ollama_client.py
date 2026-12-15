from __future__ import annotations
import httpx, json, os, re
from collections.abc import AsyncGenerator

# Unset means local dev default; set-but-empty (as in the AWS compose file) means "no Ollama".
_RAW_BASE   = os.getenv("OLLAMA_BASE_URL")
OLLAMA_BASE = "http://localhost:11434" if _RAW_BASE is None else _RAW_BASE.strip().rstrip("/")
OLLAMA_URL  = f"{OLLAMA_BASE}/api/chat"
MODEL       = os.getenv("OLLAMA_MODEL", "qwen3:14b")
FALLBACKS   = [m.strip() for m in os.getenv("OLLAMA_FALLBACK_MODELS", "").split(",") if m.strip()]
# Backwards-compat single fallback env (still respected if set explicitly).
_SINGLE_FB  = os.getenv("OLLAMA_FALLBACK_MODEL")
if _SINGLE_FB and _SINGLE_FB not in FALLBACKS:
    FALLBACKS.insert(0, _SINGLE_FB)

# How many tokens the model may generate. Qwen3 is a reasoning model; even with
# thinking disabled it needs real headroom to finish an answer. The old value
# (280 for streaming, 80 for the roast) was small enough that any stray
# reasoning ate the whole budget and the visible answer came back empty.
NUM_PREDICT = int(os.getenv("OLLAMA_NUM_PREDICT", "1024"))


def is_available() -> bool:
    return OLLAMA_BASE.startswith(("http://", "https://"))


def _model_family(model_name: str) -> str:
    """Return a normalised family string for capability gating."""
    name = model_name.lower().split(':')[0]
    if name.startswith('qwen3'):
        return 'qwen3'
    if name.startswith('qwen'):
        return 'qwen'
    if name.startswith('gemma'):
        return 'gemma'
    if name.startswith('llama'):
        return 'llama'
    if name.startswith('mistral') or name.startswith('mixtral'):
        return 'mistral'
    return 'generic'


def _supports_think_field(model_name: str) -> bool:
    """qwen3-family models accept the Ollama 'think' boolean API field."""
    return _model_family(model_name) == 'qwen3'


def _strip_thinking(text: str) -> str:
    """Remove <think>...</think> blocks (closed or trailing-unclosed)."""
    if not text:
        return ''
    text = re.sub(r'<think>.*?</think>', '', text, flags=re.DOTALL)
    # Drop an unterminated opening block and everything after it.
    open_idx = text.find('<think>')
    if open_idx != -1:
        text = text[:open_idx]
    return text.strip()


def _apply_think_switch(messages: list[dict], model_name: str, thinking: bool) -> list[dict]:
    """Qwen3 honours the `/think` and `/no_think` soft switches placed in the
    conversation. The most recent switch wins, so we append it to the last user
    message. This is the reliable way to turn reasoning off regardless of the
    Ollama version (the `think` boolean is only respected by newer builds).
    """
    if _model_family(model_name) != 'qwen3':
        return messages
    token = '/think' if thinking else '/no_think'
    msgs = [m.copy() for m in messages]
    for m in reversed(msgs):
        if m.get('role') == 'user':
            if token not in m['content']:
                m['content'] = f"{m['content']}\n\n{token}"
            return msgs
    # No user message — fall back to the system message.
    for m in msgs:
        if m.get('role') == 'system':
            m['content'] = f"{m['content']}\n\n{token}"
            return msgs
    return msgs


def _sampling(thinking: bool, max_tokens: int) -> dict:
    """Qwen3's officially recommended sampling settings, by mode."""
    if thinking:
        return {'temperature': 0.6, 'top_p': 0.95, 'top_k': 20, 'min_p': 0.0,
                'num_predict': max_tokens}
    return {'temperature': 0.7, 'top_p': 0.8, 'top_k': 20, 'min_p': 0.0,
            'num_predict': max_tokens}


def _build_payload(messages, model, thinking, max_tokens, stream):
    payload: dict = {
        'model':    model,
        'messages': _apply_think_switch(messages, model, thinking),
        'stream':   stream,
        'options':  _sampling(thinking, max_tokens),
    }
    if _supports_think_field(model):
        payload['think'] = thinking
    return payload


async def _post(client, payload):
    """Try the primary model; if it 404s (not pulled), walk the fallback chain."""
    tried = [payload['model']]
    try:
        r = await client.post(OLLAMA_URL, json=payload)
        r.raise_for_status()
        return r
    except httpx.HTTPStatusError as e:
        if e.response.status_code != 404:
            raise
    for fb in FALLBACKS:
        if fb in tried:
            continue
        tried.append(fb)
        try:
            payload = _build_payload(payload['messages'], fb,
                                     payload.get('think', False),
                                     payload['options']['num_predict'], False)
            r = await client.post(OLLAMA_URL, json=payload)
            r.raise_for_status()
            return r
        except httpx.HTTPStatusError as e:
            if e.response.status_code != 404:
                raise
    raise RuntimeError(f"None of the configured models are pulled: {tried}. Run: ollama pull {MODEL}")


async def complete(messages: list[dict], thinking: bool = False, max_tokens: int = 1024) -> str:
    payload = _build_payload(messages, MODEL, thinking, max_tokens, stream=False)
    async with httpx.AsyncClient(timeout=180.0) as client:
        try:
            r = await _post(client, payload)
            return _strip_thinking(r.json().get('message', {}).get('content', ''))
        except httpx.ConnectError:
            raise RuntimeError(
                f'Ollama not reachable at {OLLAMA_BASE} — run `ollama serve`, then `ollama pull {MODEL}`'
            )


async def stream(messages: list[dict], thinking: bool = False,
                 max_tokens: int | None = None) -> AsyncGenerator[str, None]:
    payload = _build_payload(messages, MODEL, thinking,
                             max_tokens or NUM_PREDICT, stream=True)
    in_think = False
    yielded_any = False
    try:
        async with httpx.AsyncClient(timeout=180.0) as client:
            async with client.stream('POST', OLLAMA_URL, json=payload) as r:
                if r.status_code != 200:
                    body = (await r.aread()).decode('utf-8', 'ignore')[:300]
                    yield f'[AI error: Ollama HTTP {r.status_code} — {body}]'
                    return
                async for line in r.aiter_lines():
                    if not line:
                        continue
                    try:
                        parsed = json.loads(line)
                    except json.JSONDecodeError:
                        continue
                    msg   = parsed.get('message', {})
                    chunk = msg.get('content', '')
                    # Reasoning may arrive in a separate 'thinking' field — skip it.
                    if not chunk and msg.get('thinking'):
                        continue
                    # Or inline as <think>...</think> — strip those segments.
                    if '<think>' in chunk:
                        in_think = True
                    if in_think:
                        if '</think>' in chunk:
                            in_think = False
                            chunk = chunk.split('</think>')[-1]
                        else:
                            continue
                    if chunk:
                        yielded_any = True
                        yield chunk
    except httpx.ConnectError:
        yield f'[AI unavailable: Ollama not reachable at {OLLAMA_BASE}. Run `ollama serve`.]'
        return
    except httpx.HTTPError as e:
        yield f'[AI error: {type(e).__name__}: {e}]'
        return
    if not yielded_any:
        # Model returned only reasoning / empty content — tell the user instead
        # of leaving the bubble blank ("No response").
        yield ("I couldn't produce an answer for that one — try rephrasing, "
               "or ask about a specific category, month, or merchant.")
