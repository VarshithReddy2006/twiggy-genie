# Routing & Pending Discovery Intent

Zero extra routing dependencies added; uses lightweight History API routing inside `frontend/src/App.tsx` compatible with existing `frontend/vercel.json` (`"/(.*)" -> "/index.html"`).

| Route | View | Notes |
|---|---|---|
| `/` | Lazy-loaded `LandingPage` | Public; never blocked on backend health or auth booting. Restores legacy entry if `VITE_ENABLE_CINEMATIC_LANDING=false`. |
| `/login` | Existing `AuthScreen` | Untouched auth & cold-start wake-up UX. Redirects to `/app` after login. |
| `/signup` | Existing `AuthScreen` | Untouched registration flow. Redirects to `/app` after signup. |
| `/onboarding` | Existing `AuthScreen` | Redirects to `/app` after completion. |
| `/app` | Existing `GenieWorkspace` | Preserves full Module 01, Module 02, cart, orders, voice, Hinglish, group orders, MCP. |
| `/group/:code` | Existing `GroupOrderPage` | Public shareable group-order route untouched. |

## Pending Discovery Intent (`useLandingIntent.ts`)
- Stored in `sessionStorage` (`twiggy_pending_discovery_intent`) with strict category regex (`^[a-z0-9:-]{1,60}$`), 15-minute TTL, and **zero** sensitive auth data.
- Clicking a dish on `/` saves the intent and navigates to `/login` (or triggers directly on `/app` if already authenticated).
- Once authenticated, `GenieWorkspace` consumes the intent **once**, executes existing `api.discoveryExplore(...)` (Module 02), applies real user diet/allergen guardrails, and never auto-adds to cart.
