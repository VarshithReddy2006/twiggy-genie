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
| M1 Auth & Profile + `/api/eval/token` | 🚧 Planned | Module 1 |
| M2 Commerce API, ETA & Simulator | 🚧 Planned | Module 2 |
| M3 MCP Server (`/mcp`, 8 tools) | 🚧 Planned | Module 4 |
| M4 Genie Agent (multi-turn, clarify, confirm) | 🚧 Planned | Module 5 |
| M5 Guardrails in Code | 🚧 Planned | Module 3 |
| M6 Eval Harness (40 intents) | 🚧 Planned | Module 6 |
| G1 Streaming + Tool-Call Trace | 🚧 Planned | Module 5 & 7 |
| G2 Preference Memory | 🚧 Planned | Module 5 |
| G3 Live SSE Order Tracking | 🚧 Planned | Module 2 & 7 |
| Bonus: Hinglish + Time-of-Day Suggestions | 🚧 Planned | Module 5 & 7 |

---

## Running Tests & Evals
```bash
pytest -v
python evals/run_evals.py
```

## Evaluation Results (M6)
*Will be populated with real measured metrics after Module 6 runs.*

## AI Usage Log
See [AI_USAGE_LOG.md](AI_USAGE_LOG.md) for a transparent log of where AI tools helped, what we verified manually, and what we changed.
