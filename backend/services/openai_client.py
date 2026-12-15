"""OpenAI-compatible chat client. Defaults to Google Gemini's OpenAI endpoint.

LLM_API_KEY falls back to MEME_API_KEY (same Gemini key) so one key covers both.
"""
from __future__ import annotations
import httpx, json, os
from collections.abc import AsyncGenerator

def _env(*names: str, default: str = "") -> str:
    for n in names:
        v = (os.getenv(n) or "").strip()
        if v:
            return v
    return default

API_KEY   = _env("LLM_API_KEY", "MEME_API_KEY")
BASE      = _env("LLM_BASE_URL", default="https://generativelanguage.googleapis.com/v1beta/openai").rstrip("/")
MODEL     = _env("LLM_MODEL", default="gemini-flash-latest")
# Tried in order when the main model is rate-limited or overloaded (each Gemini model has its own quota).
# flash-lite first: it answers in seconds; 3.5-flash thinks for 30-80s, so it's the last resort.
FALLBACKS = [m.strip() for m in _env("LLM_FALLBACK_MODELS", default="gemini-3.5-flash-lite,gemini-3.5-flash").split(",")
             if m.strip() and m.strip() != MODEL]
# Gemini "thinking" level for chat answers: none | low | medium | high. Some thinking makes the
# arithmetic over the user's figures far more reliable; it counts against max_tokens.
REASONING = _env("LLM_REASONING", default="low")


def is_available() -> bool:
    return bool(API_KEY)


def _payload(messages, stream, max_tokens, model, reasoning, temperature):
    p = {"model": model or MODEL, "messages": messages, "stream": stream, "max_tokens": max_tokens}
    if reasoning:
        p["reasoning_effort"] = reasoning
    if temperature is not None:
        p["temperature"] = temperature
    return p


def _headers(key):
    return {"Authorization": f"Bearer {key or API_KEY}", "Content-Type": "application/json"}


async def complete(messages: list[dict], max_tokens: int = 1024, model: str | None = None,
                   base: str | None = None, key: str | None = None,
                   reasoning: str | None = None, temperature: float | None = None) -> str:
    """model/base/key override the env defaults (the meme model passes its own)."""
    async with httpx.AsyncClient(timeout=90.0) as client:
        r = await client.post(f"{(base or BASE).rstrip('/')}/chat/completions", headers=_headers(key),
                              json=_payload(messages, False, max_tokens, model, reasoning, temperature))
        r.raise_for_status()
        return r.json()["choices"][0]["message"]["content"] or ""


async def stream(messages: list[dict], max_tokens: int = 1024, model: str | None = None,
                 base: str | None = None, key: str | None = None,
                 reasoning: str | None = None, temperature: float | None = None) -> AsyncGenerator[str, None]:
    async with httpx.AsyncClient(timeout=120.0) as client:
        async with client.stream("POST", f"{(base or BASE).rstrip('/')}/chat/completions", headers=_headers(key),
                                 json=_payload(messages, True, max_tokens, model, reasoning, temperature)) as r:
            r.raise_for_status()
            async for line in r.aiter_lines():
                if not line.startswith("data: "):
                    continue
                data = line[6:]
                if data.strip() == "[DONE]":
                    break
                try:
                    content = json.loads(data)["choices"][0]["delta"].get("content") or ""
                except (json.JSONDecodeError, KeyError, IndexError):
                    continue
                if content:
                    yield content
