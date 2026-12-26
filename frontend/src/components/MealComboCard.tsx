import React from 'react'
import { Info, Store } from 'lucide-react'
import type { MealComboPayload } from '../types'
import { formatAllergenSummary, formatDeliveryLabel } from '../utils/chatPresentation'
import { DietMark } from './discovery/FoodSuggestionItem'

export default function MealComboCard({ combo }: { combo: MealComboPayload }) {
  const delivery = formatDeliveryLabel(combo.delivery_fee, combo.subtotal)
  return (
    <div
      className="mt-2.5 rounded-xl border border-[#E6E7E0] bg-[#FAF9F5] overflow-hidden text-xs"
      data-testid="meal-combo-card"
    >
      <div className="px-3.5 py-2.5 border-b border-[#E6E7E0] bg-white flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 font-bold text-[13px] text-[#172B23] min-w-0">
          <Store className="w-3.5 h-3.5 text-[#103B30] shrink-0" aria-hidden="true" />
          <span className="truncate">{combo.restaurant_name}</span>
        </div>
        <span className="text-[11px] font-medium text-[#657169] shrink-0">
          {combo.items.reduce((sum, it) => sum + it.quantity, 0)} items
        </span>
      </div>

      <ul className="divide-y divide-[#E6E7E0]/80 px-3.5">
        {combo.items.map((it, idx) => (
          <li key={`${it.dish_name}-${idx}`} className="py-2.5 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 font-semibold text-[13px] text-[#172B23] flex-wrap">
                <DietMark diet={(it.veg_type as 'veg' | 'egg' | 'nonveg') || 'veg'} />
                <span className="break-words">
                  {it.quantity} × {it.dish_name}
                </span>
              </div>
              <div className="mt-0.5 pl-4 text-[11px] text-[#657169]">
                {formatAllergenSummary(it.allergens)}
              </div>
            </div>
            <span className="shrink-0 font-semibold text-[13px] text-[#172B23] tabular-nums">
              ₹{it.unit_price * it.quantity}
            </span>
          </li>
        ))}
      </ul>

      <div className="border-t border-[#E6E7E0] bg-white px-3.5 py-2.5 space-y-1 text-[12px] tabular-nums">
        <div className="flex items-center justify-between text-[#657169]">
          <span>Subtotal</span>
          <span>₹{combo.subtotal}</span>
        </div>
        <div className="flex items-center justify-between text-[#657169]">
          <span>Delivery</span>
          <span className={delivery.isFree ? 'font-semibold text-[#237A57]' : ''}>
            {delivery.label}
          </span>
        </div>
        <div className="flex items-center justify-between pt-1.5 border-t border-[#E6E7E0] font-bold text-[13px] text-[#172B23]">
          <span>Total payable</span>
          <span>₹{combo.total}</span>
        </div>
        {typeof combo.budget === 'number' && typeof combo.remaining_budget === 'number' && combo.remaining_budget >= 0 && (
          <div className="flex items-center justify-between text-[11px] text-[#237A57] font-medium pt-0.5">
            <span>Remaining budget (of ₹{combo.budget})</span>
            <span>₹{combo.remaining_budget}</span>
          </div>
        )}
      </div>

      {combo.serving_note && (
        <div className="px-3.5 py-2 border-t border-[#E6E7E0] bg-[#F5F2EB]/60 flex items-start gap-1.5 text-[11px] text-[#657169]">
          <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#657169]" aria-hidden="true" />
          <span>{combo.serving_note}</span>
        </div>
      )}
    </div>
  )
}
