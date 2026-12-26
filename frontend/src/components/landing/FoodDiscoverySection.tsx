import React, { useEffect, useRef, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { MEAL_TABS, getInitialMealTab } from '../../data/landingContent'
import type { MealTabId } from '../../data/landingContent'
import { MOTION, gsap } from '../../animations/motionConfig'
import MealTabs from './MealTabs'

interface Props {
  reducedMotion: boolean
  onSelectFood: (category: string, name: string) => void
  externalTab?: MealTabId | null
}

const STAGGER_OFFSETS = ['lg:mt-0', 'lg:mt-10', 'lg:mt-3', 'lg:mt-12', 'lg:mt-4', 'lg:mt-8']

export default function FoodDiscoverySection({ reducedMotion, onSelectFood, externalTab }: Props) {
  const [activeTab, setActiveTab] = useState<MealTabId>(() => getInitialMealTab())
  const gridRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (externalTab) setActiveTab(externalTab)
  }, [externalTab])

  const current = MEAL_TABS.find((t) => t.id === activeTab) || MEAL_TABS[0]

  useEffect(() => {
    if (reducedMotion || !gridRef.current) return
    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.discovery-orb',
        { y: 24, opacity: 0, scale: 0.94 },
        { y: 0, opacity: 1, scale: 1, duration: 0.55, stagger: 0.06, ease: MOTION.easeOut, clearProps: 'transform' },
      )
    }, gridRef)
    return () => ctx.revert()
  }, [activeTab, reducedMotion])

  return (
    <section
      id="explore"
      className="relative bg-[#FFF1DC] scroll-mt-20 overflow-hidden"
      style={{ paddingBlock: 'var(--tg-section-y)' }}
      data-testid="landing-discovery"
    >
      {/* Soft top organic curve bridging Ivory -> Cream */}
      <svg
        viewBox="0 0 1440 80"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-0 top-0 h-10 sm:h-14 w-full text-[#FFFAF3]"
        aria-hidden="true"
      >
        <path d="M0 0 L1440 0 L1440 16 C 1080 86, 360 -20, 0 58 Z" fill="currentColor" />
      </svg>

      <div className="tg-container relative z-10 pt-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
          <div>
            <p className="text-[11px] font-extrabold tracking-[0.18em] uppercase text-[#C84608] mb-3">
              Discover your food
            </p>
            <h2
              className="tg-font-display font-extrabold tracking-[-0.03em] leading-[1.02] text-[#20201E]"
              style={{ fontSize: 'var(--tg-section-size)' }}
            >
              What are you
              <br />
              craving <span className="tg-accent-italic text-[#F65D0A]">today?</span>
            </h2>
          </div>
          <p className="max-w-[36ch] text-[var(--tg-body-size)] leading-relaxed text-[#686761]">
            Something spicy, something comforting, or something completely different? Pick a dish to explore eligible restaurants nearby.
          </p>
        </div>

        <MealTabs active={activeTab} onChange={setActiveTab} />

        {/* Staggered circular food cutouts (no enclosing rectangular cards!) */}
        <div
          ref={gridRef}
          className="mt-12 flex lg:grid lg:grid-cols-6 gap-7 lg:gap-5 overflow-x-auto lg:overflow-visible tg-snap-row pb-6 -mx-5 px-5 lg:mx-0 lg:px-0 min-h-[260px]"
        >
          {current.items.map((item, idx) => (
            <button
              key={`${activeTab}-${item.name}`}
              type="button"
              onClick={() => onSelectFood(item.category, item.name)}
              data-testid={`landing-food-${item.category}`}
              className={`discovery-orb tg-dish-orb group shrink-0 snap-start w-[58vw] max-w-[210px] lg:w-auto lg:max-w-none flex flex-col items-center text-center focus:outline-none ${STAGGER_OFFSETS[idx % STAGGER_OFFSETS.length]}`}
            >
              <div className="relative w-[164px] h-[164px] sm:w-[176px] sm:h-[176px] lg:w-full lg:h-auto lg:aspect-square flex items-center justify-center">
                {/* Partial incomplete decorative ring */}
                <svg
                  viewBox="0 0 200 200"
                  className="tg-dish-ring pointer-events-none absolute -inset-2.5 w-[calc(100%+20px)] h-[calc(100%+20px)] text-[#F65D0A]"
                  fill="none"
                  aria-hidden="true"
                >
                  <circle
                    cx="100"
                    cy="100"
                    r="94"
                    stroke="currentColor"
                    strokeOpacity="0.45"
                    strokeWidth="2"
                    strokeDasharray="175 130 60 120"
                    strokeLinecap="round"
                  />
                </svg>

                <div className="tg-dish-photo w-full h-full rounded-full overflow-hidden shadow-[0_22px_38px_-18px_rgba(9,43,35,0.28)] border-[5px] border-[#FFFAF3] bg-white">
                  <img
                    src={item.image}
                    alt={item.alt}
                    width={320}
                    height={320}
                    loading="lazy"
                    decoding="async"
                    className={`h-full w-full object-cover ${item.category === 'thali' ? 'object-bottom scale-[1.28]' : ''}`}
                  />
                </div>
              </div>

              <div className="mt-5 flex items-center gap-1 text-[16px] font-bold text-[#20201E] group-hover:text-[#F65D0A] transition-colors">
                <span>{item.name}</span>
                <ArrowUpRight className="h-4 w-4 opacity-0 -translate-x-1 transition-all duration-300 group-hover:opacity-100 group-hover:translate-x-0" />
              </div>
              <span className="mt-0.5 text-xs font-medium text-[#686761]">{item.hint}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Organic Forest Green curved divider leading into Scene 03 */}
      <svg
        viewBox="0 0 1440 120"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-0 bottom-[-1px] h-14 sm:h-24 w-full text-[#123D32]"
        aria-hidden="true"
      >
        <path d="M0 120 L1440 120 L1440 12 C 1100 128, 420 18, 0 92 Z" fill="currentColor" />
      </svg>
    </section>
  )
}
