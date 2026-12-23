"""Minimal LLM provider connectivity check. Never prints key values.

Usage: python audit/tests/llm_smoke.py [--tools]
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from backend.app.config import settings  # noqa: E402

with_tools = "--tools" in sys.argv


def probe(label: str, key: str, base_url: str, model: str) -> dict:
    out = {"provider": label, "model": model, "key_configured": bool(key)}
    if not key:
        out["status"] = "NOT_CONFIGURED"
        return out
    from openai import OpenAI

    client = OpenAI(api_key=key, base_url=base_url, timeout=30.0)
    kwargs = {"model": model, "messages": [{"role": "user", "content": "Reply with the single word OK."}], "max_tokens": 200}
    if with_tools:
        kwargs["tools"] = [{"type": "function", "function": {"name": "view_cart", "description": "View the cart", "parameters": {"type": "object", "properties": {}}}}]
        kwargs["messages"] = [{"role": "user", "content": "Please show me my cart."}]
    t0 = time.perf_counter()
    try:
        r = client.chat.completions.create(**kwargs)
        out["status"] = "OK"
        out["latency_ms"] = int((time.perf_counter() - t0) * 1000)
        msg = r.choices[0].message
        out["reply_excerpt"] = (msg.content or "")[:40]
        out["tool_calls"] = [tc.function.name for tc in (msg.tool_calls or [])]
        if r.usage:
            out["usage"] = {"prompt_tokens": r.usage.prompt_tokens, "completion_tokens": r.usage.completion_tokens}
    except Exception as exc:  # report class + short message only (no secrets in provider errors)
        out["status"] = "ERROR"
        out["error"] = f"{type(exc).__name__}: {str(exc)[:200]}"
    return out


results = [
    probe("groq", settings.GROQ_API_KEY, settings.GROQ_BASE_URL, settings.GROQ_MODEL),
    probe("nemotron", settings.NEMOTRON_API_KEY, settings.NEMOTRON_BASE_URL, settings.NEMOTRON_MODEL),
]
results.append({"provider": "gemini", "key_configured": bool(settings.GEMINI_API_KEY), "status": "NOT_CONFIGURED" if not settings.GEMINI_API_KEY else "SKIPPED"})
results.append({"provider": "openai", "key_configured": bool(settings.OPENAI_API_KEY), "status": "NOT_CONFIGURED" if not settings.OPENAI_API_KEY else "SKIPPED"})
print(json.dumps(results, indent=2))
