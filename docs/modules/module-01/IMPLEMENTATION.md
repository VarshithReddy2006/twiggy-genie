# Module 01 — Implementation Summary

**Module:** Personalised Visual Food Discovery
**Status:** Complete locally (no LLM calls, no vector DB, no ML training, no changes to `data/`)
**Feature flag:** `ENABLE_PERSONALIZED_DISCOVERY=true` (default `true`; set `false` to restore legacy welcome screen)

## Architecture Changes

Module 01 adds an independent, deterministic discovery layer alongside the existing Genie agent and MCP server. Existing auth, commerce APIs, MCP tool names (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`, `update_cart_item`), guardrails, voice, Hinglish, group orders, weather, and order simulator remain unchanged.

- **No LLM calls** during discovery home loading, quick actions, or tapping a food card.
- **No external image API calls** at runtime; enrichment is strictly offline via CLI.
- **No vector DB or model training**; all metadata and ranking are deterministic rules over the official dataset and SQL DB.
- **Authoritative safety:** `check_dish_safety` from `backend/app/services/guardrails.py` is the single diet/allergen gate; generated metadata is never authoritative for diet or allergen safety.

## Files Created

### Backend (`backend/app/discovery/` & `backend/app/routers/`)
- `backend/app/discovery/__init__.py`
- `backend/app/discovery/taxonomy.py` — Versioned taxonomy (`2026.12.23-2`), 27 defined categories (26 used by dataset), deterministic regex rules, `IMAGE_VARIANT_OF`, `IMAGE_QUERY_HINTS`, `NONVEG_WORDS`/`EGG_WORDS` image filters; no invented nutrition/health labels.
- `backend/app/discovery/metadata.py` — Read-only in-memory cached loader for `food_metadata.json` with SHA-256 dataset fingerprint & version drift fallback rebuild.
- `backend/app/discovery/data/food_metadata.json` — Deterministic metadata for all 3,000 dishes (`1,384,965` bytes, 1 dish/line).
- `backend/app/discovery/data/image_overrides.json` — Manual override file (categories, blocked entries, verified exact dish photos) requiring no code change.
- `backend/app/discovery/images.py` — Provider abstraction (`ImageProvider` protocol, `WikimediaCommonsProvider` default, `PexelsProvider` optional), strict CC/Public Domain license verification, local `/food/*.webp` + HTTPS host allowlist (`DISCOVERY_IMAGE_HOSTS`, default `images.pexels.com,upload.wikimedia.org,thumb.wikimedia.org`), HTTPS-only attribution/license links, candidate safety judge, 5-level resolution hierarchy (`exact` → `representative` → `variant` → `category` → `placeholder`), strict DB `veg_type` equality check, and `all_image_credits()`.
- `backend/app/discovery/meal_slots.py` — Configurable 7-slot classifier in `Asia/Kolkata` (`ZoneInfo("Asia/Kolkata")` with fixed `+05:30` fallback), `DISCOVERY_MEAL_SLOTS` env override, midnight wraparound support.
- `backend/app/discovery/context.py` — Builds `DiscoveryContext` reusing profile, cart, order history (`Order`), and existing Open-Meteo `get_city_weather` (10-min cache, `1.5s` timeout, `60s` negative failure cache). Marks `location_precision` as `"city"` (approximate) vs `"address"`.
- `backend/app/discovery/greeting.py` — Template-based EN/Hinglish greetings using user's first name (ignoring generic names like `Twiggy User` / `Eval User ...`), time of day, and optional weather (omits weather when unavailable).
- `backend/app/discovery/recommender.py` — Hard-filtering (`city`, `is_open`, `check_dish_safety`, optional `max_total`/`max_eta`/`min_spice`), configurable soft ranking (`DISCOVERY_WEIGHTS`: `preference 0.25`, `meal_time 0.20`, `rating 0.15`, `eta 0.15`, `budget 0.10`, `history 0.10`, `weather 0.05`) with unavailable optional components dropped and weights renormalized, greedy category diversity (4–5 distinct categories), single-offer real pricing (`item_price`, `delivery_fee`, `estimated_total`, `eta_minutes` all from one `(dish, restaurant)`), factual explainability only, and `usual_suggestions` revalidation.
- `backend/app/discovery/schemas.py` — Typed Pydantic response/request models (`DiscoveryHomeOut`, `ExploreRequest`, `ExploreOut`, etc.).
- `backend/app/discovery/service.py` — `discovery_home()` and `explore_category()` (reuses `execute_tool_for_user(..., "search_restaurants", ...)` + code-level safety recheck, persists `ChatMessage` + tool trace, never adds to cart or orders).
- `backend/app/routers/discovery.py` — Authenticated `GET /api/discovery/home` and `POST /api/discovery/explore` (`Cache-Control: private, no-store`, `Server-Timing`) plus public `GET /api/discovery/credits` (`Cache-Control: public, max-age=300`).

### Scripts
- `scripts/build_food_metadata.py` — Repeatable, idempotent metadata generator + dataset analysis (`--check` CI drift mode).
- `scripts/enrich_food_images.py` — Offline image enrichment CLI (`--provider wikimedia|pexels`, `--dry-run`, `--limit`, `--category`, `--missing-only`, `--refresh`, `--pick`, `--contact-sheet`, `--report`, `--min-interval`), multi-candidate scoring, 4:3 center crop + Lanczos resize + WebP optimization (`<=760x570`, target `<150 KB`), bounded retry backoff (incl. `cirrussearch-too-busy-error`), atomic manifest writes, duplicate-photo prevention, and contact-sheet generator.

### Frontend (`frontend/src/components/discovery/`)
- `DiscoveryWelcome.tsx` — Fetches `/api/discovery/home`, handles loading/ready/failed fallback, quick-action error banner (`actionError`), feature-flag-off fallback to `legacyWelcome`, notices, attribution link, and compact mode for reopening discovery during chat.
- `ContextHeader.tsx` — Shows city, `Asia/Kolkata` local time + meal slot, and optional weather.
- `FoodSuggestionStrip.tsx` — Snap-scrolling horizontal carousel on mobile/tablet; 4–5 column grid on desktop (`lg:`).
- `FoodSuggestionItem.tsx` — Card with fixed 4:3 image, title (`lg:min-h-[2.625rem]` for row alignment), representative `item_price`, ETA (approximate `~` when city-centre default), diet mark (Veg / Jain / Egg / Non-veg), restaurant name, total incl. delivery fee, factual reason, and separately labelled category `starting_price`.
- `FoodImage.tsx` — Host allowlist (`VITE_IMAGE_HOSTS`), lazy loading, fixed 4:3 aspect ratio, skeleton pulse, `onError` placeholder fallback, state reset on URL change, illustrative badge, and diet-safe icon fallback (blocks `drumstick`/`fish` icons for non-`nonveg` dishes).
- `DiscoveryQuickActions.tsx` — Pills for `My usual` (only when history exists), `Something spicy`, `Under ₹150`, `Something quick`, `Surprise me`, `Explore more`.
- `DiscoverySkeleton.tsx` — Loading skeleton matching desktop/mobile layout.
- `DiscoveryEmptyState.tsx` — Honest empty state with reset button and note that chat remains available.
- `ImageCreditsModal.tsx` — Accessible `role="dialog"` modal (`aria-modal`, Escape-to-close, focus on close button) listing all 46 photos with thumbnails, diet badges, creator links, license links, Wikimedia Commons source links, and modification disclosures.
- `frontend/public/food/*.webp` — 46 optimized local WebP food photographs (`3.23 MB` total, avg `71.9 KB`, max `146.9 KB`), copied verbatim into `frontend/dist/food/` by Vite.
- `backend/app/discovery/data/image_manifest.json` — Complete manifest containing category, local path, source URL, creator, license, license URL, attribution text, modifications, dimensions, file size, and verification status.

### Tests & Verification Tools
- `tests/test_discovery_slots.py` — Meal slots, midnight wraparound, IST vs UTC, config override/fallback, EN/Hinglish greetings, weather omission.
- `tests/test_discovery_images.py` — Official dataset SHA-256 check, metadata freshness/completeness, diet separation, no nutrition claims, 5-level image hierarchy, URL/host/attribution safety, corrupt manifest, candidate judging, enrichment idempotency/resume/backoff/401-stop/dry-run/dedupe/no-key exit.
- `tests/test_discovery_recommender.py` — Independent ground-truth safety across all 6 cities × 9 profiles × 5 actions, exact eligibility parity, single-offer pricing/ETA, delivery fee boundary (`₹498`/`₹499`), budget cap incl. fee, spicy/quick, diversity, safety never relaxed, explore_more/surprise, closed restaurants, missing city, meal-time ranking shift, weather missing vs rainy, score renormalization, `My usual` revalidation & hidden when empty.
- `tests/test_discovery_api.py` — Auth (`401`), response shape & headers, user isolation, no-LLM assertion, all 6 quick actions, validation (`422`/`404`), Hinglish, feature flag off, explore tool trace & cart unchanged, guarded add, follow-up chat continuation, warm latency `<500ms`.
- `docs/modules/module-01/tools/discovery_e2e.cjs` — Playwright E2E + 4-viewport bounds check (`390`, `768`, `1366`, `1920`) + Hinglish + quick actions + explore + Compass toggle + explicit Add + broken-image fallback + legacy rollback mode.

## Files Modified (Module 01)
*(Pre-existing uncommitted audit/hardening edits were preserved untouched.)*
- `backend/app/config.py` — Added `ENABLE_PERSONALIZED_DISCOVERY`.
- `backend/app/main.py` — Registered `discovery_router`.
- `frontend/src/types.ts` — Added Module 01 discovery types and `ChatMsg.exploreOptions`.
- `frontend/src/api.ts` — Added `api.discoveryHome()` and `api.discoveryExplore()`.
- `frontend/src/App.tsx` — Integrated `DiscoveryWelcome` on empty chat + `Compass` toggle for compact discovery during active chat + `ExploreOptionsCard` + guarded `handleAddOption` + `legacyWelcome` fallback + `min-w-0` grid/flex overflow fix for mobile/tablet composer + `user.name` in `refreshKey`.
- `.env.example`, `frontend/.env.example`, `render.yaml` — Documented Module 01 env vars (`ENABLE_PERSONALIZED_DISCOVERY`, `DISCOVERY_IMAGE_HOSTS`, `VITE_IMAGE_HOSTS`, optional `DISCOVERY_MEAL_SLOTS`, `DISCOVERY_WEIGHTS`, `PEXELS_API_KEY`).

## Database Changes
**None.** Supplementary food metadata and image references are stored as versioned JSON files under `backend/app/discovery/data/`, keeping `twiggy.db` / PostgreSQL schema and official `data/` files completely untouched.

## Dataset Analysis & Metadata Coverage (`evidence/dataset_analysis.json`)
- Dataset fingerprint: `c138b904fe055d2d` (120 restaurants, 3,000 dishes — 500/city; open restaurants: 450 in Bengaluru/Delhi/Mumbai, 475 in Chennai/Hyderabad/Pune)
- Unique dish names: **230** (all 3,000 dishes share a name with variants; 230 duplicate names)
- Unique normalized names (base dishes): **46**
- Food categories used: **26** of 27 defined (excluding `other`)
- Classification coverage: **100.0%** (**0** unclassified dish names)
- Diet split (official fields): **2,032** veg, **775** non-veg, **193** egg, **768** Jain-friendly
- Beverages: **0** (tea/coffee suggestions are never fabricated)
- Existing image fields in official dataset: **0** (`[]`)
- Mixed `veg_type` inside any `image_category`: **0** (`{}`)
- Meal-slot compatible dishes: `early_morning` 129, `breakfast` 370, `brunch` 417, `lunch` 1,901, `evening` 1,345, `dinner` 2,374, `late_night` 1,300

## Image Provider & Enrichment Status (`evidence/image_enrichment_report.json`)
- **Primary provider:** **Wikimedia Commons** (zero API key required; chosen after Pexels paused new API key issuance). `PexelsProvider` remains wired in `images.py` as an optional alternative.
- **Total categories:** **46**
- **Successfully enriched (`ready`):** **46** (**100.0%**, covering all **3,000** dishes)
- **Missing categories:** **0**
- **Categories requiring manual review (`needs_review`):** **0**
- **Visual QA & swaps:** Generated `screenshots/contact_sheet.png`, visually inspected all 46 tiles, and replaced 15 weak/missing/flagged images via `--pick` (e.g., `chicken-kathi-roll` previously showed paneer; `rogan-josh` had a phone watermark; `paneer-tikka-salad` was an airline tray; `egg-fried-rice` showed satay; `paneer-biryani` was a cutlet; `dabeli` showed raw fillings; `fruit-custard` showed tarts; `sprouts-chaat` showed canapes; `veg-manchurian` was blurry; plus `dal-makhani`, `vada-pav`, `fish-fry`, `prawn-curry`, `chocolate-brownie`, `schezwan-fried-rice`). Re-inspected refreshed contact sheet.
- **Licensing verification status:** All 46 verified reuse-permitted (`CC BY-SA 4.0`: 32, `CC0`: 6, `CC BY-SA 2.0`: 4, `CC BY 4.0`: 2, `CC BY-SA 3.0`: 2). Zero NC/ND/fair-use/unlicensed images. Full attributions, license links, source links, and modification disclosures appear in `image_manifest.json`, `GET /api/discovery/credits`, and `ImageCreditsModal`.
- **Storage footprint:** **`3.23 MB`** total (`frontend/public/food/*.webp`), avg **`71.9 KB`**, max **`146.9 KB`** (all `< 150 KB`, 4:3 exact aspect ratio, WebP q=75–82, EXIF stripped).
- **Credentials required:** **None** for Wikimedia Commons (`PEXELS_API_KEY` only if opting into Pexels later).
