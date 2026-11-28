"""xAI Grok client — OpenAI-compatible REST API.

Primary LLM when GROK_API_KEY is set and the free-tier quota is not exhausted.
Falls back to ollama_client automatically (caller decides).
"""
from __future__ import annotations
import httpx, json, os
from collections.abc import AsyncGenerator

GROK_API_KEY = (os.getenv("GROK_API_KEY") or "").strip()
GROK_BASE    = ((os.getenv("GROK_BASE_URL") or "https://api.x.ai/v1").strip().rstrip('/'))
GROK_MODEL   = (os.getenv("GROK_MODEL") or "grok-3-mini").strip()   # free-tier model

_HEADERS = lambda: {
    "Authorization": f"Bearer {GROK_API_KEY}",
    "Content-Type":  "application/json",
}

def is_available() -> bool:
    return bool(GROK_API_KEY)


def _build_payload(messages: list[dict], stream: bool, max_tokens: int) -> dict:
    return {
        "model":      GROK_MODEL,
        "messages":   messages,
        "stream":     stream,
        "max_tokens": max_tokens,
    }


async def complete(messages: list[dict], max_tokens: int = 1024,
                   model: str | None = None, base: str | None = None, key: str | None = None) -> str:
    """model/base/key override the env defaults (used for a separate meme model)."""
    payload = _build_payload(messages, stream=False, max_tokens=max_tokens)
    if model:
        payload["model"] = model
    headers = {**_HEADERS(), "Authorization": f"Bearer {key}"} if key else _HEADERS()
    async with httpx.AsyncClient(timeout=60.0) as client:
        r = await client.post(
            f"{(base or GROK_BASE).rstrip('/')}/chat/completions",
            headers=headers,
            json=payload,
        )
        r.raise_for_status()
        return r.json()["choices"][0]["message"]["content"] or ""


async def stream(messages: list[dict], max_tokens: int = 1024) -> AsyncGenerator[str, None]:
    payload = _build_payload(messages, stream=True, max_tokens=max_tokens)
    async with httpx.AsyncClient(timeout=120.0) as client:
        async with client.stream(
            "POST",
            f"{GROK_BASE}/chat/completions",
            headers=_HEADERS(),
            json=payload,
        ) as r:
            r.raise_for_status()
            async for line in r.aiter_lines():
                if not line or not line.startswith("data: "):
                    continue
                data = line[6:]
                if data.strip() == "[DONE]":
                    break
                try:
                    chunk = json.loads(data)
                    content = chunk["choices"][0]["delta"].get("content") or ""
                    if content:
                        yield content
                except (json.JSONDecodeError, KeyError, IndexError):
                    continue
