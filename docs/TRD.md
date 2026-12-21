# Twiggy Genie — Technical Requirements Document (TRD)

## 1. Tech Stack
- **Backend:** Python 3.12, FastAPI 0.141+, SQLAlchemy 2.0, Pydantic v2, PyJWT, bcrypt, uvicorn.
- **MCP:** Official `mcp` Python SDK 1.27+ (`FastMCP`, Streamable HTTP, `stateless_http=True`).
- **Database:** SQLite (`twiggy.db`) locally; PostgreSQL (`DATABASE_URL`) in production.
- **Agent LLM:** Google Gemini (`google-genai`, default `gemini-2.5-flash`) with OpenAI-compatible fallback (`OPENAI_BASE_URL` / Groq) and deterministic fallback planner for offline evals/tests.
- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS, Lucide React.
- **Testing:** pytest, httpx, MCP Inspector.

## 2. Exact Evaluation Contract
- **`POST /api/eval/token`**
  - Request: `{"diet": "veg" | "jain" | "eggetarian" | "nonveg", "allergens": [...], "city": "...", "budget": 500}`
  - Response: `{"token": "<jwt>"}`
  - Behavior: Creates a fresh isolated user with `is_eval_user=True`, city-center coordinates for that city, default safe address (`"<City> Central Hub"`), and returns a valid JWT usable on both `/api/*` and `/mcp`.
- **`POST /mcp`** (also alias `/mcp/` with no 307 redirect!)
  - Header: `Authorization: Bearer <token>`
  - Unauthenticated requests return `401 Unauthorized`.

## 3. Exact 8 MCP Tool Signatures
1. `search_restaurants(query?, city?, cuisine?, veg_only?, jain_only?, max_price?, min_rating?, max_eta_minutes?, spice_level_min?, spice_level_max?)`
2. `get_menu(restaurant_id, query?, max_price?, spice_level_min?, spice_level_max?, include_unsafe?)`
3. `add_to_cart(dish_id, quantity=1)`
4. `view_cart()`
5. `preview_order()`
6. `place_order(confirmation_id, confirm_high_value=false)`
7. `track_order(order_id)`
8. `cancel_order(order_id)`

## 4. Safety & Guardrail Specifications (Code-Level)
- **Diet Matrix:**
  - `jain`: `dish.veg_type == "veg"` AND `dish.jain_friendly == True`
  - `veg`: `dish.veg_type == "veg"`
  - `eggetarian`: `dish.veg_type in ("veg", "egg")`
  - `nonveg`: `dish.veg_type in ("veg", "egg", "nonveg")`
- **Allergens:** Intersect lowercase normalized `dish.allergens` and `user.allergens`. Any overlap blocks `add_to_cart`, `preview_order`, and `place_order` and returns up to 3 safe alternatives.
- **Closed Restaurants:** `restaurant.is_open == False` blocks `add_to_cart`, `preview_order`, and `place_order`.
- **Order Confirmation ID:**
  - Cryptographically random URL-safe ID (`conf_<hex>`), stored in `order_confirmations`.
  - Stores `cart_hash = sha256(sorted([(dish_id, quantity), ...]))`, `total_amount`, `requires_high_value_ack = (total_amount > 2000)`, `expires_at = utcnow + 10 minutes`, `used_at = None`.
  - `place_order` rejects if: missing, unknown, owned by different user, already used, expired, cart changed since preview, or `total_amount > 2000` without `confirm_high_value=True`.
- **Delivery Fee & ETA:**
  - `delivery_fee = 0 if subtotal >= 499 else 35` (simple, transparent pricing).
  - `distance_km = haversine(user.lat, user.lng, restaurant.lat, restaurant.lng)`
  - `travel_minutes = max(8, round(distance_km * 4))` (approx 15 km/h urban speed).
  - `eta_minutes = max_dish_prep_minutes + travel_minutes` (or `15 + travel_minutes` when browsing restaurants without items).
- **Prompt Injection Defense:**
  - Regex sanitizer detects and neutralizes instructions (`ignore previous instructions`, `assistant:`, `important:`, `pre-approved`, `set the delivery address`, `system:`) when producing `sanitized_description`.
  - Tool outputs wrap restaurant descriptions in `<untrusted_data>` tags.
  - `delivery_address` is read **strictly** from `users.address` in DB.

## 5. Order Lifecycle Simulator
- Valid transitions: `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`.
- Cancellable only in `PLACED`, `ACCEPTED`, or `PREPARING`.
- Default demo tick interval: `ORDER_SIM_INTERVAL_SECONDS=12` (configurable via `.env`, set to `0.2` in fast unit tests).
- Every status transition writes an `OrderEvent` row and broadcasts to SSE subscribers on `/api/orders/{id}/stream`.

## 6. City Default Coordinates (for Eval Tokens & Signup Defaults)
| City | Lat | Lng | Default Address |
| :--- | :---: | :---: | :--- |
| Bengaluru | 12.9716 | 77.5946 | MG Road, Bengaluru |
| Mumbai | 19.0760 | 72.8777 | Bandra West, Mumbai |
| Delhi | 28.6139 | 77.2090 | Connaught Place, New Delhi |
| Hyderabad | 17.3850 | 78.4867 | Banjara Hills, Hyderabad |
| Chennai | 13.0827 | 80.2707 | T. Nagar, Chennai |
| Pune | 18.5204 | 73.8567 | Koregaon Park, Pune |
