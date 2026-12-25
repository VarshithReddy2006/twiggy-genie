# Module 02 — API & SSE Contracts

All Module 02 endpoints are authenticated via Bearer JWT, return `Cache-Control: private, no-store`, and are disabled (`404`) when `ENABLE_RESTAURANT_DISCOVERY_V2=false`.

## REST Endpoints

### `POST /api/discovery/restaurants`
Deterministic food-first or restaurant-first discovery & ranking (zero LLM).
- Request: `query`, `category`, `mode` (`food` | `restaurant`), `city`, `cuisine`, `veg_only`, `jain_only`, `min_rating`, `max_dish_price`, `max_total_price`, `max_eta_minutes`, `spice_level_min`, `spice_level_max`, `excluded_restaurant_ids`, `sort` (`recommended` | `cheapest` | `fastest` | `highest_rated` | `nearest`), `lat`, `lng`, `location_approved`, `conversation_id`, `limit`.
- Response: `RestaurantResultsOut` (`type`, `result_set_id`, `query`, `sort`, `filters`, `total_matches`, `returned_count`, `location_precision`, `distance_is_approximate`, `sort_notice`, `top_summary`, `empty_reason`, `results[]`, `stats`, `generated_ms`).

### `GET /api/discovery/results/latest?conversation_id=default`
Returns the authenticated user's latest persisted `DiscoveryResultSet` (or `null`).

### `PATCH /api/discovery/results/{result_set_id}`
Re-runs an existing result set against **live DB data** with updated `sort`, filters, `clear_filters`, or user-approved coordinates (`lat`, `lng`, `location_approved`). Returns `404` if not found or owned by another user.

### `POST /api/discovery/compare`
Compares 2–3 restaurants from a result set (by 1-based `indices` or `restaurant_ids`), re-validating live DB `price`, `is_open`, and `check_dish_safety`. Returns `CompareOut` (`items`, `winners`, `diffs`, `warnings`, `summary`).

### `GET /api/discovery/restaurants/{restaurant_id}/menu`
Lightweight safe menu preview delegating directly to `execute_tool_for_user(db, user, "get_menu", ...)`.

### `POST /api/discovery/explore` (Backward-Compatible)
- When `ENABLE_RESTAURANT_DISCOVERY_V2=true`: returns existing `options` **plus** structured `restaurant_results`.
- When `ENABLE_RESTAURANT_DISCOVERY_V2=false`: returns exact Module 01 shape (`restaurant_results: null`).

### `DELETE /api/chat/history`
Also clears the authenticated user's persisted `DiscoveryResultSet` rows.

## Chat SSE Events (Additive)
Existing events (`tool_call`, `tool_result`, `cart_update`, `preview`, `order_placed`, `token`, `done`) are unchanged. New additive events:
- `restaurant_results`
- `restaurant_results_updated`
- `restaurant_comparison`
- `restaurant_empty_state`

## MCP Compatibility (`/mcp`)
**Exact 9 tool names preserved** (no additions or renames): `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`, `update_cart_item`.
- `search_restaurants` adds two optional backward-compatible arguments: `sort: str | None = None` and `max_total_price: int | None = None`.
- Existing callers omitting them behave identically, now with bulk-loaded dishes (no N+1).
