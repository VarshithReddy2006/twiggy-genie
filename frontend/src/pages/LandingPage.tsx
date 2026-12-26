import React, { useEffect, useRef, useState } from 'react'
import '../styles/landing.css'
import { MOTION, ScrollTrigger, gsap } from '../animations/motionConfig'
import { useReducedMotion } from '../hooks/useReducedMotion'
import type { MealTabId } from '../data/landingContent'
import ImageCreditsModal from '../components/discovery/ImageCreditsModal'
import LandingNavbar from '../components/landing/LandingNavbar'
import HeroSection from '../components/landing/HeroSection'
import FoodDiscoverySection from '../components/landing/FoodDiscoverySection'
import GenieDemoSection from '../components/landing/GenieDemoSection'
import PersonalisationSection from '../components/landing/PersonalisationSection'
import DeliveryJourney from '../components/landing/DeliveryJourney'
import VoiceOrderingSection from '../components/landing/VoiceOrderingSection'
import GroupOrderingSection from '../components/landing/GroupOrderingSection'
import FinalCTA from '../components/landing/FinalCTA'
import LandingFooter from '../components/landing/LandingFooter'

interface Props {
  isAuthenticated: boolean
  onOpenAuth: (mode?: 'login' | 'signup') => void
  onOpenApp: () => void
  onSelectFood: (category: string, name: string) => void
}

export default function LandingPage({ isAuthenticated, onOpenAuth, onOpenApp, onSelectFood }: Props) {
  const reducedMotion = useReducedMotion()
  const rootRef = useRef<HTMLDivElement>(null)
  const [mealTab, setMealTab] = useState<MealTabId | null>(null)
  const [showCredits, setShowCredits] = useState(false)

  // Preload the first hero plate (LCP image)
  useEffect(() => {
    const link = document.createElement('link')
    link.rel = 'preload'
    link.as = 'image'
    link.href = '/food/veg-dum-biryani.webp'
    document.head.appendChild(link)
    return () => {
      document.head.removeChild(link)
    }
  }, [])

  // Gentle scroll-linked section entrances (never blocks content, zero scroll traps)
  useEffect(() => {
    if (reducedMotion || !rootRef.current) return
    let active = true
    const ctx = gsap.context(() => {
      gsap.utils.toArray<HTMLElement>('.tg-reveal').forEach((el) => {
        gsap.from(el, {
          y: 28,
          opacity: 0,
          duration: 0.72,
          ease: MOTION.easeOut,
          clearProps: 'transform,opacity',
          scrollTrigger: {
            trigger: el,
            start: 'top 84%',
            once: true,
          },
        })
      })
    }, rootRef)
    document.fonts?.ready?.then(() => {
      if (active) ScrollTrigger.refresh()
    })
    return () => {
      active = false
      ctx.revert()
    }
  }, [reducedMotion])

  const jumpToMeal = (tab: MealTabId) => {
    setMealTab(tab)
    const el = document.getElementById('explore')
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const goExplore = () => {
    const el = document.getElementById('explore')
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const goHow = () => {
    const el = document.getElementById('how-it-works')
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const openGenie = () => {
    if (isAuthenticated) onOpenApp()
    else onOpenAuth('signup')
  }

  return (
    <div ref={rootRef} className="tg-landing min-h-screen" data-testid="cinematic-landing-page">
      <LandingNavbar
        isAuthenticated={isAuthenticated}
        onOpenAuth={onOpenAuth}
        onOpenApp={onOpenApp}
      />

      <main>
        {/* Scene 01 — The Craving */}
        <HeroSection
          reducedMotion={reducedMotion}
          onStartExploring={goExplore}
          onSelectDish={onSelectFood}
          onSeeHowItWorks={goHow}
        />

        {/* Scene 02 — Discover Your Food */}
        <FoodDiscoverySection
          reducedMotion={reducedMotion}
          onSelectFood={onSelectFood}
          externalTab={mealTab}
        />

        {/* Scene 03 — Meet Genie */}
        <GenieDemoSection
          reducedMotion={reducedMotion}
          onTryGenie={openGenie}
        />

        {/* Scene 04 — Personalised For You */}
        <PersonalisationSection reducedMotion={reducedMotion} />

        {/* Scene 05 — From Craving To Doorstep */}
        <DeliveryJourney reducedMotion={reducedMotion} />

        {/* Scene 06 — Order Your Way (Voice/Hinglish + Group Ordering) */}
        <section
          id="order-your-way"
          className="relative bg-[#FFFAF3] scroll-mt-16 overflow-hidden"
          style={{ paddingBlock: 'var(--tg-section-y)' }}
          data-testid="landing-order-your-way"
        >
          <div className="tg-container space-y-24 lg:space-y-32">
            <div className="tg-reveal max-w-2xl">
              <p className="text-[11px] font-extrabold tracking-[0.18em] uppercase text-[#C84608] mb-3">
                Order your way
              </p>
              <h2
                className="tg-font-display font-extrabold tracking-[-0.03em] leading-[1.02] text-[#20201E]"
                style={{ fontSize: 'var(--tg-section-size)' }}
              >
                However you order,
                <br />
                Genie <span className="tg-accent-italic text-[#F65D0A]">gets it.</span>
              </h2>
            </div>

            <div className="tg-reveal">
              <VoiceOrderingSection onTryVoice={openGenie} reducedMotion={reducedMotion} />
            </div>

            <div className="tg-reveal">
              <GroupOrderingSection onStartGroup={openGenie} />
            </div>
          </div>
        </section>

        {/* Scene 07 — Still Hungry? */}
        <FinalCTA onAskGenie={openGenie} reducedMotion={reducedMotion} />
      </main>

      <LandingFooter
        onJumpToMeal={jumpToMeal}
        onOpenCredits={() => setShowCredits(true)}
        onOpenApp={openGenie}
      />

      <ImageCreditsModal open={showCredits} onClose={() => setShowCredits(false)} />
    </div>
  )
}
