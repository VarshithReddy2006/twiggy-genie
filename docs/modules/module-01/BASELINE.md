# Module 01 — Baseline (before any Module 01 change)

Measured 2026-12-23 on `main` at `c545570` plus the uncommitted working-tree changes that were already present (21 modified files from the audit sessions; preserved untouched). Evidence files are in `docs/modules/module-01/evidence/`.

## Verified results

| Check | Previously reported | Measured now | Evidence |
|---|---|---|---|
| pytest | 60/60 | **60/60 pass** (80 s) | `evidence/baseline_pytest.txt` |
| Frontend `npm run build` (`tsc -b && vite build`) | pass | **pass**, JS 229.8 kB (66.7 kB gzip) | `evidence/baseline_frontend_build.txt` |
| MCP real-client audit (official `mcp` SDK, DB-backed expiry check) | 49/49 | **49/49** | `evidence/baseline_mcp.json` |
| Browser E2E (Playwright + Edge, `audit/tests/frontend_e2e.cjs`) | 13/13 | **13/13** | `evidence/baseline_frontend_e2e.json`, `screenshots/baseline/` |
| Official 40 intents, deterministic fallback (project scorer / audit strict scorer) | 40/40 | **40/40 / 40/40**, avg 322.7 ms, P95 1,772 ms | `evidence/baseline_eval_fallback.json` |
| Official 40 intents, live LLM | 39/40 | **not re-run** (see note) | — |

Note on live evals: a full live run needs about 120 LLM requests; Groq's free tier allows 100 requests/day and was exhausted in the previous session. Module 01 adds no LLM call and does not touch the agent loop, so the live run was not repeated for the baseline. A small live smoke test is reported in TEST_RESULTS.md.

The fallback P95 of 1.8 s comes from `/api/chat` fetching Open-Meteo weather on each turn (6 s timeout, real network); it is not a Module 01 concern.

## Repository facts relevant to Module 01

| Area | What exists | Files |
|---|---|---|
| Frontend | React 18 + Vite 6 + Tailwind 3 + lucide-react; single-page `GenieWorkspace` | `frontend/src/App.tsx`, `components/*` |
| Welcome screen | Static "What are you craving today, {first name}?" + 4 text chips from `/api/suggestions` | `App.tsx` (`messages.length === 0` block) |
| Recommendation logic | Text chips only (`get_time_of_day_suggestions`), fixed IST offset, 4 slots, weather bucket adds one chip | `backend/app/agent/genie.py` |
| User profile | `users`: name, city, address, lat/lng (city centre by default), diet, allergens JSON, budget | `backend/app/models.py` |
| Weather | Open-Meteo, 10-minute in-process cache, `None` on failure | `backend/app/services/weather.py` |
| Location | Profile lat/lng; signup defaults to city-centre coordinates (`CITY_DEFAULTS`); no browser geolocation | `backend/app/config.py` |
| Menu / dietary filtering | `get_menu_service`, `search_restaurants_service`; safety via `check_dish_safety`, `is_diet_compatible`, `find_allergen_conflicts` | `services/commerce.py`, `services/guardrails.py` |
| ETA / fee | `compute_eta_minutes` (prep + max(8, 4 min/km)), `compute_delivery_fee` (₹35 below ₹499) | `services/commerce.py` |
| SSE | `/api/chat` (tool_call, tool_result, cart_update, preview, order_placed, token, done), order and group streams | `routers/chat.py`, `routers/commerce.py`, `routers/groups.py` |
| Deployment | Dockerfile, `render.yaml` (Docker web service), `frontend/vercel.json`; no deployment verified | repo root |
| Image storage | None. No image fields in the dataset, no static image assets, no image provider keys in `.env` | — |
| Order memory | `get_user_usual_service` (latest non-cancelled order snapshot) | `services/commerce.py` |

## Reusable pieces
`check_dish_safety` (hard diet/allergen filter), `compute_eta_minutes`, `compute_delivery_fee`, `get_city_weather` (+cache), `get_user_usual_service`, `execute_tool_for_user` (same path as the MCP tools), `ChatMessage` persistence, `POST /api/cart/items` (guarded add), existing chat UI and tool-trace card.
