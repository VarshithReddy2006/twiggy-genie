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
      <div className="text-[14px] font-extrabold text-[#172B23] leading-tight">
        ₹{estimatedTotal}
        <span className="ml-1 text-[10px] font-semibold text-[#657169]">total</span>
      </div>
      <div className="text-[10.5px] text-[#657169] leading-tight mt-0.5">
        ₹{itemPrice} + {deliveryFee > 0 ? `₹${deliveryFee} delivery` : 'free delivery'}
      </div>
      {cartFreeUnlocked && (
        <div className="text-[9.5px] font-semibold text-[#237A57] mt-0.5">Free delivery with cart</div>
      )}
    </div>
  )
}
