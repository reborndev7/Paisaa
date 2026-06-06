from __future__ import annotations
import httpx, json, os, re
from collections.abc import AsyncGenerator

OLLAMA_BASE = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
OLLAMA_URL  = f"{OLLAMA_BASE}/api/chat"
MODEL       = os.getenv("OLLAMA_MODEL", "qwen3:14b")
FALLBACKS   = [m.strip() for m in os.getenv("OLLAMA_FALLBACK_MODELS", "").split(",") if m.strip()]
# Backwards-compat single fallback env (still respected if set explicitly).
_SINGLE_FB  = os.getenv("OLLAMA_FALLBACK_MODEL")
if _SINGLE_FB and _SINGLE_FB not in FALLBACKS:
    FALLBACKS.insert(0, _SINGLE_FB)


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
    """Only qwen3-family models support the Ollama 'think' boolean API field."""
    return _model_family(model_name) == 'qwen3'


def _supports_think_tokens(model_name: str) -> bool:
    """Only qwen3-family models use <|think|> / <think> tokens."""
    return _model_family(model_name) == 'qwen3'


def _strip_thinking(text: str) -> str:
    return re.sub(r'<think>.*?</think>', '', text, flags=re.DOTALL).strip()


def _inject_thinking(messages: list[dict], model_name: str) -> list[dict]:
    """Inject model-specific thinking tokens only when the model supports them."""
    if not _supports_think_tokens(model_name):
        return messages
    msgs = [m.copy() for m in messages]
    for m in msgs:
        if m['role'] == 'system':
            m['content'] = '<|think|>\n' + m['content']
            return msgs
    return [{'role': 'system', 'content': '<|think|>'}] + msgs


async def _post(client, payload):
    """Try primary model; if 404, walk the fallback chain."""
    tried = [payload['model']]
    try:
        r = await client.post(OLLAMA_URL, json=payload)
        r.raise_for_status()
        return r
    except httpx.HTTPStatusError as e:
        if e.response.status_code != 404:
            raise
    # Walk fallbacks
    for fb in FALLBACKS:
        if fb in tried:
            continue
        tried.append(fb)
        try:
            payload = {**payload, 'model': fb}
            r = await client.post(OLLAMA_URL, json=payload)
            r.raise_for_status()
            return r
        except httpx.HTTPStatusError as e:
            if e.response.status_code != 404:
                raise
    raise RuntimeError(f"None of the configured models are pulled: {tried}. Run: ollama pull {MODEL}")


async def complete(messages: list[dict], thinking: bool = False, max_tokens: int = 1024) -> str:
    msgs = _inject_thinking(messages, MODEL) if thinking else messages
    payload: dict = {
        'model':   MODEL,
        'messages': msgs,
        'stream':  False,
        'options': {'temperature': 0.7, 'top_p': 0.95, 'top_k': 64, 'num_predict': max_tokens},
    }
    if _supports_think_field(MODEL):
        payload['think'] = thinking
    async with httpx.AsyncClient(timeout=180.0) as client:
        try:
            r = await _post(client, payload)
            return _strip_thinking(r.json()['message']['content'])
        except httpx.ConnectError:
            raise RuntimeError(f'Ollama not running — start with: ollama serve, then: ollama pull {MODEL}')


async def stream(messages: list[dict], thinking: bool = False) -> AsyncGenerator[str, None]:
    msgs = _inject_thinking(messages, MODEL) if thinking else messages
    payload: dict = {
        'model':   MODEL,
        'messages': msgs,
        'stream':  True,
        # Shorter answers — the MemeBot wants punchy, numbers-first replies.
        # 280 tokens is enough for a 4-6 line answer with bullets and numbers.
        'options': {'temperature': 0.55, 'top_p': 0.9, 'top_k': 40, 'num_predict': 280},
    }
    if _supports_think_field(MODEL):
        payload['think'] = thinking
    in_think = False
    async with httpx.AsyncClient(timeout=180.0) as client:
        async with client.stream('POST', OLLAMA_URL, json=payload) as r:
            async for line in r.aiter_lines():
                if not line:
                    continue
                parsed = json.loads(line)
                msg    = parsed.get('message', {})
                chunk  = msg.get('content', '')
                # Some models emit a separate 'thinking' field during reasoning phase
                if not chunk and msg.get('thinking'):
                    continue  # skip thinking-only chunks silently
                if '<think>' in chunk:
                    in_think = True
                if in_think:
                    if '</think>' in chunk:
                        in_think = False
                        chunk = chunk.split('</think>')[-1]
                    else:
                        continue
                if chunk:
                    yield chunk
