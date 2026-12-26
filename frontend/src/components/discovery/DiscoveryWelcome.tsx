import React, { useCallback, useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { api } from '../../api'
import ContextHeader from './ContextHeader'
import DiscoveryEmptyState from './DiscoveryEmptyState'
import DiscoveryQuickActions from './DiscoveryQuickActions'
import DiscoverySkeleton from './DiscoverySkeleton'
import FoodSuggestionStrip from './FoodSuggestionStrip'
import ImageCreditsModal from './ImageCreditsModal'
import type { ChatLanguage, DiscoveryAction, DiscoveryHome, DiscoverySuggestion } from '../../types'

interface Props {
  language: ChatLanguage
  onSelect: (item: DiscoverySuggestion) => void
  /** Rendered instead when discovery is disabled (feature flag) or cannot load. */
  fallback: React.ReactNode
  busy?: boolean
  compact?: boolean
  onClose?: () => void
  /** Change to force a refetch (e.g. after a profile update). */
  refreshKey?: string | number
  onModeChange?: (mode: 'on' | 'off') => void
}

export default function DiscoveryWelcome({ language, onSelect, fallback, busy, compact, onClose, refreshKey, onModeChange }: Props) {
  const [data, setData] = useState<DiscoveryHome | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [refreshing, setRefreshing] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [active, setActive] = useState<DiscoveryAction | null>(null)
  const [showCredits, setShowCredits] = useState(false)
  const seen = useRef<string[]>([])
  const seed = useRef(0)
  const req = useRef(0)

  const load = useCallback(
    async (action: DiscoveryAction | null) => {
      const id = ++req.current
      setRefreshing(true)
      try {
        setActionError(null)
        if (action === 'surprise') seed.current += 1
        const res = await api.discoveryHome({
          action,
          exclude: action === 'explore_more' ? seen.current : undefined,
          seed: action === 'surprise' ? seed.current : undefined,
          lang: language,
        })
        if (id !== req.current) return // a newer request superseded this one
        if (action !== 'explore_more') seen.current = []
        seen.current = [...seen.current, ...res.suggestions.map((s) => s.category)]
        setData(res)
        setState('ready')
        onModeChange?.(res.enabled ? 'on' : 'off')
      } catch {
        if (id !== req.current) return
        setState((s) => {
          if (s === 'ready') {
            setActionError("Couldn't update suggestions right now. Showing your previous picks.")
            return 'ready'
          }
          onModeChange?.('off')
          return 'failed'
        })
      } finally {
        if (id === req.current) setRefreshing(false)
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [language],
  )

  useEffect(() => {
    setActive(null)
    load(null)
  }, [load, refreshKey])

  if (state === 'failed' || (data && !data.enabled)) return <>{fallback}</>
  if (state === 'loading' || !data || !data.context) {
    return (
      <div className={compact ? 'py-2' : 'py-4'}>
        <DiscoverySkeleton />
      </div>
    )
  }

  const onAction = (a: DiscoveryAction) => {
    const next = active === a && a !== 'surprise' && a !== 'explore_more' ? null : a
    setActive(next)
    load(next)
  }

  const ctx = data.context
  return (
    <section
      className={`relative ${compact ? 'rounded-3xl border border-slate-200 bg-white/80 p-4 md:p-5' : 'pt-2 pb-4'}`}
      aria-labelledby="genie-greeting"
      data-testid="genie-welcome"
      data-variant="discovery"
    >
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className="absolute right-3 top-3 rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          aria-label="Close suggestions"
        >
          <X className="h-4 w-4" />
        </button>
      )}
      <ContextHeader ctx={ctx} />
      <h2 id="genie-greeting" className={`${compact ? 'mt-2 text-xl' : 'mt-2.5 text-2xl md:text-[30px]'} font-extrabold tracking-tight text-[#172B23]`} style={{ fontFamily: "'Bricolage Grotesque', 'Plus Jakarta Sans', system-ui, sans-serif" }}>
        {data.greeting}
      </h2>
      <p className="mt-1 text-sm text-[#657169]">
        {data.subtitle || 'Tell Genie your taste, budget, and preferences.'}
      </p>

      <div className={`mt-5 transition-opacity duration-200 ${refreshing ? 'opacity-60' : 'opacity-100'}`}>
        {actionError && (
          <p className="mb-3 rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-800" role="alert" data-testid="discovery-error">
            {actionError}
          </p>
        )}
        {data.notices.map((n) => (
          <p key={n} className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900" data-testid="discovery-notice">
            {n}
          </p>
        ))}
        {data.suggestions.length > 0 ? (
          <FoodSuggestionStrip items={data.suggestions} onSelect={onSelect} disabled={busy} />
        ) : data.empty_reason ? (
          <DiscoveryEmptyState reason={data.empty_reason} onReset={active ? () => onAction(active) : undefined} />
        ) : null}
      </div>

      <div className="mt-5">
        <DiscoveryQuickActions actions={data.quick_actions} active={active} onAction={onAction} disabled={refreshing} />
      </div>

      <p className="mt-4 text-[11px] text-[#657169] leading-relaxed">
        Filtered against your <span className="capitalize font-medium text-[#172B23]">{ctx.diet}</span> diet
        {ctx.allergens.length ? ` and ${ctx.allergens.join(', ')} allergy rules` : ''} using catalogue metadata.
        Prices &amp; ETAs come from open restaurants in {ctx.city}
        {ctx.location_precision === 'city' ? ' (estimated from city centre)' : ''}. Food images are representative/illustrative.
        {data.image_attribution && (
          <>
            {' '}
            <a href={data.image_attribution.url} target="_blank" rel="noopener noreferrer" className="underline hover:text-slate-600">
              {data.image_attribution.text}
            </a>
            .
          </>
        )}
        {(data.image_credit_count ?? 0) > 0 && (
          <>
            {' '}
            <button
              type="button"
              onClick={() => setShowCredits(true)}
              className="underline hover:text-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 rounded"
              data-testid="open-image-credits"
            >
              Image credits ({data.image_credit_count})
            </button>
            .
          </>
        )}
      </p>
      <ImageCreditsModal open={showCredits} onClose={() => setShowCredits(false)} />
    </section>
  )
}
