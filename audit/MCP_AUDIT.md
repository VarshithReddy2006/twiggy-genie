# MCP Audit

Client: official `mcp` Python SDK 1.27.2 (`streamablehttp_client` + `ClientSession`), script `audit/tests/mcp_client_audit.py`, run against a local uvicorn server.

| | Baseline | Final |
|---|---|---|
| Checks passed | 48/49 | 49/49 |
| Evidence | `results/mcp_baseline.json` | `results/mcp_final.json` |

## What is checked
- `/api/eval/token` with the exact spec body (`{"diet":"veg","allergens":["peanuts"],"city":"Hyderabad","budget":500}`) → `{"token": ...}` only; profile applied (`peanuts` normalised to `peanut`); a new user per call; all 4 diets; invalid diet → 422.
- `/mcp` without token → 401; invalid token → 401; `/mcp/` → 200 (no redirect).
- `tools/list`: all 8 mandatory tools present with input schemas; output schemas typed (baseline FAIL).
- `search_restaurants` combined filters (cuisine + veg + max price + min rating + max ETA) honoured on every result and sample dish; injection text never returned.
- `get_menu R001`, unknown restaurant error, unsafe dishes filtered.
- `add_to_cart D0001`, `view_cart`.
- `place_order` rejects: fake id, empty id, empty cart, cart changed after preview, expired id (expiry forced in the audit DB), reused id.
- High value: preview flags `requires_second_confirmation`; place without `confirm_high_value` rejected; with it accepted.
- Lifecycle via `track_order` reaches DELIVERED with all five events; cancel before dispatch works and stops the simulator; cancel after delivery rejected.
- Guardrails: allergen, diet, closed restaurant, quantity 0 rejected, cart unchanged after blocks.
- Isolation: another user's token cannot track/cancel the order or use the pending confirmation id.

## Changes made
- Output models in `backend/app/mcp/schemas.py`; tools return `Annotated[CallToolResult, Model]`. Example: `preview_order` output schema now lists `confirmation_id`, `total`, `requires_second_confirmation`, `expires_at`, items, and the error fields.
- Guardrail blocks: `isError: true`, `structuredContent` keeps `blocked/error_code/message/safe_alternatives`, text content carries the same JSON.
- Additional tool `update_cart_item(dish_id, quantity)`; the 8 mandatory names are unchanged.

## Not verified
- Claude Desktop / Cursor / MCP Inspector GUI clients were not run. The SDK client uses the same Streamable HTTP transport.
- No deployed URL exists, so remote MCP was not tested (ISSUE P0-01).
