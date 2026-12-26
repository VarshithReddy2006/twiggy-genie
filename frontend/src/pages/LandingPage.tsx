import React, { useEffect } from 'react'
import '../styles/landing.css'
import { useReducedMotion } from '../hooks/useReducedMotion'
import ImageCreditsModal from '../components/discovery/ImageCreditsModal'
import LandingNavbar from '../components/landing/LandingNavbar'
import HeroSection from '../components/landing/HeroSection'
import GenieDemoSection from '../components/landing/GenieDemoSection'
import FoodDiscoverySection from '../components/landing/FoodDiscoverySection'
import CapabilitiesSection from '../components/landing/CapabilitiesSection'
import FinalCTA from '../components/landing/FinalCTA'
import LandingFooter from '../components/landing/LandingFooter'

interface Props {
  isAuthenticated: boolean
  onOpenAuth: (mode?: 'login' | 'signup') => void
  onOpenApp: () => void
  onSelectFood: (category: string, name: string) => void
  onSubmitPrompt: (prompt: string) => void
}

export default function LandingPage({
  isAuthenticated,
  onOpenAuth,
  onOpenApp,
  onSelectFood,
  onSubmitPrompt,
}: Props) {
  const reducedMotion = useReducedMotion()
  const [showCredits, setShowCredits] = React.useState(false)

  // Preload responsive primary hero dish (LCP image)
  useEffect(() => {
    const link = document.createElement('link')
    link.rel = 'preload'
    link.as = 'image'
    link.href = window.matchMedia?.('(max-width: 640px)').matches
      ? '/landing/hero/dishes/biryani-520.webp'
      : '/landing/hero/dishes/biryani.webp'
    link.setAttribute('fetchpriority', 'high')
    document.head.appendChild(link)
    return () => {
      document.head.removeChild(link)
    }
  }, [])

  const goExplore = () => {
    document.getElementById('explore')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const openGenie = () => {
    if (isAuthenticated) onOpenApp()
    else onOpenAuth('signup')
  }

  return (
    <div className="tg-landing min-h-screen" data-testid="cinematic-landing-page">
      <LandingNavbar
        isAuthenticated={isAuthenticated}
        onOpenAuth={onOpenAuth}
        onOpenApp={onOpenApp}
      />

      <main>
        {/* 1. Light Minimal Hero */}
        <HeroSection
          reducedMotion={reducedMotion}
          onStartExploring={goExplore}
          onSelectDish={onSelectFood}
          onSubmitPrompt={onSubmitPrompt}
        />

        {/* 2. Interactive Meet Genie (immediately after hero) */}
        <GenieDemoSection
          reducedMotion={reducedMotion}
          onTryGenie={openGenie}
          onAskInLiveApp={onSubmitPrompt}
        />

        {/* 3. Explore Food — Editorial 4:3 Gallery */}
        <FoodDiscoverySection
          reducedMotion={reducedMotion}
          onSelectFood={onSelectFood}
        />

        {/* 4. Compact Interactive Capabilities */}
        <CapabilitiesSection
          reducedMotion={reducedMotion}
          onTryGenie={openGenie}
        />

        {/* 5. Closing Light-Sage CTA */}
        <FinalCTA onAskGenie={openGenie} />
      </main>

      <LandingFooter
        onOpenCredits={() => setShowCredits(true)}
        onOpenApp={openGenie}
      />

      <ImageCreditsModal open={showCredits} onClose={() => setShowCredits(false)} />
    </div>
  )
}
