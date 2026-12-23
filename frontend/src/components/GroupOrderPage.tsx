import React, { useEffect, useState } from 'react'
import {
  Check,
  Copy,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Users,
  UtensilsCrossed,
} from 'lucide-react'
import { api, subscribeGroupStream } from '../api'
import type { Diet, Dish, GroupOrderView } from '../types'

const ALLERGENS = ['dairy', 'egg', 'gluten', 'peanut', 'shellfish', 'soy', 'tree_nut']

interface Props {
  code: string
}

export default function GroupOrderPage({ code }: Props) {
  const [group, setGroup] = useState<GroupOrderView | null>(null)
  const [restaurants, setRestaurants] = useState<Array<{ id: string; name: string; cuisine: string; rating: number }>>([])
  const [selectedRestId, setSelectedRestId] = useState<string>('')
  const [dishes, setDishes] = useState<Dish[]>([])
  const [name, setName] = useState(() => localStorage.getItem('twiggy_friend_name') || '')
  const [diet, setDiet] = useState<Diet>('veg')
  const [allergens, setAllergens] = useState<string[]>([])
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'err' } | null>(null)
  const [copied, setCopied] = useState(false)
  const [err, setErr] = useState('')
  const tokenStoreKey = `twiggy_grp_tokens_${code}`
  const [editTokens, setEditTokens] = useState<Record<number, string>>(() => {
    try {
      return JSON.parse(localStorage.getItem(`twiggy_grp_tokens_${code}`) || '{}')
    } catch {
      return {}
    }
  })

  useEffect(() => {
    api
      .getGroup(code)
      .then((g) => {
        setGroup(g)
        if (g.restaurant) setSelectedRestId(g.restaurant.id)
        else api.groupRestaurants(code).then((r) => setRestaurants(r.restaurants)).catch(() => {})
      })
      .catch((e: any) => setErr(e.message || 'Group order not found'))

    return subscribeGroupStream(code, (_ev, data) => {
      setGroup(data)
      if (data.restaurant) setSelectedRestId(data.restaurant.id)
    })
  }, [code])

  useEffect(() => {
    if (!selectedRestId) return
    api
      .groupMenu(code, selectedRestId, diet, allergens)
      .then((res) => setDishes(res.dishes))
      .catch(() => {})
  }, [code, selectedRestId, diet, allergens])

  function flash(text: string, kind: 'ok' | 'err' = 'ok') {
    setMsg({ text, kind })
    setTimeout(() => setMsg(null), 3500)
  }

  function toggleAlg(a: string) {
    setAllergens((p) => (p.includes(a) ? p.filter((x) => x !== a) : [...p, a]))
  }

  async function addDish(dishId: string) {
    if (!name.trim()) {
      flash('Enter your name first so your friends know what is yours!', 'err')
      return
    }
    localStorage.setItem('twiggy_friend_name', name.trim())
    try {
      const updated = await api.addGroupItem(code, {
        participant_name: name.trim(),
        participant_diet: diet,
        participant_allergens: allergens,
        dish_id: dishId,
        quantity: 1,
      })
      if (updated.added_item_id && updated.edit_token) {
        const nextTokens = { ...editTokens, [updated.added_item_id]: updated.edit_token }
        setEditTokens(nextTokens)
        localStorage.setItem(tokenStoreKey, JSON.stringify(nextTokens))
      }
      setGroup(updated)
      flash('Added to group order!')
    } catch (e: any) {
      flash(e.message, 'err')
    }
  }

  async function removeItem(itemId: number) {
    const tok = editTokens[itemId]
    if (!tok) {
      flash('You can only remove items added from this browser.', 'err')
      return
    }
    try {
      const updated = await api.removeGroupItem(code, itemId, tok)
      const nextTokens = { ...editTokens }
      delete nextTokens[itemId]
      setEditTokens(nextTokens)
      localStorage.setItem(tokenStoreKey, JSON.stringify(nextTokens))
      setGroup(updated)
    } catch (e: any) {
      flash(e.message, 'err')
    }
  }

  if (err) {
    return (
      <div className="min-h-screen bg-[#FFFBF7] flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-red-200 p-8 text-center max-w-md shadow-sm">
          <ShieldAlert className="w-10 h-10 text-red-500 mx-auto mb-3" />
          <h1 className="font-bold text-slate-900">Group order unavailable</h1>
          <p className="text-sm text-slate-500 mt-1">{err}</p>
          <a href="/" className="inline-block mt-4 px-4 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold">
            Open Twiggy Genie
          </a>
        </div>
      </div>
    )
  }

  if (!group) {
    return (
      <div className="min-h-screen bg-[#FFFBF7] flex items-center justify-center text-slate-500 text-sm">
        Loading group order {code}...
      </div>
    )
  }

  const shareUrl = `${window.location.origin}/group/${group.code}`

  return (
    <div className="min-h-screen bg-[#FFFBF7]">
      <header className="bg-white border-b border-slate-200 px-4 md:px-8 h-14 flex items-center justify-between">
        <a href="/" className="flex items-center gap-2 font-extrabold text-sm text-slate-900">
          <span className="w-8 h-8 rounded-xl bg-orange-600 text-white flex items-center justify-center">
            <UtensilsCrossed className="w-4 h-4" />
          </span>
          Twiggy <span className="text-orange-600">Genie</span>
          <span className="ml-2 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
            ● {group.code} · LIVE SSE
          </span>
        </a>

        <button
          onClick={() => {
            navigator.clipboard.writeText(shareUrl)
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold"
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? 'Link Copied' : 'Copy Share Link'}
        </button>
      </header>

      <div className="max-w-6xl mx-auto p-4 md:p-8 grid lg:grid-cols-[1fr_360px] gap-6">
        {/* Left: Friend profile + Menu */}
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h1 className="text-lg font-extrabold text-slate-900">
                  Join {group.host_name}&rsquo;s Group Order
                </h1>
                <p className="text-xs text-slate-500">
                  {group.city} · No signup needed · Your own diet &amp; allergens are enforced strictly in code.
                </p>
              </div>
              <span
                className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                  group.status === 'OPEN' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'
                }`}
              >
                {group.status}
              </span>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Your Name</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Rahul"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Your Diet</label>
                <select
                  value={diet}
                  onChange={(e) => setDiet(e.target.value as Diet)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white"
                >
                  <option value="veg">Veg</option>
                  <option value="jain">Jain</option>
                  <option value="eggetarian">Eggetarian</option>
                  <option value="nonveg">Non-Veg</option>
                </select>
              </div>
            </div>

            <div className="mt-3">
              <label className="block text-[11px] font-bold text-slate-600 mb-1.5">Your Allergens</label>
              <div className="flex flex-wrap gap-1.5">
                {ALLERGENS.map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => toggleAlg(a)}
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold border capitalize transition ${
                      allergens.includes(a)
                        ? 'bg-red-50 border-red-300 text-red-700'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    {a.replace('_', ' ')}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {msg && (
            <div
              className={`px-4 py-2.5 rounded-xl text-xs font-semibold border ${
                msg.kind === 'err'
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-700'
              }`}
            >
              {msg.text}
            </div>
          )}

          {!group.restaurant && !selectedRestId ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <h2 className="text-sm font-bold text-slate-900 mb-3">Pick the restaurant for everyone</h2>
              <div className="grid sm:grid-cols-2 gap-2.5">
                {restaurants.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => setSelectedRestId(r.id)}
                    className="p-3 rounded-xl border border-slate-200 hover:border-orange-400 text-left transition"
                  >
                    <div className="font-bold text-xs text-slate-900">{r.name}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {r.cuisine} · ★ {r.rating}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    {group.restaurant?.name || restaurants.find((r) => r.id === selectedRestId)?.name || selectedRestId}
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Dishes marked red violate your diet/allergens and are blocked in code.
                  </p>
                </div>
                {!group.restaurant && (
                  <button onClick={() => setSelectedRestId('')} className="text-xs font-semibold text-orange-600 hover:underline">
                    Change
                  </button>
                )}
              </div>

              <div className="grid sm:grid-cols-2 gap-2.5">
                {dishes.map((d) => (
                  <div
                    key={d.id}
                    className={`rounded-xl border p-3 flex items-center justify-between gap-2 ${
                      d.safe_for_user ? 'border-slate-200' : 'border-red-200 bg-red-50/40'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 truncate flex items-center gap-1">
                        {d.safe_for_user ? (
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        ) : (
                          <ShieldAlert className="w-3.5 h-3.5 text-red-600 shrink-0" />
                        )}
                        <span className="truncate">{d.name}</span>
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        ₹{d.price} · {d.veg_type} {d.jain_friendly ? '· Jain' : ''} · spice {d.spice_level}/5
                        {d.allergens.length > 0 && ` · [${d.allergens.join(', ')}]`}
                      </div>
                    </div>
                    <button
                      disabled={group.status !== 'OPEN'}
                      onClick={() => addDish(d.id)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold shrink-0 disabled:opacity-40 ${
                        d.safe_for_user
                          ? 'bg-orange-600 hover:bg-orange-700 text-white'
                          : 'bg-slate-200 hover:bg-red-100 text-slate-700 hover:text-red-700'
                      }`}
                    >
                      {d.safe_for_user ? 'Add' : 'Test Block'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right: Shared Live Cart */}
        <aside className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm h-fit space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
              <Users className="w-4 h-4 text-orange-600" />
              Shared Cart ({group.participant_count} live)
            </div>
            <span className="text-xs text-slate-500 tabular-nums">{group.item_count} item(s)</span>
          </div>

          {group.participants.length === 0 ? (
            <div className="py-10 text-center text-slate-400 text-xs">
              <ShoppingBag className="w-8 h-8 mx-auto mb-2 opacity-30" />
              No items yet—add your dish to start!
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {group.participants.map((p) => (
                <div key={p.name} className="py-2.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-bold text-slate-900">{p.name}</span>
                      <span className="px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[9px] font-bold capitalize">
                        {p.diet}
                        {p.allergens.length > 0 && ` · no ${p.allergens.join('/')}`}
                      </span>
                    </div>
                    <span className="text-xs font-bold tabular-nums">₹{p.subtotal}</span>
                  </div>
                  {p.items.map((it) => (
                    <div key={it.id} className="flex items-center justify-between text-[11px] text-slate-600 pl-2">
                      <span>
                        {it.quantity}× {it.name}
                      </span>
                      {group.status === 'OPEN' && editTokens[it.id] && (
                        <button
                          onClick={() => removeItem(it.id)}
                          className="text-slate-400 hover:text-red-600"
                          title="Remove item"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}

          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal</span>
              <span className="tabular-nums">₹{group.subtotal}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Delivery</span>
              <span className="tabular-nums">{group.delivery_fee === 0 ? 'FREE (₹499+)' : `₹${group.delivery_fee}`}</span>
            </div>
            <div className="flex justify-between text-sm font-extrabold text-slate-900 pt-1 border-t border-slate-200">
              <span>Group Total</span>
              <span className="tabular-nums">₹{group.total}</span>
            </div>
          </div>

          {group.status === 'ORDERED' ? (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
              Order placed by {group.host_name}! Order ID: <code>{group.linked_order_id}</code>
            </div>
          ) : (
            <p className="text-[11px] text-slate-500 text-center">
              Only <strong>{group.host_name}</strong> (host) can finalize &amp; confirm checkout.
            </p>
          )}
        </aside>
      </div>
    </div>
  )
}
