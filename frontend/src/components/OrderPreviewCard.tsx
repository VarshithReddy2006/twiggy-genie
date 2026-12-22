import React, { useState } from 'react'
import { AlertTriangle, CheckCircle2, Clock, MapPin, ShieldCheck } from 'lucide-react'
import type { OrderPreview } from '../types'

interface Props {
  preview: OrderPreview
  onConfirm: (preview: OrderPreview) => void
  disabled?: boolean
}

export default function OrderPreviewCard({ preview, onConfirm, disabled }: Props) {
  const hv = preview.requires_second_confirmation
  // High-value orders need an additional explicit confirmation: first click arms, second click places.
  const [armed, setArmed] = useState(false)
  const handleClick = () => {
    if (hv && !armed) {
      setArmed(true)
      return
    }
    onConfirm(preview)
  }
  return (
    <div
      className={`mt-3 rounded-2xl border p-4 text-xs shadow-sm ${
        hv ? 'bg-amber-50/70 border-amber-300' : 'bg-white border-orange-200'
      }`}
    >
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200/70">
        <div>
          <div className="text-[10px] uppercase tracking-wider font-bold text-orange-600">
            Order Preview · Confirmation Required
          </div>
          <div className="text-sm font-bold text-slate-900 mt-0.5">
            {preview.restaurant?.name || 'Restaurant'}
          </div>
        </div>
        <div className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-50 text-emerald-700 font-semibold text-[10px]">
          <ShieldCheck className="w-3 h-3" /> Safe
        </div>
      </div>

      <div className="py-2.5 space-y-1.5">
        {preview.items.map((it) => (
          <div key={it.dish_id} className="flex items-center justify-between">
            <span className="text-slate-800 font-medium">
              {it.quantity}× {it.name}
            </span>
            <span className="tabular-nums font-semibold text-slate-900">₹{it.line_total}</span>
          </div>
        ))}
      </div>

      <div className="border-t border-slate-200/70 pt-2 space-y-1 text-slate-600">
        <div className="flex justify-between">
          <span>Subtotal</span>
          <span className="tabular-nums">₹{preview.subtotal}</span>
        </div>
        <div className="flex justify-between">
          <span>Delivery fee</span>
          <span className="tabular-nums">{preview.delivery_fee === 0 ? 'FREE' : `₹${preview.delivery_fee}`}</span>
        </div>
        <div className="flex justify-between text-sm font-extrabold text-slate-900 pt-1">
          <span>Total</span>
          <span className="tabular-nums">₹{preview.total}</span>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1">
          <Clock className="w-3 h-3" /> ~{preview.eta_minutes} mins
        </span>
        <span className="inline-flex items-center gap-1">
          <MapPin className="w-3 h-3" /> {preview.delivery_address}
        </span>
      </div>

      {preview.exceeds_budget && (
        <div className="mt-2.5 px-2.5 py-1.5 rounded-lg bg-orange-100 text-orange-800 text-[11px] font-medium">
          Above your default budget (₹{preview.user_budget}).
        </div>
      )}

      {hv && (
        <div className="mt-2.5 px-3 py-2 rounded-lg bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-semibold flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
          <span>
            High-value order (&gt; ₹{preview.high_value_threshold}). Explicit second confirmation is enforced in code
            before placing.
          </span>
        </div>
      )}

      {hv && armed && (
        <div className="mt-2 px-3 py-2 rounded-lg bg-amber-200/70 border border-amber-400 text-amber-950 text-[11px] font-semibold">
          Please confirm again: place this ₹{preview.total} order?
        </div>
      )}

      <div className="mt-3 flex items-center justify-between gap-2">
        <code className="text-[10px] font-mono text-slate-400 truncate">{preview.confirmation_id}</code>
        <button
          disabled={disabled}
          onClick={handleClick}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white transition disabled:opacity-50 ${
            hv ? 'bg-amber-600 hover:bg-amber-700' : 'bg-emerald-600 hover:bg-emerald-700'
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          {hv ? (armed ? `Yes, Place ₹${preview.total} Order` : 'Confirm High-Value Order') : 'Yes, Place Order'}
        </button>
      </div>
    </div>
  )
}
