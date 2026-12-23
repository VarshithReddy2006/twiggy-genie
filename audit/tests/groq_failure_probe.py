"""Reproduce why the Groq provider fails inside a Genie turn (prints exception class/message, never keys).

Usage: $env:DATABASE_URL="sqlite:///audit/results/audit_baseline.db"; python audit/tests/groq_failure_probe.py "I want prawn curry" Chennai nonveg shellfish
"""
from __future__ import annotations

import json
import sys
import time
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from backend.app.agent import genie  # noqa: E402
from backend.app.config import resolve_city, settings  # noqa: E402
from backend.app.database import SessionLocal  # noqa: E402
from backend.app.models import User  # noqa: E402

msg, city, diet = sys.argv[1], sys.argv[2], sys.argv[3]
allergens = sys.argv[4:] if len(sys.argv) > 4 else []
with SessionLocal() as db:
    c, lat, lng, addr = resolve_city(city)
    u = User(email=f"probe-{uuid.uuid4().hex[:8]}@audit", password_hash="x", city=c, lat=lat, lng=lng, address=addr,
             diet=diet, allergens_json=json.dumps(allergens), budget=500, is_eval_user=True)
    db.add(u)
    db.commit()
    res = genie.AgentTurnResult(reply="")
    t0 = time.perf_counter()
    try:
        out = genie._run_openai_compat_agent(db, u, msg, [], None, res, provider_label="groq", api_key=settings.GROQ_API_KEY,
                                             base_url=settings.GROQ_BASE_URL, model=settings.GROQ_MODEL)
        print("OK", [t["name"] for t in out.tool_calls], "tokens", out.input_tokens, out.output_tokens)
    except Exception as exc:
        print("FAILED after", int((time.perf_counter() - t0) * 1000), "ms:", type(exc).__name__, str(exc)[:500])
        print("tool calls executed before failure:", [t["name"] for t in res.tool_calls])
        sizes = [len(json.dumps(t["result"])) for t in res.tool_calls]
        print("tool result sizes (chars):", sizes)
