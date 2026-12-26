import React from 'react'
import { Clock } from 'lucide-react'
import FoodImage from './FoodImage'
import { upgradeToCardAsset } from '../../utils/foodImageMap'
import type { DiscoverySuggestion } from '../../types'

const DIET_STYLE: Record<DiscoverySuggestion['diet'], { label: string; dot: string; ring: string }> = {
  veg: { label: 'Veg', dot: 'bg-emerald-600', ring: 'border-emerald-600' },
  egg: { label: 'Egg', dot: 'bg-amber-500', ring: 'border-amber-500' },
  nonveg: { label: 'Non-veg', dot: 'bg-red-600', ring: 'border-red-600' },
}

export function DietMark({ diet, jain }: { diet: DiscoverySuggestion['diet']; jain?: boolean }) {
  const s = DIET_STYLE[diet]
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#657169] whitespace-nowrap">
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
  const cardImage = {
    ...item.image,
    image_url: upgradeToCardAsset(item.image.image_url),
  }
  return (
    <li className="w-[68vw] max-w-[240px] shrink-0 snap-start sm:w-[210px] lg:w-auto lg:max-w-none">
      <button
        type="button"
        disabled={disabled}
        onClick={() => onSelect(item)}
        className="group block w-full text-left rounded-2xl border border-[#E6E7E0] bg-white p-2.5 shadow-[0_6px_18px_-14px_rgba(23,43,35,0.14)] hover:border-[#103B30]/35 hover:shadow-[0_10px_24px_-16px_rgba(16,59,48,0.2)] transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C84608] focus-visible:ring-offset-2 disabled:opacity-60"
        aria-label={`${item.display_name}, ₹${item.estimated_total} total at ${item.restaurant_name}, about ${item.eta_minutes} minutes. Show options.`}
        data-testid="food-suggestion"
        data-dish-id={item.dish_id}
      >
        <FoodImage image={cardImage} name={item.display_name} diet={item.diet} className="rounded-xl" />
        <div className="px-0.5 pt-2.5">
          <div className="flex items-start justify-between gap-2 lg:min-h-[2.625rem]">
            <h3 className="line-clamp-2 text-[14.5px] font-bold leading-snug text-[#172B23] group-hover:text-[#103B30] transition-colors">
              {item.display_name}
            </h3>
            <span className="shrink-0 text-[14px] font-extrabold tabular-nums text-[#172B23]" data-testid="suggestion-price">
              ₹{item.estimated_total}
            </span>
          </div>
          <p className="mt-0.5 truncate text-xs text-[#657169]" title={item.restaurant_name}>
            {item.restaurant_name}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[#657169]">
            <span className="inline-flex items-center gap-1 whitespace-nowrap" data-testid="suggestion-eta">
              <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
              {item.eta_is_approximate ? '~' : ''}
              {item.eta_minutes} min
            </span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">
              <DietMark diet={item.diet} jain={item.jain_friendly} />
            </span>
          </div>
          <p className="mt-1 text-[11px] tabular-nums text-[#657169]" data-testid="suggestion-total">
            {item.delivery_fee > 0
              ? `₹${item.item_price} + ₹${item.delivery_fee} delivery`
              : `₹${item.item_price} · free delivery`}
          </p>
          {item.reason && (
            <p className="mt-1.5 text-[11.5px] font-medium text-[#C84608]">{item.reason}</p>
          )}
        </div>
      </button>
    </li>
  )
}
