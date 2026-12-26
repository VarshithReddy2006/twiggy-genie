# Landing Page — Implementation Summary

## Design Tokens & Styles
- `frontend/src/styles/landing-tokens.css` & `frontend/src/styles/landing.css` (scoped strictly under `.tg-landing`).
- Fonts loaded in `frontend/index.html`: `Bricolage Grotesque`, `Playfair Display` Italic, `Plus Jakarta Sans`.

## Components (`frontend/src/components/landing/` + `pages/LandingPage.tsx`)
1. `LandingNavbar.tsx` — Minimal sticky nav (`Explore`, `Meet Genie`, `How it works`, `Features`, `Sign in`, `Try Genie →` / `Open Genie` when authenticated), solid `#FFFAF3` scroll surface, mobile menu with Escape close.
2. `HeroSection.tsx`, `HeroFoodCarousel.tsx`, `HeroIngredients.tsx` — Full-viewport asymmetric hero, 5-dish carousel (`Hyderabadi Biryani`, `Masala Dosa`, `Paneer Butter Masala`, `Chole Bhature`, `Indian Thali`), 6 independent transparent ingredient WebPs, pointer parallax, swipe/keyboard/pause controls.
3. `FoodDiscoverySection.tsx` & `MealTabs.tsx` — `Asia/Kolkata` default meal tab, 5 tabs, 6 staggered circular food cutouts (no enclosing cards), snap-scrolling mobile row.
4. `GenieDemoSection.tsx` & `ConversationDemo.tsx` — Dark forest green `#123D32` interactive miniature Genie backed by real Bengaluru catalogue records (`D1523`, `D0925`, `D0459`) with exact Haversine ETAs, play/pause/replay, clearly labelled *Example conversation · Sample only*.
5. `PersonalisationSection.tsx` — Radial editorial Indian thali composition with SVG connector lines and 4 interactive callouts (diet, budget, ETA, allergen exclusion example `D0010`).
6. `DeliveryJourney.tsx` — Scroll-scrubbed curved SVG route with custom editorial delivery scooter rider moving across 4 milestones.
7. `VoiceOrderingSection.tsx` & `GroupOrderingSection.tsx` — Sunlit lifestyle photography, animated waveform, English/Hinglish toggle, illustrative group member picks (no auto mic permission).
8. `FinalCTA.tsx` & `LandingFooter.tsx` — Signature `#F65D0A` full-width closing CTA with dosa/biryani flank plates + `#092B23` footer with working Image Credits modal and GitHub link.
