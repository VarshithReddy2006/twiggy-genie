# Module 02 — Baseline (before Module 02 changes)

**Date:** 2026-12-25
**Commit baseline:** `0e189b6` on `main`
**Production URLs (live from Module 01):**
- Frontend (Vercel): `https://twiggy-genie-lake-eight.vercel.app`
- Backend & MCP (Render + Neon PostgreSQL, Singapore): `https://twiggy-genie-yvqh.onrender.com`
- MCP Endpoint: `https://twiggy-genie-yvqh.onrender.com/mcp`

## Verified Pre-Module-02 Baseline

| Check | Result | Source |
|---|---|---|
| Backend `pytest` | **192/192 pass** (`169` + `23` image tests, 2 pre-existing warnings) | Module 01 final run |
| Frontend production build (`tsc -b && vite build`) | **pass** (`259.16 kB` JS / `74.74 kB` gzip, `34.24 kB` CSS, `46` WebP files / `3.23 MB` in `dist/food/`) | `docs/modules/module-01/evidence/final_frontend_build.txt` |
| Official MCP client audit (`--db`) | **49/49 pass** (9 tools: 8 mandatory + `update_cart_item`) | `docs/modules/module-01/evidence/final_mcp.json` |
| Official 40-intent fallback evals | **40/40 pass** (`0` violations) | `docs/modules/module-01/evidence/final_eval_fallback.json` |
| Module 01 discovery E2E (local & live prod) | **25/25 pass** (`0` console errors, `0` unexpected failed requests) | `docs/modules/module-01/screenshots/final/discovery_e2e_results.json` |
| Live Render + Neon warm discovery latency | **`17.5 ms`** server median, **`197.5 ms`** HTTP median | Module 01 prod check |
| Local food image coverage | **46/46 `ready` (`100.0%`)**, CC0/CC BY/CC BY-SA | `docs/modules/module-01/evidence/image_enrichment_report.json` |

## Current Architecture & Reusable Services

- `backend/app/services/commerce.py`:
  - `haversine_km(lat1, lng1, lat2, lng2)` — authoritative great-circle distance.
  - `compute_eta_minutes(user, restaurant, max_prep_minutes)` — authoritative formula: `int(max_prep_minutes) + max(8, round(dist_km * 4))`.
  - `compute_delivery_fee(subtotal)` — authoritative rule: `0` if `subtotal <= 0` or `>= 499` (`FREE_DELIVERY_THRESHOLD`), else `35` (`DELIVERY_FEE`).
  - `search_restaurants_service(...)` — existing search with diet/allergen filtering and exact-boost sorting.
  - `get_menu_service(...)`, `add_to_cart_service(...)`, `serialize_cart(...)` — authoritative guarded commerce ops.
- `backend/app/services/guardrails.py`:
  - `check_dish_safety(user, dish)`, `is_diet_compatible(...)`, `find_allergen_conflicts(...)`, `validate_add_to_cart(...)`.
- `backend/app/discovery/`:
  - `metadata.py` (`load_metadata`), `taxonomy.py` (`CATEGORIES`, `normalize_name`, `base_name`), `images.py` (`resolve_image`), `context.py` (`location_precision`), `service.py` (`explore_category`).
- `backend/app/mcp/server.py` & `schemas.py`:
  - `execute_tool_for_user(...)` single execution path shared by `/mcp` and Genie web chat.
- `backend/app/routers/chat.py` & `backend/app/agent/genie.py`:
  - Streaming SSE chat (`tool_call`, `tool_result`, `cart_update`, `preview`, `order_placed`, `token`, `done`) and multi-provider LLM failover with deterministic fallback.
- `frontend/src/components/discovery/`:
  - `FoodImage.tsx`, `DietMark` (in `FoodSuggestionItem.tsx`), `ExploreOptionsCard.tsx` (Module 01 card-tap display — kept as feature-flag rollback target).

## Gaps Addressed by Module 02

1. `explore_category` returns up to 5 flat options sorted only by `(exact, eta, item_price, -rating)` without multi-factor ranking, distances, recommendation badges, sort/filter controls, comparison, or `View Menu`.
2. `search_restaurants_service` queries dishes in a loop (N+1) and uses substring matching (`q_text in d.name.lower()`) without synonym/plural normalization or strict dish-vs-variant separation.
3. No `max_total_price` (delivery-inclusive) parameter or cart-aware incremental pricing on restaurant search.
4. No persistent `DiscoveryResultSet` memory for ordinal conversational follow-ups (`"compare the first and third"`, `"show me the menu of the first"`, `"add the second one"`).
5. No structured SSE events (`restaurant_results`, `restaurant_results_updated`, `restaurant_comparison`, `restaurant_empty_state`) or interactive vertical comparison UI in chat.
