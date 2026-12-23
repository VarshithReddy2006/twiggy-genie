"""Run one Genie LLM turn against a single provider and print timing, tools and errors (no keys printed).

Usage: $env:DATABASE_URL="sqlite:///audit/results/audit_probe.db"; python audit/tests/provider_probe.py nemotron "I want prawn curry" Chennai nonveg shellfish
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
from backend.app.database import SessionLocal, init_db  # noqa: E402
from backend.app.models import Restaurant, User  # noqa: E402
from backend.app.seed import seed_database  # noqa: E402

provider, msg, city, diet = sys.argv[1:5]
allergens = sys.argv[5:]
cfg = {
    "groq": (settings.GROQ_API_KEY, settings.GROQ_BASE_URL, settings.GROQ_MODEL),
    "nemotron": (settings.NEMOTRON_API_KEY, settings.NEMOTRON_BASE_URL, settings.NEMOTRON_MODEL),
}[provider]
init_db()
with SessionLocal() as db:
    if db.query(Restaurant).count() == 0:
        seed_database(db)
    c, lat, lng, addr = resolve_city(city)
    u = User(email=f"probe-{uuid.uuid4().hex[:8]}@audit", password_hash="x", city=c, lat=lat, lng=lng, address=addr,
             diet=diet, allergens_json=json.dumps(allergens), budget=500, is_eval_user=True)
    db.add(u)
    db.commit()
    t0 = time.perf_counter()
    res = genie.AgentTurnResult(reply="", user_message=msg, deadline=t0 + settings.AGENT_TURN_BUDGET_SECONDS)
    try:
        out = genie._run_openai_compat_agent(db, u, msg, [], None, res, provider_label=provider, api_key=cfg[0], base_url=cfg[1], model=cfg[2])
        print(f"OK {int((time.perf_counter()-t0)*1000)} ms tools={[t['name'] + ('!' if t['blocked'] else '') for t in out.tool_calls]}")
        print("tokens", out.input_tokens, out.output_tokens, "errors", out.failover_errors)
        print("reply:", out.reply[:400])
    except Exception as exc:
        print(f"FAILED {int((time.perf_counter()-t0)*1000)} ms {type(exc).__name__}: {str(exc)[:300]}")
