import React from 'react'
import { MEAL_TABS } from '../../data/landingContent'
import type { MealTabId } from '../../data/landingContent'

interface Props {
  active: MealTabId
  onChange: (next: MealTabId) => void
}

export default function MealTabs({ active, onChange }: Props) {
  return (
    <div
      className="flex items-center gap-2 sm:gap-6 overflow-x-auto tg-snap-row border-b border-[#20201E]/10 pb-0.5"
      role="tablist"
      aria-label="Browse food by meal time"
    >
      {MEAL_TABS.map((tab) => {
        const isActive = active === tab.id
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            data-testid={`meal-tab-${tab.id}`}
            onClick={() => onChange(tab.id)}
            className={`relative shrink-0 snap-start pb-3.5 text-sm sm:text-[15px] font-bold whitespace-nowrap transition-colors ${
              isActive ? 'text-[#20201E]' : 'text-[#686761] hover:text-[#20201E]'
            }`}
          >
            {tab.label}
            <span
              className={`absolute inset-x-0 bottom-[-1px] h-[3px] rounded-full bg-[#F65D0A] transition-transform duration-300 ${
                isActive ? 'scale-x-100' : 'scale-x-0'
              }`}
              aria-hidden="true"
            />
          </button>
        )
      })}
    </div>
  )
}
