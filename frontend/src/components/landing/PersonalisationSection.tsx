import React, { useState } from 'react'
import { PERSONALISATION_CALLOUTS } from '../../data/landingContent'

interface Props {
  reducedMotion: boolean
}

export default function PersonalisationSection({ reducedMotion }: Props) {
  const [selectedId, setSelectedId] = useState<string>('diet')
  const active = PERSONALISATION_CALLOUTS.find((c) => c.id === selectedId) || PERSONALISATION_CALLOUTS[0]

  const posMap: Record<string, string> = {
    'top-left': 'lg:top-[10%] lg:left-0 lg:text-right',
    'top-right': 'lg:top-[10%] lg:right-0 lg:text-left',
    'bottom-left': 'lg:bottom-[10%] lg:left-0 lg:text-right',
    'bottom-right': 'lg:bottom-[10%] lg:right-0 lg:text-left',
  }

  return (
    <section
      id="features"
      className="relative bg-[#FFFAF3] scroll-mt-16 overflow-hidden"
      style={{ paddingBlock: 'var(--tg-section-y)' }}
      data-testid="landing-personalisation"
    >
      <div className="tg-container relative z-10">
        <div className="text-center max-w-2xl mx-auto mb-14 lg:mb-20">
          <p className="text-[11px] font-extrabold tracking-[0.18em] uppercase text-[#C84608] mb-3">
            Personalised for you
          </p>
          <h2
            className="tg-font-display font-extrabold tracking-[-0.03em] leading-[1.02] text-[#20201E]"
            style={{ fontSize: 'var(--tg-section-size)' }}
          >
            Your taste. <span className="tg-accent-italic text-[#123D32]">Your rules.</span>
          </h2>
        </div>

        {/* Desktop radial editorial composition around central thali */}
        <div className="relative lg:min-h-[520px] flex flex-col items-center justify-center">
          {/* Thin SVG connector lines on desktop */}
          <svg
            viewBox="0 0 1000 500"
            className="hidden lg:block pointer-events-none absolute inset-0 w-full h-full"
            fill="none"
            aria-hidden="true"
          >
            <path d="M270 110 C 340 120, 365 160, 410 190" stroke={selectedId === 'diet' ? '#F65D0A' : '#20201E'} strokeOpacity={selectedId === 'diet' ? 0.9 : 0.22} strokeWidth="2" strokeDasharray="6 6" />
            <path d="M730 110 C 660 120, 635 160, 590 190" stroke={selectedId === 'budget' ? '#F65D0A' : '#20201E'} strokeOpacity={selectedId === 'budget' ? 0.9 : 0.22} strokeWidth="2" strokeDasharray="6 6" />
            <path d="M270 390 C 340 380, 365 340, 410 310" stroke={selectedId === 'location' ? '#F65D0A' : '#20201E'} strokeOpacity={selectedId === 'location' ? 0.9 : 0.22} strokeWidth="2" strokeDasharray="6 6" />
            <path d="M730 390 C 660 380, 635 340, 590 310" stroke={selectedId === 'allergen' ? '#F65D0A' : '#20201E'} strokeOpacity={selectedId === 'allergen' ? 0.9 : 0.22} strokeWidth="2" strokeDasharray="6 6" />
          </svg>

          {/* Central Indian Thali */}
          <div className="relative z-10 w-[260px] h-[260px] sm:w-[320px] sm:h-[320px] lg:w-[360px] lg:h-[360px] flex items-center justify-center">
            <div className="absolute inset-[-18px] rounded-full bg-[#FFCA45]/35" aria-hidden="true" />
            {!reducedMotion && (
              <>
                <img src="/landing/ingredients/coriander.webp" alt="" width={72} height={72} loading="lazy" className="hidden sm:block tg-ingredient tg-float-a absolute -top-6 -left-6 w-16 rotate-[-18deg]" aria-hidden="true" />
                <img src="/landing/ingredients/lemon-wedge.webp" alt="" width={72} height={72} loading="lazy" className="hidden sm:block tg-ingredient tg-float-b absolute -bottom-4 -right-6 w-16 rotate-[16deg]" aria-hidden="true" />
              </>
            )}
            <div className="relative w-full h-full rounded-full overflow-hidden tg-plate-shadow border-[8px] border-[#FFFAF3] bg-[#FFF1DC]">
              <img
                src="/food/veg-thali-coastal.webp"
                alt="Traditional vegetarian Indian thali platter"
                width={380}
                height={380}
                loading="lazy"
                className="h-full w-full object-cover object-bottom scale-[1.28]"
              />
            </div>
          </div>

          {/* Four contextual annotations (no boxed cards!) */}
          <div className="mt-10 lg:mt-0 grid grid-cols-1 sm:grid-cols-2 lg:block gap-6 w-full">
            {PERSONALISATION_CALLOUTS.map((c) => {
              const isSelected = c.id === selectedId
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  onMouseEnter={() => setSelectedId(c.id)}
                  data-testid={`pers-callout-${c.id}`}
                  className={`lg:absolute lg:w-[270px] text-left focus:outline-none group ${posMap[c.position]}`}
                >
                  <div className={`inline-flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.14em] transition-colors ${isSelected ? 'text-[#F65D0A]' : 'text-[#123D32]'}`}>
                    <span className={`h-2 w-2 rounded-full transition-colors ${isSelected ? 'bg-[#F65D0A]' : 'bg-[#123D32]/40'}`} />
                    {c.title}
                  </div>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-[#686761] group-hover:text-[#20201E] transition-colors">
                    {c.copy}
                  </p>
                </button>
              )
            })}
          </div>
        </div>

        {/* Grounded illustrative detail readout */}
        <div className="mt-10 lg:mt-6 mx-auto max-w-xl rounded-full sm:rounded-2xl bg-[#E1F3E8] px-6 py-3.5 text-center">
          <span className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#123D32]">
            {active.sampleLabel}
          </span>
          <p className="mt-1 text-xs sm:text-[13px] font-medium text-[#092B23]" data-testid="pers-detail">
            {active.sampleDetail}
          </p>
        </div>
        <p className="mt-3 text-center text-[11px] text-[#686761]">
          Allergen filtering relies on available merchant-provided catalogue metadata. Always confirm severe allergies directly with the restaurant.
        </p>
      </div>
    </section>
  )
}
