# Landing Page — Feature Flag, Deployment & Rollback

**Status:** Implemented and verified **locally** — **NOT committed, pushed, or deployed publicly**.

## Feature Flag
- Env var: **`VITE_ENABLE_CINEMATIC_LANDING`** (default `true`).
  - `true` (default): Serves the cinematic 7-scene public landing page at `/`, auth at `/login`/`/signup`, authenticated app at `/app`, and shared group orders at `/group/:code`.
  - `false`: Restores the previous public entry experience immediately (no landing page shown at `/`).
- **Rebuild required:** Yes — Vite inlines `VITE_*` variables at build time, so changing `VITE_ENABLE_CINEMATIC_LANDING` in Vercel requires a frontend redeploy.

## Zero Impact on Existing Data & Backend
- Zero backend changes, zero DB migrations, zero MCP changes, zero secret changes.
- Existing `frontend/vercel.json` SPA rewrite (`/(.*) -> /index.html`) already supports `/`, `/login`, `/signup`, `/app`, and `/group/:code`.
