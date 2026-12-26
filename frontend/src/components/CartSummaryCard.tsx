import React from 'react'
import { CheckCircle2, ShoppingBag } from 'lucide-react'
import type { CartSummaryPayload } from '../types'
import { formatDeliveryLabel } from '../utils/chatPresentation'

const STATUS_LABELS: Record<CartSummaryPayload['status'], string> = {
  added: 'Added to cart',
  updated: 'Quantity updated',
  removed: 'Removed from cart',
  snapshot: 'Current cart',
}

export default function CartSummaryCard({ summary }: { summary: CartSummaryPayload }) {
  const delivery = formatDeliveryLabel(summary.delivery_fee, summary.subtotal)
  const isMutation = summary.status !== 'snapshot'

  return (
    <div
      className="mt-2.5 rounded-xl border border-[#E6E7E0] bg-[#FAF9F5] overflow-hidden text-xs"
      data-testid="cart-summary-card"
    >
      <div className="px-3.5 py-2 border-b border-[#E6E7E0] bg-white flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-semibold text-[12px] text-[#172B23] min-w-0">
          {isMutation ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-[#237A57] shrink-0" aria-hidden="true" />
          ) : (
            <ShoppingBag className="w-3.5 h-3.5 text-[#103B30] shrink-0" aria-hidden="true" />
          )}
          <span className="truncate">{STATUS_LABELS[summary.status]}</span>
        </span>
        {summary.restaurant_name && (
          <span className="text-[11px] text-[#657169] truncate max-w-[160px]">{summary.restaurant_name}</span>
        )}
      </div>

      {summary.items.length === 0 ? (
        <div className="px-3.5 py-3 text-[12.5px] text-[#657169]">Your cart is empty.</div>
      ) : (
        <>
          <ul className="divide-y divide-[#E6E7E0]/80 px-3.5">
            {summary.items.map((it) => (
              <li key={it.name} className="py-2 flex items-center justify-between gap-3 text-[12.5px]">
                <span className="font-medium text-[#172B23] min-w-0 break-words">
                  <span className="font-bold tabular-nums">{it.quantity} ×</span> {it.name}
                </span>
                <span className="shrink-0 font-semibold text-[#172B23] tabular-nums">₹{it.line_total}</span>
              </li>
            ))}
          </ul>

          <div className="border-t border-[#E6E7E0] bg-white px-3.5 py-2 space-y-1 text-[12px] tabular-nums">
            <div className="flex items-center justify-between text-[#657169]">
              <span>Subtotal</span>
              <span>₹{summary.subtotal}</span>
            </div>
            <div className="flex items-center justify-between text-[#657169]">
              <span>Delivery</span>
              <span className={delivery.isFree ? 'font-semibold text-[#237A57]' : ''}>
                {delivery.label}
              </span>
            </div>
            <div className="flex items-center justify-between pt-1.5 border-t border-[#E6E7E0] font-bold text-[13px] text-[#172B23]">
              <span>Total</span>
              <span>₹{summary.total}</span>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
