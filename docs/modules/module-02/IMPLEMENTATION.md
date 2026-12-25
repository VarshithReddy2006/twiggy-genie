# Module 02 — Implementation Summary

## Backend
- `backend/app/config.py`: Added `ENABLE_RESTAURANT_DISCOVERY_V2` feature flag (default `true`).
- `backend/app/models.py`: Added `DiscoveryResultSet` (`discovery_result_sets` table), auto-created idempotently via `Base.metadata.create_all`.
- `backend/app/discovery/restaurants.py`: Complete deterministic restaurant discovery engine — synonym/spelling normalization, strict dish vs variant matching, 2-query bulk catalog fetch (no N+1), authoritative `check_dish_safety` hard filters, location priority (user-approved → saved address → city-centre approx.), cart-aware pricing & conflict flags, configurable 6-factor ranking & 5 sort modes, dynamic mathematically-justified badges (max 2/card), live DB re-validation on comparison, result-set persistence scoped to `(user_id, conversation_id)`, and zero-LLM conversational follow-up resolver.
- `backend/app/discovery/schemas.py`: Added typed Pydantic contracts for restaurant results, updates, comparisons, and optional `restaurant_results` on `ExploreOut`.
- `backend/app/services/commerce.py`: Fixed N+1 query in `search_restaurants_service` via bulk `Dish.restaurant_id.in_(...)` and added optional backward-compatible `sort` and `max_total_price` params.
- `backend/app/mcp/server.py`: Exposed optional `sort` and `max_total_price` on `search_restaurants` while keeping exact 9 tool names and typed `structuredContent`.
- `backend/app/discovery/service.py`: Updated `explore_category` to attach `restaurant_results` when `ENABLE_RESTAURANT_DISCOVERY_V2=true` (restoring exact Module 01 behaviour when `false`).
- `backend/app/routers/discovery.py`: Added `/restaurants`, `/results/latest`, `/results/{id}`, `/compare`, `/restaurants/{id}/menu`.
- `backend/app/routers/chat.py`: Added additive SSE events (`restaurant_results`, `restaurant_results_updated`, `restaurant_comparison`, `restaurant_empty_state`) and clears `DiscoveryResultSet` on `DELETE /api/chat/history`.
- `backend/app/agent/genie.py`: Added structured discovery fields to `AgentTurnResult` and wired deterministic conversational discovery resolver before LLM chain (zero LLM for discovery, sorting, filtering, comparison, ordinal menu/add refs; never steals explicit order/eval flows).

## Frontend
- `frontend/src/types.ts` & `frontend/src/api.ts`: Added Module 02 TypeScript types and client methods with `AbortSignal` support.
- `frontend/src/components/discovery/`:
  - `RestaurantResults.tsx` (sort/filter header, Show More after 4 cards, Compare bar for 2–3 selections, `AbortController`/req-id race protection, optional `"Use my location"` trigger — never auto-prompts on load)
  - `RestaurantResultItem.tsx` (4:3 photo, rating, cuisine, approx/exact distance, ETA, diet/Jain/variant pills, badges, reason, price breakdown, cart conflict notice, expandable matching alternatives, inline safe `View Menu` card reusing `get_menu`, guarded `Add`)
  - `RestaurantComparison.tsx` (winner pills, metric table with diffs, warnings, inline Add)
  - `RestaurantSortControls.tsx`, `RestaurantFilterControls.tsx`, `RestaurantRecommendationBadge.tsx`, `RestaurantPriceBreakdown.tsx`, `RestaurantLoadingSkeleton.tsx`, `RestaurantEmptyState.tsx`
- `frontend/src/App.tsx`: Handled new SSE events and rendered `RestaurantResults`/`RestaurantComparison` without duplicating full restaurant lists as raw text. Preserved `ExploreOptionsCard` fallback when V2 disabled.
