import React from 'react'
import type { RestaurantSortMode } from '../../types'

const OPTIONS: Array<{ id: RestaurantSortMode; label: string }> = [
  { id: 'recommended', label: 'Recommended' },
  { id: 'cheapest', label: 'Cheapest' },
  { id: 'fastest', label: 'Fastest' },
  { id: 'highest_rated', label: 'Top Rated' },
  { id: 'nearest', label: 'Nearest' },
]

interface Props {
  value: RestaurantSortMode
  onChange: (next: RestaurantSortMode) => void
  disabled?: boolean
}

export default function RestaurantSortControls({ value, onChange, disabled }: Props) {
  return (
    <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar" role="tablist" aria-label="Sort restaurants">
      {OPTIONS.map((opt) => {
        const active = value === opt.id
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={active}
            disabled={disabled}
            onClick={() => onChange(opt.id)}
            data-testid={`sort-${opt.id}`}
            className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition whitespace-nowrap disabled:opacity-50 ${
              active
                ? 'border-orange-500 bg-orange-600 text-white shadow-sm'
                : 'border-slate-200 bg-white text-slate-600 hover:border-orange-300 hover:text-orange-700'
            }`}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}
