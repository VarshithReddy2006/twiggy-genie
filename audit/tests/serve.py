"""Launch a Twiggy backend for audit runs with an isolated DB (never the dev DB).

Usage:
  python audit/tests/serve.py --port 8010 --db audit/results/audit_final_live.db [--provider nemotron] [--no-llm]
                              [--code-dir <exported baseline checkout>]
Keys are read from the project .env and passed via environment; they are never printed.
"""
from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

ap = argparse.ArgumentParser()
ap.add_argument("--port", type=int, required=True)
ap.add_argument("--db", required=True)
ap.add_argument("--provider", default=None)
ap.add_argument("--no-llm", action="store_true")
ap.add_argument("--code-dir", default=str(ROOT))
ap.add_argument("--sim-interval", default="2")
a = ap.parse_args()

from dotenv import dotenv_values  # noqa: E402

env = {k: v for k, v in dotenv_values(ROOT / ".env").items() if v}
env["DATABASE_URL"] = f"sqlite:///{Path(a.db).resolve().as_posix()}"
env["DATA_DIR"] = str(ROOT / "data")
env["ORDER_SIM_INTERVAL_SECONDS"] = a.sim_interval
if a.provider:
    env["LLM_PROVIDER"] = a.provider
# Only the providers configured in the project .env are used; user-level Windows keys are ignored.
for k in ("GEMINI_API_KEY", "OPENAI_API_KEY", "OPENAI_BASE_URL"):
    env.setdefault(k, "")
if a.no_llm:
    for k in ("GROQ_API_KEY", "NEMOTRON_API_KEY", "GEMINI_API_KEY", "OPENAI_API_KEY"):
        env[k] = ""
os.environ.update(env)
os.chdir(a.code_dir)
sys.path.insert(0, a.code_dir)

import uvicorn  # noqa: E402

uvicorn.run("backend.app.main:app", host="127.0.0.1", port=a.port, log_level="warning")
