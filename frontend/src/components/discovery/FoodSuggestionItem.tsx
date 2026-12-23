import React from 'react'
import { Clock } from 'lucide-react'
import FoodImage from './FoodImage'
import type { DiscoverySuggestion } from '../../types'

const DIET_STYLE: Record<DiscoverySuggestion['diet'], { label: string; dot: string; ring: string }> = {
  veg: { label: 'Veg', dot: 'bg-emerald-600', ring: 'border-emerald-600' },
  egg: { label: 'Egg', dot: 'bg-amber-500', ring: 'border-amber-500' },
  nonveg: { label: 'Non-veg', dot: 'bg-red-600', ring: 'border-red-600' },
}

export function DietMark({ diet, jain }: { diet: DiscoverySuggestion['diet']; jain?: boolean }) {
  const s = DIET_STYLE[diet]
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
      <span className={`inline-flex h-3 w-3 items-center justify-center rounded-[3px] border ${s.ring}`} aria-hidden="true">
        <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
      </span>
      {s.label}
      {jain && diet === 'veg' ? ' · Jain' : ''}
    </span>
  )
}

interface Props {
  item: DiscoverySuggestion
  onSelect: (item: DiscoverySuggestion) => void
  disabled?: boolean
}

export default function FoodSuggestionItem({ item, onSelect, disabled }: Props) {
  return (
    <li className="w-[68vw] max-w-[240px] shrink-0 snap-start sm:w-[210px] lg:w-auto lg:max-w-none">
      <button
        type="button"
        disabled={disabled}
        onClick={() => onSelect(item)}
        className="group block w-full text-left rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 disabled:opacity-60"
        aria-label={`${item.display_name}, ₹${item.item_price} at ${item.restaurant_name}, about ${item.eta_minutes} minutes. Show options.`}
        data-testid="food-suggestion"
        data-dish-id={item.dish_id}
      >
        <FoodImage image={item.image} name={item.display_name} diet={item.diet} />
        <div className="px-0.5 pt-2.5">
          <div className="flex items-start justify-between gap-2 lg:min-h-[2.625rem]">
            <h3 className="line-clamp-2 text-[15px] font-bold leading-snug text-slate-900 group-hover:text-orange-700 transition-colors">
              {item.display_name}
            </h3>
            <span className="shrink-0 text-[15px] font-bold tabular-nums text-slate-900" data-testid="suggestion-price">
              ₹{item.item_price}
            </span>
          </div>
          <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1" data-testid="suggestion-eta">
              <Clock className="h-3 w-3" />
              {item.eta_is_approximate ? '~' : ''}
              {item.eta_minutes} min
            </span>
            <span aria-hidden="true">·</span>
            <DietMark diet={item.diet} jain={item.jain_friendly} />
          </div>
          <p className="mt-1 truncate text-xs text-slate-500" title={item.restaurant_name}>
            {item.restaurant_name}
          </p>
          <p className="text-[11px] tabular-nums text-slate-500" data-testid="suggestion-total">
            {item.delivery_fee > 0
              ? `₹${item.estimated_total} incl. ₹${item.delivery_fee} delivery`
              : `₹${item.estimated_total} · free delivery`}
          </p>
          <p className="mt-1.5 text-xs font-medium text-orange-700">{item.reason}</p>
          {item.restaurant_count > 1 && (
            <p className="mt-0.5 text-[11px] text-slate-400">
              {item.restaurant_count} restaurants · from ₹{item.starting_price}
            </p>
          )}
        </div>
      </button>
    </li>
  )
}
