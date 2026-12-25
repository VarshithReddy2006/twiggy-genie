import React, { useEffect, useRef, useState } from 'react'
import { Scale } from 'lucide-react'
import { api } from '../../api'
import type { RestaurantComparisonData, RestaurantResultItem, RestaurantResults as ResultsData, RestaurantSortMode } from '../../types'
import RestaurantComparison from './RestaurantComparison'
import RestaurantEmptyState from './RestaurantEmptyState'
import RestaurantFilterControls from './RestaurantFilterControls'
import RestaurantLoadingSkeleton from './RestaurantLoadingSkeleton'
import RestaurantResultItemCard from './RestaurantResultItem'
import RestaurantSortControls from './RestaurantSortControls'

interface Props {
  initial: ResultsData
  onAdd: (dishId: string, dishName: string, restaurantName: string) => Promise<void>
  busy?: boolean
  onNotify?: (msg: string) => void
}

const INITIAL_VISIBLE = 4

export default function RestaurantResults({ initial, onAdd, busy, onNotify }: Props) {
  const [data, setData] = useState<ResultsData>(initial)
  const [loading, setLoading] = useState(false)
  const [locating, setLocating] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const [compareIds, setCompareIds] = useState<string[]>([])
  const [comparison, setComparison] = useState<RestaurantComparisonData | null>(null)
  const [comparing, setComparing] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const reqIdRef = useRef(0)

  useEffect(() => {
    setData(initial)
    setShowAll(false)
    setCompareIds([])
    setComparison(null)
  }, [initial.result_set_id, initial.sort, initial.total_matches])

  async function runUpdate(patch: {
    sort?: RestaurantSortMode
    min_rating?: number | null
    max_total_price?: number | null
    clear_filters?: boolean
    lat?: number | null
    lng?: number | null
    location_approved?: boolean
  }) {
    abortRef.current?.abort()
    const ctrl = new AbortController()
    abortRef.current = ctrl
    const myId = ++reqIdRef.current
    setLoading(true)
    setComparison(null)
    try {
      const updated = await api.updateResultSet(data.result_set_id, patch, ctrl.signal)
      if (myId === reqIdRef.current) {
        setData(updated)
        setCompareIds([])
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        onNotify?.(err.message || 'Could not update results')
      }
    } finally {
      if (myId === reqIdRef.current) setLoading(false)
    }
  }

  function handleRequestLocation() {
    if (!navigator.geolocation) {
      onNotify?.('Location is unavailable in this browser — showing city-based estimates.')
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        setLocating(false)
        await runUpdate({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          location_approved: true,
        })
        onNotify?.('Updated distances using your current location.')
      },
      () => {
        setLocating(false)
        onNotify?.('Location permission declined — continuing with city-based estimates.')
      },
      { timeout: 8000, maximumAge: 60000 },
    )
  }

  function handleToggleCompare(rid: string) {
    setCompareIds((prev) => {
      if (prev.includes(rid)) return prev.filter((x) => x !== rid)
      if (prev.length >= 3) return prev
      return [...prev, rid]
    })
  }

  async function handleRunCompare() {
    if (compareIds.length < 2) return
    setComparing(true)
    try {
      const res = await api.compareRestaurants({
        result_set_id: data.result_set_id,
        restaurant_ids: compareIds,
      })
      setComparison(res)
    } catch (err: any) {
      onNotify?.(err.message || 'Could not compare selected restaurants')
    } finally {
      setComparing(false)
    }
  }

  const visibleItems = showAll ? data.results : data.results.slice(0, INITIAL_VISIBLE)
  const hasFilters = Boolean(data.filters?.min_rating || data.filters?.max_total_price)

  return (
    <div className="mt-3 space-y-2.5" data-testid="restaurant-results" data-result-set-id={data.result_set_id}>
      {/* Controls header */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-[11px] font-bold text-slate-600">
            {data.total_matches} restaurant{data.total_matches === 1 ? '' : 's'}
            {data.distance_is_approximate ? ' · approx. distance' : ''}
          </span>
          {compareIds.length >= 2 && (
            <button
              type="button"
              disabled={comparing}
              onClick={handleRunCompare}
              data-testid="compare-now-btn"
              className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-3 py-1 text-[11px] font-bold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <Scale className="h-3 w-3" />
              {comparing ? 'Comparing…' : `Compare (${compareIds.length})`}
            </button>
          )}
        </div>

        <RestaurantSortControls
          value={data.sort}
          disabled={loading}
          onChange={(next) => runUpdate({ sort: next })}
        />

        <RestaurantFilterControls
          filters={data.filters || {}}
          distanceIsApproximate={data.distance_is_approximate}
          disabled={loading}
          locating={locating}
          onRequestLocation={handleRequestLocation}
          onFilterChange={(patch) => runUpdate(patch)}
        />

        {data.sort_notice && (
          <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1">
            {data.sort_notice}
          </p>
        )}
      </div>

      {/* Results body */}
      {loading ? (
        <RestaurantLoadingSkeleton />
      ) : data.results.length === 0 ? (
        <RestaurantEmptyState
          reason={data.empty_reason || `No eligible restaurants match ${data.query}.`}
          hint={data.safe_alternative_hint}
          hasFilters={hasFilters}
          onResetFilters={() => runUpdate({ clear_filters: true })}
        />
      ) : (
        <div className="space-y-2.5">
          {visibleItems.map((item, idx) => (
            <RestaurantResultItemCard
              key={item.restaurant_id}
              item={item}
              index={idx}
              selectedForCompare={compareIds.includes(item.restaurant_id)}
              compareDisabled={compareIds.length >= 3}
              onToggleCompare={handleToggleCompare}
              onAdd={onAdd}
              busy={busy}
            />
          ))}
          {data.results.length > INITIAL_VISIBLE && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              data-testid="show-more-restaurants"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 text-[12px] font-semibold text-slate-700 hover:bg-orange-50 hover:border-orange-200 hover:text-orange-700 transition"
            >
              {showAll ? 'Show fewer' : `Show ${data.results.length - INITIAL_VISIBLE} more`}
            </button>
          )}
        </div>
      )}

      {comparison && (
        <RestaurantComparison
          data={comparison}
          onClose={() => setComparison(null)}
          onAdd={(it: RestaurantResultItem) => onAdd(it.dish_id, it.dish_name, it.restaurant_name)}
          disabled={busy}
        />
      )}
    </div>
  )
}
