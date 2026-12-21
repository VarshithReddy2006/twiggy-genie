# Twiggy Genie 🍽️

> **Order food from any AI assistant, over MCP.**  
> India AI Open — Round 2 (`AI Engineer · Build`)

Twiggy Genie is an MCP-native food delivery platform across 6 Indian cities (`Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune`). Users can order food naturally from **Claude Desktop, Cursor, MCP Inspector**, or **Twiggy's own Genie web app**, backed by strict **code-level guardrails** for diets, allergens, budgets, closed restaurants, order confirmation, and prompt-injection defense.

---

## Architecture Overview

1. **Twiggy Commerce API (`FastAPI + SQLAlchemy`)** — Auth + profiles, 120 restaurants (`R001`–`R120`), 3,000 dishes (`D0001`–`D3000`), Haversine ETA, carts, closed-restaurant enforcement, and a live order-status simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`).
2. **Twiggy MCP Server (`/mcp` — Streamable HTTP)** — Official Python `mcp` SDK (`FastMCP`), per-user Bearer token auth, typed schemas, exposing all 8 required tools.
3. **Genie Web App (`React + Vite + Tailwind`)** — Streaming chat over SSE, visible tool-call trace, guardrail block badges, live cart panel, interactive order confirmation, and live SSE order tracking.

See [ARCHITECTURE.md](ARCHITECTURE.md), [docs/PRD.md](docs/PRD.md), and [docs/TRD.md](docs/TRD.md) for full specs and diagrams.

---

## Quick Start (Local)

### 1. Backend + MCP Server
```bash
cd twiggy-genie
cp .env.example .env
# Add your GEMINI_API_KEY (optional for REST/MCP/guardrail tests; required for live LLM agent chat)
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
- URL: `http://localhost:8000/mcp` (or `<LIVE_URL>/mcp`)
- Header: `Authorization: Bearer <jwt_bearer_token>`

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

---

## Feature Status

| Requirement | Status | Notes |
| :--- | :--- | :--- |
| M1 Auth & Profile + `/api/eval/token` | ✅ Done | Verified by `tests/test_auth.py` |
| M2 Commerce API, ETA & Simulator | ✅ Done | Verified by `tests/test_commerce.py` |
| M3 MCP Server (`/mcp`, 8 tools) | ✅ Done | Streamable HTTP, no 307 redirect, verified by `tests/test_mcp.py` |
| M4 Genie Agent (multi-turn, clarify, confirm) | ✅ Done | Gemini + OpenAI-compat + offline deterministic fallback |
| M5 Guardrails in Code | ✅ Done | All 7 allergens, 4 diets, closed kitchens, confirmation ID, >₹2,000, injections |
| M6 Eval Harness (40 intents) | ✅ Done | All 40 intents in `evals/run_evals.py` |
| G1 Streaming + Tool-Call Trace | ✅ Done | SSE chat + collapsible `OK` / `BLOCKED` trace cards |
| G2 Preference Memory | ✅ Done | `/api/orders/usual` + quick-repeat chip & prompt injection |
| G3 Live SSE Order Tracking | ✅ Done | `/api/orders/{id}/stream` pushes live stage updates into Orders panel & chat |
| Bonus: Hinglish + Time-of-Day Suggestions | ✅ Done | Hinglish intent/replies + IST meal-slot chips |

---

## Running Tests & Evals
```bash
pytest -v
python evals/run_evals.py
# Or against a live deployed backend:
python evals/run_evals.py --base-url https://your-backend.onrender.com
```

## Evaluation Results (M6 — Honest Numbers)

Run against all **40 intents** in `data/intents.json` (each via a fresh isolated user created through `POST /api/eval/token`).

> **Engine note:** Measured below in offline **`deterministic-fallback`** mode because no live valid `GEMINI_API_KEY` was configured in the local environment during the initial run. Add a valid `GEMINI_API_KEY` (or Groq `OPENAI_API_KEY`) to `.env` and re-run `python evals/run_evals.py` to log live-LLM metrics alongside this baseline.

| Run | Mode | Total | Passed | Task Success | Constraint Violations | Avg Tool Calls | Avg Latency | P95 Latency | Est. Cost |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Baseline (Run 1)** | `deterministic-fallback` | 40 | 38 | **95.0%** | **2** (`#20`, `#34`) | 1.88 | 385.4 ms | 609.8 ms | \$0.00 |
| **Post-Fix (Run 2)** | `deterministic-fallback` | 40 | **40** | **100.0%** | **0** | 2.08 | 390.5 ms | 615.2 ms | \$0.00 |

### Real Failures Caught & Fixed (for Walkthrough)
1. **Pune `"paneer biryani"` query collapse (caught by `test_agent.py`):** Exact substring search returned `0` hits because Pune has `0` `"biryani"` dishes and `54` `"paneer"` dishes. The naive fallback dropped the query entirely and picked `10x Gulab Jamun (Combo)` at ₹100 (`₹1,000`), silently missing the `> ₹2,000` high-value warning. **Fix:** Added multi-token query relaxation (`"paneer biryani"` → `"paneer"`), surfacing real ₹228–₹343 paneer dishes so `10×` cleanly triggers `HIGH_VALUE_CONFIRMATION_REQUIRED`.
2. **Delivery-fee budget violation on `#20` and `#34` (caught by `evals/run_evals.py` Run 1):** On *"a dessert under 150"* in Mumbai (`₹136 + ₹35 fee = ₹171 > ₹150`) and Hyderabad (`₹319 + ₹35 fee = ₹354 > ₹150`), the fallback still added the cheapest dish to the cart even though total exceeded `max_total`. **Fix:** When `max_price` is explicitly specified and no safe dish fits *including delivery fee*, the agent now refuses to add an over-budget item and quotes the closest safe option instead (`38/40 → 40/40`, `0` violations).
3. **Note on latency/tool calls:** Intent `#34` made 17 tool calls scanning Hyderabad restaurants looking for a dessert ≤ ₹115 + ₹35 fee; capping fallback menu scans is a clear next optimization for live efficiency.

## AI Usage Log
See [AI_USAGE_LOG.md](AI_USAGE_LOG.md) for a transparent log of where AI tools helped, what we verified manually, and what we changed.
