import React from 'react'
import { ArrowRight } from 'lucide-react'

interface Props {
  onAskGenie: () => void
  reducedMotion: boolean
}

export default function FinalCTA({ onAskGenie, reducedMotion }: Props) {
  return (
    <section
      className="relative bg-[#F65D0A] text-[#FFFAF3] overflow-hidden"
      style={{ paddingBlock: 'clamp(96px, 11vw, 168px)' }}
      data-testid="landing-final-cta"
    >
      {/* Left partial dosa plate */}
      <div
        className="hidden md:block pointer-events-none absolute -left-24 top-1/2 -translate-y-1/2 w-[300px] lg:w-[370px] aspect-square rounded-full overflow-hidden border-[8px] border-[#FFFAF3]/25 shadow-2xl"
        aria-hidden="true"
      >
        <img src="/food/masala-dosa.webp" alt="" width={370} height={370} loading="lazy" className="h-full w-full object-cover" />
      </div>

      {/* Right partial biryani bowl */}
      <div
        className="hidden md:block pointer-events-none absolute -right-24 top-1/2 -translate-y-1/2 w-[300px] lg:w-[370px] aspect-square rounded-full overflow-hidden border-[8px] border-[#FFFAF3]/25 shadow-2xl"
        aria-hidden="true"
      >
        <img src="/food/paneer-biryani.webp" alt="" width={370} height={370} loading="lazy" className="h-full w-full object-cover" />
      </div>

      {!reducedMotion && (
        <>
          <img src="/landing/ingredients/mint.webp" alt="" width={72} height={72} loading="lazy" className="hidden lg:block tg-ingredient tg-float-a absolute top-14 left-[23%] w-16 rotate-[-20deg]" aria-hidden="true" />
          <img src="/landing/ingredients/lemon-wedge.webp" alt="" width={68} height={68} loading="lazy" className="hidden lg:block tg-ingredient tg-float-b absolute bottom-14 right-[24%] w-14 rotate-[24deg]" aria-hidden="true" />
        </>
      )}

      <div className="tg-container relative z-10 text-center">
        <h2
          className="tg-font-display font-extrabold tracking-[-0.04em] leading-[0.94] text-[#FFFAF3]"
          style={{ fontSize: 'var(--tg-cta-size)' }}
        >
          Still <span className="tg-accent-italic text-[#FFCA45]">hungry?</span>
        </h2>
        <p className="mt-5 mx-auto max-w-[38ch] text-lg sm:text-xl font-medium text-[#FFFAF3]/92">
          Your next meal is just one conversation away.
        </p>
        <div className="mt-9">
          <button
            type="button"
            onClick={onAskGenie}
            data-testid="final-cta-btn"
            className="tg-btn-forest"
          >
            Ask Genie now
            <ArrowRight className="h-4 w-4 tg-btn-arrow" />
          </button>
        </div>
      </div>
    </section>
  )
}
