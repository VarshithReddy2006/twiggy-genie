# Landing Page — Bundle Size & Performance

## Production Build Comparison (`tsc -b && vite build`)
| Bundle | Module 02 (before) | With Landing Page (after) | Delta |
|---|---:|---:|---:|
| Main app JS (`index-*.js`) | `292.09 kB` (`82.40 kB` gzip) | **`296.30 kB` (`83.94 kB` gzip)** | `+4.21 kB` (`+1.54 kB` gzip) |
| Lazy `LandingPage-*.js` (incl. GSAP + ScrollTrigger) | — | **`181.24 kB` (`62.92 kB` gzip)** | Code-split |
| CSS (`index` + `LandingPage`) | `37.16 kB` (`6.87 kB` gzip) | `55.46 kB + 5.69 kB` (`11.77 kB` gzip) | Scoped styles |

## Initial Asset Efficiency
- First hero plate (`/food/veg-dum-biryani.webp`): preloaded (`<link rel="preload" as="image">`, `fetchPriority="high"`).
- All 6 floating ingredient cutouts total **~81 KB** (transparent WebP).
- Lower-section photos (`voice-ordering.webp` `66 KB`, `group-ordering.webp` `110 KB`, `delivery-scooter.webp` `25.7 KB`, meal orbs) are `loading="lazy"`.
- Zero mandatory backend calls and zero LLM calls on landing page load; renders immediately while Render Free sleeps.
- Only 1 new runtime dependency added: **`gsap`**.
