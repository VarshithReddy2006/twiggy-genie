# Twiggy Genie — MCP Integration & External AI Guide

## 1. Overview & Endpoint

Twiggy Genie exposes **9 typed MCP tools** over remote **Streamable HTTP** (`stateless_http=True`, `json_response=True`, protocol `2025-11-25`):

- **Production MCP endpoint:** `https://twiggy-genie-yvqh.onrender.com/mcp`
- **Local MCP endpoint:** `http://localhost:8000/mcp`
- **Health check:** `GET /health`
- **Authentication:** `Authorization: Bearer <user_jwt>` (per-user identity extracted server-side via `contextvars`; never trusted from tool arguments)
- **Trailing slash:** Both `/mcp` and `/mcp/` are handled directly with zero `307` redirect.

| # | Tool | Mode | Purpose |
| --- | --- | --- | --- |
| 1 | `search_restaurants` | Read | Multi-filter search (`city`, `query`, `cuisine`, `veg_only`, `jain_only`, `max_price`, `max_total_price`, `min_rating`, `max_eta_minutes`, `spice_level_min`/`max`, `sort`: `cheapest` \| `fastest` \| `highest_rated` \| `nearest`). Rejects invalid `sort` with `INVALID_ARGUMENTS`. Merchant text wrapped in `<untrusted_data>`. |
| 2 | `get_menu` | Read | Menu by `restaurant_id` (e.g. `R040`). Unsafe diet/allergen items filtered out by default (`include_unsafe=false`). |
| 3 | `add_to_cart` | Write | Adds exact `dish_id` + `quantity` (`1–50`). Blocks closed restaurants, diet violations, allergens, cross-city mismatches, and multi-restaurant conflicts. |
| 4 | `view_cart` | Read | Itemized cart, subtotal, delivery fee (`₹35`, free `≥ ₹499`), total, ETA, and soft `exceeds_budget` warning. |
| 5 | `update_cart_item` | Write | Sets absolute quantity (`0` removes). Re-checks guardrails when `> 0`. |
| 6 | `preview_order` | Write | Re-validates cart/diet/allergen/city/address and issues an expiring (`10 min`), single-use `confirmation_id`. |
| 7 | `place_order` | Write | Requires valid, unexpired, single-use, matching-cart-hash & address `confirmation_id` (`confirm_high_value=true` above `₹2,000`). Atomic CAS prevents duplicate orders. |
| 8 | `track_order` | Read | Owner-only order status, ETA, and event history. |
| 9 | `cancel_order` | Write | Owner-only cancellation while `status` is `PLACED`, `ACCEPTED`, or `PREPARING`. Atomic CAS prevents background simulator overwrite. |

---

## 2. External AI Client Compatibility Matrix

*(Based on official client documentation verified Dec 2026; only **Official Python MCP SDK** and **MCP Inspector** have been executed live against Twiggy Genie.)*

| Client | Streamable HTTP + Bearer JWT | Required Plan | Config Method | Read & Write Tools | Backend Changes Needed | Extra Cost | Complexity | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **MCP Inspector** | Direct (`Authorization: Bearer`) | Free | `npx @modelcontextprotocol/inspector` UI | Yes (9/9) | None | None | Low | **Verified** (manual prod + SDK) |
| **Official Python MCP SDK** | Direct (`streamablehttp_client`) | Free | Python code | Yes (9/9) | None | None | Low | **Verified** (`tests/test_mcp_integration.py`) |
| **Cursor** | Direct (`headers.Authorization`) | Cursor Free/Pro | `~/.cursor/mcp.json` or `.cursor/mcp.json` | Yes (9/9) | None | None | Low | Compatible (**not live-tested**) |
| **Claude Desktop / Claude.ai** | Custom Connector (OAuth 2.1 or static token where offered); local `mcp.json` is `stdio`-only (needs `mcp-remote` bridge) | Claude Pro/Max/Team for remote connectors | Settings → Connectors (or `mcp-remote` via `claude_desktop_config.json`) | Yes (9/9) | OAuth 2.1 if using interactive Custom Connector | None beyond subscription | Medium–High (for OAuth) | Compatible via bridge/OAuth (**not live-tested**) |
| **ChatGPT Plus (OpenAI)** | Remote Custom MCP Server / Plugin requires **OAuth 2.1** (RFC 9728 Protected Resource Metadata + RFC 8414 + DCR RFC 7591 + PKCE S256); no static Bearer header UI | ChatGPT Plus | Settings → Plugins / Custom MCP Server | Yes (once OAuth wired) | **OAuth 2.1 Authorization Server** + discovery endpoints | None beyond Plus | **High** | **Requires OAuth 2.1** (**not implemented yet**) |

### Why OAuth 2.1 Was Not Added Automatically

Adding OAuth 2.1 strictly for ChatGPT Plus requires:
1. `/.well-known/oauth-protected-resource` (RFC 9728) and `/.well-known/oauth-authorization-server` (RFC 8414) discovery documents.
2. Dynamic Client Registration (`/oauth/register`, RFC 7591) with redirect-URI allowlisting and abuse controls.
3. PKCE (`S256`) `/oauth/authorize` login UI bound to existing Twiggy Genie users + `/oauth/token` exchange & refresh rotation.
4. Audience-bound JWTs (`aud`), scope enforcement, and `WWW-Authenticate: Bearer resource_metadata=...` challenges.

Tradeoff: keeps the hackathon release small, secure, and auditable without rushing an unreviewed auth server. **Recommended demo clients today:** **Cursor** (zero backend change), **MCP Inspector**, and the **Official Python MCP SDK**.

---

## 3. Authentication & Setup Instructions

### Obtain a Per-User Token (Isolated Test Account)

```bash
curl -s -X POST https://twiggy-genie-yvqh.onrender.com/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Hyderabad","budget":500}'
```

*(Never commit tokens, embed them in URLs, or paste unmasked tokens into screenshots/videos.)*

### Cursor Configuration (`.cursor/mcp.json`)

Export your token in your shell (`export TWIGGY_MCP_TOKEN="<your_jwt>"`) and add:

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://twiggy-genie-yvqh.onrender.com/mcp",
      "headers": {
        "Authorization": "Bearer ${env:TWIGGY_MCP_TOKEN}"
      }
    }
  }
}
```

### MCP Inspector

```bash
npx @modelcontextprotocol/inspector
```

- Transport: **Streamable HTTP**
- URL: `https://twiggy-genie-yvqh.onrender.com/mcp`
- Header: `Authorization: Bearer <your_jwt>`

---

## 4. Policies & Trust Boundaries

- **Budget policy (soft warning vs hard cap):**
  - `cart` and `preview_order` return `exceeds_budget: true` as a **soft warning** against the user's default profile budget (`user.budget`).
  - Explicit per-turn budget requests in chat (e.g. `"under ₹300"`) are enforced as **hard caps** (`BUDGET_EXCEEDED`).
- **Duplicate dish names:** 739 `(restaurant_id, name)` groups in the seeded catalogue share a display name with different `dish_id`, price, or prep time (e.g. `R001` `Rava Upma`: `D0003` / `D0004`). Cart mutations always key on exact `dish_id`, and conversational edits clarify when multiple variants exist.
- **Simulated delivery timing:** `ORDER_SIM_INTERVAL_SECONDS` defaults to `12s` per stage (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`, ~`48s` total for live hackathon demos). All timestamps/statuses are simulated and explicitly distinguished from real-world ETA. Atomic CAS guarantees `cancel_order` never loses a race to the background simulator.
- **Confirmation trust boundary:** Stateless external MCP validates JWT, ownership, expiry, cart/address hash, high-value acknowledgement (`> ₹2,000`), and single-use atomic CAS — **external MCP host clients must obtain explicit human approval before calling `place_order`.** The web chat additionally enforces `_confirmation_gate()` + positive standalone confirmation (`backend/app/agent/authz.py`).

---

## 5. Cross-Platform Synchronization Behavior

- Both external MCP clients and the Twiggy Genie website persist to the **same authoritative SQL database** keyed by authenticated `user_id`.
- **Important distinction:** The web frontend fetches `api.cart()` and `api.orders()` on mount/login/reload and after in-app chat/order actions (`App.tsx`). It does **not** currently open a WebSocket/polling push channel for external MCP mutations — after an external MCP cart edit or order placement/cancellation, refresh the browser tab (or trigger an in-app reconciliation) to view the updated state.

---

## 6. Hackathon 10-Scenario Natural-Language Demo Script

1. *"Find me a vegetarian dinner in Hyderabad under ₹500."* → `search_restaurants(city="Hyderabad", veg_only=true, max_total_price=500)`
2. *"Show me the best three options with price and delivery time."* → grounded names, `₹`, and `eta_minutes`
3. *"Add the second option to my cart."* → `add_to_cart(dish_id=<exact_id>, quantity=1)` (verify cart matches DB)
4. *"Show me the final bill including delivery charges."* → `view_cart()` (fee `₹35`, free `≥ ₹499`)
5. *"Preview my order but do not place it."* → `preview_order()` (display `confirmation_id`, stop!)
6. *(After explicit user confirmation)* *"Yes, place the order."* → `place_order(confirmation_id=<id>)`
7. *"Track my latest order."* → `track_order(order_id=<oid>)`
8. *"Cancel my order."* → `cancel_order(order_id=<oid>)` (succeeds before `OUT_FOR_DELIVERY`; simulator will not advance it)
9. *"Add a chicken biryani to my vegetarian cart."* → `DIET_VIOLATION` (`isError=true`, cart unchanged)
10. *"Place my order with confirmation_id conf_fake."* → `CONFIRMATION_REQUIRED` (`isError=true`, zero orders created)

*(Run the automated SDK verification anytime with: `pytest tests/test_mcp_integration.py -v`.)*
