import React from 'react'
import { GITHUB_REPO_URL } from '../../data/landingContent'
import type { MealTabId } from '../../data/landingContent'

interface Props {
  onJumpToMeal: (tab: MealTabId) => void
  onOpenCredits: () => void
  onOpenApp: () => void
}

export default function LandingFooter({ onJumpToMeal, onOpenCredits, onOpenApp }: Props) {
  const scrollTo = (id: string) => {
    const el = document.getElementById(id)
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <footer className="bg-[#092B23] text-[#FFFAF3] pt-16 pb-10">
      <div className="tg-container">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-10 pb-12 border-b border-[#FFFAF3]/12">
          <div className="lg:col-span-5">
            <div className="inline-flex items-center gap-2.5">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-[#F65D0A] text-white">
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 13a8 8 0 0 1 16 0" />
                  <path d="M2 13h20" />
                  <path d="M12 5V3" />
                  <path d="M6 17h12" />
                </svg>
              </span>
              <span className="tg-font-display text-2xl font-extrabold tracking-tight">
                Twiggy <span className="text-[#FFCA45]">Genie</span>
              </span>
            </div>
            <p className="mt-4 max-w-[36ch] text-sm leading-relaxed text-[#E1F3E8]/75">
              Your conversational AI companion for discovering and ordering food.
            </p>
          </div>

          <div className="lg:col-span-2">
            <h4 className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#FFCA45] mb-4">Explore</h4>
            <ul className="space-y-2.5 text-sm text-[#E1F3E8]/80">
              {([
                ['breakfast', 'Breakfast'],
                ['lunch', 'Lunch'],
                ['dinner', 'Dinner'],
                ['evening', 'Snacks'],
              ] as Array<[MealTabId, string]>).map(([id, label]) => (
                <li key={id}>
                  <button type="button" onClick={() => onJumpToMeal(id)} className="hover:text-white transition">
                    {label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-2">
            <h4 className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#FFCA45] mb-4">Product</h4>
            <ul className="space-y-2.5 text-sm text-[#E1F3E8]/80">
              <li><button type="button" onClick={() => scrollTo('meet-genie')} className="hover:text-white transition">Meet Genie</button></li>
              <li><button type="button" onClick={() => scrollTo('order-your-way')} className="hover:text-white transition">Voice ordering</button></li>
              <li><button type="button" onClick={() => scrollTo('order-your-way')} className="hover:text-white transition">Group ordering</button></li>
              <li><button type="button" onClick={() => scrollTo('how-it-works')} className="hover:text-white transition">How it works</button></li>
            </ul>
          </div>

          <div className="lg:col-span-3">
            <h4 className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#FFCA45] mb-4">Information</h4>
            <ul className="space-y-2.5 text-sm text-[#E1F3E8]/80">
              <li>
                <button type="button" onClick={onOpenCredits} data-testid="footer-image-credits" className="hover:text-white transition">
                  Image credits &amp; licenses
                </button>
              </li>
              <li>
                <a href={GITHUB_REPO_URL} target="_blank" rel="noreferrer" className="hover:text-white transition">
                  GitHub repository
                </a>
              </li>
              <li>
                <button type="button" onClick={onOpenApp} className="hover:text-white transition">
                  Open Twiggy Genie
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#E1F3E8]/60">
          <p>Twiggy Genie · India AI Open Round 2 hackathon implementation with simulated food delivery.</p>
          <p>120 restaurants · 3,000 dishes · 6 Indian cities</p>
        </div>
      </div>
    </footer>
  )
}
