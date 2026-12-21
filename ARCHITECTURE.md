# Twiggy Genie — Architecture

## 1. High-Level System Diagram

```mermaid
flowchart LR
    U["User (Browser)"] --> FE["React + Vite + Tailwind UI"]
    EXT["External MCP Client (Claude / Cursor / MCP Inspector)"] -->|"POST /mcp (Bearer JWT)"| MCP
    GRADER["Automated Grader"] -->|"POST /api/eval/token"| API
    GRADER -->|"POST /mcp (Bearer JWT)"| MCP

    FE -->|"REST + SSE (/api/*)"| API["FastAPI Backend"]
    FE -->|"SSE Chat (/api/chat)"| AGENT["Genie Agent Service (LLM + Tool Loop)"]
    AGENT -->|"Same 8 MCP Tool Functions"| MCP["Twiggy MCP Server (FastMCP / Streamable HTTP)"]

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
| **Deterministic Fallback Agent** | Gemini tool-calling primary, optional OpenAI-compatible/Groq fallback, plus deterministic rule-based planner if no API key is configured | Ensures evals & tests run cleanly offline and never crash due to rate limits. |
| **Order Simulator** | Async background task advances `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` (configurable interval) | Lets evaluators actually watch real SSE updates in chat and tracker within seconds instead of waiting 30 minutes. |
