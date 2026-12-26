import React from 'react'
import { ArrowRight, Users } from 'lucide-react'
import { GROUP_DEMO_PICKS } from '../../data/landingContent'

interface Props {
  onStartGroup: () => void
}

export default function GroupOrderingSection({ onStartGroup }: Props) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 items-center gap-10 lg:gap-12">
      {/* Editorial Copy */}
      <div className="lg:col-span-5 order-2 lg:order-1">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#123D32] mb-4">
          <Users className="h-3.5 w-3.5 text-[#F65D0A]" /> Group ordering
        </div>
        <h3 className="tg-font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-[#20201E]">
          One shared link.
          <br />
          <span className="tg-accent-italic text-[#123D32]">Everyone chooses.</span>
        </h3>
        <p className="mt-4 text-[var(--tg-body-size)] leading-relaxed text-[#686761] max-w-[40ch]">
          Friends add their own dishes from one shared restaurant order—each checked against their personal diet and allergens.
        </p>

        {/* Subtle sequential member picks (illustrative) */}
        <ul className="mt-6 space-y-2.5 max-w-sm">
          {GROUP_DEMO_PICKS.map((p) => (
            <li key={p.name} className="flex items-center justify-between gap-3 border-b border-[#20201E]/8 pb-2.5 text-sm">
              <div>
                <span className="font-bold text-[#20201E]">{p.name}</span>
                <span className="text-[#686761]"> — {p.dish}</span>
              </div>
              <span className="text-[11px] font-semibold text-[#123D32] whitespace-nowrap">{p.note}</span>
            </li>
          ))}
        </ul>

        <button
          type="button"
          onClick={onStartGroup}
          data-testid="landing-group-cta"
          className="mt-7 tg-btn-primary"
        >
          Start a group order <ArrowRight className="h-4 w-4 tg-btn-arrow" />
        </button>
      </div>

      {/* Lifestyle Photo */}
      <div className="lg:col-span-7 order-1 lg:order-2 relative">
        <div className="aspect-[4/3] overflow-hidden rounded-[32px] shadow-[0_30px_60px_-24px_rgba(9,43,35,0.28)] bg-[#FFF1DC]">
          <img
            src="/landing/lifestyle/group-ordering.webp"
            alt="Four Indian friends smiling and sharing biryani, naan, and paneer curry together"
            width={1100}
            height={825}
            loading="lazy"
            className="h-full w-full object-cover"
          />
        </div>
        <div className="hidden sm:inline-flex items-center gap-2 absolute -top-4 left-6 rounded-full bg-[#FFFAF3] px-4 py-2 text-xs font-bold text-[#123D32] shadow-[0_14px_28px_-14px_rgba(9,43,35,0.3)]">
          <span className="h-2 w-2 rounded-full bg-[#F65D0A]" /> Illustrative shared order
        </div>
      </div>
    </div>
  )
}
