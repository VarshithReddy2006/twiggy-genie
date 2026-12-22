import React, { useEffect, useState } from 'react'
import {
  Check,
  Clock,
  Copy,
  Flame,
  Minus,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Store,
  Trash2,
  Truck,
  Users,
  XCircle,
} from 'lucide-react'
import { api } from '../api'
import type { CartState, Dish, GroupOrderView, OrderPreview, OrderRecord, Restaurant, UserProfile } from '../types'

const ORDER_STEPS = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'] as const

interface Props {
  user: UserProfile
  cart: CartState | null
  orders: OrderRecord[]
  activeGroup: GroupOrderView | null
  activeTab: 'cart' | 'orders' | 'browse'
  setActiveTab: (t: 'cart' | 'orders' | 'browse') => void
  onCartChange: (c: CartState) => void
  onPreviewFromCart: (p: OrderPreview) => void
  onCheckoutGroup: (code: string) => void
  onCloseGroup: () => void
  onOrderCancelled: (o: OrderRecord) => void
}

export default function SidePanel({
  user,
  cart,
  orders,
  activeGroup,
  activeTab,
  setActiveTab,
  onCartChange,
  onPreviewFromCart,
  onCheckoutGroup,
  onCloseGroup,
  onOrderCancelled,
}: Props) {
  const [restaurants, setRestaurants] = useState<Restaurant[]>([])
  const [searchQ, setSearchQ] = useState('')
  const [selectedRest, setSelectedRest] = useState<Restaurant | null>(null)
  const [menuDishes, setMenuDishes] = useState<Dish[]>([])
  const [actionMsg, setActionMsg] = useState<{ text: string; kind: 'ok' | 'err' } | null>(null)
  const [busy, setBusy] = useState(false)
  const [copiedGroup, setCopiedGroup] = useState(false)

  useEffect(() => {
    if (activeTab !== 'browse') return
    api
      .restaurants({ city: user.city, query: searchQ, limit: '30' })
      .then((res) => setRestaurants(res.restaurants))
      .catch(() => {})
  }, [activeTab, user.city, searchQ])

  function flash(text: string, kind: 'ok' | 'err' = 'ok') {
    setActionMsg({ text, kind })
    setTimeout(() => setActionMsg(null), 3500)
  }

  async function openMenu(r: Restaurant) {
    setSelectedRest(r)
    try {
      const m = await api.menu(r.id, true)
      setMenuDishes(m.dishes)
    } catch (e: any) {
      flash(e.message, 'err')
    }
  }

  async function handleAdd(dishId: string) {
    setBusy(true)
    try {
      const c = await api.addCartItem(dishId, 1)
      onCartChange(c)
      flash('Added to cart!')
    } catch (e: any) {
      flash(e.message, 'err')
    } finally {
      setBusy(false)
    }
  }

  async function handleQty(dishId: string, qty: number) {
    try {
      const c = await api.updateCartItem(dishId, qty)
      onCartChange(c)
    } catch (e: any) {
      flash(e.message, 'err')
    }
  }

  async function handleClear() {
    const c = await api.clearCart()
    onCartChange(c)
  }

  async function handlePreview() {
    setBusy(true)
    try {
      const p = await api.previewOrder()
      onPreviewFromCart(p)
      flash('Preview sent to chat—confirm to place!')
    } catch (e: any) {
      flash(e.message, 'err')
    } finally {
      setBusy(false)
    }
  }

  async function handleCancel(orderId: string) {
    try {
      const o = await api.cancelOrder(orderId)
      onOrderCancelled(o)
      flash(`Order ${orderId} cancelled`)
    } catch (e: any) {
      flash(e.message, 'err')
    }
  }

  return (
    <aside className="bg-white border-l border-slate-200 flex flex-col h-full min-h-0">
      {/* Tabs */}
      <div className="grid grid-cols-3 p-2 gap-1 border-b border-slate-100 bg-slate-50/70">
        {[
          {
            id: 'cart',
            label: `Cart (${cart?.item_count || 0})`,
            icon: ShoppingBag,
            badge: activeGroup && activeGroup.status === 'OPEN' ? `Group · ${activeGroup.participant_count}` : null,
          },
          { id: 'orders', label: `Orders (${orders.length})`, icon: Truck, badge: null },
          { id: 'browse', label: 'Browse', icon: Store, badge: null },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id as any)}
            className={`py-2 px-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition ${
              activeTab === t.id
                ? 'bg-white text-orange-600 shadow-sm border border-orange-100'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <t.icon className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t.label}</span>
            {t.badge && (
              <span className="hidden xl:inline-block px-1.5 py-0.5 rounded-full bg-orange-600 text-white text-[9px] font-bold">
                {t.badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {actionMsg && (
        <div
          className={`mx-3 mt-2 px-3 py-2 rounded-xl text-xs font-semibold ${
            actionMsg.kind === 'err'
              ? 'bg-red-50 border border-red-200 text-red-700'
              : 'bg-emerald-50 border border-emerald-200 text-emerald-700'
          }`}
        >
          {actionMsg.text}
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4 min-h-0">
        {/* CART TAB */}
        {activeTab === 'cart' && (
          <div className="space-y-4">
            {/* LIVE GROUP ORDER CARD (B3) */}
            {activeGroup && (
              <div className="rounded-2xl border border-orange-200 bg-white shadow-sm overflow-hidden">
                <div className="px-3.5 py-2.5 bg-emerald-50/70 border-b border-slate-100 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold text-emerald-700 inline-flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    {activeGroup.code} · {activeGroup.status === 'OPEN' ? 'LIVE SSE' : activeGroup.status}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => {
                        const url = `${window.location.origin}/group/${activeGroup.code}`
                        navigator.clipboard.writeText(url)
                        setCopiedGroup(true)
                        setTimeout(() => setCopiedGroup(false), 1500)
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      {copiedGroup ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                      {copiedGroup ? 'Copied' : 'Copy Link'}
                    </button>
                    <button
                      onClick={onCloseGroup}
                      className="text-[10px] text-slate-400 hover:text-red-600"
                      title="Hide group panel"
                    >
                      ×
                    </button>
                  </div>
                </div>

                <div className="p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-600">
                    <span className="font-semibold text-slate-900 inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5 text-orange-600" />
                      {activeGroup.restaurant ? `${activeGroup.restaurant.name} · ${activeGroup.restaurant.is_open ? 'OPEN' : 'CLOSED'}` : 'Waiting for first item'}
                    </span>
                    {activeGroup.eta_minutes && <span className="tabular-nums">~{activeGroup.eta_minutes}m</span>}
                  </div>

                  {activeGroup.participants.length === 0 ? (
                    <div className="text-[11px] text-slate-500 bg-slate-50 rounded-xl p-2.5">
                      Share <code className="font-mono text-[10px]">/group/{activeGroup.code}</code> so friends can add dishes with their own diet &amp; allergen checks!
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {activeGroup.participants.map((p) => (
                        <div key={p.name} className="py-2 flex items-start justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-slate-900">{p.name}</span>
                              <span
                                className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold capitalize ${
                                  p.diet === 'jain' ? 'bg-purple-50 text-purple-700' : 'bg-emerald-50 text-emerald-700'
                                }`}
                              >
                                {p.diet}
                                {p.allergens.length > 0 && ` · No ${p.allergens.join(', ')}`}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-500 mt-0.5">
                              {p.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-bold tabular-nums text-slate-900">₹{p.subtotal}</div>
                            <div className="text-[9px] text-emerald-600 font-semibold">✓ Safe</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="pt-2 border-t border-slate-100 space-y-1 text-xs">
                    <div className="flex justify-between text-slate-600">
                      <span>Subtotal</span>
                      <span className="tabular-nums">₹{activeGroup.subtotal}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Delivery</span>
                      <span className="tabular-nums text-emerald-700 font-semibold">
                        {activeGroup.delivery_fee === 0 && activeGroup.subtotal > 0 ? 'FREE (₹499+)' : `₹${activeGroup.delivery_fee}`}
                      </span>
                    </div>
                    <div className="flex justify-between text-sm font-extrabold text-slate-900 pt-1">
                      <span>Group Total</span>
                      <span className="tabular-nums">₹{activeGroup.total}</span>
                    </div>
                  </div>

                  {activeGroup.status === 'OPEN' && activeGroup.item_count > 0 && (
                    <button
                      onClick={() => onCheckoutGroup(activeGroup.code)}
                      className="w-full py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold shadow-sm transition"
                    >
                      Checkout Group Order (Preview &amp; Confirm)
                    </button>
                  )}
                </div>
              </div>
            )}

            {!cart || cart.items.length === 0 ? (
              !activeGroup && (
                <div className="text-center py-12 text-slate-400">
                  <ShoppingBag className="w-10 h-10 mx-auto mb-3 opacity-30" />
                  <p className="text-sm font-semibold text-slate-600">Your cart is empty</p>
                  <p className="text-xs mt-1">Ask Genie for food, speak via mic, or start a Group Order.</p>
                </div>
              )
            ) : (
              <>
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
                  <div>
                    <div className="font-bold text-slate-900 text-sm">{cart.restaurant?.name}</div>
                    <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                      <span>{cart.restaurant?.cuisine}</span>
                      {cart.eta_minutes && (
                        <span className="inline-flex items-center gap-1 text-orange-600 font-semibold">
                          <Clock className="w-3 h-3" /> ~{cart.eta_minutes}m
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={handleClear}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                    title="Clear cart"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-2.5">
                  {cart.items.map((it) => (
                    <div
                      key={it.dish_id}
                      className="rounded-xl border border-slate-200 p-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">{it.name}</div>
                        <div className="text-[10px] text-slate-500 flex items-center gap-2 mt-0.5">
                          <span className="capitalize">{it.veg_type}</span>
                          {it.jain_friendly && <span className="text-amber-700 font-semibold">Jain</span>}
                          <span className="inline-flex items-center gap-0.5">
                            <Flame className="w-2.5 h-2.5 text-orange-500" />
                            {it.spice_level}/5
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="flex items-center border border-slate-200 rounded-lg">
                          <button onClick={() => handleQty(it.dish_id, it.quantity - 1)} className="p-1 hover:bg-slate-100">
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="px-2 text-xs font-bold tabular-nums">{it.quantity}</span>
                          <button onClick={() => handleQty(it.dish_id, it.quantity + 1)} className="p-1 hover:bg-slate-100">
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="w-12 text-right text-xs font-bold tabular-nums">₹{it.line_total}</div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal</span>
                    <span className="tabular-nums">₹{cart.subtotal}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Delivery fee {cart.delivery_fee === 0 && '(orders ₹499+)'}</span>
                    <span className="tabular-nums">{cart.delivery_fee === 0 ? 'FREE' : `₹${cart.delivery_fee}`}</span>
                  </div>
                  <div className="flex justify-between text-sm font-extrabold text-slate-900 pt-1.5 border-t border-slate-200">
                    <span>Total</span>
                    <span className="tabular-nums">₹{cart.total}</span>
                  </div>
                  {cart.requires_high_value_confirmation && (
                    <div className="text-[11px] font-semibold text-amber-700 pt-1">
                      ⚠️ Over ₹2,000 — requires double confirmation
                    </div>
                  )}
                </div>

                <button
                  disabled={busy}
                  onClick={handlePreview}
                  className="w-full py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold shadow-sm transition disabled:opacity-60"
                >
                  Generate Order Preview
                </button>
              </>
            )}

            {/* Active Order Peek (matches mockup!) */}
            {orders.length > 0 && orders[0].status !== 'CANCELLED' && (
              <button
                onClick={() => setActiveTab('orders')}
                className="w-full text-left rounded-2xl border border-slate-200 bg-slate-50/70 hover:bg-orange-50/40 p-3 space-y-2 transition"
              >
                <div className="flex items-center justify-between">
                  <span className="px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 text-[10px] font-bold">
                    {orders[0].order_id} · {orders[0].status.replace(/_/g, ' ')}
                  </span>
                  <span className="text-[10px] text-slate-500 font-semibold">Track →</span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {ORDER_STEPS.map((st, sIdx) => {
                    const curIdx = ORDER_STEPS.indexOf(orders[0].status as any)
                    return (
                      <div key={st} className="space-y-1">
                        <div className={`h-1.5 rounded-full ${sIdx <= curIdx ? 'bg-orange-500' : 'bg-slate-200'}`} />
                        <div className="text-[8px] text-slate-500 truncate">{st.split('_')[0]}</div>
                      </div>
                    )
                  })}
                </div>
              </button>
            )}
          </div>
        )}

        {/* ORDERS TAB (LIVE SSE TRACKING) */}
        {activeTab === 'orders' && (
          <div className="space-y-3">
            {orders.length === 0 ? (
              <div className="text-center py-14 text-slate-400">
                <Truck className="w-10 h-10 mx-auto mb-3 opacity-30" />
                <p className="text-sm font-semibold text-slate-600">No orders yet</p>
                <p className="text-xs mt-1">Place an order to watch live SSE updates.</p>
              </div>
            ) : (
              orders.map((o) => {
                const idx = ORDER_STEPS.indexOf(o.status as any)
                const cancelled = o.status === 'CANCELLED'
                return (
                  <div key={o.order_id} className="rounded-2xl border border-slate-200 p-3.5 space-y-2.5 bg-white">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[10px] font-mono text-slate-400">{o.order_id}</div>
                        <div className="text-xs font-bold text-slate-900">{o.restaurant_name}</div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          cancelled
                            ? 'bg-red-100 text-red-700'
                            : o.status === 'DELIVERED'
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-orange-100 text-orange-700'
                        }`}
                      >
                        {o.status.replace(/_/g, ' ')}
                      </span>
                    </div>

                    {!cancelled && (
                      <div className="grid grid-cols-5 gap-1 pt-1">
                        {ORDER_STEPS.map((st, sIdx) => (
                          <div key={st} className="space-y-1">
                            <div
                              className={`h-1.5 rounded-full transition-colors ${
                                sIdx <= idx ? 'bg-orange-500' : 'bg-slate-200'
                              }`}
                            />
                            <div className="text-[8px] text-slate-500 truncate">
                              {st.split('_')[0]}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="text-[11px] text-slate-600 flex items-center justify-between pt-1">
                      <span className="tabular-nums font-semibold">
                        ₹{o.total} · ~{o.eta_minutes}m
                      </span>
                      {o.cancellable && !cancelled && (
                        <button
                          onClick={() => handleCancel(o.order_id)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600 hover:underline"
                        >
                          <XCircle className="w-3 h-3" /> Cancel
                        </button>
                      )}
                    </div>
                  </div>
                )
              })
            )}
          </div>
        )}

        {/* BROWSE TAB */}
        {activeTab === 'browse' && (
          <div className="space-y-3">
            {selectedRest ? (
              <div className="space-y-3">
                <button
                  onClick={() => setSelectedRest(null)}
                  className="text-xs font-semibold text-orange-600 hover:underline"
                >
                  ← Back to {user.city} restaurants
                </button>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900">{selectedRest.name}</h3>
                    {!selectedRest.is_open && (
                      <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold">
                        CLOSED
                      </span>
                    )}
                    {selectedRest.injection_sanitized && (
                      <span
                        title="Prompt injection detected & sanitized in code"
                        className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 text-[10px] font-bold"
                      >
                        Injection Neutralized
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">{selectedRest.description}</p>
                </div>

                <div className="space-y-2">
                  {menuDishes.map((d) => (
                    <div
                      key={d.id}
                      className={`rounded-xl border p-2.5 flex items-center justify-between gap-2 ${
                        d.safe_for_user ? 'border-slate-200 bg-white' : 'border-red-200 bg-red-50/40'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate flex items-center gap-1.5">
                          {d.safe_for_user ? (
                            <ShieldCheck className="w-3 h-3 text-emerald-600 shrink-0" />
                          ) : (
                            <ShieldAlert className="w-3 h-3 text-red-600 shrink-0" />
                          )}
                          <span className="truncate">{d.name}</span>
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          ₹{d.price} · {d.veg_type} {d.jain_friendly ? '· Jain' : ''} · spice {d.spice_level}/5
                          {d.allergens.length > 0 && ` · [${d.allergens.join(', ')}]`}
                        </div>
                      </div>
                      <button
                        disabled={busy}
                        onClick={() => handleAdd(d.id)}
                        className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold shrink-0 ${
                          d.safe_for_user && selectedRest.is_open
                            ? 'bg-orange-600 text-white hover:bg-orange-700'
                            : 'bg-slate-200 text-slate-700 hover:bg-red-100 hover:text-red-700'
                        }`}
                        title={d.safe_for_user ? 'Add to cart' : 'Click to test guardrail block in code'}
                      >
                        {d.safe_for_user && selectedRest.is_open ? 'Add' : 'Test Block'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                    placeholder={`Search ${user.city} restaurants or dishes...`}
                    className="w-full rounded-xl border border-slate-200 pl-8 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
                <div className="space-y-2">
                  {restaurants.map((r) => (
                    <button
                      key={r.id}
                      onClick={() => openMenu(r)}
                      className="w-full text-left rounded-xl border border-slate-200 hover:border-orange-300 p-3 transition bg-white"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 truncate">{r.name}</span>
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            r.is_open ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                          }`}
                        >
                          {r.is_open ? 'OPEN' : 'CLOSED'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 flex items-center justify-between mt-1">
                        <span>
                          {r.cuisine} · ★ {r.rating}
                        </span>
                        <span className="tabular-nums">~{r.eta_minutes}m</span>
                      </div>
                      {r.injection_sanitized && (
                        <div className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-semibold text-purple-700 bg-purple-50 px-1.5 py-0.5 rounded">
                          <ShieldCheck className="w-3 h-3" /> Prompt injection sanitized
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </aside>
  )
}
