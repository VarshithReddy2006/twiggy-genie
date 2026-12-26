import React from 'react'
import type { HeroIngredientConfig } from '../../data/heroDishes'

interface Props {
  ingredients: HeroIngredientConfig[]
  dishKey: string
  reducedMotion: boolean
}

export default function HeroIngredients({ ingredients, dishKey }: Props) {
  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-visible"
      aria-hidden="true"
      data-dish-ingredients={dishKey}
    >
      {ingredients.map((ing) => {
        const isFar = ing.layer === 'far'
        const visibility = ing.mobileVisible ? 'block' : 'hidden sm:block'
        return (
          <div
            key={`${dishKey}-${ing.id}`}
            className={`hero-ingredient absolute ${isFar ? 'z-0 opacity-65' : 'z-20'} ${visibility}`}
            style={{
              top: ing.style.top,
              bottom: ing.style.bottom,
              left: ing.style.left,
              right: ing.style.right,
              width: ing.style.width,
            }}
            data-ing-id={ing.id}
            data-ing-layer={ing.layer}
          >
            <img
              src={ing.src}
              alt=""
              width={220}
              height={220}
              loading="lazy"
              decoding="async"
              className={`w-full h-auto select-none pointer-events-none ${
                isFar ? 'tg-ingredient-light-far' : 'tg-ingredient-light'
              }`}
              style={{ transform: `rotate(${ing.rotate}deg)` }}
            />
          </div>
        )
      })}
    </div>
  )
}
