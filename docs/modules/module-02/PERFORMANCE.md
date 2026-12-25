# Module 02 — Performance Benchmarks

Measured locally on an isolated seeded SQLite DB (120 restaurants, 3,000 dishes, zero LLM calls) via [`docs/modules/module-02/tools/bench_module02.py`](./tools/bench_module02.py).

| Operation | Samples (`n`) | Median | P95 | Min | Max |
|---|---:|---:|---:|---:|---:|
| `discover_restaurants` service (no persist) | 25 | **15.64 ms** | **20.57 ms** | 13.16 ms | 132.83 ms |
| `POST /api/discovery/restaurants` (incl. DB persist) | 25 | **115.09 ms** | **251.99 ms** | 29.47 ms | 294.92 ms |
| `PATCH /api/discovery/results/{id}` (re-sort live DB) | 25 | **36.49 ms** | **76.74 ms** | 28.34 ms | 200.74 ms |
| `POST /api/discovery/compare` (live DB re-validation) | 25 | **5.11 ms** | **7.30 ms** | 4.29 ms | 7.75 ms |

- **Catalog DB queries per search:** **`2`** (bulk `restaurants` + bulk `dishes` via `IN (...)`; N+1 eliminated in both `restaurants.py` and `search_restaurants_service`).
- **Warm target:** `<500 ms` — **met comfortably across all endpoints** (`P95 <= 252 ms`).
- **Client render latency (first card tap → structured restaurant results visible):** `~503 ms` end-to-end in headless Edge (including network round-trip, chat persistence, and image mount).
