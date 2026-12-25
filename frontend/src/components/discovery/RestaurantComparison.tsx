import React from 'react'
import { AlertTriangle, Clock, MapPin, Plus, Star, Trophy, X } from 'lucide-react'
import type { RestaurantComparisonData, RestaurantResultItem } from '../../types'

interface Props {
  data: RestaurantComparisonData
  onClose?: () => void
  onAdd?: (item: RestaurantResultItem) => Promise<void>
  disabled?: boolean
}

export default function RestaurantComparison({ data, onClose, onAdd, disabled }: Props) {
  const { items, winners, warnings, summary, distance_is_approximate } = data
  if (!items.length) return null

  return (
    <div
      className="mt-3 rounded-2xl border border-orange-200 bg-orange-50/40 p-3.5 text-xs"
      data-testid="restaurant-comparison"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 font-bold text-slate-900 text-[13px]">
          <Trophy className="h-4 w-4 text-orange-600 shrink-0" />
          <span>Comparing {items.length} options{data.query ? ` for ${data.query}` : ''}</span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close comparison"
            className="rounded-full p-1 text-slate-400 hover:bg-white hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {warnings.length > 0 && (
        <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          <span>{warnings.join(' ')}</span>
        </div>
      )}

      {/* Key winners summary */}
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {Object.entries(winners).map(([k, w]) => (
          <span
            key={k}
            className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[10px] font-semibold text-slate-700"
          >
            <span className="capitalize text-slate-400">{k.replace('_', ' ')}:</span>
            <strong className="text-slate-900">{w.restaurant_name}</strong>
            <span className="text-orange-700">({w.value})</span>
          </span>
        ))}
      </div>

      {/* Responsive comparison cards/columns */}
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[420px] border-collapse text-left text-[11px]">
          <thead>
            <tr className="border-b border-orange-200/70 text-slate-500">
              <th className="py-1.5 pr-2 font-semibold">Metric</th>
              {items.map((it) => (
                <th key={it.restaurant_id} className="px-2 py-1.5 font-bold text-slate-900">
                  <div className="truncate max-w-[140px]">{it.restaurant_name}</div>
                  <div className="text-[10px] font-medium text-slate-500 truncate max-w-[140px]">{it.dish_name}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-orange-100/80">
            <tr>
              <td className="py-1.5 pr-2 text-slate-500">Total (est.)</td>
              {items.map((it) => (
                <td key={it.restaurant_id} className="px-2 py-1.5 tabular-nums">
                  <span className={`font-bold ${winners.cheapest?.restaurant_id === it.restaurant_id ? 'text-emerald-700' : 'text-slate-900'}`}>
                    ₹{it.estimated_total}
                  </span>
                  <div className="text-[10px] text-slate-400">
                    ₹{it.item_price} + {it.delivery_fee ? `₹${it.delivery_fee}` : 'Free'}
                  </div>
                </td>
              ))}
            </tr>
            <tr>
              <td className="py-1.5 pr-2 text-slate-500">ETA</td>
              {items.map((it) => (
                <td key={it.restaurant_id} className="px-2 py-1.5 tabular-nums">
                  <span className={`inline-flex items-center gap-0.5 font-semibold ${winners.fastest?.restaurant_id === it.restaurant_id ? 'text-emerald-700' : 'text-slate-800'}`}>
                    <Clock className="h-3 w-3" />
                    {it.eta_minutes != null ? `~${it.eta_minutes} min` : '—'}
                  </span>
                </td>
              ))}
            </tr>
            <tr>
              <td className="py-1.5 pr-2 text-slate-500">Rating</td>
              {items.map((it) => (
                <td key={it.restaurant_id} className="px-2 py-1.5 tabular-nums">
                  <span className={`inline-flex items-center gap-0.5 font-semibold ${winners.highest_rated?.restaurant_id === it.restaurant_id ? 'text-amber-700' : 'text-slate-800'}`}>
                    <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                    {it.restaurant_rating.toFixed(1)}
                  </span>
                </td>
              ))}
            </tr>
            <tr>
              <td className="py-1.5 pr-2 text-slate-500">Distance</td>
              {items.map((it) => (
                <td key={it.restaurant_id} className="px-2 py-1.5 tabular-nums text-slate-700">
                  <span className="inline-flex items-center gap-0.5">
                    <MapPin className="h-3 w-3 text-slate-400" />
                    {it.distance_km != null ? `${it.distance_km.toFixed(1)} km${distance_is_approximate ? ' ~' : ''}` : '—'}
                  </span>
                </td>
              ))}
            </tr>
            {onAdd && (
              <tr>
                <td className="pt-2 pr-2" />
                {items.map((it) => (
                  <td key={it.restaurant_id} className="px-2 pt-2">
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onAdd(it)}
                      className="inline-flex items-center gap-1 rounded-lg bg-orange-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-orange-700 disabled:opacity-50"
                    >
                      <Plus className="h-3 w-3" /> Add
                    </button>
                  </td>
                ))}
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {distance_is_approximate && (
        <p className="mt-2 text-[10px] text-slate-500">~ Distances are approximate from your city centre.</p>
      )}
      {summary && !warnings.length && (
        <p className="sr-only">{summary}</p>
      )}
    </div>
  )
}
