import React from 'react'

export default function RestaurantLoadingSkeleton() {
  return (
    <div className="mt-3 space-y-2.5" data-testid="restaurant-skeleton" aria-busy="true" aria-label="Loading restaurant options">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex gap-3 rounded-xl border border-slate-200 bg-white p-3 animate-pulse">
          <div className="h-20 w-24 shrink-0 rounded-lg bg-orange-100/70" />
          <div className="flex-1 space-y-2 py-0.5">
            <div className="h-3.5 w-2/5 rounded bg-slate-200" />
            <div className="h-3 w-3/5 rounded bg-slate-100" />
            <div className="h-3 w-1/2 rounded bg-slate-100" />
          </div>
          <div className="w-16 space-y-2">
            <div className="h-4 w-full rounded bg-slate-200" />
            <div className="h-7 w-full rounded-lg bg-orange-100" />
          </div>
        </div>
      ))}
    </div>
  )
}
