# Twiggy Genie — Product Requirements Document (PRD)

## 1. Problem Statement
Users want to order food naturally through any MCP-capable AI assistant (Claude Desktop, Cursor, ChatGPT, Gemini) or Twiggy's own web chat—for example: *"order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian"*—and trust that every diet, allergen, budget, and safety rule is enforced reliably every single time.

## 2. Goals & Non-Goals
- **Goals:**
  - Expose Twiggy's catalogue, cart, checkout, and order tracking over **Streamable HTTP MCP (`/mcp`)** with per-user auth.
  - Enforce **zero-bypass code guardrails** for diets, allergens, closed restaurants, confirmation IDs, > ₹2,000 orders, and prompt injections.
  - Ship a responsive **Genie web app** displaying streaming chat, tool-call traces, live cart, and live SSE order tracking.
  - Benchmark all **40 sample intents** reproducibly with honest metrics.
- **Non-Goals:**
  - Real payment gateway integration (simulated checkout after confirmation).
  - Real rider GPS tracking (distance-based Haversine ETA + simulated lifecycle).

## 3. Functional Requirements
### Mandatory
- **M1 — Auth & Profile:** Signup/login, JWT Bearer auth, profile with `city`, `address`, `lat/lng`, `diet` (`veg`, `jain`, `eggetarian`, `nonveg`), `allergens`, `budget`. Per-user isolation. Evaluation token endpoint `POST /api/eval/token`.
- **M2 — Commerce API:** Seeded from `twiggy_genie_v1` (`R001`–`R120`, `D0001`–`D3000`). Search/filter by city, cuisine, veg/jain, price, rating, spice level, allergens, ETA. Closed restaurants reject orders. Order lifecycle: `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` (or `CANCELLED` before `OUT_FOR_DELIVERY`).
- **M3 — MCP Server (`/mcp`):** Remote Streamable HTTP, Bearer token auth, typed schemas for `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`. Verified with MCP Inspector.
- **M4 — Genie Agent:** Multi-turn natural-language ordering on the same MCP tools (*"make it two"*, *"swap X"*). Asks 1 clarifying question when ambiguous. Always previews cart and waits for `"yes"` before placing order.
- **M5 — Guardrails in Code:** Allergen blocking, diet matrix, > ₹2,000 second confirmation, confirmation-ID verification, closed-restaurant blocking, prompt-injection sanitization & isolation.
- **M6 — Evals:** Reproducible script running all 40 intents (≥25 required) reporting task success, constraint violations, avg tool calls, latency, and estimated cost.

### Good-to-Have & Bonus
- **G1:** Streaming replies + readable tool-call trace cards.
- **G2:** Preference memory from past orders (*"Your usual from ...?"*).
- **G3:** Live order tracking pushed into chat via SSE.
- **B1 (Bonus):** Hinglish understanding & replies.
- **B2 (Bonus):** Time-of-day contextual suggestions (breakfast/lunch/snacks/dinner).

## 4. UI Display Specification
1. **Auth / Quick Demo Screen:** Sign up, login, 3 one-click demo profiles, editable dietary/allergen profile drawer.
2. **Genie Chat (Primary Pane):** Streaming responses, collapsible tool-call trace chips (`OK` / `BLOCKED`), inline interactive **Order Preview Card** (with explicit Confirm / High-Value Confirm button), contextual chips.
3. **Right Side Panel (Tabs):**
   - **Cart:** items, quantities, price breakdown, delivery fee, ETA, allergen/diet safety badge, +/-/remove controls.
   - **Orders:** live 5-step status timeline updated over SSE + Cancel button.
   - **Browse:** compact filterable view of seeded restaurants & menus showing open/closed pills.
4. **MCP Connect Modal:** `/mcp` URL, copyable Bearer token, and ready-to-paste config JSON for Cursor / Claude Desktop / MCP Inspector.
