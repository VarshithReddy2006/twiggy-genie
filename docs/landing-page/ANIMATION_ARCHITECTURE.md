# Animation Architecture

Primary motion coordinator: **GSAP 3 + ScrollTrigger** (`frontend/src/animations/motionConfig.ts`), paired with CSS keyframes for low-cost continuous ambient layers and `requestAnimationFrame` mouse parallax.

- **Eases:** `power3.out`, `power4.out`, `expo.out`, `sine.inOut`
- **Opening timeline (`HeroSection.tsx`):** One-shot, non-blocking (`0.00s–1.45s`), never replays on dish switches. Nav items stagger (`50ms`), hero lines emerge from `overflow-hidden` masks, turmeric blob scales (`0.76 -> 1`), plate rotates (`-18deg -> 0deg`), 6 independent ingredients enter with stagger.
- **Hero carousel (`switchDish`):** Guards rapid clicks with `busyRef`, rotates outgoing plate `±14deg`, pulls ingredients inward briefly, transitions text mask on dish name, enters new plate cleanly (`~820ms`). Idle autoplay (`7.8s`) pauses on hover, manual pause, hidden tab, or reduced motion.
- **Pointer parallax (`usePointerParallax.ts`):** Desktop-only (`pointer: fine`), direct DOM `translate3d` writes inside `rAF` (zero React re-renders). Depths: bg arcs `3px`, blob `4px`, ring `5px`, plate `7px`, badges `8–9px`, ingredients `10–20px`.
- **Food discovery (`FoodDiscoverySection.tsx`):** Staggered orb entrance on meal-tab change (`clearProps: 'transform'`), CSS lift/scale/ring-rotate hovers.
- **Delivery journey (`DeliveryJourney.tsx`):** `ScrollTrigger` scrub (`0.6`) draws SVG `strokeDashoffset`, glides `delivery-scooter.webp` along the curved path with gentle wave tilt, highlights milestones `01–04`.
- **Cleanup & StrictMode:** Every GSAP setup lives inside `gsap.context(() => ..., ref)` and reverts on unmount.
- **Reduced motion:** `useReducedMotion()` + `@media (prefers-reduced-motion: reduce)` disable continuous floats, parallax, autoplay, and ScrollTrigger scrub immediately.
