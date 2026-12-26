# Twiggy Genie — Landing Page Design System

## Design Personality
Warm, editorial, appetising, modern, cinematic, playful, minimal, human, and intelligent. Food photography is the hero; typography and organic shapes frame it with zero SaaS bento-grid clutter.

## Colours
| Token | Hex | Role |
|---|---|---|
| `--tg-ivory` | `#FFFAF3` | Primary canvas background |
| `--tg-cream` | `#FFF1DC` | Secondary alternating scene canvas |
| `--tg-orange` | `#F65D0A` | Primary CTAs & final CTA canvas |
| `--tg-orange-deep` | `#C84608` | Hover & deep orange accents |
| `--tg-turmeric` | `#FFCA45` | Organic circle backdrop behind hero plates |
| `--tg-forest` | `#123D32` | Meet Genie scene & footer surface |
| `--tg-forest-dark` | `#092B23` | High-contrast dark green button & deep anchor |
| `--tg-mint` | `#E1F3E8` | Fresh diet/safety highlights |
| `--tg-ink` | `#20201E` | Primary body/display ink |
| `--tg-muted` | `#686761` | Secondary supporting copy |
| `--tg-white` | `#FFFFFF` | Highlights & crisp contrast surfaces |

## Typography
- **Display:** `Bricolage Grotesque` (600, 700, 800) — tight tracking (`-0.03em`), line-height `0.98–1.05`
- **Accent:** `Playfair Display` Italic (600, 700) — used sparingly on one featured word (`Genie`, `today?`, `rules.`)
- **Body:** `Plus Jakarta Sans` (400–800) — `clamp(1rem, 1.15vw, 1.2rem)`, relaxed reading width (`<= 58ch`)

## Layout & Spacing
- Max width: `1440px`
- Horizontal padding: `clamp(20px, 6.5vw, 108px)`
- Section vertical rhythm: `clamp(80px, 9.5vw, 152px)`
- Buttons: full-pill (`999px`), `58–62px` height

## Motion Language (GSAP + ScrollTrigger)
- Eases: `power3.out`, `power4.out`, `expo.out`, `sine.inOut`
- Opening sequence: non-blocking (`0.00s–1.45s`), never replays on dish switch or internal return
- Pointer parallax: desktop-only, subtle layered depth (`2–5px` bg, `4–8px` plate, `8–18px` ingredients)
- Scroll-linked transitions: short, zero scroll-traps, cleaned up via `gsap.context()`
- Strict `prefers-reduced-motion` support across CSS and JS
