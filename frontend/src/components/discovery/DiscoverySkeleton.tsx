import React from 'react'

export default function DiscoverySkeleton() {
  return (
    <div className="animate-pulse" aria-busy="true" aria-label="Loading suggestions" data-testid="discovery-skeleton">
      <div className="h-3 w-48 rounded bg-slate-200" />
      <div className="mt-4 h-8 w-72 max-w-full rounded bg-slate-200" />
      <div className="mt-2 h-4 w-96 max-w-full rounded bg-slate-100" />
      <div className="mt-6 flex gap-4 overflow-hidden lg:grid lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="w-[68vw] max-w-[240px] shrink-0 sm:w-[210px] lg:w-auto lg:max-w-none">
            <div className="aspect-[4/3] w-full rounded-2xl bg-orange-100/70" />
            <div className="mt-3 h-4 w-3/4 rounded bg-slate-200" />
            <div className="mt-2 h-3 w-1/2 rounded bg-slate-100" />
          </div>
        ))}
      </div>
    </div>
  )
}
