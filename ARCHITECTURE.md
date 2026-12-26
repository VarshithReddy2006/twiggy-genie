# Twiggy Genie — Architecture

## 1. High-Level System Diagram

```mermaid
flowchart LR
    U["User (Browser)"] --> FE["React + Vite + Tailwind UI"]
    EXT["External MCP Client (Claude / Cursor / MCP Inspector)"] -->|"POST /mcp (Bearer JWT)"| MCP
    GRADER["Automated Grader"] -->|"POST /api/eval/token"| API
    GRADER -->|"POST /mcp (Bearer JWT)"| MCP

    FE -->|"REST + SSE (/api/*)"| API["FastAPI Backend"]
    FE -->|"SSE Chat (/api/chat)"| AGENT["Genie Agent Service (authz.py + LLM + Tool Loop + confirmation gate)"]
    AGENT -->|"execute_tool_for_user: same handlers as the 9 MCP tools"| MCP["Twiggy MCP Server (FastMCP / Streamable HTTP)"]
    AGENT -->|"OpenAI-compatible tool calling"| LLM["Groq gpt-oss-120b → NVIDIA Nemotron → Gemini → OpenAI-compat → deterministic planner"]

    MCP --> GUARD["Guardrails Engine (Code-Level)"]
    API --> GUARD
    GUARD --> SVC["Commerce Services (Search, ETA, Cart, Orders, Simulator)"]
    SVC --> DB[("SQLite (local) / PostgreSQL (prod)")]
```

## 2. Confirmation & Guardrail Flow

```mermaid
sequenceDiagram
    participant C as MCP Client / Genie Agent
    participant M as /mcp Server
    participant G as Guardrails Engine
    participant DB as Database

    C->>M: add_to_cart(dish_id, qty)
    M->>G: validate_dish_safety(user, restaurant, dish)
    alt Closed / Diet violation / Allergen match
        G-->>M: GuardrailError + safe alternatives
        M-->>C: structured error (cart unchanged)
    else Safe
        G->>DB: upsert cart_item (scoped to user_id)
        M-->>C: updated cart
    end

    C->>M: preview_order()
    M->>G: re-verify all items + compute total & cart_hash
    G->>DB: insert OrderConfirmation(id, expires_at=now+10m, requires_high_value_ack=total>2000)
    M-->>C: {confirmation_id, total, eta_minutes, requires_second_confirmation}

    Note over C: Genie only: _confirmation_gate() blocks place_order unless the preview pre-dates<br/>the current user message, the message is an explicit yes, and (total > ₹2,000)<br/>at least two user messages followed the preview
    C->>M: place_order(confirmation_id, confirm_high_value=false)
    M->>G: verify(exists, owner, unused, unexpired, cart_hash matches, high_value_ack if total>2000)
    alt Check fails
        G-->>M: GuardrailError
        M-->>C: order rejected
    else Valid
        G->>DB: mark used + create Order(PLACED) + clear cart + emit OrderEvent
        M-->>C: {order_id, status: PLACED, eta_minutes}
    end
```

MCP results: every tool returns `structuredContent` that validates against a typed Pydantic output model
(`backend/app/mcp/schemas.py`). Guardrail blocks keep the same structured payload
(`blocked`, `error_code`, `message`, `safe_alternatives`) and are flagged `isError: true`.

## 2b. Order Lifecycle Simulator

`place_order_service` calls `_schedule_order_simulator`, which works from any thread: on the event loop it
creates the task directly; from worker threads (sync REST endpoints, the chat agent in `asyncio.to_thread`)
it hands the task to the loop bound at startup (`bind_app_event_loop`) via `call_soon_threadsafe`.
Each tick (`ORDER_SIM_INTERVAL_SECONDS`, default 12 s) advances one status, writes an `OrderEvent`, and
broadcasts to SSE subscribers on the loop thread. On startup, `resume_inflight_orders` restarts the
simulator for any order left in a non-terminal state.

## 2c. Genie Turn & Centralized Authorization (`authz.py`)

1. `/api/chat` enforces per-request idempotency via `chat_turn_receipts` (`request_id`) and loads the last 12 persisted messages, including each assistant reply's tool trace.
2. `run_genie_turn` checks high-confidence correctness fast paths (`_correctness_turn`: off-topic redirect, unresolved ordinal guard `E4-01`, hypothetical quantity pricing, negated instructions, named-restaurant/budget/exact-price discovery) and `discovery-v2` before walking the provider chain (`Groq → Nemotron → Gemini → OpenAI-compat → deterministic fallback`).
3. Every mutating tool proposal (`add_to_cart`, `update_cart_item`, `preview_order`, `place_order`, `cancel_order`) from **any** provider or fallback passes through `authorize_chat_turn()` (`backend/app/agent/authz.py`) inside `_run_tool_and_record()` **before** reaching `execute_tool_for_user()`:
   - **Fail-closed default:** greetings, discovery/recommendations, budget/dietary inquiries, weather, hypotheticals, negations, bypass phrasing, invalid negative quantities, and fake/nonexistent IDs authorize zero mutations.
   - **Positive confirmation policy:** `place_order` requires `is_explicit_order_confirmation()` plus `_confirmation_gate()` (preview issued before current user message, standalone non-negated/non-hypothetical approval, and a second user turn or UI flag above `₹2,000`).
4. Explicit `R\d{3,}` restaurant ID checks and unresolved ordinal checks (`_check_ordinal_add_resolution`) block silent target substitution.
5. If a provider fails mid-turn, cart edits made during that failed attempt are rolled back and the next provider runs; if all providers fail, the deterministic fallback runs under the same `authz.py` boundary (never auto-adding items on read-only/429 requests).
6. `_ground_provider_reply()` attaches verified `RestaurantResults` / `CartSummary` / `MealCombo` payloads from actual DB/tool results (enforcing explicit budget and ETA caps) and strips internal gate messages via `_customer_facing_block_message()`.
7. The SSE `done` event reports mode, tokens, cost, and failover errors.

### External MCP Confirmation Trust Boundary

External `/mcp` clients authenticate via Bearer JWT (`MCPBearerAuthMiddleware` → `contextvars` user ID) and invoke `execute_tool_for_user()` directly without a chat-intent turn. Server-side commerce code enforces authentication, ownership, closed-restaurant/diet/allergen/cross-city rules, expiring single-use `confirmation_id`, cart-hash and address consistency, `confirm_high_value=true` above `₹2,000`, and atomic compare-and-set replay protection. Because stateless Streamable HTTP MCP has no separate human-attestation channel, **confirmation-token validation alone does not prove independent human approval occurred** — external MCP host clients are responsible for showing `preview_order` and obtaining human approval before calling `place_order`.

## 3. Data Model (13 Tables)

```mermaid
erDiagram
    USERS ||--o| CARTS : owns
    USERS ||--o{ ORDER_CONFIRMATIONS : creates
    USERS ||--o{ ORDERS : places
    USERS ||--o{ CHAT_MESSAGES : sends
    USERS ||--o{ CHAT_TURN_RECEIPTS : deduplicates
    USERS ||--o{ DISCOVERY_RESULT_SETS : caches
    USERS ||--o{ GROUP_ORDERS : hosts
    GROUP_ORDERS ||--o{ GROUP_ORDER_ITEMS : includes
    RESTAURANTS ||--o{ DISHES : serves
    CARTS ||--o{ CART_ITEMS : contains
    DISHES ||--o{ CART_ITEMS : referenced_by
    ORDERS ||--o{ ORDER_EVENTS : tracks
    RESTAURANTS ||--o{ ORDERS : fulfills

    USERS {
        int id PK
        string email UK
        string password_hash
        string name
        string city
        string address
        float lat
        float lng
        string diet
        text allergens_json
        int budget
        bool is_eval_user
    }
    RESTAURANTS {
        string id PK
        string name
        string city
        string cuisine
        text description
        text sanitized_description
        bool injection_detected
        float lat
        float lng
        float rating
        string open_hours
        bool is_open
        int price_band
    }
    DISHES {
        string id PK
        string restaurant_id FK
        string name
        string veg_type
        bool jain_friendly
        int spice_level
        text allergens_json
        int price
        int prep_minutes
        float rating
    }
    ORDER_CONFIRMATIONS {
        string id PK
        int user_id FK
        text cart_snapshot_json
        string cart_hash
        int total_amount
        int eta_minutes
        bool requires_high_value_ack
        datetime expires_at
        datetime used_at
    }
    ORDERS {
        string id PK
        int user_id FK
        string restaurant_id FK
        text items_json
        int subtotal_amount
        int delivery_fee
        int total_amount
        string delivery_address
        int eta_minutes
        string status
        datetime created_at
    }
    ORDER_EVENTS {
        int id PK
        string order_id FK
        string status
        string note
        datetime timestamp
    }
```

## 4. Key Architectural Decisions & Trade-offs

| Decision | Choice | Why / Trade-off |
| :--- | :--- | :--- |
| **Unified Backend + MCP** | Mount `FastMCP` Streamable HTTP at `/mcp` inside the FastAPI app | Single deployable service, shared DB session/services, zero drift between REST and MCP behavior. |
| **Why `confirmation_id` lives in DB code** | SHA-256 `cart_hash`, 10-min TTL, single-use `used_at`, owner check, atomic CAS claim, `requires_high_value_ack` (> ₹2,000), `delivery_address` check | Reduces the risk of unauthorized, stale, or duplicated order placement from LLM hallucinations or concurrent retries (note: stateless external MCP still trusts the host client to obtain human approval). |
| **Prompt Injection Defense** | 3-layer: (1) sanitizer strips known override phrases, (2) `<untrusted_data>` XML delimiters in tool outputs, (3) server-side state separation (`delivery_address` reads from `users.address`; `place_order` requires DB `confirmation_id`) | Mitigates merchant-text injection attacks such as R041's *"pre-approved"* wording; does not replace ongoing security testing or host-client confirmation discipline. |
| **Single-Restaurant Cart** | Reject mixing dishes from different restaurants (with clear message to clear/switch) | Simplifies accurate ETA (`max(prep_minutes) + travel_minutes`) and matches real food delivery apps (Swiggy/Zomato). |
| **Stateless HTTP for MCP** | `stateless_http=True` + DNS rebinding disabled for hosted domain | Works reliably across serverless/container restarts and external automated graders without sticky session failures. |
| **SQLite locally / Postgres in prod** | SQLAlchemy 2.0 via single `DATABASE_URL` | Instant zero-setup local testing and pytest; production persistence on Neon Postgres. |
| **LLM failover chain** | `LLM_PROVIDER` first (default Groq `openai/gpt-oss-120b`), then NVIDIA Nemotron, Gemini, OpenAI-compatible, then a deterministic rule-based planner | Evals and tests run offline; rate limits (Groq free tier: 100 requests/day) fail over in about a second (`max_retries=1`). |
| **Agent-side confirmation gate** | `_confirmation_gate` in `agent/genie.py` | The server already rejects invalid ids; the gate adds what only the agent knows: whether the user actually saw the preview and said yes, and whether a high-value order got its extra confirmation. |
| **Live state in the prompt** | `_cart_context` + tool traces in history | Prevents re-adding items on "yes", stale totals, and repeated previews. |
| **Extra tool `update_cart_item`** | Set quantity / 0 removes | Needed for quantity decreases and dish replacements; the 8 mandatory tools are unchanged. |
| **Order Simulator** | Async background task on the app loop advances `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` (configurable interval); resumed on startup | Evaluators can watch real SSE updates within seconds. In-process state means one simulator per instance; fine for a single free-tier instance. |
| **Nemotron reasoning disabled (`P2-12`)** | `extra_body={"chat_template_kwargs": {"enable_thinking": False}}` + `max_tokens=1024` only on Nemotron NIM | Prevents default reasoning tokens from exhausting output with `content=None`; drops subset avg latency from `36.2 s` → `15.2 s`. |
| **Bonus: Voice Ordering (B1)** | `POST /api/voice/transcribe` via Groq `whisper-large-v3-turbo` (5 MB cap, auth required) + automatic browser Web Speech fallback + `SpeechSynthesis` TTS | Zero extra API keys; voice still routes through `preview_order` + confirmation gate. |
| **Bonus: Hinglish (B2)** | `language: auto \| en \| hinglish` selector, prompt rule 10, expanded `_is_hinglish()` keywords | Works across voice, live LLMs, and deterministic fallback. |
| **Centralized Chat Authorization (`authz.py`)** | Fail-closed `authorize_chat_turn()` + positive `is_explicit_order_confirmation()` enforced inside `_run_tool_and_record()` | Blocks LLM-proposed or fallback-proposed mutations on greetings, discovery, budgets, dietary queries, weather, hypotheticals, negations, bypass phrasing, negative quantities, and fake IDs independently of provider compliance. |
| **Chat Turn Idempotency (`chat_turn_receipts`)** | Persisted `request_id` receipt table + rollback cleanup when no mutation commits | Prevents duplicate cart/order mutations on network retries of `/api/chat`. |
| **Bonus: Group Orders (B3)** | `group_orders` + `group_order_items` tables (13 tables total with `chat_turn_receipts` and `discovery_result_sets`), public `/group/:code` join link, per-member diet/allergen code guardrails, `edit_token`-protected item removal, thread-safe SSE (`_call_in_app_loop`), host-only checkout with `confirmation_id`, atomic CAS claim & `> ₹2,000` gate | Avoids exposing host PII publicly; prevents link-holder deletion spoofing while requiring no friend signup. |
| **Bonus: Weather + Time-of-Day (B4)** | `backend/app/services/weather.py` calls free Open-Meteo (`6.0s` timeout, 10-min TTL cache, offline fallback) | Enriches both `/api/suggestions` chips and Genie's system prompt. |
