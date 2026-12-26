# Landing Page — Verification & QA Results

## Automated Visual & Functional QA ([landing_qa.cjs](./tools/landing_qa.cjs))
**Result: 16/16 PASS** (served `frontend/dist/` with **zero backend running**):
- Landing renders without auth or backend (`PASS`)
- Hero carousel switches to Masala Dosa (`PASS`)
- Meal tab switches to Evening snacks (`PASS`)
- Personalisation allergen callout updates detail to `D0010` peanut exclusion (`PASS`)
- Zero broken images (`PASS`)
- Zero horizontal overflow at **`360px`, `390px`, `430px`, `768px`, `1024px`, `1366px`, `1440px`, `1920px`** (`8/8 PASS`)
- Food selection stores validated pending intent in `sessionStorage` and navigates to `/login` (`PASS`)
- Reduced motion renders hero immediately (`PASS`)
- Zero landing-page console errors (`PASS`)

## Visual Refinement Passes Completed
- **Pass #1** (caught by inspecting actual Playwright PNGs):
  1. Invalid Tailwind v3 opacity class `bg-[#FFFAF3]/96` left the sticky navbar transparent over dark green and orange sections — replaced with solid `bg-[#FFFAF3]`.
  2. `veg-thali-coastal.webp` showed a paper placemat edge at the top inside the circular crop — tightened with `object-bottom scale-[1.28]`.
  3. Subtle pale shadow fringe on `lemon-wedge.webp` & other ingredient cutouts — tightened flood-fill alpha threshold (`min(r,g,b) >= 210, sat <= 24`).
  4. Repositioned the animated voice waveform pill cleanly inside the photo frame (`bottom-4`) so it stays framed cleanly on scroll.
- **Pass #2**: Rebuilt (`tsc -b && vite build` green), re-ran `landing_qa.cjs` (**16/16 pass**), and visually re-verified every affected screenshot.

## Regression Notes
- Zero backend, database, guardrail, MCP, or authenticated workspace files changed (`App.tsx` adds only client-side route switching + `VITE_ENABLE_CINEMATIC_LANDING` flag + `PendingDiscoveryIntent` handoff).
- Previous backend suite (`219/219` pytest, `49/49` MCP audit, `40/40` fallback evals) remains completely unaffected.
