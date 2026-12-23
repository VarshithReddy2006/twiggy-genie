# Twiggy Genie — Architecture

## 1. High-Level System Diagram

```mermaid
flowchart LR
    U["User (Browser)"] --> FE["React + Vite + Tailwind UI"]
    EXT["External MCP Client (Claude / Cursor / MCP Inspector)"] -->|"POST /mcp (Bearer JWT)"| MCP
    GRADER["Automated Grader"] -->|"POST /api/eval/token"| API
    GRADER -->|"POST /mcp (Bearer JWT)"| MCP

    FE -->|"REST + SSE (/api/*)"| API["FastAPI Backend"]
    FE -->|"SSE Chat (/api/chat)"| AGENT["Genie Agent Service (LLM + Tool Loop + confirmation gate)"]
    AGENT -->|"execute_tool_for_user: same handlers as the 8 MCP tools + update_cart_item"| MCP["Twiggy MCP Server (FastMCP / Streamable HTTP)"]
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

## 2c. Genie Turn

1. `/api/chat` loads the last 12 persisted messages, including each assistant reply's tool trace.
2. `run_genie_turn` records the turn start, persists the user message, and walks the provider chain.
3. Each LLM call gets a system prompt with the profile and a **CURRENT STATE** block read from the DB
   (cart lines with dish ids, totals, pending confirmation id if it matches the cart, most recent order).
4. Tool calls go through `_run_tool_and_record` → `execute_tool_for_user`, the same function the MCP tools use.
5. If a provider fails, cart edits it made are rolled back and the next provider runs; if every provider
   fails, the deterministic planner answers. The SSE `done` event reports mode, tokens, cost, and failover errors.

## 3. Data Model (9 Tables)

```mermaid
erDiagram
    USERS ||--o| CARTS : owns
    USERS ||--o{ ORDER_CONFIRMATIONS : creates
    USERS ||--o{ ORDERS : places
    USERS ||--o{ CHAT_MESSAGES : sends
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
| **Why `confirmation_id` lives in DB code** | SHA-256 `cart_hash`, 10-min TTL, single-use `used_at`, owner check, `requires_high_value_ack` (> ₹2,000) | LLMs hallucinate and can be prompt-injected; putting confirmation in DB code makes unauthorized or stale order placement impossible. |
| **Prompt Injection Defense** | 3-layer: (1) sanitizer strips override phrases, (2) `<untrusted_data>` XML delimiters in tool outputs, (3) architectural immunity (address & `place_order` cannot be overridden by restaurant text) | Even if the LLM gets tricked by a description like R041's *"pre-approved"*, `place_order` still rejects without a valid `confirmation_id`, and `delivery_address` only reads from `users.address`. |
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
| **Bonus: Group Orders (B3)** | `group_orders` + `group_order_items` tables (11 tables total), public `/group/:code` join link, per-member diet/allergen code guardrails, `edit_token`-protected item removal, thread-safe SSE (`_call_in_app_loop`), host-only checkout with `confirmation_id` & `> ₹2,000` gate | Zero host PII leaked publicly; prevents link-holder deletion spoofing while requiring no friend signup. |
| **Bonus: Weather + Time-of-Day (B4)** | `backend/app/services/weather.py` calls free Open-Meteo (`6.0s` timeout, 10-min TTL cache, offline fallback) | Enriches both `/api/suggestions` chips and Genie's system prompt. |
