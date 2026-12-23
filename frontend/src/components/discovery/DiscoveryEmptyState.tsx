import React from 'react'
import { UtensilsCrossed } from 'lucide-react'

export default function DiscoveryEmptyState({ reason, onReset }: { reason: string; onReset?: () => void }) {
  return (
    <div className="rounded-2xl bg-white/70 px-5 py-6 text-center" data-testid="discovery-empty">
      <UtensilsCrossed className="mx-auto h-8 w-8 text-orange-300" />
      <p className="mt-2 text-sm font-medium text-slate-700">{reason}</p>
      <p className="mt-1 text-xs text-slate-500">You can still ask Genie for anything below.</p>
      {onReset && (
        <button
          type="button"
          onClick={onReset}
          className="mt-3 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-orange-50"
        >
          Back to suggestions
        </button>
      )}
    </div>
  )
}
