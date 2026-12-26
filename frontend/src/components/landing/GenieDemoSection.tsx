import React, { useState } from 'react'
import { ArrowRight, ChevronDown, ShieldCheck } from 'lucide-react'
import ConversationDemo from './ConversationDemo'

interface Props {
  reducedMotion: boolean
  onTryGenie: () => void
  onAskInLiveApp: (prompt: string) => void
}

const VERIFIED_PIPELINE = [
  {
    title: 'Intent understanding',
    detail: 'Parses cravings, spice level, budget, dietary rules and Hinglish queries via Groq / Nemotron / Gemini with deterministic fallback.',
  },
  {
    title: 'Catalogue retrieval',
    detail: 'Queries 120 restaurants and 3,000 dishes across 6 Indian cities with open-hours and Haversine ETA calculation.',
  },
  {
    title: 'MCP Streamable HTTP tools',
    detail: 'Runs 8 typed tools over /mcp (plus update_cart_item) authenticated with per-user Bearer JWT tokens.',
  },
  {
    title: 'Code-level preference & allergen filtering',
    detail: 'Filters 4 diets, 7 allergen tags, closed-restaurant status and delivery-fee-inclusive budgets in backend code. Allergen metadata is simulated/illustrative — confirm ingredients directly with restaurants in real-world use.',
  },
  {
    title: 'Recommendation ranking',
    detail: 'Orders eligible options by open status, rating, ETA, price total and matched user preferences.',
  },
  {
    title: 'Explicit order confirmation',
    detail: 'preview_order issues a 10-minute confirmation ID (plus double confirmation above ₹2,000) before place_order executes.',
  },
]

export default function GenieDemoSection({ reducedMotion, onTryGenie, onAskInLiveApp }: Props) {
  const [showArchitecture, setShowArchitecture] = useState(false)

  return (
    <section
      id="meet-genie"
      className="relative bg-[#FFFFFF] border-y border-[#E5E2DA] scroll-mt-16"
      style={{ paddingBlock: 'var(--tg-section-y)' }}
      data-testid="landing-meet-genie"
    >
      <div className="tg-container grid grid-cols-1 lg:grid-cols-12 items-start gap-8 lg:gap-10">
        {/* LEFT — Clean concise intro & expandable transparency panel */}
        <div className="lg:col-span-5 lg:sticky lg:top-24">
          <p className="text-[11px] font-bold tracking-[0.18em] uppercase text-[#103B30] mb-3">
            Meet Genie
          </p>
          <h2
            className="tg-font-display font-extrabold tracking-[-0.03em] leading-[1.05] text-[#171B17]"
            style={{ fontSize: 'var(--tg-section-size)' }}
          >
            Less searching.
            <br />
            Just ask{' '}
            <span className="tg-accent-italic text-[#F65D0A] font-semibold">Genie.</span>
          </h2>
          <p className="mt-3.5 max-w-[38ch] text-[var(--tg-body-size)] leading-relaxed text-[#5A5F57]">
            Tell Genie what you crave and discover meals that match your preferences.
          </p>

          <div className="mt-6">
            <button
              type="button"
              onClick={onTryGenie}
              data-testid="meet-genie-cta"
              className="tg-btn-primary group"
            >
              Open live Genie
              <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
            </button>
          </div>

          <p className="mt-4 inline-flex items-center gap-2 text-xs text-[#5A5F57]">
            <ShieldCheck className="h-4 w-4 text-[#103B30] shrink-0" aria-hidden="true" />
            <span>Cart, checkout (simulated), and live LLM chat require sign-in and explicit confirmation.</span>
          </p>

          {/* Compact expandable "How Genie works" panel */}
          <div className="mt-6 border-t border-[#E5E2DA] pt-4">
            <button
              type="button"
              aria-expanded={showArchitecture}
              aria-controls="genie-architecture-panel"
              onClick={() => setShowArchitecture((v) => !v)}
              data-testid="how-genie-works-toggle"
              className="w-full flex items-center justify-between gap-3 py-1 text-left text-sm font-bold text-[#171B17] hover:text-[#103B30] transition"
            >
              <span>How Genie works</span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-[#103B30] transition-transform duration-200 ${
                  showArchitecture ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {showArchitecture && (
              <ol
                id="genie-architecture-panel"
                className={`mt-3 space-y-2.5 border-l-2 border-[#EAF2EC] pl-4 ${reducedMotion ? '' : 'tg-panel-enter'}`}
                data-testid="how-genie-works-panel"
              >
                {VERIFIED_PIPELINE.map((item) => (
                  <li key={item.title} className="text-xs leading-relaxed text-[#5A5F57]">
                    <strong className="text-[#171B17] font-bold">{item.title}:</strong>{' '}
                    {item.detail}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>

        {/* RIGHT — Interactive Catalogue-Backed Genie Showcase */}
        <div className="lg:col-span-7">
          <ConversationDemo
            onTryGenie={onTryGenie}
            onAskInLiveApp={onAskInLiveApp}
            reducedMotion={reducedMotion}
          />
        </div>
      </div>
    </section>
  )
}
