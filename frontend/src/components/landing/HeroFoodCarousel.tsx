import React, { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import type { HeroDish } from '../../data/heroDishes'

interface SelectorProps {
  dishes: HeroDish[]
  activeIndex: number
  onSelect: (index: number) => void
  autoplayPaused: boolean
  onTogglePause: () => void
  reducedMotion: boolean
}

export function HeroDishSelector({
  dishes,
  activeIndex,
  onSelect,
  autoplayPaused,
  onTogglePause,
  reducedMotion,
}: SelectorProps) {
  return (
    <div
      className="mt-2 sm:mt-3 w-full max-w-[560px] flex items-center justify-center gap-1.5 sm:gap-2"
      aria-label="Featured dishes"
    >
      <button
        type="button"
        onClick={() => onSelect((activeIndex - 1 + dishes.length) % dishes.length)}
        aria-label="Previous dish"
        className="hidden sm:inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E5E2DA] bg-white text-[#5A5F57] hover:border-[#103B30] hover:text-[#103B30] transition"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>

      <div
        className="flex items-center gap-1.5 overflow-x-auto tg-snap-row px-1 py-1"
        role="tablist"
        aria-label="Select featured dish"
      >
        {dishes.map((dish, idx) => {
          const active = idx === activeIndex
          return (
            <button
              key={dish.id}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={dish.name}
              onClick={() => onSelect(idx)}
              data-testid={`hero-thumb-${dish.id}`}
              className={`inline-flex items-center gap-1.5 shrink-0 snap-center min-h-[38px] px-3.5 py-1.5 rounded-full text-xs sm:text-[13px] font-semibold tracking-tight transition-all duration-200 ${
                active
                  ? 'bg-[#103B30] text-white border border-[#103B30] shadow-[0_8px_18px_-10px_rgba(16,59,48,0.5)]'
                  : 'bg-white text-[#4A504A] border border-[#E5E2DA] hover:border-[#103B30]/45 hover:text-[#171B17]'
              }`}
            >
              <span>{dish.shortName}</span>
            </button>
          )
        })}
      </div>

      <button
        type="button"
        onClick={() => onSelect((activeIndex + 1) % dishes.length)}
        aria-label="Next dish"
        className="hidden sm:inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E5E2DA] bg-white text-[#5A5F57] hover:border-[#103B30] hover:text-[#103B30] transition"
      >
        <ChevronRight className="h-4 w-4" />
      </button>

      {!reducedMotion && (
        <button
          type="button"
          onClick={onTogglePause}
          aria-label={autoplayPaused ? 'Play dish carousel' : 'Pause dish carousel'}
          aria-pressed={autoplayPaused}
          data-testid="hero-autoplay-toggle"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E5E2DA] bg-white text-[#5A5F57] hover:border-[#103B30] hover:text-[#103B30] transition"
        >
          {autoplayPaused ? <Play className="h-3.5 w-3.5 ml-0.5" /> : <Pause className="h-3.5 w-3.5" />}
        </button>
      )}
    </div>
  )
}

export function HeroPlateDisplay({
  dish,
  onExploreDish,
  plateRef,
}: {
  dish: HeroDish
  onExploreDish: (dish: HeroDish) => void
  plateRef: React.RefObject<HTMLDivElement>
  reducedMotion: boolean
}) {
  const [imgSrc, setImgSrc] = useState(dish.image)
  useEffect(() => {
    setImgSrc(dish.image)
  }, [dish.image])

  const isBiryani = dish.id === 'hyderabadi-biryani'

  return (
    <div
      ref={plateRef}
      className="relative z-10 w-[86%] sm:w-[84%] lg:w-[92%] max-w-[540px] aspect-square mx-auto flex items-center justify-center"
    >
      {/* Subtle warm studio circular tint tailored for light backgrounds */}
      <div
        className="pointer-events-none absolute inset-[6%] rounded-full"
        style={{
          background:
            'radial-gradient(circle at 48% 46%, rgba(255, 243, 228, 0.92) 0%, rgba(234, 242, 236, 0.48) 54%, transparent 74%)',
        }}
        aria-hidden="true"
      />

      {/* Soft natural light-scene floor contact shadow */}
      <div
        className="pointer-events-none absolute left-1/2 -translate-x-1/2 h-[10%] rounded-[50%]"
        style={{
          bottom: dish.shadowBottom,
          width: dish.shadowWidth,
          background:
            'radial-gradient(ellipse at center, rgba(23, 27, 23, 0.22) 0%, rgba(23, 27, 23, 0.08) 52%, transparent 76%)',
        }}
        aria-hidden="true"
      />

      <button
        type="button"
        onClick={() => onExploreDish(dish)}
        aria-label={`Explore ${dish.name} restaurants`}
        className="relative z-10 block w-full h-full cursor-pointer focus:outline-none group rounded-3xl"
      >
        <picture>
          {isBiryani && imgSrc === '/landing/hero/dishes/biryani.webp' && (
            <source media="(max-width: 640px)" srcSet="/landing/hero/dishes/biryani-520.webp" type="image/webp" />
          )}
          <img
            src={imgSrc}
            alt={dish.alt}
            width={900}
            height={900}
            loading="eager"
            {...({ fetchpriority: 'high' } as Record<string, string>)}
            decoding="sync"
            onError={() => {
              if (imgSrc !== dish.fallbackImage) setImgSrc(dish.fallbackImage)
            }}
            style={{
              transform: `translate3d(0, ${dish.stageYOffset}, 0) scale(${Math.min(dish.stageScale, 1.04)})`,
            }}
            className="tg-hero-dish-light h-full w-full object-contain select-none transition-transform duration-500 ease-out group-hover:scale-[1.03]"
          />
        </picture>
      </button>
    </div>
  )
}
