import React, { useState } from 'react'
import { Clock, Plus } from 'lucide-react'
import type { ExploreOption } from '../../types'
import { DietMark } from './FoodSuggestionItem'

interface Props {
  options: ExploreOption[]
  /** Must use the existing guarded cart API (POST /api/cart/items). */
  onAdd: (opt: ExploreOption) => Promise<void>
  disabled?: boolean
}

export default function ExploreOptionsCard({ options, onAdd, disabled }: Props) {
  const [pending, setPending] = useState<string | null>(null)
  if (!options.length) return null
  return (
    <ul className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200" data-testid="explore-options">
      {options.map((o) => (
        <li key={o.dish_id} className="flex items-center justify-between gap-3 px-3 py-2.5">
          <div className="min-w-0">
            <div className="truncate text-[13px] font-semibold text-slate-900">{o.dish_name}</div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
              <span className="truncate">{o.restaurant_name}</span>
              <span className="inline-flex items-center gap-0.5">
                <Clock className="h-3 w-3" />~{o.eta_minutes} min
              </span>
              <DietMark diet={o.diet as 'veg' | 'egg' | 'nonveg'} />
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <div className="text-right">
              <div className="text-[13px] font-bold tabular-nums text-slate-900">₹{o.item_price}</div>
              <div className="text-[10px] text-slate-400 tabular-nums">
                {o.delivery_fee ? `₹${o.estimated_total} with delivery` : 'free delivery'}
              </div>
            </div>
            <button
              type="button"
              disabled={disabled || pending !== null}
              onClick={async () => {
                setPending(o.dish_id)
                try {
                  await onAdd(o)
                } finally {
                  setPending(null)
                }
              }}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-orange-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-orange-700 disabled:opacity-50"
              aria-label={`Add ${o.dish_name} from ${o.restaurant_name} to cart`}
              data-testid="explore-add"
            >
              <Plus className="h-3 w-3" />
              {pending === o.dish_id ? 'Adding…' : 'Add'}
            </button>
          </div>
        </li>
      ))}
    </ul>
  )
}
