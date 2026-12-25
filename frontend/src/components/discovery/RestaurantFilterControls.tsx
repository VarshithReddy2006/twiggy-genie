import React from 'react'
import { LocateFixed, X } from 'lucide-react'

interface Props {
  filters: Record<string, any>
  distanceIsApproximate: boolean
  onFilterChange: (patch: { min_rating?: number | null; max_total_price?: number | null; clear_filters?: boolean }) => void
  onRequestLocation: () => void
  locating?: boolean
  disabled?: boolean
}

export default function RestaurantFilterControls({
  filters,
  distanceIsApproximate,
  onFilterChange,
  onRequestLocation,
  locating,
  disabled,
}: Props) {
  const minRating = filters?.min_rating as number | null | undefined
  const maxTotal = filters?.max_total_price as number | null | undefined
  const hasActive = Boolean(minRating || maxTotal)

  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[11px]" data-testid="restaurant-filters">
      <button
        type="button"
        disabled={disabled}
        onClick={() => onFilterChange({ min_rating: minRating === 4.5 ? null : 4.5 })}
        data-testid="filter-rating-45"
        className={`rounded-full border px-2.5 py-1 font-semibold transition disabled:opacity-50 ${
          minRating === 4.5
            ? 'border-amber-400 bg-amber-50 text-amber-800'
            : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300'
        }`}
      >
        4.5★+
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onFilterChange({ max_total_price: maxTotal === 200 ? null : 200 })}
        data-testid="filter-under-200"
        className={`rounded-full border px-2.5 py-1 font-semibold transition disabled:opacity-50 ${
          maxTotal === 200
            ? 'border-sky-400 bg-sky-50 text-sky-800'
            : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300'
        }`}
      >
        ≤₹200 incl. del.
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onFilterChange({ max_total_price: maxTotal === 300 ? null : 300 })}
        data-testid="filter-under-300"
        className={`rounded-full border px-2.5 py-1 font-semibold transition disabled:opacity-50 ${
          maxTotal === 300
            ? 'border-sky-400 bg-sky-50 text-sky-800'
            : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300'
        }`}
      >
        ≤₹300 incl. del.
      </button>
      {distanceIsApproximate && (
        <button
          type="button"
          disabled={disabled || locating}
          onClick={onRequestLocation}
          data-testid="use-location-btn"
          className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:border-orange-300 hover:text-orange-700 transition disabled:opacity-50"
          title="Optional: share your location once for exact distance and ETA"
        >
          <LocateFixed className="h-3 w-3" />
          {locating ? 'Locating…' : 'Use my location'}
        </button>
      )}
      {hasActive && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => onFilterChange({ clear_filters: true })}
          data-testid="filter-clear"
          className="inline-flex items-center gap-0.5 rounded-full border border-slate-200 bg-white px-2 py-1 font-semibold text-slate-500 hover:text-slate-800 transition"
        >
          <X className="h-3 w-3" /> Clear
        </button>
      )}
    </div>
  )
}
