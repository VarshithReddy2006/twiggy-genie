# Deferred Issues

Issues intentionally deferred out of the Module 02 release to avoid scope creep, unrelated refactoring, or unauthorized infrastructure changes.

1. **Restored chat history re-hydration of `RestaurantResults` cards** — After a full page reload, `GET /api/chat/history` restores message text and tool traces, not the interactive `RestaurantResults` component (the persisted `discovery_result_sets` row still supports conversational follow-ups). Deferred to a future enhancement.
2. **Mobile `390px` top header spacing** — Pre-existing header bar has slightly snug right-edge spacing on the logout icon at `390px` width. Module 02 restaurant cards themselves have zero overflow at `390px`/`768px`/`1366px`/`1920px`.
3. **Full Module 03 menu redesign** — Module 02 includes only a lightweight inline safe `View Menu` preview card reusing `get_menu`; full menu exploration, modifiers, and customization belong to Module 03.
4. **Live Neon PostgreSQL DDL execution test (pre-push)** — Docker daemon is not running locally and `psql` is not installed; PostgreSQL compatibility was verified via SQLAlchemy's real `postgresql` dialect DDL compiler plus multi-threaded SQLite concurrency/FK/isolation/cleanup tests. Final live Neon table verification runs immediately after Render deploys Module 02.
5. **Live LLM 40-intent eval run** — Groq & Nemotron keys are configured in `.env`, but Groq's free-tier daily quota (~100 req/day) makes full 40-intent live runs slow/rate-limited. Fallback evals (`40/40`, `0` violations) were run and kept strictly separate from live LLM measurements.
6. **Multi-restaurant checkout** — Out of scope; single-restaurant cart conflict notice is displayed instead without silently clearing an existing cart.
7. **Render Free cold-start sleep (~15 min idle)** — Handled gracefully in `AuthScreen.tsx` and `api.ts` (single `/health` wake-up check, bounded GET-only retry with exponential backoff, manual Retry button, no artificial keep-alive bot).
8. **`render.yaml` / Vercel `ENABLE_RESTAURANT_DISCOVERY_V2` explicit env sync** — Flag defaults to `true` in `config.py`; recommended to also declare explicitly in Render → Environment for one-click dashboard rollback (`false`).
