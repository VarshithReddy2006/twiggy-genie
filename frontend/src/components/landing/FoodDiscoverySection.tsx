import React, { useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { MEAL_TABS, getInitialMealTab } from '../../data/landingContent'
import type { MealTabId } from '../../data/landingContent'

interface Props {
  reducedMotion: boolean
  onSelectFood: (category: string, name: string) => void
}

export default function FoodDiscoverySection({ reducedMotion, onSelectFood }: Props) {
  const [activeTab, setActiveTab] = useState<MealTabId>(() => getInitialMealTab())

  const current = MEAL_TABS.find((t) => t.id === activeTab) || MEAL_TABS[0]

  return (
    <section
      id="explore"
      className="relative bg-[#FAF9F5] scroll-mt-16"
      style={{ paddingBlock: 'var(--tg-section-y)' }}
      data-testid="landing-discovery"
    >
      <div className="tg-container">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 mb-8">
          <div>
            <p className="text-[11px] font-bold tracking-[0.18em] uppercase text-[#103B30] mb-2.5">
              Explore food
            </p>
            <h2
              className="tg-font-display font-extrabold tracking-[-0.03em] leading-[1.04] text-[#171B17]"
              style={{ fontSize: 'var(--tg-section-size)' }}
            >
              What are you craving{' '}
              <span className="tg-accent-italic text-[#F65D0A] font-semibold">today?</span>
            </h2>
          </div>
          <p className="max-w-[36ch] text-[var(--tg-body-size)] leading-relaxed text-[#5A5F57]">
            Browse by time of day and pick any dish to search eligible nearby restaurants inside Genie.
          </p>
        </div>

        {/* Clean meal-category tabs */}
        <div
          role="tablist"
          aria-label="Meal categories"
          className="flex items-center gap-2 overflow-x-auto tg-snap-row pb-1 mb-7 border-b border-[#E5E2DA]"
        >
          {MEAL_TABS.map((tab) => {
            const active = tab.id === activeTab
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                data-testid={`meal-tab-${tab.id}`}
                className={`relative shrink-0 snap-start px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                  active
                    ? 'text-[#171B17]'
                    : 'text-[#5A5F57] hover:text-[#171B17]'
                }`}
              >
                {tab.label}
                {active && (
                  <span
                    className="absolute inset-x-0 bottom-[-1px] h-[2px] bg-[#C84608] rounded-full"
                    aria-hidden="true"
                  />
                )}
              </button>
            )
          })}
        </div>

        {/* Editorial 4:3 Food Gallery (no repetitive circular frames!) */}
        <div
          key={activeTab}
          className={`grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 sm:gap-5 ${
            reducedMotion ? '' : 'tg-panel-enter'
          }`}
        >
          {current.items.map((item) => {
            const cardSrc = item.image.replace('/food/', '/food/cards/')
            return (
              <button
                key={`${activeTab}-${item.name}`}
                type="button"
                onClick={() => onSelectFood(item.category, item.name)}
                data-testid={`landing-food-${item.category}`}
                className="group text-left rounded-2xl bg-white border border-[#E5E2DA] overflow-hidden shadow-[0_8px_22px_-16px_rgba(23,27,23,0.14)] hover:border-[#103B30]/35 hover:shadow-[0_14px_30px_-18px_rgba(16,59,48,0.2)] transition-all duration-200 focus:outline-none"
              >
                <div className="aspect-[4/3] w-full overflow-hidden bg-[#FFF3E4]">
                  <img
                    src={cardSrc}
                    alt={item.alt}
                    width={440}
                    height={330}
                    loading="lazy"
                    decoding="async"
                    {...({ fetchpriority: 'low' } as Record<string, string>)}
                    className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.05]"
                  />
                </div>
                <div className="p-3">
                  <div className="flex items-start justify-between gap-1.5">
                    <span className="text-[13.5px] font-bold leading-snug text-[#171B17] group-hover:text-[#103B30] transition-colors">
                      {item.name}
                    </span>
                    <ArrowUpRight
                      className="h-3.5 w-3.5 mt-0.5 shrink-0 text-[#5A5F57] group-hover:text-[#C84608] transition-colors"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="text-[11.5px] text-[#5A5F57] mt-0.5 leading-snug">{item.hint}</p>
                </div>
              </button>
            )
          })}
        </div>
      </div>
    </section>
  )
}
