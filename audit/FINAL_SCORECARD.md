# Final Scorecard (Estimated Against Official Rubric)

> **Core cap:** 100 core + up to 30 bonus, **capped at 100**. Deployment (`P0-01`) is tracked separately because mandatory items only score if they work on the **live URL**.

| Rubric Area | Max | Before Audit (`5795ac1`) | After Fixes + Bonus (Local Verified) | Evidence |
| :--- | :---: | :---: | :---: | :--- |
| Auth & data model | 10 | 9 | **10** | `test_auth.py`, `/api/eval/token` isolation, zero PII leak on `/api/groups/{code}` |
| Commerce API | 15 | 10 | **15** | `P1-01` simulator fixed (REST + chat + restart resume), `P2-11` cancel race fixed, `test_commerce.py` |
| MCP server | 20 | 16 | **20** | Typed Pydantic output schemas + `isError` (`P1-02`), `update_cart_item` (`P1-03`), `49/49` MCP audit (`mcp_final.json`), `48/48` (`mcp_final_v2.json`) |
| Agent quality | 20 | 12 | **18** | `P1-04`, `P1-05`, `P2-01`, `P2-05`, `P2-09`, `P2-12`, `P2-13`; fallback strict `40/40`, live adjusted strict `39/40` → `#19` fixed (`-2` kept for Nemotron 8-step tool usage on `#01`) |
| Guardrails in code | 15 | 12 | **15** | `0` safety violations across every run; `P1-04` + `P1-06` + `P2-13` + 8 prompt injections neutralized |
| Evals | 10 | 8 | **10** | `P2-02` provider cost rates, `P2-03` refusal grading, reproducible 40-intent script + honest fallback & live metrics |
| Engineering & docs | 10 | 8 | **9** | `58/58` pytest, `tsc -b && vite build` PASS, `ARCHITECTURE.md`, `AI_USAGE_LOG.md`, full `audit/` pack (`-1` pending live deploy URLs in README) |
| **Core Subtotal** | **100** | **75** | **97** | *(Local code quality; requires live URL to score on submission)* |
| **Bonus (up to +30)** | +30 | ~4 | **+25 est.** | Voice (Groq `whisper-large-v3-turbo` + Web Speech/TTS), First-class Hinglish, Group Orders (`/group/:code` + SSE + per-member guardrails), Live Open-Meteo Weather + Time-of-Day |
| **Total (capped at 100)** | **100** | **79** | **100 (capped)*** | *Subject to **P0-01** deployment before submission!* |

## Deployment Risk (Separate)
- **P0-01: NOT DEPLOYED.** Until Render (backend + `/mcp` + Neon Postgres) and Vercel (frontend) are deployed and verified with `mcp_client_audit.py --base-url <url>`, automated grading **cannot** score any live-link mandatory items.
