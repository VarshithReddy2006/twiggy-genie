import React from 'react'
import { SearchX } from 'lucide-react'

interface Props {
  reason: string
  hint?: string | null
  onResetFilters?: () => void
  hasFilters?: boolean
}

export default function RestaurantEmptyState({ reason, hint, onResetFilters, hasFilters }: Props) {
  return (
    <div
      className="mt-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/80 px-4 py-5 text-center"
      data-testid="restaurant-empty-state"
    >
      <SearchX className="mx-auto h-7 w-7 text-slate-400" />
      <p className="mt-2 text-[13px] font-semibold text-slate-800">{reason}</p>
      {hint && <p className="mt-1 text-[11px] text-slate-500">{hint}</p>}
      {hasFilters && onResetFilters && (
        <button
          type="button"
          onClick={onResetFilters}
          className="mt-3 rounded-full border border-orange-300 bg-white px-3.5 py-1.5 text-[11px] font-bold text-orange-700 hover:bg-orange-50 transition"
        >
          Clear active filters
        </button>
      )}
    </div>
  )
}
