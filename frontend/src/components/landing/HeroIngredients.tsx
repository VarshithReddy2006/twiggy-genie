import React from 'react'

interface Props {
  activeIndex: number
  reducedMotion: boolean
}

const INGREDIENTS = [
  {
    src: '/landing/ingredients/coriander.webp',
    alt: '',
    cls: 'top-[3%] left-[2%] w-16 sm:w-20 md:w-24 tg-float-a',
    depth: 18,
    rotate: -14,
  },
  {
    src: '/landing/ingredients/mint.webp',
    alt: '',
    cls: 'top-[10%] right-[1%] w-16 sm:w-20 md:w-24 tg-float-b',
    depth: 20,
    rotate: 16,
  },
  {
    src: '/landing/ingredients/green-chilli.webp',
    alt: '',
    cls: 'bottom-[20%] left-[-2%] w-14 sm:w-20 md:w-24 tg-float-b',
    depth: 16,
    rotate: -24,
  },
  {
    src: '/landing/ingredients/onion-ring.webp',
    alt: '',
    cls: 'bottom-[11%] right-[3%] w-16 sm:w-20 md:w-24 tg-float-a',
    depth: 14,
    rotate: 8,
  },
  {
    src: '/landing/ingredients/lemon-wedge.webp',
    alt: '',
    cls: 'top-[42%] left-[-5%] w-14 sm:w-16 md:w-20',
    depth: 12,
    rotate: -12,
  },
  {
    src: '/landing/ingredients/spices.webp',
    alt: '',
    cls: 'top-[48%] right-[-4%] w-12 sm:w-16 md:w-20',
    depth: 10,
    rotate: 18,
  },
]

export default function HeroIngredients({ activeIndex, reducedMotion }: Props) {
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden="true">
      {INGREDIENTS.map((ing, i) => {
        const shiftDeg = reducedMotion ? 0 : ing.rotate + (activeIndex % 2 === 0 ? 0 : 12) - i * 2
        return (
          <div
            key={ing.src}
            className={`hero-ingredient absolute z-20 ${reducedMotion ? '' : ing.cls.split(' ').filter((c) => c.startsWith('tg-')).join(' ')} ${ing.cls.split(' ').filter((c) => !c.startsWith('tg-')).join(' ')}`}
            data-depth={reducedMotion ? undefined : ing.depth}
          >
            <img
              src={ing.src}
              alt=""
              width={200}
              height={200}
              loading="eager"
              decoding="async"
              className="tg-ingredient w-full h-auto transition-transform duration-700"
              style={{
                transform: `rotate(${shiftDeg}deg)`,
              }}
            />
          </div>
        )
      })}
    </div>
  )
}
