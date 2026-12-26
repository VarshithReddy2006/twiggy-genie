import React, { useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Clock, MapPin, ShieldCheck, Truck } from 'lucide-react'
import type { OrderPreview } from '../types'

interface Props {
  preview: OrderPreview
  onConfirm: (preview: OrderPreview) => void
  onTrackOrder?: (orderId: string) => void
  confirmedOrderId?: string | null
  invalidatedReason?: string | null
  disabled?: boolean
}

export default function OrderPreviewCard({
  preview,
  onConfirm,
  onTrackOrder,
  confirmedOrderId,
  invalidatedReason,
  disabled,
}: Props) {
  const hv = preview.requires_second_confirmation
  const [armed, setArmed] = useState(false)
  const lockedRef = useRef(false)

  const isConfirmed = Boolean(confirmedOrderId)
  const isInvalidated = Boolean(invalidatedReason) && !isConfirmed

  const handleClick = () => {
    if (disabled || isConfirmed || isInvalidated || lockedRef.current) return
    if (hv && !armed) {
      setArmed(true)
      return
    }
    lockedRef.current = true
    Promise.resolve(onConfirm(preview)).finally(() => {
      // Only allow retry if the parent did NOT confirm this preview (e.g. transient error)
      window.setTimeout(() => {
        lockedRef.current = false
      }, 600)
    })
  }

  return (
    <div
      className={`mt-3 rounded-2xl border p-4 text-xs transition ${
        isConfirmed
          ? 'bg-[#EAF2EC]/55 border-[#237A57]/35'
          : isInvalidated
            ? 'bg-[#FEF3F2]/65 border-[#B42318]/25'
            : hv
              ? 'bg-[#FFF7E9] border-[#D99B26]/50'
              : 'bg-white border-[#E6E7E0]'
      }`}
      data-testid="order-preview-card"
      data-status={isConfirmed ? 'confirmed' : isInvalidated ? 'invalidated' : 'pending'}
    >
      <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[#E6E7E0]">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-[#C84608]">
            {isConfirmed
              ? `Order confirmed · ${confirmedOrderId}`
              : isInvalidated
                ? 'Preview invalidated'
                : 'Order review · Confirmation required'}
          </div>
          <div className="text-sm font-bold text-[#172B23] mt-0.5 truncate">
            {preview.restaurant?.name || 'Restaurant'}
          </div>
        </div>
        <span
          className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-semibold text-[11px] ${
            isConfirmed
              ? 'bg-[#EAF2EC] text-[#237A57]'
              : isInvalidated
                ? 'bg-[#FEF3F2] text-[#B42318]'
                : 'bg-[#EAF2EC] text-[#103B30]'
          }`}
        >
          <ShieldCheck className="w-3 h-3" aria-hidden="true" />
          {isConfirmed ? 'Placed' : isInvalidated ? 'Review again' : 'Catalogue checks passed'}
        </span>
      </div>

      <div className="py-2.5 space-y-1.5">
        {preview.items.map((it) => (
          <div key={it.dish_id} className="flex items-center justify-between gap-2">
            <span className="text-[#172B23] font-medium truncate">
              {it.quantity}× {it.name}
            </span>
            <span className="tabular-nums font-semibold text-[#172B23] shrink-0">₹{it.line_total}</span>
          </div>
        ))}
      </div>

      <div className="border-t border-[#E6E7E0] pt-2 space-y-1 text-[#657169]">
        <div className="flex justify-between">
          <span>Subtotal</span>
          <span className="tabular-nums">₹{preview.subtotal}</span>
        </div>
        <div className="flex justify-between">
          <span>Delivery fee</span>
          <span className="tabular-nums">{preview.delivery_fee === 0 ? 'FREE' : `₹${preview.delivery_fee}`}</span>
        </div>
        <div className="flex justify-between text-sm font-extrabold text-[#172B23] pt-1">
          <span>Total</span>
          <span className="tabular-nums">₹{preview.total}</span>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-[#657169]">
        <span className="inline-flex items-center gap-1">
          <Clock className="w-3.5 h-3.5" aria-hidden="true" /> ~{preview.eta_minutes} mins (est.)
        </span>
        <span className="inline-flex items-center gap-1">
          <MapPin className="w-3.5 h-3.5" aria-hidden="true" /> {preview.delivery_address}
        </span>
      </div>

      <p className="mt-2 text-[11px] text-[#657169]">
        Allergen checks use catalogue metadata — confirm ingredients with the restaurant for severe allergies. Simulated checkout.
      </p>

      {preview.exceeds_budget && !isConfirmed && (
        <div className="mt-2.5 px-2.5 py-1.5 rounded-lg bg-[#FFF3E4] text-[#9A3404] text-[11px] font-medium">
          Above your default budget (₹{preview.user_budget}).
        </div>
      )}

      {isInvalidated && (
        <div className="mt-2.5 px-3 py-2 rounded-lg bg-[#FEF3F2] border border-[#B42318]/25 text-[#B42318] text-[11.5px] font-medium">
          {invalidatedReason}
        </div>
      )}

      {!isConfirmed && !isInvalidated && hv && (
        <div className="mt-2.5 px-3 py-2 rounded-lg bg-[#FFF3E4] border border-[#D99B26]/45 text-[#7C2D05] text-[11px] font-medium flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#C84608]" aria-hidden="true" />
          <span>
            High-value order (&gt; ₹{preview.high_value_threshold}). Explicit second confirmation is required before placing.
          </span>
        </div>
      )}

      {!isConfirmed && !isInvalidated && hv && armed && (
        <div className="mt-2 px-3 py-2 rounded-lg bg-[#FCEAC2]/70 border border-[#D99B26] text-[#5C3D00] text-[11.5px] font-semibold">
          Please confirm again: place this simulated ₹{preview.total} order?
        </div>
      )}

      <div className="mt-3 flex items-center justify-end gap-2">
        {isConfirmed ? (
          <div className="w-full flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#237A57]" data-testid="preview-confirmed-status">
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              Confirmed · {confirmedOrderId}
            </span>
            {onTrackOrder && confirmedOrderId && (
              <button
                type="button"
                onClick={() => onTrackOrder(confirmedOrderId)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#103B30] hover:bg-[#0A2921] text-white text-xs font-semibold transition"
              >
                <Truck className="w-3.5 h-3.5" aria-hidden="true" />
                Track order
              </button>
            )}
          </div>
        ) : isInvalidated ? (
          <span className="text-[11.5px] font-semibold text-[#657169]">
            Generate a fresh review from Cart before placing.
          </span>
        ) : (
          <button
            type="button"
            disabled={disabled}
            onClick={handleClick}
            data-testid="confirm-order-btn"
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white transition disabled:opacity-50 ${
              hv ? 'bg-[#B45309] hover:bg-[#92400E]' : 'bg-[#103B30] hover:bg-[#0A2921]'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            {hv ? (armed ? `Yes, place ₹${preview.total} order` : 'Confirm high-value order') : 'Yes, place order'}
          </button>
        )}
      </div>
    </div>
  )
}
