# Module 01 — Deployment Readiness & Rollback

**Deployment status:** Ready for preview/production deployment; **NOT deployed publicly** (no push to `main`, no production DB changes, no paid infrastructure provisioned without authorization).

## Current Deployment Architecture (preserved)
- **Backend:** FastAPI + MCP Streamable HTTP in Docker (`Dockerfile`, `render.yaml`, single instance — preserves in-process order simulator and SSE).
- **Frontend:** React + Vite SPA (`frontend/vercel.json` rewrite to `/index.html`).
- **Database:** SQLite locally; PostgreSQL (e.g. Neon) recommended in production via `DATABASE_URL`. Module 01 adds **no database migrations** or new tables.
- **Image hosting:** **46 optimized local WebP photographs (`3.23 MB`)** bundled in `frontend/public/food/` (copied by Vite to `frontend/dist/food/` and served from Vercel CDN at `/food/*.webp`). Zero external hotlinking and zero runtime image API calls. Optional remote hosts (`images.pexels.com`, `upload.wikimedia.org`, `thumb.wikimedia.org`) remain allowlisted for future overrides.

## Startup & Build Safety
- `Dockerfile` copies `backend` (including `backend/app/discovery/data/food_metadata.json` at `1.38 MB` and `image_overrides.json`), `data`, and `evals`.
- `scripts/` is intentionally excluded from the runtime image; **image enrichment never executes on backend startup**.
- If `food_metadata.json` is missing or stale, `metadata.py` rebuilds deterministically in memory from `data/` without crashing.
- If `image_manifest.json` is missing or unreadable, neutral diet-safe placeholders are rendered.
- Existing orders, carts, chat history, group orders, and MCP clients are unaffected.
- `.env` and `twiggy.db` are not copied by `Dockerfile` (explicit `COPY` statements only). Adding a `.dockerignore` is optional hygiene for faster local Docker contexts.

## Required & Optional Environment Variables

### Backend (`render.yaml` / `.env.example`)
| Variable | Required | Default | Purpose |
|---|---|---|---|
| `ENABLE_PERSONALIZED_DISCOVERY` | Optional | `true` | Feature flag; set `false` to restore legacy welcome screen immediately |
| `DISCOVERY_IMAGE_HOSTS` | Optional | `images.pexels.com` | Comma-separated HTTPS image host allowlist |
| `DISCOVERY_MEAL_SLOTS` | Optional | 7 IST slots | Custom slot ranges override |
| `DISCOVERY_WEIGHTS` | Optional | `25/20/15/15/10/10/5` | Custom JSON ranking weights override |
| `PEXELS_API_KEY` | Offline CLI only | *(unset)* | Backend-only key for `scripts/enrich_food_images.py`; never exposed to frontend |

### Frontend (`frontend/.env.example` / Vercel env)
| Variable | Required | Default | Purpose |
|---|---|---|---|
| `VITE_API_BASE_URL` | Prod only | `""` | Deployed backend URL (no trailing slash) |
| `VITE_IMAGE_HOSTS` | Optional | `images.pexels.com` | Must match backend `DISCOVERY_IMAGE_HOSTS` |

## Image Enrichment Operator Runbook (Wikimedia Commons, no API key needed)
1. Preview queries: `python scripts/enrich_food_images.py --provider wikimedia --dry-run`
2. Enrich missing categories: `python scripts/enrich_food_images.py --provider wikimedia --missing-only --min-interval 1.0`
3. Replace any single category after reviewing the contact sheet: `python scripts/enrich_food_images.py --provider wikimedia --pick <cat>="File:<Title>"`
4. Regenerate contact sheet & report: `python scripts/enrich_food_images.py --contact-sheet --report`
5. Rebuild frontend (`npm --prefix frontend run build`) so `frontend/dist/food/*.webp` stays synced, and commit both `frontend/public/food/` and `backend/app/discovery/data/image_manifest.json`. Do not run enrichment at startup.

## Deployment Steps (when authorized)
1. Deploy backend to Render (Docker) with `DATABASE_URL` (PostgreSQL), `JWT_SECRET`, LLM keys, `CORS_ORIGINS`, `ENABLE_PERSONALIZED_DISCOVERY=true`, `DISCOVERY_IMAGE_HOSTS=images.pexels.com`.
2. Verify `GET /health` returns `{"status":"ok",...}` and `POST /mcp` responds with `401` (no auth) and zero 307 redirect.
3. Deploy `frontend/` to Vercel with `VITE_API_BASE_URL` pointing to the Render backend and `VITE_IMAGE_HOSTS=images.pexels.com`.
4. Verify authenticated `GET /api/discovery/home` returns `Cache-Control: private, no-store` and `enabled: true`.

## Rollback Procedure
- **Instant feature rollback (no code revert needed):** set `ENABLE_PERSONALIZED_DISCOVERY=false` on the backend and restart/redeploy.
  - Verified live: `GET /api/discovery/home` returns `{"enabled": false, "suggestions": []}`, `POST /api/discovery/explore` returns `404`, `GET /api/suggestions` continues serving legacy chips, and the frontend automatically renders `legacyWelcome` (tested 13/13 E2E + 4/4 legacy checks).
- **Full code rollback:** revert Module 01 files (`backend/app/discovery/`, `backend/app/routers/discovery.py`, `frontend/src/components/discovery/`, `scripts/`, `tests/test_discovery_*.py`, and the small hooks in `config.py`, `main.py`, `types.ts`, `api.ts`, `App.tsx`). No DB rollback is needed because the schema was not changed.

## What Remains Before Public Deployment
1. Authorize and execute Render (with durable PostgreSQL DB) + Vercel deployments, configuring `CORS_ORIGINS` and `VITE_API_BASE_URL`.
2. Commit and push the reviewed working-tree changes to `main` (currently local/uncommitted).
3. Optionally smoke-test a live LLM turn once Groq daily quota resets. *(Real food photographs are already enriched 46/46 and bundled into `frontend/dist/food/`.)*
