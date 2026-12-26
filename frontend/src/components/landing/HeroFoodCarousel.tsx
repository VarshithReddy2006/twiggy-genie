import React, { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import type { HeroDish } from '../../data/heroDishes'

interface Props {
  dishes: HeroDish[]
  activeIndex: number
  onSelect: (index: number) => void
  autoplayPaused: boolean
  onTogglePause: () => void
  reducedMotion: boolean
}

export function HeroThumbnails({
  dishes,
  activeIndex,
  onSelect,
  autoplayPaused,
  onTogglePause,
  reducedMotion,
}: Props) {
  const [failed, setFailed] = useState<Record<string, boolean>>({})

  return (
    <div className="mt-6 flex flex-wrap items-center justify-center gap-3 sm:gap-4" aria-label="Featured dishes">
      <button
        type="button"
        onClick={() => onSelect((activeIndex - 1 + dishes.length) % dishes.length)}
        aria-label="Previous dish"
        className="hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#20201E]/12 bg-white/80 text-[#20201E] hover:border-[#F65D0A] hover:text-[#F65D0A] transition"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>

      <div className="flex items-center gap-2.5 sm:gap-3.5" role="tablist" aria-label="Hero dish carousel">
        {dishes.map((dish, idx) => {
          const active = idx === activeIndex
          const src = failed[dish.id] ? dish.fallbackImage : dish.image
          return (
            <button
              key={dish.id}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={`${dish.name} (${dish.indexLabel})`}
              onClick={() => onSelect(idx)}
              data-testid={`hero-thumb-${dish.id}`}
              className="group relative flex flex-col items-center gap-1.5 focus:outline-none"
            >
              <span className={`relative inline-flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-full transition-transform duration-300 ${active ? 'scale-110' : 'opacity-75 hover:opacity-100 hover:scale-105'}`}>
                {active && (
                  <svg
                    viewBox="0 0 64 64"
                    className={`absolute -inset-1.5 h-[calc(100%+12px)] w-[calc(100%+12px)] text-[#F65D0A] ${reducedMotion ? '' : 'tg-spin-arc'}`}
                    aria-hidden="true"
                  >
                    <circle cx="32" cy="32" r="29" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="110 72" strokeLinecap="round" />
                  </svg>
                )}
                <img
                  src={src}
                  alt=""
                  width={56}
                  height={56}
                  loading="lazy"
                  onError={() => setFailed((prev) => ({ ...prev, [dish.id]: true }))}
                  className="h-full w-full rounded-full object-cover shadow-md border-2 border-white"
                />
              </span>
              <span className={`text-[10px] font-bold tracking-tight transition-colors hidden sm:block ${active ? 'text-[#20201E]' : 'text-[#686761]'}`}>
                {dish.shortName}
              </span>
            </button>
          )
        })}
      </div>

      <button
        type="button"
        onClick={() => onSelect((activeIndex + 1) % dishes.length)}
        aria-label="Next dish"
        className="hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#20201E]/12 bg-white/80 text-[#20201E] hover:border-[#F65D0A] hover:text-[#F65D0A] transition"
      >
        <ChevronRight className="h-4 w-4" />
      </button>

      {!reducedMotion && (
        <button
          type="button"
          onClick={onTogglePause}
          aria-label={autoplayPaused ? 'Play dish carousel' : 'Pause dish carousel'}
          data-testid="hero-autoplay-toggle"
          className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#20201E]/12 bg-white/80 text-[#686761] hover:text-[#20201E] transition"
        >
          {autoplayPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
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
}) {
  const [imgSrc, setImgSrc] = useState(dish.image)
  useEffect(() => {
    setImgSrc(dish.image)
  }, [dish.image])

  return (
    <div
      ref={plateRef}
      className="relative z-10 w-[72%] sm:w-[68%] md:w-[70%] aspect-square mx-auto"
      data-depth="7"
    >
      <button
        type="button"
        onClick={() => onExploreDish(dish)}
        aria-label={`Explore ${dish.name} restaurants`}
        className="block w-full h-full rounded-full overflow-hidden tg-plate-shadow border-[8px] border-[#FFFAF3] bg-[#FFF1DC] cursor-pointer focus:outline-none group"
      >
        <img
          src={imgSrc}
          alt={dish.alt}
          width={800}
          height={800}
          fetchPriority="high"
          decoding="async"
          onError={() => {
            if (imgSrc !== dish.fallbackImage) setImgSrc(dish.fallbackImage)
          }}
          className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]"
        />
      </button>
    </div>
  )
}
