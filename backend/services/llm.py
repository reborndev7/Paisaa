"""Unified LLM dispatcher.

Order: the main Gemini model, then each LLM_FALLBACK_MODELS entry (separate quotas), then a
local Ollama if one is configured, else a plain "try again" message.
Logs which model answered to stdout (never to the UI).
"""
from __future__ import annotations
import asyncio, logging
from collections.abc import AsyncGenerator
from services import openai_client as oc, ollama_client

log = logging.getLogger("llm")
if not log.handlers:
    import sys
    _h = logging.StreamHandler(sys.stdout)
    _h.setFormatter(logging.Formatter("[%(name)s] %(message)s"))
    log.addHandler(_h)
    log.setLevel(logging.INFO)

BUSY = "The assistant couldn't answer just now. Please try again in a minute."
MAX_WAIT = 8.0  # seconds we'll wait on a 429 before moving to the next model


def _models() -> list[str]:
    return [oc.MODEL, *oc.FALLBACKS] if oc.is_available() else []


def _wait_for(e: Exception) -> float | None:
    """Seconds to wait before retrying the same model, or None to move on."""
    resp = getattr(e, "response", None)
    if resp is None:
        return 0.5                      # network blip: quick retry
    if resp.status_code != 429:
        return None                     # 503 overloaded, 4xx: next model
    try:
        secs = float(resp.headers.get("retry-after", "1"))
    except ValueError:
        secs = 1.0
    return secs if secs <= MAX_WAIT else None


async def complete(messages: list[dict], thinking: bool = False, max_tokens: int = 1024) -> str:
    for model in _models():
        for attempt in (1, 2):
            try:
                log.info(f"[LLM] {model}")
                return await oc.complete(messages, max_tokens=max_tokens, model=model,
                                         reasoning=oc.REASONING if thinking else None)
            except Exception as e:
                log.warning(f"[LLM] {model} failed (attempt {attempt}): {type(e).__name__}: {e}")
                wait = _wait_for(e)
                if wait is None or attempt == 2:
                    break
                await asyncio.sleep(wait)
    if not ollama_client.is_available():
        raise RuntimeError(BUSY)
    log.info(f"[LLM] Ollama · {ollama_client.MODEL}")
    return await ollama_client.complete(messages, thinking=thinking, max_tokens=max_tokens)


async def stream(messages: list[dict], thinking: bool = False,
                 max_tokens: int | None = None) -> AsyncGenerator[str, None]:
    for model in _models():
        for attempt in (1, 2):
            sent = False
            try:
                log.info(f"[LLM] {model}")
                async for chunk in oc.stream(messages, max_tokens=max_tokens or 1024, model=model,
                                             reasoning=oc.REASONING if thinking else None):
                    sent = True
                    yield chunk
                return
            except Exception as e:
                log.warning(f"[LLM] {model} stream failed (attempt {attempt}): {type(e).__name__}: {e}")
                if sent:  # part of an answer is already on screen; don't append a second one
                    return
                wait = _wait_for(e)
                if wait is None or attempt == 2:
                    break
                await asyncio.sleep(wait)
    if not ollama_client.is_available():
        yield BUSY
        return
    log.info(f"[LLM] Ollama · {ollama_client.MODEL}")
    async for chunk in ollama_client.stream(messages, thinking=thinking, max_tokens=max_tokens):
        yield chunk
