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


async def complete(
    messages: list[dict],
    thinking: bool = False,
    max_tokens: int = 1024,
) -> str:
    if grok_client.is_available():
        try:
            log.info(_tag("Grok (xAI)", grok_client.GROK_MODEL))
            return await grok_client.complete(messages, max_tokens=max_tokens)
        except (httpx.HTTPStatusError, httpx.HTTPError, Exception) as e:
            log.warning(f"[LLM] Grok failed ({e}), falling back to Ollama")

    log.info(_tag("Ollama", ollama_client.MODEL))
    return await ollama_client.complete(messages, thinking=thinking, max_tokens=max_tokens)


async def stream(
    messages: list[dict],
    thinking: bool = False,
    max_tokens: int | None = None,
) -> AsyncGenerator[str, None]:
    if grok_client.is_available():
        try:
            log.info(_tag("Grok (xAI)", grok_client.GROK_MODEL))
            async for chunk in grok_client.stream(messages, max_tokens=max_tokens or 1024):
                yield chunk
            return
        except (httpx.HTTPStatusError, httpx.HTTPError, Exception) as e:
            log.warning(f"[LLM] Grok stream failed ({e}), falling back to Ollama")

    log.info(_tag("Ollama", ollama_client.MODEL))
    async for chunk in ollama_client.stream(messages, thinking=thinking, max_tokens=max_tokens):
        yield chunk
