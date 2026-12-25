import React from 'react'

interface Props {
  itemPrice: number
  deliveryFee: number
  estimatedTotal: number
  sameRestaurantAsCart?: boolean
  cartAwareDeliveryFee?: number
}

export default function RestaurantPriceBreakdown({
  itemPrice,
  deliveryFee,
  estimatedTotal,
  sameRestaurantAsCart,
  cartAwareDeliveryFee,
}: Props) {
  const cartFreeUnlocked = sameRestaurantAsCart && cartAwareDeliveryFee === 0 && deliveryFee > 0
  return (
    <div className="text-right tabular-nums shrink-0" data-testid="restaurant-price">
      <div className="text-[14px] font-extrabold text-slate-900 leading-tight">
        ₹{estimatedTotal}
        <span className="ml-1 text-[10px] font-semibold text-slate-400">est.</span>
      </div>
      <div className="text-[10px] text-slate-500 leading-tight mt-0.5">
        ₹{itemPrice} + {deliveryFee > 0 ? `₹${deliveryFee} del.` : 'Free del.'}
      </div>
      {cartFreeUnlocked && (
        <div className="text-[9px] font-bold text-emerald-700 mt-0.5">Free del. with cart</div>
      )}
    </div>
  )
}
