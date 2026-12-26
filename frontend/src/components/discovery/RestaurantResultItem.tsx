import React, { useState } from 'react'
import { AlertCircle, ChevronDown, ChevronUp, Clock, MapPin, Plus, Star, UtensilsCrossed } from 'lucide-react'
import type { DiscoveryMenuPreview, RestaurantResultItem } from '../../types'
import { api } from '../../api'
import FoodImage from './FoodImage'
import { upgradeToCardAsset } from '../../utils/foodImageMap'
import { formatAllergenSummary } from '../../utils/chatPresentation'
import { DietMark } from './FoodSuggestionItem'
import RestaurantPriceBreakdown from './RestaurantPriceBreakdown'
import RestaurantRecommendationBadge from './RestaurantRecommendationBadge'

interface Props {
  item: RestaurantResultItem
  index: number
  selectedForCompare: boolean
  compareDisabled?: boolean
  onToggleCompare: (restaurantId: string) => void
  onAdd: (dishId: string, dishName: string, restaurantName: string) => Promise<void>
  busy?: boolean
}

export default function RestaurantResultItemCard({
  item,
  index,
  selectedForCompare,
  compareDisabled,
  onToggleCompare,
  onAdd,
  busy,
}: Props) {
  const [adding, setAdding] = useState<string | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuLoading, setMenuLoading] = useState(false)
  const [menuData, setMenuData] = useState<DiscoveryMenuPreview | null>(null)
  const [menuError, setMenuError] = useState<string | null>(null)
  const [altsOpen, setAltsOpen] = useState(false)

  async function handleToggleMenu() {
    if (menuOpen) {
      setMenuOpen(false)
      return
    }
    setMenuOpen(true)
    if (menuData || menuLoading) return
    setMenuLoading(true)
    setMenuError(null)
    try {
      const data = await api.discoveryMenu(item.restaurant_id)
      setMenuData(data)
    } catch (err: any) {
      setMenuError(err.message || 'Could not load menu')
    } finally {
      setMenuLoading(false)
    }
  }

  async function handleAddDish(dishId: string, dishName: string) {
    setAdding(dishId)
    try {
      await onAdd(dishId, dishName, item.restaurant_name)
    } finally {
      setAdding(null)
    }
  }

  return (
    <article
      className={`rounded-2xl border bg-white p-3.5 transition-all duration-150 ${
        selectedForCompare ? 'border-[#103B30] ring-1 ring-[#103B30]/20' : 'border-[#E6E7E0] hover:border-[#103B30]/35 hover:shadow-[0_8px_22px_-16px_rgba(16,59,48,0.18)]'
      }`}
      data-testid="restaurant-result-card"
      data-restaurant-id={item.restaurant_id}
    >
      <div className="flex flex-col sm:flex-row gap-3">
        {/* Representative 4:3 food thumbnail */}
        <div className="w-full sm:w-28 shrink-0">
          <FoodImage
            image={{
              image_type: (item.image_type as any) || 'placeholder',
              image_url: upgradeToCardAsset(item.image_url),
              srcset: [],
              image_alt: item.image_alt || item.dish_name,
              icon: item.image_icon,
              illustrative: false,
            }}
            name={item.dish_name}
            diet={(item.diet as 'veg' | 'egg' | 'nonveg') || 'veg'}
            className="rounded-xl"
          />
        </div>

        {/* Details */}
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-slate-100 text-[10px] font-bold text-slate-600 shrink-0">
                  {index + 1}
                </span>
                <h4 className="truncate text-[14px] font-bold text-slate-900 leading-snug">
                  {item.restaurant_name}
                </h4>
                <span className="inline-flex items-center gap-0.5 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 tabular-nums shrink-0">
                  <Star className="h-2.5 w-2.5 fill-emerald-600 text-emerald-600" />
                  {item.restaurant_rating.toFixed(1)}
                </span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                <span className="truncate">{item.cuisine}</span>
                {item.eta_minutes != null && (
                  <span className="inline-flex items-center gap-0.5 tabular-nums">
                    <Clock className="h-3 w-3 text-slate-400" />~{item.eta_minutes} min
                  </span>
                )}
                {item.distance_km != null && (
                  <span className="inline-flex items-center gap-0.5 tabular-nums">
                    <MapPin className="h-3 w-3 text-slate-400" />
                    {item.distance_km.toFixed(1)} km{item.distance_is_approximate ? ' (approx.)' : ''}
                  </span>
                )}
              </div>
            </div>

            <RestaurantPriceBreakdown
              itemPrice={item.item_price}
              deliveryFee={item.delivery_fee}
              estimatedTotal={item.estimated_total}
              sameRestaurantAsCart={item.same_restaurant_as_cart}
              cartAwareDeliveryFee={item.cart_aware_delivery_fee}
            />
          </div>

          {/* Matched dish */}
          <div className="mt-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-slate-800 flex-wrap">
            <DietMark diet={(item.diet as 'veg' | 'egg' | 'nonveg') || 'veg'} />
            <span className="truncate">{item.dish_name}</span>
            {item.jain_friendly && (
              <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700">Jain</span>
            )}
            {item.match_type === 'variant' && (
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold text-slate-500">Variant</span>
            )}
          </div>
          {Array.isArray(item.allergens) && (
            <div className="mt-0.5 text-[10.5px] text-[#657169]">
              {formatAllergenSummary(item.allergens)}
            </div>
          )}

          {/* Max 1 grounded recommendation label + factual reason */}
          {(item.badges.length > 0 || item.recommendation_reason) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {item.badges.slice(0, 1).map((b) => (
                <RestaurantRecommendationBadge key={b} label={b} />
              ))}
              {item.recommendation_reason && (
                <span className="text-[11px] text-[#657169]">{item.recommendation_reason}</span>
              )}
            </div>
          )}

          {/* Cart conflict notice (never silently clear cart) */}
          {item.cart_conflict && item.cart_conflict_restaurant_name && (
            <div className="mt-2 flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[10px] font-medium text-amber-800">
              <AlertCircle className="h-3 w-3 shrink-0" />
              <span>Your cart has items from {item.cart_conflict_restaurant_name}. Clear cart before switching.</span>
            </div>
          )}

          {/* Action bar */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleToggleMenu}
                data-testid="view-menu-btn"
                className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-orange-300 hover:bg-orange-50 hover:text-orange-700 transition"
              >
                <UtensilsCrossed className="h-3 w-3" />
                {menuOpen ? 'Hide Menu' : 'View Menu'}
              </button>
              <button
                type="button"
                disabled={compareDisabled && !selectedForCompare}
                onClick={() => onToggleCompare(item.restaurant_id)}
                data-testid="compare-toggle-btn"
                className={`inline-flex min-h-[30px] items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-40 ${
                  selectedForCompare
                    ? 'border-orange-400 bg-orange-50 text-orange-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                }`}
              >
                {selectedForCompare ? '✓ Comparing' : 'Compare'}
              </button>
              {item.matching_alternatives.length > 0 && (
                <button
                  type="button"
                  onClick={() => setAltsOpen((v) => !v)}
                  className="inline-flex min-h-[30px] items-center gap-0.5 px-1.5 text-[11px] font-medium text-slate-500 hover:text-slate-800"
                >
                  +{item.matching_alternatives.length} more
                  {altsOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={busy || adding !== null}
              onClick={() => handleAddDish(item.dish_id, item.dish_name)}
              data-testid="restaurant-add-btn"
              aria-label={`Add ${item.dish_name} from ${item.restaurant_name} to cart`}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-[#C84608] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#A93805] disabled:opacity-50 transition"
            >
              <Plus className="h-3.5 w-3.5" />
              {adding === item.dish_id ? 'Adding…' : 'Add'}
            </button>
          </div>

          {/* Expandable matching alternatives within same restaurant */}
          {altsOpen && item.matching_alternatives.length > 0 && (
            <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-100 bg-slate-50/60 px-2.5 py-1 text-[11px]">
              {item.matching_alternatives.map((alt) => (
                <li key={alt.dish_id} className="flex items-center justify-between gap-2 py-1.5">
                  <div className="min-w-0 truncate font-medium text-slate-700">
                    {alt.dish_name} <span className="text-slate-400">· ₹{alt.item_price}</span>
                  </div>
                  <button
                    type="button"
                    disabled={busy || adding !== null}
                    onClick={() => handleAddDish(alt.dish_id, alt.dish_name)}
                    className="shrink-0 rounded-md border border-orange-200 bg-white px-2 py-0.5 text-[10px] font-bold text-orange-700 hover:bg-orange-50 disabled:opacity-50"
                  >
                    + Add
                  </button>
                </li>
              ))}
            </ul>
          )}

          {/* Lightweight inline safe menu preview reusing MCP get_menu (NOT full Module 03 redesign) */}
          {menuOpen && (
            <div className="mt-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-[11px]" data-testid="inline-menu-preview">
              {menuLoading && <div className="text-slate-500">Loading safe menu…</div>}
              {menuError && <div className="text-red-600">{menuError}</div>}
              {menuData && (
                <>
                  <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500 mb-1.5">
                    <span>{menuData.dishes.length} safe dish{menuData.dishes.length === 1 ? '' : 'es'}</span>
                    {menuData.filtered_out_unsafe_count > 0 && (
                      <span className="text-emerald-700">
                        {menuData.filtered_out_unsafe_count} unsafe hidden
                      </span>
                    )}
                  </div>
                  <ul className="max-h-48 overflow-y-auto divide-y divide-slate-200/70">
                    {menuData.dishes.slice(0, 8).map((d) => (
                      <li key={d.id} className="flex items-center justify-between gap-2 py-1.5">
                        <div className="min-w-0 flex items-center gap-1.5">
                          <DietMark diet={d.veg_type} />
                          <span className="truncate font-medium text-slate-800">{d.name}</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-bold tabular-nums text-slate-900">₹{d.price}</span>
                          <button
                            type="button"
                            disabled={busy || adding !== null}
                            onClick={() => handleAddDish(d.id, d.name)}
                            className="rounded-md bg-orange-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-orange-700 disabled:opacity-50"
                          >
                            Add
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  )
}
