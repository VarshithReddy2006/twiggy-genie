# Executive Summary — Twiggy Genie Audit

**Twiggy Genie** (`AI Engineer · Build`, India AI Open Round 2) is **functionally complete, strongly hardened, and verified locally** across core requirements, audit regressions, and all 4 bonus features. The sole remaining blocker before submission is **deployment (`P0-01`)**.

## Key Outcomes
- **Automated tests:** `21/21` → **`58/58` pytest passed** (including 21 regression tests covering simulator threads, typed MCP schemas, confirmation gates, budget enforcement, cancel race, Nemotron reasoning fix, and allergen refusal wording, plus 9 bonus tests).
- **MCP compliance:** `48/49` → **`49/49`** (`mcp_final.json`) and **`48/48`** (`mcp_final_v2.json`), with typed Pydantic output schemas, `isError` on blocks, and `update_cart_item`.
- **Browser E2E:** `9/12` → **`13/13` PASS** (`frontend_final.json`); clean production build in **`2.89s`**.
- **Official 40-intent eval:**
  - Deterministic fallback: **`40/40`** harness, **`40/40`** adjusted strict, **`0`** safety violations.
  - Live LLM: **`39/40`** harness, **`39/40`** adjusted strict (`eval_live_final.json`), **`0`** safety violations; the sole remaining failure (`#19`) was fixed by `P2-13` and passed live (`eval_live_nemotron_subset_v2.json`).
- **Nemotron latency breakthrough (`P2-12`):** Turning off default chain-of-thought reasoning (`chat_template_kwargs.enable_thinking=False`) eliminated `content=None` empty replies and cut live Nemotron latency from **`36.2s` → `15.2s`** avg (**`55.1s` → `25.0s`** P95) with `0` fallbacks on the 4-intent re-test.
- **All 4 Bonus Features shipped:** Voice ordering (Groq `whisper-large-v3-turbo` + Web Speech/TTS), first-class Hinglish, Group Orders (`/group/:code` + SSE + per-member code guardrails), and Live Weather + Time-of-Day suggestions (Open-Meteo, 10-min TTL cache).

## Before Submitting
1. Deploy **Neon Postgres + Render + Vercel** (`audit/DEPLOYMENT_AUDIT.md`) and verify the live `/mcp` URL.
2. Note Groq's free-tier `100 RPD` cap on `openai/gpt-oss-120b`; `LLM_PROVIDER=nemotron` now runs reliably without thinking-token timeouts.
3. Disclosed incident: one accidental `POST /api/eval/token` went to `https://twiggy-genie-api.onrender.com` (another app) during baseline URL probing.
