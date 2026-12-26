import React, { useEffect, useRef, useState } from 'react'
import { ArrowRight, Mic, Square } from 'lucide-react'
import { HERO_DISHES, HERO_PROMPT_SUGGESTIONS } from '../../data/heroDishes'
import type { HeroDish } from '../../data/heroDishes'
import { MOTION, gsap } from '../../animations/motionConfig'
import { sanitizePromptInput } from '../../hooks/useLandingIntent'
import { HeroDishSelector, HeroPlateDisplay } from './HeroFoodCarousel'
import HeroIngredients from './HeroIngredients'

interface Props {
  reducedMotion: boolean
  onStartExploring: () => void
  onSelectDish: (category: string, name: string) => void
  onSubmitPrompt: (prompt: string) => void
}

type SpeechRecognitionCtor = new () => {
  lang: string
  interimResults: boolean
  onresult: ((ev: { results?: ArrayLike<ArrayLike<{ transcript?: string }>> }) => void) | null
  onerror: (() => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}

function getSpeechRecognition(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor
    webkitSpeechRecognition?: SpeechRecognitionCtor
  }
  return w.SpeechRecognition || w.webkitSpeechRecognition || null
}

export default function HeroSection({
  reducedMotion,
  onStartExploring,
  onSelectDish,
  onSubmitPrompt,
}: Props) {
  const [activeIndex, setActiveIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const [hoveringStage, setHoveringStage] = useState(false)
  const [isVisible, setIsVisible] = useState(true)
  const [prompt, setPrompt] = useState('')
  const [promptError, setPromptError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [listening, setListening] = useState(false)
  const [inputFocused, setInputFocused] = useState(false)
  const [voiceAvailable, setVoiceAvailable] = useState(false)
  const [isCompactScreen, setIsCompactScreen] = useState(false)

  const heroRef = useRef<HTMLElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const plateRef = useRef<HTMLDivElement>(null)
  const nameRef = useRef<HTMLSpanElement>(null)
  const tagRef = useRef<HTMLSpanElement>(null)
  const transitionTlRef = useRef<gsap.core.Timeline | null>(null)
  const submittingRef = useRef(false)
  const speechRef = useRef<InstanceType<SpeechRecognitionCtor> | null>(null)
  const touchStartX = useRef<number | null>(null)
  const mountedOnce = useRef(false)
  const activeIndexRef = useRef(0)

  activeIndexRef.current = activeIndex

  useEffect(() => {
    setVoiceAvailable(Boolean(getSpeechRecognition()))
    const mq = window.matchMedia?.('(max-width: 420px)')
    const syncCompact = () => setIsCompactScreen(Boolean(mq?.matches))
    syncCompact()
    mq?.addEventListener('change', syncCompact)
    return () => {
      mq?.removeEventListener('change', syncCompact)
      try {
        speechRef.current?.stop()
      } catch {
        // ignore
      }
      transitionTlRef.current?.kill()
    }
  }, [])

  // Pause autoplay when hero scrolls offscreen
  useEffect(() => {
    const el = heroRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const obs = new IntersectionObserver(
      (entries) => setIsVisible(entries[0]?.isIntersecting ?? true),
      { threshold: 0.2 },
    )
    obs.observe(el)
    return () => obs.disconnect()
  }, [])

  const activeDish = HERO_DISHES[activeIndex]

  // Short, non-blocking entrance (no layout-shifting headline height change)
  useEffect(() => {
    if (mountedOnce.current) return
    mountedOnce.current = true
    if (reducedMotion || !heroRef.current) return

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: MOTION.easeOut } })
      tl.from(
        plateRef.current,
        { y: 18, scale: 0.96, opacity: 0.25, duration: 0.55, clearProps: 'transform,opacity' },
        0,
      ).from(
        '.hero-ing-enter',
        { opacity: 0, duration: 0.45, stagger: 0.04, clearProps: 'opacity' },
        0.18,
      )
    }, heroRef)

    return () => ctx.revert()
  }, [reducedMotion])

  const hasTypedPrompt = prompt.trim().length > 0
  useEffect(() => {
    if (reducedMotion || paused || hoveringStage || !isVisible || listening || inputFocused || hasTypedPrompt) {
      return
    }
    const timer = window.setInterval(() => {
      if (document.hidden) return
      switchDish((activeIndexRef.current + 1) % HERO_DISHES.length)
    }, 8200)
    return () => window.clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused, hoveringStage, isVisible, listening, inputFocused, hasTypedPrompt, reducedMotion])

  // Smooth dish transition (550–750ms, rapid-click safe)
  const switchDish = (nextIdx: number) => {
    if (nextIdx === activeIndexRef.current) return

    if (transitionTlRef.current) {
      transitionTlRef.current.kill()
      transitionTlRef.current = null
    }
    if (plateRef.current) gsap.killTweensOf(plateRef.current)
    if (stageRef.current) gsap.killTweensOf(stageRef.current.querySelectorAll('.hero-ingredient'))
    gsap.killTweensOf([nameRef.current, tagRef.current].filter(Boolean))

    if (reducedMotion || !plateRef.current || !stageRef.current) {
      setActiveIndex(nextIdx)
      if (plateRef.current) gsap.set(plateRef.current, { clearProps: 'transform,opacity' })
      return
    }

    const dir = nextIdx > activeIndexRef.current ? 1 : -1
    const nextDish = HERO_DISHES[nextIdx]

    const tl = gsap.timeline({
      onComplete: () => {
        transitionTlRef.current = null
      },
    })
    transitionTlRef.current = tl

    tl.to(
      plateRef.current,
      { x: -22 * dir, scale: 0.94, opacity: 0, duration: 0.24, ease: 'power2.in' },
      0,
    )
      .to(
        stageRef.current.querySelectorAll('.hero-ingredient'),
        { opacity: 0, scale: 0.85, duration: 0.2, ease: 'power2.in' },
        0,
      )
      .to([nameRef.current, tagRef.current].filter(Boolean), { opacity: 0, duration: 0.16 }, 0)
      .call(() => setActiveIndex(nextIdx))
      .to({}, { duration: 0.04 })
      .fromTo(
        plateRef.current,
        { x: 24 * dir, scale: 0.94, opacity: 0 },
        { x: 0, scale: 1, opacity: 1, duration: 0.46, ease: MOTION.easeOut, clearProps: 'transform,opacity' },
      )
      .call(
        () => {
          const nextNodes = stageRef.current?.querySelectorAll('.hero-ingredient')
          if (!nextNodes?.length) return
          gsap.killTweensOf(nextNodes)
          gsap.fromTo(
            nextNodes,
            {
              x: (i: number) => (nextDish.ingredients[i]?.enterFrom.x ?? 0) * 0.55,
              y: (i: number) => (nextDish.ingredients[i]?.enterFrom.y ?? 14) * 0.55,
              opacity: 0,
            },
            {
              x: 0,
              y: 0,
              opacity: (_i: number, el: Element) => (el.getAttribute('data-ing-layer') === 'far' ? 0.65 : 1),
              duration: 0.46,
              stagger: 0.03,
              ease: MOTION.easeOut,
              clearProps: 'transform',
            },
          )
        },
        undefined,
        '-=0.38',
      )
      .fromTo(
        [nameRef.current, tagRef.current].filter(Boolean),
        { opacity: 0, y: 6 },
        { opacity: 1, y: 0, duration: 0.3, ease: MOTION.easeOut, clearProps: 'transform,opacity' },
        '-=0.32',
      )
  }

  const handleSubmit = (e?: React.FormEvent, explicitPrompt?: string) => {
    e?.preventDefault()
    if (submittingRef.current || submitting) return
    const value = sanitizePromptInput(explicitPrompt ?? prompt)
    if (!value) {
      setPromptError('Tell Genie what you are craving, or pick a quick suggestion.')
      return
    }
    setPromptError('')
    submittingRef.current = true
    setSubmitting(true)
    onSubmitPrompt(value)
    window.setTimeout(() => {
      submittingRef.current = false
      setSubmitting(false)
    }, 1200)
  }

  const handleMicToggle = () => {
    if (listening) {
      try {
        speechRef.current?.stop()
      } catch {
        // ignore
      }
      setListening(false)
      return
    }
    const SR = getSpeechRecognition()
    if (!SR) {
      setPromptError('Voice input is not supported in this browser — type your craving instead.')
      return
    }
    setPromptError('')
    const rec = new SR()
    rec.lang = 'en-IN'
    rec.interimResults = false
    rec.onresult = (ev) => {
      const clean = sanitizePromptInput(ev.results?.[0]?.[0]?.transcript || '')
      if (clean) setPrompt(clean)
    }
    rec.onerror = () => setPromptError('Could not hear that clearly. Try again or type your craving.')
    rec.onend = () => {
      setListening(false)
      speechRef.current = null
    }
    speechRef.current = rec
    setListening(true)
    rec.start()
  }

  const onExploreDish = (dish: HeroDish) => onSelectDish(dish.category, dish.name)

  return (
    <section
      id="top"
      ref={heroRef}
      className="relative bg-[#FAF9F5] text-[#171B17] pt-8 pb-12 sm:pt-12 sm:pb-16 lg:py-14 overflow-hidden"
      data-testid="hero-section"
    >
      {/* Subtle CSS architectural grid texture */}
      <div className="tg-light-grid pointer-events-none absolute inset-0" aria-hidden="true" />

      <div className="tg-container relative z-10 grid grid-cols-1 lg:grid-cols-12 items-center gap-8 lg:gap-6">
        {/* LEFT — Concise headline & primary AI prompt bar */}
        <div className="lg:col-span-6 text-center lg:text-left">
          <h1
            className="tg-font-display font-extrabold tracking-[-0.035em] leading-[1.01] text-[#171B17] min-h-[2.04em]"
            style={{ fontSize: 'var(--tg-hero-size)' }}
          >
            Whatever you’re craving,
            <br />
            just ask{' '}
            <span className="tg-accent-italic text-[#F65D0A] font-semibold">Genie.</span>
          </h1>

          <p className="mt-4 max-w-[44ch] mx-auto lg:mx-0 text-[15px] sm:text-[17px] leading-[1.6] text-[#5A5F57]">
            Discover personalised meals that match your taste, budget and preferences.
          </p>

          {/* Primary Conversational Prompt Input */}
          <form
            onSubmit={handleSubmit}
            className="mt-6 max-w-[520px] mx-auto lg:mx-0"
            noValidate
            aria-label="Ask Genie for food recommendations"
          >
            <label htmlFor="hero-ai-prompt" className="sr-only">
              Describe what you are craving
            </label>
            <div className="tg-prompt-light flex items-center gap-1 sm:gap-2 p-1.5 pl-4 sm:pl-5 rounded-full">
              <input
                id="hero-ai-prompt"
                type="text"
                value={prompt}
                onFocus={() => setInputFocused(true)}
                onBlur={() => setInputFocused(false)}
                onChange={(e) => {
                  setPrompt(e.target.value)
                  if (promptError) setPromptError('')
                }}
                disabled={submitting}
                placeholder={isCompactScreen ? 'Veg under ₹300' : 'Spicy veg food under ₹300...'}
                data-testid="hero-prompt-input"
                className="flex-1 min-w-0 bg-transparent text-[13.5px] sm:text-[15px] text-[#171B17] placeholder:text-[#6B7068] focus:outline-none py-2.5"
              />
              {voiceAvailable && (
                <button
                  type="button"
                  onClick={handleMicToggle}
                  aria-label={listening ? 'Stop voice input' : 'Speak your craving'}
                  aria-pressed={listening}
                  data-testid="hero-mic-button"
                  className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition ${
                    listening
                      ? 'bg-[#C84608] text-white ring-4 ring-[#F65D0A]/25'
                      : 'text-[#5A5F57] hover:text-[#103B30] hover:bg-[#EAF2EC]'
                  }`}
                >
                  {listening ? <Square className="h-3.5 w-3.5 fill-current" /> : <Mic className="h-4 w-4" />}
                </button>
              )}
              <button
                type="submit"
                disabled={submitting}
                data-testid="hero-cta-primary"
                className="tg-btn-primary !min-h-[44px] !px-4 sm:!px-5 shrink-0 text-[13.5px] sm:text-sm group"
              >
                <span>{submitting ? 'Opening…' : 'Ask Genie'}</span>
                <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
              </button>
            </div>
            {promptError && (
              <p role="alert" className="mt-2 px-4 text-left text-xs font-semibold text-[#C84608]">
                {promptError}
              </p>
            )}
          </form>

          {/* Quick Prompt Suggestions */}
          <div className="mt-3.5 flex flex-wrap items-center justify-center lg:justify-start gap-2">
            {HERO_PROMPT_SUGGESTIONS.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  setPrompt(item.prompt)
                  setPromptError('')
                  handleSubmit(undefined, item.prompt)
                }}
                data-testid={`hero-prompt-chip-${item.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                className="min-h-[34px] px-3.5 py-1.5 rounded-full border border-[#E5E2DA] bg-white hover:border-[#103B30]/45 hover:bg-[#EAF2EC]/55 text-xs font-medium text-[#343934] hover:text-[#103B30] transition"
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Secondary Action & Verified Stats */}
          <div className="mt-6 flex flex-wrap items-center justify-center lg:justify-start gap-x-6 gap-y-2 text-xs sm:text-[13px] font-medium text-[#5A5F57]">
            <button
              type="button"
              onClick={onStartExploring}
              className="font-semibold text-[#103B30] hover:text-[#C84608] underline underline-offset-4 transition"
            >
              Explore dishes
            </button>
            <span>
              120 restaurants <span className="mx-1.5 text-[#C84608]" aria-hidden="true">·</span> 3,000 dishes{' '}
              <span className="mx-1.5 text-[#C84608]" aria-hidden="true">·</span> 6 cities
            </span>
          </div>
        </div>

        {/* RIGHT — Clean Light-Mode Food Composition */}
        <div
          ref={stageRef}
          onMouseEnter={() => setHoveringStage(true)}
          onMouseLeave={() => setHoveringStage(false)}
          onTouchStart={(e) => {
            touchStartX.current = e.touches[0].clientX
          }}
          onTouchEnd={(e) => {
            if (touchStartX.current === null) return
            const dx = e.changedTouches[0].clientX - touchStartX.current
            touchStartX.current = null
            if (Math.abs(dx) > 48) {
              switchDish(
                dx < 0
                  ? (activeIndex + 1) % HERO_DISHES.length
                  : (activeIndex - 1 + HERO_DISHES.length) % HERO_DISHES.length,
              )
            }
          }}
          className="lg:col-span-6 relative flex flex-col items-center"
        >
          <div className="relative w-full max-w-[540px] aspect-square flex items-center justify-center">
            <div className="hero-ing-enter contents">
              <HeroIngredients
                ingredients={activeDish.ingredients}
                dishKey={activeDish.id}
                reducedMotion={reducedMotion}
              />
            </div>

            <HeroPlateDisplay
              dish={activeDish}
              onExploreDish={onExploreDish}
              plateRef={plateRef}
              reducedMotion={reducedMotion}
            />

            {/* Minimal dish label */}
            <div className="pointer-events-none absolute bottom-[1%] sm:bottom-[2%] left-1/2 -translate-x-1/2 z-30 text-center whitespace-nowrap">
              <span
                ref={tagRef}
                className="block text-[10.5px] font-bold tracking-[0.14em] uppercase text-[#5A5F57]"
              >
                {activeDish.tagline}
              </span>
              <span
                ref={nameRef}
                data-testid="hero-dish-name"
                className="block tg-font-display text-base sm:text-lg font-bold text-[#171B17] tracking-tight"
              >
                {activeDish.name}
              </span>
            </div>
          </div>

          <HeroDishSelector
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
