import React, { useEffect, useRef, useState } from 'react'
import { ArrowRight, Sparkles } from 'lucide-react'
import { HERO_DISHES } from '../../data/heroDishes'
import type { HeroDish } from '../../data/heroDishes'
import { MOTION, gsap } from '../../animations/motionConfig'
import { usePointerParallax } from '../../hooks/usePointerParallax'
import { HeroPlateDisplay, HeroThumbnails } from './HeroFoodCarousel'
import HeroIngredients from './HeroIngredients'

interface Props {
  reducedMotion: boolean
  onStartExploring: () => void
  onSelectDish: (category: string, name: string) => void
  onSeeHowItWorks: () => void
}

export default function HeroSection({
  reducedMotion,
  onStartExploring,
  onSelectDish,
  onSeeHowItWorks,
}: Props) {
  const [activeIndex, setActiveIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const [hovering, setHovering] = useState(false)
  const heroRef = useRef<HTMLElement>(null)
  const plateRef = useRef<HTMLDivElement>(null)
  const nameRef = useRef<HTMLSpanElement>(null)
  const busyRef = useRef(false)
  const touchStartX = useRef<number | null>(null)
  const mountedOnce = useRef(false)

  usePointerParallax(heroRef, !reducedMotion)

  const activeDish = HERO_DISHES[activeIndex]

  // One-shot opening sequence (never replays on dish switches)
  useEffect(() => {
    if (mountedOnce.current) return
    mountedOnce.current = true
    if (reducedMotion || !heroRef.current) return

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: MOTION.easeOut } })
      tl.from('.tg-nav-item', { y: -14, opacity: 0, duration: 0.45, stagger: 0.05 }, 0)
        .from('.hero-line-inner', { yPercent: 108, opacity: 0, duration: 0.72, stagger: 0.09, ease: MOTION.easeCrisp }, 0.08)
        .from('.hero-blob', { scale: 0.76, opacity: 0, duration: 0.9, ease: MOTION.easeExpo }, 0.18)
        .from(plateRef.current, { rotate: -18, scale: 0.86, opacity: 0, duration: 0.95, ease: MOTION.easeExpo }, 0.28)
        .from('.hero-ingredient', { scale: 0.55, opacity: 0, duration: 0.7, stagger: 0.07, ease: MOTION.easeOut }, 0.5)
        .from('.hero-stagger', { y: 18, opacity: 0, duration: 0.55, stagger: 0.07 }, 0.62)
    }, heroRef)

    return () => ctx.revert()
  }, [reducedMotion])

  // Idle autoplay (7.5s) paused on hover, manual pause, hidden tab, or reduced motion
  useEffect(() => {
    if (reducedMotion || paused || hovering) return
    const timer = window.setInterval(() => {
      if (document.hidden) return
      switchDish((activeIndex + 1) % HERO_DISHES.length)
    }, 7800)
    return () => window.clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex, paused, hovering, reducedMotion])

  const switchDish = (nextIdx: number) => {
    if (nextIdx === activeIndex || busyRef.current) return
    if (reducedMotion || !plateRef.current) {
      setActiveIndex(nextIdx)
      return
    }
    busyRef.current = true
    const dir = nextIdx > activeIndex ? 1 : -1
    const tl = gsap.timeline({
      onComplete: () => {
        busyRef.current = false
      },
    })
    tl.to(plateRef.current, {
      rotate: 14 * dir,
      scale: 0.88,
      opacity: 0,
      duration: 0.3,
      ease: 'power2.in',
      onComplete: () => setActiveIndex(nextIdx),
    })
      .to('.hero-ingredient', { scale: 0.84, opacity: 0.25, duration: 0.26, ease: 'power2.in' }, 0)
      .to(nameRef.current, { y: -12, opacity: 0, duration: 0.2 }, 0)
      .fromTo(
        plateRef.current,
        { rotate: -14 * dir, scale: 0.88, opacity: 0 },
        { rotate: 0, scale: 1, opacity: 1, duration: 0.52, ease: MOTION.easeExpo },
      )
      .to('.hero-ingredient', { scale: 1, opacity: 1, duration: 0.48, stagger: 0.03, ease: MOTION.easeOut }, '-=0.42')
      .fromTo(nameRef.current, { y: 12, opacity: 0 }, { y: 0, opacity: 1, duration: 0.36, ease: MOTION.easeOut }, '-=0.38')
  }

  const onExploreDish = (dish: HeroDish) => onSelectDish(dish.category, dish.name)

  return (
    <section
      id="top"
      ref={heroRef}
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
      onTouchStart={(e) => { touchStartX.current = e.touches[0].clientX }}
      onTouchEnd={(e) => {
        if (touchStartX.current === null) return
        const dx = e.changedTouches[0].clientX - touchStartX.current
        touchStartX.current = null
        if (Math.abs(dx) > 48) {
          switchDish(dx < 0 ? (activeIndex + 1) % HERO_DISHES.length : (activeIndex - 1 + HERO_DISHES.length) % HERO_DISHES.length)
        }
      }}
      className="tg-grain relative min-h-[92svh] flex items-center pt-28 pb-16 lg:pt-24 lg:pb-12 overflow-hidden bg-[#FFFAF3]"
      data-testid="hero-section"
    >
      {/* Subtle sweeping decorative arc on background */}
      <svg
        viewBox="0 0 1200 700"
        className="pointer-events-none absolute -top-10 right-[-12%] h-[110%] w-[70%] text-[#FFCA45]/25"
        fill="none"
        aria-hidden="true"
        data-depth={reducedMotion ? undefined : 3}
      >
        <path d="M220 -40 C 600 180, 900 40, 1180 340" stroke="currentColor" strokeWidth="2.5" strokeDasharray="10 12" />
        <circle cx="880" cy="360" r="320" stroke="#F65D0A" strokeOpacity="0.14" strokeWidth="1.5" />
      </svg>

      <div className="tg-container relative z-10 grid grid-cols-1 lg:grid-cols-12 items-center gap-12 lg:gap-8">
        {/* LEFT SIDE — 45% (5 cols) */}
        <div className="lg:col-span-5 text-center lg:text-left">
          <div className="hero-stagger inline-flex items-center gap-2 text-[11px] font-extrabold tracking-[0.18em] uppercase text-[#C84608] mb-5">
            <Sparkles className="h-3.5 w-3.5 text-[#F65D0A]" />
            Your AI Food Companion
          </div>

          <h1
            className="tg-font-display font-extrabold text-[#20201E] tracking-[-0.035em] leading-[0.98]"
            style={{ fontSize: 'var(--tg-hero-size)' }}
          >
            <span className="tg-mask-line"><span className="hero-line-inner">Good food.</span></span>
            <span className="tg-mask-line"><span className="hero-line-inner">Great mood.</span></span>
            <span className="tg-mask-line">
              <span className="hero-line-inner">
                Just ask{' '}
                <span className="relative inline-block">
                  <span className="tg-accent-italic text-[#F65D0A]">Genie.</span>
                  <svg viewBox="0 0 180 18" className="absolute -bottom-1.5 left-0 w-full h-3 text-[#FFCA45]" fill="none" aria-hidden="true">
                    <path d="M3 13 C 52 3, 128 3, 177 12" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
                  </svg>
                </span>
              </span>
            </span>
          </h1>

          <p className="hero-stagger mt-6 max-w-[44ch] mx-auto lg:mx-0 text-[var(--tg-body-size)] leading-relaxed text-[#686761]">
            Tell Genie what you’re craving. Discover nearby restaurants, compare meals and order food that fits your taste and budget.
          </p>

          <div className="hero-stagger mt-8 flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-3.5">
            <button
              type="button"
              onClick={onStartExploring}
              data-testid="hero-cta-primary"
              className="tg-btn-primary w-full sm:w-auto"
            >
              Start exploring
              <ArrowRight className="h-4 w-4 tg-btn-arrow" />
            </button>
            <button
              type="button"
              onClick={onSeeHowItWorks}
              className="tg-btn-secondary w-full sm:w-auto"
            >
              See how it works
            </button>
          </div>

          <p className="hero-stagger mt-6 text-xs sm:text-[13px] font-semibold tracking-wide text-[#686761]">
            120 Restaurants <span className="mx-1.5 text-[#F65D0A]">·</span> 3,000 Dishes <span className="mx-1.5 text-[#F65D0A]">·</span> 6 Cities
          </p>
        </div>

        {/* RIGHT SIDE — 55% (7 cols) */}
        <div className="lg:col-span-7 relative flex flex-col items-center">
          <div className="relative w-full max-w-[540px] aspect-square flex items-center justify-center">
            {/* Organic turmeric yellow backdrop circle */}
            <div
              className="hero-blob absolute inset-[6%] rounded-[48%_52%_54%_46%/46%_54%_46%_54%] transition-colors duration-700"
              style={{ backgroundColor: activeDish.accentBg }}
              data-depth={reducedMotion ? undefined : 4}
              aria-hidden="true"
            />
            {/* Partial concentric decorative ring */}
            <svg
              viewBox="0 0 400 400"
              className="pointer-events-none absolute inset-0 w-full h-full transition-colors duration-700"
              style={{ color: activeDish.accentRing }}
              fill="none"
              aria-hidden="true"
              data-depth={reducedMotion ? undefined : 5}
            >
              <circle cx="200" cy="200" r="188" stroke="currentColor" strokeOpacity="0.28" strokeWidth="1.5" strokeDasharray="160 95 45 95" strokeLinecap="round" />
            </svg>

            {/* Independent floating ingredient cutouts */}
            <HeroIngredients activeIndex={activeIndex} reducedMotion={reducedMotion} />

            {/* Dominant overhead food plate */}
            <HeroPlateDisplay dish={activeDish} onExploreDish={onExploreDish} plateRef={plateRef} />

            {/* Subtle spacing & scroll target */}
            <div className="hero-stagger hidden sm:flex items-center gap-1.5 absolute top-[8%] left-[-2%] z-30 rounded-full bg-white px-3.5 py-1.5 text-[11px] font-bold text-[#123D32] shadow-[0_14px_28px_-14px_rgba(9,43,35,0.28)]"
              data-depth={reducedMotion ? undefined : 8}
            >
              <Sparkles className="h-3 w-3 text-[#F65D0A]" /> Genie recommends
            </div>

            <div
              className="hero-stagger absolute bottom-[5%] left-[6%] sm:left-[4%] z-30 rounded-2xl bg-[#092B23] text-[#FFFAF3] px-4 py-2 shadow-[0_18px_36px_-16px_rgba(9,43,35,0.45)]"
              data-depth={reducedMotion ? undefined : 9}
            >
              <div className="text-[10px] font-bold uppercase tracking-widest text-[#FFCA45]">{activeDish.indexLabel} · Featured</div>
              <span ref={nameRef} className="block tg-font-display text-sm sm:text-base font-bold leading-tight mt-0.5" data-testid="hero-dish-name">
                {activeDish.name}
              </span>
            </div>
          </div>

          <HeroThumbnails
            dishes={HERO_DISHES}
            activeIndex={activeIndex}
            onSelect={switchDish}
            autoplayPaused={paused}
            onTogglePause={() => setPaused((v) => !v)}
            reducedMotion={reducedMotion}
          />
        </div>
      </div>
    </section>
  )
}
