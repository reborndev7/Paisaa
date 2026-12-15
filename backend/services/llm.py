"""Unified LLM dispatcher.

Resolution order:
  1. Grok (xAI)  — when GROK_API_KEY is set
  2. Ollama      — local fallback

Logs which backend is used to stdout (CLI only, never to UI).
"""
from __future__ import annotations
import httpx, logging
from collections.abc import AsyncGenerator
from services import grok_client, ollama_client

log = logging.getLogger("llm")

# Force the logger to print even if uvicorn hasn't set up a handler yet.
if not log.handlers:
    import sys
    _h = logging.StreamHandler(sys.stdout)
    _h.setFormatter(logging.Formatter("[%(name)s] %(message)s"))
    log.addHandler(_h)
    log.setLevel(logging.INFO)


def _tag(backend: str, model: str) -> str:
    return f"[LLM] using {backend} · {model}"


BUSY = "The assistant couldn't answer just now. Please try again in a minute."


async def complete(
    messages: list[dict],
    thinking: bool = False,
    max_tokens: int = 1024,
) -> str:
    if grok_client.is_available():
        for attempt in (1, 2):  # one retry: most Grok failures are transient (rate limit, network blip)
            try:
                log.info(_tag("Grok (xAI)", grok_client.GROK_MODEL))
                return await grok_client.complete(messages, max_tokens=max_tokens)
            except Exception as e:
                log.warning(f"[LLM] Grok failed (attempt {attempt}): {type(e).__name__}: {e}")
    if not ollama_client.is_available():
        raise RuntimeError(BUSY)
    log.info(_tag("Ollama", ollama_client.MODEL))
    return await ollama_client.complete(messages, thinking=thinking, max_tokens=max_tokens)


async def stream(
    messages: list[dict],
    thinking: bool = False,
    max_tokens: int | None = None,
) -> AsyncGenerator[str, None]:
    if grok_client.is_available():
        for attempt in (1, 2):
            sent = False
            try:
                log.info(_tag("Grok (xAI)", grok_client.GROK_MODEL))
                async for chunk in grok_client.stream(messages, max_tokens=max_tokens or 1024):
                    sent = True
                    yield chunk
                return
            except Exception as e:
                log.warning(f"[LLM] Grok stream failed (attempt {attempt}): {type(e).__name__}: {e}")
                if sent:  # part of an answer is already on screen; don't append a second one
                    return
    if not ollama_client.is_available():
        yield BUSY
        return
    log.info(_tag("Ollama", ollama_client.MODEL))
    async for chunk in ollama_client.stream(messages, thinking=thinking, max_tokens=max_tokens):
        yield chunk
