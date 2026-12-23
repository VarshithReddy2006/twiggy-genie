# Module 01 — Test Results & Performance

Measured 2026-12-23 against isolated SQLite DBs under `docs/modules/module-01/evidence/` (`twiggy.db` never touched).

## Before vs After

| Check | Baseline (before Module 01) | After Module 01 | Evidence |
|---|---|---|---|
| `pytest` full suite | 60/60 pass (80.04s) | **192/192 pass** (169/169 non-image + 23/23 `test_discovery_images.py` after updating `FakeProvider` mock IDs/`0.8s` spacing; 2 pre-existing warnings) | `evidence/final_pytest.txt` + task log |
| Frontend build (`tsc -b && vite build`) | pass (`229.84 kB` JS, `26.78 kB` CSS) | **pass** (`259.16 kB` JS / `74.74 kB` gzip, `34.24 kB` CSS / `6.43 kB` gzip, `7.73s`; **`46` WebP files / `3.23 MB`** in `dist/food/`) | `evidence/final_frontend_build.txt` |
| Metadata drift check (`build_food_metadata.py --check`) | n/a | **pass** (`food_metadata.json is up to date`) | task log |
| Wikimedia enrichment + contact sheet | n/a | **46/46 `ready` (`100.0%`)**, `0` missing, `0` `needs_review`, `3.23 MB` total, avg `71.9 KB`, max `146.9 KB`, all CC/CC0 | `evidence/image_enrichment_report.json`, `screenshots/contact_sheet.png` |
| Official MCP client audit (with `--db`) | 49/49 | **49/49** | `evidence/final_mcp.json` |
| Official 40-intent fallback evals | 40/40 (0 violations, avg 322.7ms, P95 1772.2ms) | **40/40** (0 violations, avg 326.1ms, P95 1687.3ms) | `evidence/final_eval_fallback.json` |
| Existing frontend E2E regression (`ENABLE_PERSONALIZED_DISCOVERY=false`) | 13/13 | **13/13** (0 console errors) | `evidence/final_frontend_e2e.json` |
| Module 01 Discovery E2E (`discovery_e2e.cjs`) | n/a | **25/25 pass** (incl. real `760x570` `/food/*.webp` checks, Image Credits modal open/Esc, broken-image fallback, 0 console errors) | `screenshots/final/discovery_e2e_results.json` |
| Legacy rollback check (`discovery_e2e.cjs legacy`) | n/a | **4/4 pass** (0 console errors, 0 failed requests) | `screenshots/final/legacy_results.json` |
| Official 40-intent live LLM evals | not re-run (Groq RPD limit) | **not re-run** (Module 01 adds 0 LLM calls and does not modify agent loop) | — |

## Discovery API Performance (`evidence/final_latency.json`)

Measured against local `uvicorn` (`audit/tests/serve.py --port 8000 --no-llm`) with SQLite:
- **Cold `GET /api/discovery/home` (first run with live Open-Meteo TLS fetch):** `1,969.63 ms` HTTP / `1,466.5 ms` server (`weather_present: true`)
- **Subsequent cold user call (Open-Meteo cached):** `488.0 ms` HTTP / `48.1 ms` server
- **Warm keep-alive HTTP (20 runs, realistic browser connection):**
  - Min: **`21.16 ms`**
  - Median: **`24.57 ms`** (target `<500 ms` met)
  - P95: **`39.10 ms`**
  - Max: **`178.28 ms`**
- **Warm server-side `generated_ms` (20 runs):**
  - Median: **`18.25 ms`**
  - P95: **`31.80 ms`**
- **Headers verified:** `Cache-Control: private, no-store`, `Server-Timing: discovery;dur=...`
- **Explore + `My usual` smoke checks:** `explore_status: 200`, `cart_after_explore: 0`, `usual_order_status: 200`, `usual_button_visible_after_order: true`, `usual_revalidated_count: 1`, `usual_dish_match: true`.

## Browser Screenshots & Layout Audit (`screenshots/final/`)

Captured via Playwright + Microsoft Edge at all 4 required viewports (plus interactive states). Visual inspection caught a CSS Grid `min-w-0` clipping bug on `390px` and `768px` where the chat column expanded past the viewport; fixed in `frontend/src/App.tsx` and re-verified with DOM bounds assertions (`sendRight <= vw`, `mainRight <= vw`, `docOverflow === false`):

| Viewport | Screenshot | `vw` | `mainRight` | `sendRight` | Overflow |
|---|---|---:|---:|---:|---|
| 390×844 mobile | `screenshots/final/discovery_390.png` | 390 | 390 | 378 | None |
| 768×1024 tablet | `screenshots/final/discovery_768.png` | 768 | 768 | 736 | None |
| 1366×900 laptop | `screenshots/final/discovery_1366.png` | 1366 | 976 | 872 | None |
| 1920×1080 desktop | `screenshots/final/discovery_1920.png` | 1920 | 1530 | 1149 | None |
| Hinglish (1366×900) | `screenshots/final/discovery_hinglish_1366.png` | — | — | — | `"Good evening, Varshith!"` / `"Aaj raat ke khaane ke liye kuch ideas:"` |
| Quick action: Quick (1366×900) | `screenshots/final/discovery_quick_1366.png` | — | — | — | Sorted ascending by ETA (`~22`–`~33 min`) |
| Explore card (1366×900) | `screenshots/final/discovery_explore_1366.png` | — | — | — | `1 MCP tool call` (`search_restaurants`), 4 options, cart stays `0` |
| Legacy rollback (1366×900) | `screenshots/final/discovery_legacy_1366.png` | — | — | — | Legacy welcome restored with flag `false` |

## Defects Found & Fixed During Verification
1. **Mobile/tablet grid overflow clipping (`390px` / `768px`):** `<main>` lacked `min-w-0` inside CSS Grid, allowing the horizontal carousel to push the composer and disclaimer past the right edge (hidden behind root `overflow-hidden`). Fixed via `grid-cols-1 lg:grid-cols-[minmax(0,1fr)_390px]` and `min-w-0 overflow-hidden` on `<main>`.
2. **Card row vertical alignment (`1366px`):** 2-line titles like `Veg Thali (Coastal)` shifted rows beneath relative to 1-line cards. Fixed with `lg:min-h-[2.625rem]` and `line-clamp-2`.
3. **Silent error on quick-action refresh failure:** Added inline `actionError` alert when a quick-action refetch fails after initial load.
4. **Profile name update refresh & image URL state reset:** Added `user.name` to `refreshKey` (and wired `refreshKey` on compact discovery), and reset `loaded`/`failed` state in `FoodImage` on `image.image_url` change.

## Remaining Non-Blocking Notes / Limitations
- Real food photos are **46/46 enriched and verified** from Wikimedia Commons (`3.23 MB` total, `CC0`/`CC BY`/`CC BY-SA`, local `/food/*.webp`). Zero external image requests occur at runtime.
- `discovery_credits_1366.png` verifies the accessible `Image Credits & Licenses` modal opens, displays licenses/creators/source links/modifications, and closes on `Escape`.
- `fruit-custard` (home steel bowl) and `schezwan-fried-rice` (`720x540` close-up) are accurate and clean, though optional editorial upgrades could be swapped anytime via `--pick`.
- `390px` top header is horizontally scrollable (`overflow-x-auto`); logout icon sits right at the edge on narrow phones.
- After tapping a food card in `discovery_explore_1366.png`, auto-scroll lands so the top of the user bubble sits partly behind the sticky weather strip while the assistant reply + options card are fully visible.
- Live LLM evals were not re-run in this session due to Groq's ~100 req/day free-tier cap (Module 01 makes 0 LLM calls).
- Pre-existing stale preview processes on ports `5173`/`8011` from an earlier run were left untouched; all final checks ran cleanly on fresh ports `5183` → `8000`.
- Two benign pre-existing pytest warnings remain (`StarletteDeprecationWarning` on `TestClient` and `pydantic_settings` `lifespan` forward-ref).
