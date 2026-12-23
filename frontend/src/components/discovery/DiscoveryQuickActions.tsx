import React from 'react'
import { Flame, History, LayoutGrid, Shuffle, Wallet, Zap } from 'lucide-react'
import type { DiscoveryAction } from '../../types'

const ICON: Record<DiscoveryAction, React.ComponentType<{ className?: string }>> = {
  usual: History,
  spicy: Flame,
  budget: Wallet,
  quick: Zap,
  surprise: Shuffle,
  explore_more: LayoutGrid,
}

interface Props {
  actions: Array<{ id: DiscoveryAction; label: string }>
  active: DiscoveryAction | null
  onAction: (id: DiscoveryAction) => void
  disabled?: boolean
}

export default function DiscoveryQuickActions({ actions, active, onAction, disabled }: Props) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Quick filters" data-testid="discovery-quick-actions">
      {actions.map((a) => {
        const Icon = ICON[a.id] || LayoutGrid
        const on = active === a.id
        return (
          <button
            key={a.id}
            type="button"
            disabled={disabled}
            onClick={() => onAction(a.id)}
            aria-pressed={on}
            data-action={a.id}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 disabled:opacity-60 ${
              on
                ? 'border-orange-600 bg-orange-600 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:border-orange-300 hover:bg-orange-50'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {a.label}
          </button>
        )
      })}
    </div>
  )
}
