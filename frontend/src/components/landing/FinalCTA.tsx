import React from 'react'
import { ArrowRight } from 'lucide-react'

interface Props {
  onAskGenie: () => void
}

export default function FinalCTA({ onAskGenie }: Props) {
  return (
    <section
      className="bg-[#EAF2EC] text-[#171B17] border-t border-[#D7E4DA]"
      style={{ paddingBlock: 'clamp(56px, 6.5vw, 92px)' }}
      data-testid="landing-final-cta"
    >
      <div className="tg-container text-center max-w-[680px]">
        <h2
          className="tg-font-display font-extrabold tracking-[-0.03em] leading-[1.06] text-[#171B17]"
          style={{ fontSize: 'var(--tg-cta-size)' }}
        >
          Good food is one{' '}
          <span className="tg-accent-italic text-[#103B30] font-semibold">conversation</span> away.
        </h2>
        <p className="mt-3.5 text-[15px] sm:text-[17px] text-[#4A554E]">
          Sign in or explore a one-click demo profile to test live guardrails and MCP tools.
        </p>
        <div className="mt-7">
          <button
            type="button"
            onClick={onAskGenie}
            data-testid="final-cta-btn"
            className="tg-btn-forest group"
          >
            Get started with Genie
            <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
          </button>
        </div>
      </div>
    </section>
  )
}
