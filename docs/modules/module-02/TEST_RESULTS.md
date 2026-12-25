# Module 02 — Test Results

| Suite | Before (Module 01) | After (Module 02) | Details |
|---|---:|---:|---|
| `pytest` (full backend suite) | **192/192** | **219/219** (`+27` new Module 02 tests) | 4 initial failures fixed (dish_id tags in `explore_category`, Hyderabad Biryani dataset city, `Order` column names); re-verified green |
| Frontend production build (`tsc -b && vite build`) | **pass** (`259.16 kB` JS) | **pass** (`286.46 kB` JS / `80.73 kB` gzip, `36.96 kB` CSS) | Zero TS or bundler errors |
| Official MCP client audit (`--db`) | **49/49** | **49/49** | Exact 9 tools preserved, typed `structuredContent`, DB checks, cross-user isolation, all guardrails |
| Official 40-intent fallback evals | **40/40** (`0` violations) | **40/40** (`0` violations) | `100.0%` task success, `0.0%` constraint violations, avg `267.0 ms` |
| Module 02 Playwright 4-viewport E2E | — | **13/13** | Verified `390px`, `768px`, `1366px`, `1920px` (zero overflow, zero broken images, zero console/network errors) |

## New Module 02 Test Files
- [`tests/test_module02_discovery.py`](../../../tests/test_module02_discovery.py): Synonym/spelling normalization, strict exact dish vs category matching, Paneer vs Chicken Biryani isolation, once-per-restaurant grouping & offer consistency, approximate vs address distance, N+1 query bound (`<=4`), restaurant-first discovery, closed restaurant exclusion.
- [`tests/test_module02_ranking.py`](../../../tests/test_module02_ranking.py): All 5 sort modes, dynamic mathematically-justified badges (capped at 2), `Previously ordered` DB verification, nearest approx-distance warning, deterministic stability.
- [`tests/test_module02_guardrails.py`](../../../tests/test_module02_guardrails.py): All 4 diets (`veg`, `jain`, `eggetarian`, `nonveg`), single & multi-allergen exclusion, delivery-inclusive budget filtering, `₹498`/`₹499` free-delivery boundary, cart conflict notice without clearing cart, live DB price/closure re-validation on compare.
- [`tests/test_module02_conversation.py`](../../../tests/test_module02_conversation.py): REST endpoints, cross-user result-set isolation (`404`), zero-LLM conversational flow (discover → sort → compare → ambiguous clarify → filter → menu → add → clear history), SSE `restaurant_results` event, `ENABLE_RESTAURANT_DISCOVERY_V2=false` rollback check.
