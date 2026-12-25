# Module 02 — Production Deployment & Release Gate

**Date:** 2026-12-25
**Release Status:** **Code verified locally — gated on manual `JWT_SECRET` rotation in Render before pushing to `main`** (no `render` / `vercel` / `psql` CLI installed in this environment).

## Phase 1 — Cold-Start Experience (Verified)
- `frontend/src/api.ts`: Added `ApiError` (`auth` / `validation` / `unavailable` / `timeout` / `network` / `http`), `fetchWithTimeout` (15s default), bounded exponential-backoff retries **only** for safe read-only `GET`/`HEAD` requests (never retries cart/order/auth mutations), and `checkBackendHealth`.
- `frontend/src/components/AuthScreen.tsx`: Single lightweight `/health` check on mount (no continuous keep-alive polling), subtle waking banner with manual **Retry** button, clear distinction between `401` invalid credentials and `502`/`503`/`504`/network/timeout errors, zero misleading CORS or `"Failed to fetch"` messages.
- Verified with [coldstart_e2e.cjs](./tools/coldstart_e2e.cjs): **4/4 pass**.

## Phase 2 — Security Readiness (MANUAL BLOCKER)
- Production fail-closed guard added in `backend/app/main.py`: refuses to start on `RENDER` or `ENV=production` if `JWT_SECRET` is empty, `< 16` chars, or matches `DEV_JWT_SECRET`.
- Verified locally: old JWT rejected (`401`) after secret rotation, fresh JWT accepted (`200`), and prod lifespan raises `RuntimeError` on insecure default secret.
- **Required manual action before push:** Rotate `JWT_SECRET` in **Render Dashboard → twiggy-genie → Environment** (since it appeared unmasked in an earlier screenshot), e.g. with a fresh 32-byte hex secret (`python -c "import secrets; print(secrets.token_hex(32))"`). Never paste it into chat or commit it.

## Phase 3 — Production Database Compatibility (Verified DDL & Concurrency)
- Compiled `DiscoveryResultSet.__table__` with SQLAlchemy's real `postgresql` dialect: `VARCHAR`, `INTEGER`, `TEXT`, `TIMESTAMP WITH TIME ZONE`, `PRIMARY KEY (id)`, `FOREIGN KEY(user_id) REFERENCES users (id)`, and indexes on `user_id` and `conversation_id`.
- Verified idempotent `init_db()` (called twice), JSON round-trip, UTC timestamps, cross-user isolation, `clear_user_result_sets`, and 6 concurrent worker threads.
- **Zero** destructive migrations (`ALTER`/`DROP`/`TRUNCATE`); existing users, carts, and orders are preserved.
- Docker daemon is not running locally and `psql` is unavailable — live Neon PostgreSQL persistence will be verified immediately after Render deploys.

## Phase 4 — Regression Verification Summary
| Check | Result |
|---|---|
| Full backend `pytest -q` | **219/219 pass** (2 pre-existing warnings) |
| Frontend build (`tsc -b && vite build`) | **pass** (`292.09 kB` JS / `82.40 kB` gzip, `37.16 kB` CSS) |
| Cold-start AuthScreen browser test | **4/4 pass** |
| Official MCP client audit (`--db`) | **49/49 pass** (exact 9 tools) |
| Official 40-intent **fallback** evals | **40/40 pass** (`0` violations, avg `283.4 ms`, cost `$0.00`) |
| Live LLM evals | Not re-run locally (Groq free-tier ~100 req/day quota; kept separate from fallback results) |
| Module 02 Playwright 4-viewport E2E | **13/13 pass** (`390/768/1366/1920px`, zero overflow, zero console/network errors) |
| Module 01 rollback E2E (`ENABLE_RESTAURANT_DISCOVERY_V2=false`) | **25/25 pass** (`discovery_e2e.cjs`, zero console/network errors) |

## Instant Rollback Procedure
Set `ENABLE_RESTAURANT_DISCOVERY_V2=false` in Render → Environment and redeploy (or wait for auto-restart).
- `POST /api/discovery/explore` reverts to exact Module 01 `ExploreOptionsCard` payload (`restaurant_results: null`).
- All V2 endpoints return `404`.
- All chat turns bypass Module 02 discovery routing.
- Existing `discovery_result_sets` table may safely remain unused.

## Pre-Push Checklist (Manual Release Step)
1. Confirm `JWT_SECRET` rotated in Render → Environment (old sessions invalidated).
2. Confirm `ENABLE_RESTAURANT_DISCOVERY_V2=true` in Render → Environment (optional; default is `true`).
3. Approve committing & pushing Module 02 files (excluding `docs/modules/module-01/screenshots/prod/`, `.env`, `*.db`) to `main`.
4. After Render & Vercel finish deploying, run live synthetic-account verification + 4-viewport production screenshots.
