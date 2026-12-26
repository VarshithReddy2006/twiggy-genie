import React, { useState } from 'react'
import { ShieldAlert, X } from 'lucide-react'
import { api } from '../api'
import type { Diet, UserProfile } from '../types'

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune']
const ALLERGENS = ['dairy', 'egg', 'gluten', 'peanut', 'shellfish', 'soy', 'tree_nut']

const CITY_DEFAULT_ADDR: Record<string, string> = {
  Bengaluru: 'MG Road, Bengaluru',
  Mumbai: 'Bandra West, Mumbai',
  Delhi: 'Connaught Place, New Delhi',
  Hyderabad: 'Banjara Hills, Hyderabad',
  Chennai: 'T. Nagar, Chennai',
  Pune: 'Koregaon Park, Pune',
}

interface Props {
  user: UserProfile
  onClose: () => void
  onUpdated: (u: UserProfile) => void
}

export default function ProfileModal({ user, onClose, onUpdated }: Props) {
  const [name, setName] = useState(user.name)
  const [city, setCity] = useState(user.city)
  const [address, setAddress] = useState(user.address)
  const [diet, setDiet] = useState<Diet>(user.diet)
  const [allergens, setAllergens] = useState<string[]>(user.allergens)
  const [budget, setBudget] = useState(user.budget)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')

  const toggle = (a: string) =>
    setAllergens((p) => (p.includes(a) ? p.filter((x) => x !== a) : [...p, a]))

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setErr('')
    try {
      const updated = await api.updateMe({ name, city, address, diet, allergens, budget })
      onUpdated(updated)
      onClose()
    } catch (error: any) {
      setErr(error.message || 'Failed to save profile')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2 font-bold text-slate-900">
            <ShieldAlert className="w-4 h-4 text-orange-600" />
            Dietary &amp; Safety Profile
          </div>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100">
            <X className="w-4 h-4 text-slate-500" />
          </button>
        </div>
        <form onSubmit={save} className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Name</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">City</label>
              <select
                value={city}
                onChange={(e) => {
                  const next = e.target.value
                  const oldDefault = CITY_DEFAULT_ADDR[city]
                  setCity(next)
                  // Keep delivery address aligned when switching city from a default address
                  if (!address.trim() || address.trim() === oldDefault) {
                    setAddress(CITY_DEFAULT_ADDR[next] || next)
                  }
                }}
                className="w-full rounded-xl border border-[#E6E7E0] px-3 py-2 text-sm bg-white text-[#172B23]"
              >
                {CITIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#172B23] mb-1">Delivery Address</label>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-xl border border-[#E6E7E0] px-3 py-2 text-sm text-[#172B23]"
            />
            <p className="mt-1 text-[11px] text-[#657169]">
              Must match your selected delivery city ({city}).
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Diet Rule</label>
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
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Default Budget (₹)</label>
              <input
                type="number"
                min={50}
                value={budget}
                onChange={(e) => setBudget(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#172B23] mb-1.5">
              Blocked Allergens (catalogue metadata filter)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {ALLERGENS.map((a) => (
                <button
                  type="button"
                  key={a}
                  onClick={() => toggle(a)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold border transition capitalize ${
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

          {err && <div className="text-xs text-red-600 font-medium">{err}</div>}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-sm text-slate-600 hover:bg-slate-100">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl text-sm font-semibold bg-orange-600 text-white hover:bg-orange-700 disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Rules'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
