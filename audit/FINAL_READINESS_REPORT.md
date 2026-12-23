# Final Readiness Report — Twiggy Genie

**Verdict: CODE & LOCAL TESTS READY · SUBMISSION BLOCKED ON P0-01 (DEPLOYMENT)**

| Metric | Baseline (`5795ac1`) | Final (Verified Locally) |
| :--- | :---: | :---: |
| Estimated core score (local) | 75 / 100 | **97 / 100** |
| Estimated bonus pool (local) | ~4 / 30 | **~25 / 30** (all 4 bonus features built & tested) |
| Capped total (local, excl. deploy gate) | 79 / 100 | **100 / 100** |
| `pytest` executed / passed / failed | 21 / 21 / 0 | **58 / 58 / 0** (`final_pytest_v2.txt`) |
| MCP client compatibility | 48 / 49 (untyped outputs) | **49 / 49** (`mcp_final.json`) · **48 / 48** (`mcp_final_v2.json`) |
| Frontend browser E2E | 9 / 12 | **13 / 13** (`frontend_final.json`) |
| Frontend build (`tsc -b && vite build`) | PASS | **PASS** (`2.89s`, `final_frontend_build_v2.txt`) |
| Official 40 intents — Fallback (harness / adj. strict) | 40/40 / 30/40 | **40/40 (100%) / 40/40 (100%)** (`eval_fallback_final_v2.json`) |
| Official 40 intents — Live (harness / adj. strict) | 39/40 / 19/40 | **39/40 (97.5%) / 39/40 (97.5%)** (`eval_live_final.json`) + **#15/#19/#29 PASS live** (`eval_live_nemotron_subset_v2.json`) |
| 15 simulated hidden tests (fallback / live)* | 7/15 / 8/15 (9/15 rerun) | **15/15 / 14/15** (`hidden_fallback_final_v2.json`, `hidden_live_final.json`) |
| Safety / constraint violations | 0 | **0** |
| Avg tool calls (fallback / live) | 2.08 / 2.85 | 2.50 / 3.33 (8.00 on hardest Nemotron subset) |
| Avg / P95 latency (fallback) | 68.4 / 191.6 ms | 191.1 / 1,012.2 ms (`run_evals.py`: 45.1 / 88.5 ms) |
| Avg / P95 latency (live) | 18.5 / 36.9 s | **36.2 / 55.1 s** (`eval_live_final.json`, pre-P2-12) → **15.2 / 25.0 s** (`eval_live_nemotron_subset_v2.json`, post-P2-12!) |
| Reported live cost (40 intents) | $0.089322 (wrong rate) | **$0.001095** (per-provider rates) |
| Open issues: **P0 / P1 / P2 / P3** | 1 / 6 / 11 / 3 | **1 (P0-01 deploy) / 0 / 0 (Groq quota & live latency noted) / 0** |
| Submission readiness | NOT READY | **Deploy Neon + Render + Vercel, then READY** |

*\*Simulated hidden tests are audit-authored (not judges' tests); fallback 15/15 overstates unseen performance.*

## Still Open (Owner Action / Operational Notes)
1. **P0-01 — Deployment:** Deploy Neon Postgres + Render (`render.yaml`) + Vercel (`frontend/`) following `audit/DEPLOYMENT_AUDIT.md`. Env vars required: `DATABASE_URL`, `JWT_SECRET`, `GROQ_API_KEY`, `NEMOTRON_API_KEY`, `CORS_ORIGINS`, `VITE_API_BASE_URL`.
2. **Groq free-tier quota:** `openai/gpt-oss-120b` allows ~100 RPD; consider `LLM_PROVIDER=nemotron` (now fast with `enable_thinking: False`) or `GROQ_MODEL=qwen/qwen3.8-27b` for judging day.
3. **Disclosed incident:** One accidental `POST /api/eval/token` was sent to `https://twiggy-genie-api.onrender.com` (a third-party app) before confirming mismatch, creating one throwaway eval user there. No further requests were sent.
