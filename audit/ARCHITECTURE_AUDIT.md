# Architecture Audit

## Components (as implemented)
| Layer | Files | Notes |
|---|---|---|
| FastAPI app + lifespan | `backend/app/main.py` | Creates tables, seeds once, binds the event loop for the simulator, resumes in-flight orders, runs the MCP session manager. |
| Config | `backend/app/config.py` | `.env` via python-dotenv. Diets `veg/jain/eggetarian/nonveg`, 7 allergens, 6 city defaults. ₹2,000 high-value threshold, ₹35 fee below ₹499. |
| Data model | `backend/app/models.py` | 9 tables: users, restaurants, dishes, carts (1 per user, unique `user_id`), cart_items (unique cart+dish), order_confirmations, orders, order_events, chat_messages. |
| Auth | `backend/app/security.py`, `routers/auth.py` | bcrypt hashes, HS256 JWT (72 h). `/api/eval/token` creates a fresh `is_eval_user` per call. |
| Commerce services | `backend/app/services/commerce.py` | Search (combined filters, per-dish safety filtering), Haversine ETA (`prep + max(8, 4 min/km)`), single-restaurant cart, preview/place/track/cancel, simulator, SSE fan-out. |
| Guardrails | `backend/app/services/guardrails.py` | Diet matrix, allergen intersection, closed restaurant, confirmation checks (exists, owner, unused, unexpired, cart hash, high-value flag). |
| Prompt-injection defence | `backend/app/services/sanitizer.py` | Sentence-level pattern stripping at seed time + `<untrusted_data>` wrapping in tool output. All 8 injected descriptions in the dataset are detected. |
| MCP server | `backend/app/mcp/server.py`, `backend/app/mcp/schemas.py` | FastMCP, stateless Streamable HTTP, JSON responses, mounted at `/mcp` and `/mcp/` by an ASGI middleware that checks the Bearer JWT and binds the user in a ContextVar. |
| Genie agent | `backend/app/agent/genie.py`, `routers/chat.py` | Provider chain + deterministic planner; tool calls go through `execute_tool_for_user` (same function as MCP). SSE events: tool_call, tool_result, cart_update, preview, order_placed, token, done. |
| Frontend | `frontend/src/*` | React 18 + Vite 6 + Tailwind 3. Chat, tool trace cards, preview card, cart/orders/browse panel, profile and MCP modals, SSE order stream. |

## Strengths found
- One code path for guardrails: REST, MCP and Genie all end in the same service functions, so a rule enforced once applies everywhere.
- Delivery address is always taken from the user record (`preview_order_service`, `place_order_service`), so merchant text cannot redirect an order.
- Cart hash binds a confirmation to the exact cart contents.

## Weaknesses found (baseline)
- Background work assumed a running loop in the calling thread (P1-01).
- Tool contracts were typed on input only (P1-02).
- Agent-level confirmation relied on the LLM (P1-04) and lost tool context across turns (P1-05).
- In-process simulator and SSE queues do not scale past one instance (documented, S-07).
