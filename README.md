# Twiggy Genie 🍽️

> **Order food from any AI assistant, over MCP.**  
> India AI Open — Round 2 (`AI Engineer · Build`)

Twiggy Genie is an MCP-native food delivery platform across 6 Indian cities (`Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune`). Users can order food naturally from **Claude Desktop, Cursor, MCP Inspector**, or **Twiggy's own Genie web app**, backed by strict **code-level guardrails** for diets, allergens, budgets, closed restaurants, order confirmation, and prompt-injection defense.

---

## Architecture Overview

1. **Twiggy Commerce API (`FastAPI + SQLAlchemy`)** — Auth + profiles, 120 restaurants (`R001`–`R120`), 3,000 dishes (`D0001`–`D3000`), Haversine ETA, carts, closed-restaurant enforcement, and a live order-status simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`).
2. **Twiggy MCP Server (`/mcp` — Streamable HTTP)** — Official Python `mcp` SDK (`FastMCP`), per-user Bearer token auth, typed schemas, exposing all 9 tools (8 required + `update_cart_item`).
3. **Genie Web App (`React + Vite + Tailwind`)** — Streaming chat over SSE, visible tool-call trace, guardrail block badges, live cart panel, interactive order confirmation, and live SSE order tracking.

See [ARCHITECTURE.md](ARCHITECTURE.md), [docs/PRD.md](docs/PRD.md), [docs/TRD.md](docs/TRD.md), and [docs/MCP_INTEGRATION_GUIDE.md](docs/MCP_INTEGRATION_GUIDE.md) for full specs and diagrams.

---

## Live Production URLs

Verified against `main` merge commit `6de9d12d9a48efaaefc289c9c56029cc9b101774` (PR #3, merged `2026-12-26`):

| Surface | URL | Host |
| :--- | :--- | :--- |
| **Web App (Frontend)** | https://twiggy-genie-lake-eight.vercel.app | Vercel |
| **Backend API** | https://twiggy-genie-yvqh.onrender.com | Render |
| **Health Check** | https://twiggy-genie-yvqh.onrender.com/health | Render |
| **Remote MCP Endpoint** | https://twiggy-genie-yvqh.onrender.com/mcp | Render (Streamable HTTP) |
| **Eval Token Endpoint** | `POST https://twiggy-genie-yvqh.onrender.com/api/eval/token` | Render |
| **GitHub Repository** | https://github.com/VarshithReddy2006/twiggy-genie | Public (`main`) |

---

## Quick Start (Local)

### 1. Backend + MCP Server
```bash
cd twiggy-genie
cp .env.example .env
# Add GROQ_API_KEY and/or NEMOTRON_API_KEY for the live LLM agent (GEMINI_API_KEY / OPENAI_API_KEY also work).
# Without any key, REST, MCP and guardrails work and Genie uses its deterministic planner.
pip install -r backend/requirements.txt
python -m backend.app.seed
uvicorn backend.app.main:app --reload --port 8000
```
- API Docs (Swagger): `http://localhost:8000/docs`
- MCP Endpoint (Streamable HTTP): `http://localhost:8000/mcp`
- Health Check: `http://localhost:8000/health`

### 2. Frontend (Genie Web App)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

### 3. Getting a Test Token for MCP (`/mcp`)
Mint a fresh isolated user token matching the required evaluation contract:
```bash
curl -X POST http://localhost:8000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500}'
```
Response:
```json
{"token": "<jwt_bearer_token>"}
```
Use it with **MCP Inspector** (`npx @modelcontextprotocol/inspector`):
- Transport: **Streamable HTTP**
- URL: `http://localhost:8000/mcp` (local) or `https://twiggy-genie-yvqh.onrender.com/mcp` (production)
- Header: `Authorization: Bearer <jwt_bearer_token>`

### External MCP Confirmation Trust Boundary

Twiggy Genie exposes **9 typed MCP tools** over stateless Streamable HTTP (`search_restaurants`, `get_menu`, `add_to_cart`, `update_cart_item`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`).

- **Server-side enforcement (all callers):** Bearer JWT authentication, user ownership, closed-restaurant/diet/allergen/cross-city rules, expiring single-use `confirmation_id`, cart-hash and address consistency, `confirm_high_value=true` for totals above ₹2,000, and atomic compare-and-set replay protection.
- **External MCP clients:** Because stateless MCP has no separate human-attestation channel, **confirmation-token validation alone does not prove independent human approval occurred**. External MCP host clients (e.g. Claude Desktop, Cursor, or autonomous scripts) are responsible for presenting the `preview_order` summary and obtaining explicit human approval before calling `place_order`.
- **Twiggy web chat:** In addition to server-side commerce checks, the Genie chat agent enforces a code-level human-in-the-loop confirmation gate (`_confirmation_gate()` + positive standalone confirmation policy in `backend/app/agent/authz.py`) that blocks same-turn placement, negations, bypass phrasing, hypotheticals, and unrequested mutations across all LLM providers and fallbacks.

### 4. Demo Test Logins (Created by Seed Script)
| Email | Password | Profile |
| :--- | :--- | :--- |
| `demo.veg@twiggy.local` | `DemoPass123!` | Bengaluru · `veg` · Allergen: `peanut` · Budget: ₹500 |
| `demo.jain@twiggy.local` | `DemoPass123!` | Mumbai · `jain` · Allergens: `none` · Budget: ₹600 |
| `demo.nonveg@twiggy.local` | `DemoPass123!` | Chennai · `nonveg` · Allergen: `shellfish` · Budget: ₹800 |

---

## Required MCP Tools (`/mcp`)

| Tool | Purpose | Key Code Guardrail |
| :--- | :--- | :--- |
| `search_restaurants` | Filter by city, cuisine, diet, price, rating, ETA | Sanitizes restaurant descriptions (`<untrusted_data>`) |
| `get_menu` | Fetch dishes for a restaurant | Flags/filters diet & allergen safety; shows open/closed |
| `add_to_cart` | Add/update dish quantity in user cart | Blocks allergens, diet violations, closed restaurants |
| `view_cart` | View items, subtotal, fee, total, ETA | Scoped strictly to authenticated `user_id` |
| `preview_order` | Validate cart & issue confirmation ID | Creates DB confirmation (`10 min` expiry, cart hash, `> ₹2,000` flag) |
| `place_order` | Convert preview into real order | Rejects missing/invalid/expired/reused confirmation ID & unacked `> ₹2,000` |
| `track_order` | Current status, ETA & event timeline | Ownership enforced (`order.user_id == current_user.id`) |
| `cancel_order` | Cancel order before dispatch | Only before `OUT_FOR_DELIVERY`; ownership enforced |

Additional tool (not one of the 8 required): `update_cart_item(dish_id, quantity)` sets a quantity or removes a dish (`0`), so clients can lower quantities and replace dishes. It re-runs the diet/allergen/closed checks.

Every tool publishes a typed `outputSchema` (Pydantic models in `backend/app/mcp/schemas.py`). Guardrail blocks return `isError: true` with a structured payload: `blocked`, `error_code`, `message`, and `safe_alternatives` where available.

---

## Feature Status

| Requirement | Status | Notes |
| :--- | :--- | :--- |
| M1 Auth & Profile + `/api/eval/token` | ✅ Done | Verified by `tests/test_auth.py` |
| M2 Commerce API, ETA & Simulator | ✅ Done | Verified by `tests/test_commerce.py` |
| M3 MCP Server (`/mcp`, 9 tools) | ✅ Done | Streamable HTTP, no 307 redirect, verified by `tests/test_mcp.py` & `tests/test_mcp_integration.py` |
| M4 Genie Agent (multi-turn, clarify, confirm) | ✅ Done | Groq → Nemotron → Gemini → OpenAI-compat → deterministic planner; centralized `authz.py` tool-authorization boundary & grounded replies |
| M5 Guardrails in Code | ✅ Done | All 7 allergens, 4 diets, closed kitchens, cross-city validation, confirmation ID, >₹2,000 (server flag + agent gate + two-click UI), atomic CAS replay protection, injections |
| M6 Eval Harness (40 intents) | ✅ Done | All 40 intents in `evals/run_evals.py` |
| G1 Streaming + Tool-Call Trace | ⚠️ Partial | Tool trace cards work; chat events are sent after the agent turn finishes (replayed in chunks), not token-by-token |
| G2 Preference Memory | ✅ Done | `/api/orders/usual` + quick-repeat chip & prompt line |
| G3 Live SSE Order Tracking | ✅ Done | `/api/orders/{id}/stream`; simulator runs for REST, chat and MCP orders and resumes after restart |
| Bonus: Hinglish + Time-of-Day + Live Weather | ✅ Done | Hinglish (`Auto \| EN \| Hinglish`) + Open-Meteo 10-min TTL cached weather & IST meal-slot chips (`tests/test_weather.py`, `tests/test_hinglish.py`) |
| Bonus: Voice ordering (speech in & out) | ✅ Done | Groq `whisper-large-v3-turbo` STT (`POST /api/voice/transcribe`) + Web Speech fallback + `SpeechSynthesis` (`Read Aloud` & `Listen`) (`tests/test_voice.py`) |
| Bonus: Group orders (shared link) | ✅ Done | Public `/group/:code` join page, per-member diet/allergen guardrails in code, SSE updates, host-only checkout + `> ₹2,000` double confirm (`tests/test_groups.py`) |
| Deployment | ✅ Deployed | Vercel frontend + Render backend & `/mcp` (`main` @ `6de9d12d`; 16/16 production smoke tests passing) |

### Environment Variables (Names Only)
See [`.env.example`](.env.example) for the complete template. Never commit real secret values.
- **Backend (Render):** `DATABASE_URL`, `JWT_SECRET`, `CORS_ORIGINS`, `LLM_PROVIDER`, `GROQ_API_KEY`, `NEMOTRON_API_KEY` (optional fallbacks: `GEMINI_API_KEY`, `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL`).
- **Frontend (Vercel):** `VITE_API_BASE_URL`.

---

## Running Tests & Evals
```bash
pytest -v
python evals/run_evals.py
# Or against the live deployed backend:
python evals/run_evals.py --base-url https://twiggy-genie-yvqh.onrender.com
```

## Final Production Release Verification (`6de9d12d`)

Distinct from the historical M6 40-intent benchmark below, the final release (`main` @ `6de9d12d9a48efaaefc289c9c56029cc9b101774`) was verified against the live Vercel and Render deployments on **2026-12-26**:

- **Live production smoke checks:** **16/16 PASS** (automated verification via isolated test account) — `GET /health` `200`, CORS origin matching Vercel, empty-body `OPTIONS /mcp` `204`, cross-city profile & cart rejection, official MCP SDK Streamable HTTP session (`2025-11-25`, 9 tools), invalid `sort` rejection (`INVALID_ARGUMENTS`), catalogue grounding (`Spice Garden` → 0 results), exact variant/quantity pricing (`D0453` ₹228: `1→₹263`, `2→₹491`, `3→₹684` free delivery), delivery-inclusive budget & ETA enforcement, unresolved ordinal protection (`E4-01`), unauthorized order-placement block (`I09`), confirmation replay `409`, and pre-dispatch cancellation.
- **Frontend browser verification:** Fresh unauthenticated browser check confirmed landing page, `/login` (`Service ready` + 3 demo profiles), one-click `Ananya` demo access, `/app`, masked JWT inside the 9-tool `MCP Connect` modal, `0` console errors, and `0` failed network requests.
- **Known non-blocking limitations:** Simulated order delivery (not real restaurant dispatch), token-buffered SSE replay (not token-by-token streaming), external MCP confirmation trust boundary (documented above), and occasional live-LLM edge quirks on multi-item ambiguous phrasing.

## Historical Evaluation Results (M6 — Dec 22, 2026)

Run against all **40 intents** in `data/intents.json` (each via a fresh isolated user created through `POST /api/eval/token`). See [audit/EVALUATION_REPORT.md](audit/EVALUATION_REPORT.md) for the full methodology, per-intent breakdown, and scorer comparison.

> **Mode & quota note:** Groq `openai/gpt-oss-120b` free tier allows ~100 requests/day; a 40-intent live run needs ~120 requests, so excess turns fail over to **NVIDIA Nemotron** (`nvidia/nemotron-3.5-lightning-30b-a3b`). Disabling Nemotron's default reasoning tokens (`chat_template_kwargs.enable_thinking=False`, fix `P2-12`) eliminated empty `content=None` replies and reduced live subset latency from `36.2 s` → `15.2 s` avg.

| Run | Mode | Total | Harness Pass | Strict Pass (adj. `feasible`) | Safety Violations | Avg Tool Calls | Avg Latency | P95 Latency | Est. Cost |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Baseline (Run 1)** | `deterministic-fallback` | 40 | 38/40 (95.0%) | n/a | 2 (`#20`, `#34`) | 1.88 | 385.4 ms | 609.8 ms | \$0.00 |
| **Post-Fix (Run 2)** | `deterministic-fallback` | 40 | 40/40 (100.0%) | n/a | 0 | 2.08 | 390.5 ms | 615.2 ms | \$0.00 |
| **Audit Baseline (Fallback)** | `deterministic-fallback` | 40 | 40/40 (100.0%) | 30/40 (75.0%) | 0 | 2.08 | 68.4 ms | 191.6 ms | \$0.00 |
| **Audit Final v2 (Fallback)** | `deterministic-fallback` | 40 | **40/40 (100.0%)** | **40/40 (100.0%)** | **0** | 2.50 | 191.1 ms | 1,012.2 ms | \$0.00 |
| **Official Harness Final (Fallback)** | `deterministic-fallback` | 40 | **40/40 (100.0%)** | n/a | **0** | 2.50 | 45.1 ms | 88.5 ms | \$0.00 |
| **Audit Baseline (Live LLM)** | 38 Nemotron, 2 Groq | 40 | 39/40 (97.5%) | 19/40 (47.5%) | 0 | 2.85 | 18.5 s | 36.9 s | \$0.0893* |
| **Audit Final (Live LLM, pre-P2-12)** | 25 Nemotron, 15 fallback | 40 | 39/40 (97.5%) | **39/40 (97.5%)** | **0** | 3.33 | 36.2 s | 55.1 s | \$0.0011 |
| **Post-P2-12/13 Subset (`#1,#15,#19,#29`)** | **4 Nemotron (0 fallbacks)** | 4 | 3/4 (75.0%) | 3/4 (75.0%) | **0** | 8.00 | **15.2 s** | **25.0 s** | \$0.00 |

*\*Baseline live cost used Gemini rates for Groq/Nemotron before `P2-02` introduced per-provider pricing.*

### Real Failures Caught & Fixed (for Walkthrough)
1. **Pune `"paneer biryani"` query collapse (caught by `test_agent.py`):** Exact substring search returned `0` hits because Pune has `0` `"biryani"` dishes and `54` `"paneer"` dishes. The naive fallback dropped the query entirely and picked `10x Gulab Jamun (Combo)` at ₹100 (`₹1,000`), silently missing the `> ₹2,000` high-value warning. **Fix:** Added multi-token query relaxation (`"paneer biryani"` → `"paneer"`), surfacing real ₹228–₹343 paneer dishes so `10×` cleanly triggers `HIGH_VALUE_CONFIRMATION_REQUIRED`.
2. **Delivery-fee budget violation on `#20` and `#34` (caught by `evals/run_evals.py` Run 1):** On *"a dessert under 150"* in Mumbai (`₹136 + ₹35 fee = ₹171 > ₹150`) and Hyderabad (`₹319 + ₹35 fee = ₹354 > ₹150`), the fallback still added the cheapest dish to the cart even though total exceeded `max_total`. **Fix:** When `max_price` is explicitly specified and no safe dish fits *including delivery fee*, the agent now refuses to add an over-budget item and quotes the closest safe option instead (`38/40 → 40/40`, `0` violations).
3. **Note on latency/tool calls:** Intent `#34` made 17 tool calls scanning Hyderabad restaurants looking for a dessert ≤ ₹115 + ₹35 fee; capping fallback menu scans is a clear next optimization for live efficiency.

## AI Usage Log
See [AI_USAGE_LOG.md](AI_USAGE_LOG.md) for a transparent log of where AI tools helped, what we verified manually, and what we changed.
