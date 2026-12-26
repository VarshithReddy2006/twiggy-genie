import React, { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Mic, ShieldCheck, Utensils } from 'lucide-react'
import { ScrollTrigger, gsap } from '../../animations/motionConfig'

interface Props {
  reducedMotion: boolean
}

const STEPS = [
  { num: '01', title: 'Ask Genie', desc: 'Type or speak what you’re craving in English or Hinglish.', Icon: Mic },
  { num: '02', title: 'Discover Food', desc: 'Compare eligible nearby restaurants by total price, rating, and ETA.', Icon: Utensils },
  { num: '03', title: 'Review and Confirm', desc: 'Inspect your itemized breakdown and confirm once before placing.', Icon: ShieldCheck },
  { num: '04', title: 'Track Delivery', desc: 'Watch live simulated status updates from kitchen to doorstep.', Icon: CheckCircle2 },
]

export default function DeliveryJourney({ reducedMotion }: Props) {
  const secRef = useRef<HTMLElement>(null)
  const scooterRef = useRef<HTMLDivElement>(null)
  const pathRef = useRef<SVGPathElement>(null)
  const [activeStep, setActiveStep] = useState(0)

  useEffect(() => {
    if (reducedMotion || !secRef.current || !pathRef.current || !scooterRef.current) return
    const ctx = gsap.context(() => {
      const pathEl = pathRef.current!
      const len = pathEl.getTotalLength()
      gsap.set(pathEl, { strokeDasharray: len, strokeDashoffset: len })

      ScrollTrigger.create({
        trigger: secRef.current,
        start: 'top 70%',
        end: 'bottom 55%',
        scrub: 0.6,
        onUpdate: (self) => {
          const p = self.progress
          gsap.set(pathEl, { strokeDashoffset: len * (1 - p) })
          const idx = Math.min(3, Math.floor(p * 4.05))
          setActiveStep(idx)
          if (scooterRef.current) {
            const xPct = 6 + p * 82
            const yArc = Math.sin(p * Math.PI * 2) * 14
            const tilt = Math.cos(p * Math.PI * 2) * 4
            scooterRef.current.style.left = `${xPct}%`
            scooterRef.current.style.transform = `translate(-50%, ${yArc.toFixed(1)}px) rotate(${tilt.toFixed(1)}deg)`
          }
        },
      })
    }, secRef)
    return () => ctx.revert()
  }, [reducedMotion])

  return (
    <section
      id="how-it-works"
      ref={secRef}
      className="relative bg-[#FFF1DC]/70 scroll-mt-16 overflow-hidden"
      style={{ paddingBlock: 'var(--tg-section-y)' }}
      data-testid="landing-journey"
    >
      <div className="tg-container">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-14">
          <div>
            <p className="text-[11px] font-extrabold tracking-[0.18em] uppercase text-[#C84608] mb-3">
              How it works
            </p>
            <h2
              className="tg-font-display font-extrabold tracking-[-0.03em] leading-[1.02] text-[#20201E]"
              style={{ fontSize: 'var(--tg-section-size)' }}
            >
              From craving <span className="tg-accent-italic text-[#F65D0A]">to doorstep.</span>
            </h2>
          </div>
          <p className="text-xs font-semibold text-[#686761] max-w-[30ch]">
            Orders use simulated live delivery tracking inside this hackathon demo.
          </p>
        </div>

        {/* Desktop curved SVG route + scooter rider */}
        <div className="hidden lg:block relative h-32 mb-6" aria-hidden="true">
          <svg viewBox="0 0 1200 110" className="w-full h-full overflow-visible" fill="none">
            <path
              d="M40 70 C 260 10, 420 115, 620 58 C 820 0, 990 105, 1160 54"
              stroke="#20201E"
              strokeOpacity="0.14"
              strokeWidth="3"
              strokeDasharray="8 10"
              strokeLinecap="round"
            />
            <path
              ref={pathRef}
              d="M40 70 C 260 10, 420 115, 620 58 C 820 0, 990 105, 1160 54"
              stroke="#F65D0A"
              strokeWidth="4"
              strokeLinecap="round"
            />
          </svg>
          <div
            ref={scooterRef}
            className="absolute top-[-10px] w-24 pointer-events-none transition-[left] duration-100"
            style={{ left: reducedMotion ? '50%' : '8%', transform: 'translateX(-50%)' }}
          >
            <img
              src="/landing/illustrations/delivery-scooter.webp"
              alt=""
              width={96}
              height={94}
              loading="lazy"
              className="w-full h-auto drop-shadow-[0_12px_16px_rgba(9,43,35,0.2)]"
            />
          </div>
        </div>

        {/* Mobile scooter accent */}
        <div className="lg:hidden flex justify-center mb-8" aria-hidden="true">
          <img
            src="/landing/illustrations/delivery-scooter.webp"
            alt=""
            width={110}
            height={108}
            loading="lazy"
            className="w-28 h-auto drop-shadow-[0_12px_16px_rgba(9,43,35,0.18)]"
          />
        </div>

        {/* 4 Milestones (horizontal desktop, vertical line mobile) */}
        <ol className="relative grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 lg:gap-6">
          {STEPS.map((st, idx) => {
            const lit = reducedMotion || idx <= activeStep
            const Icon = st.Icon
            return (
              <li
                key={st.num}
                className={`relative pl-14 lg:pl-0 transition-opacity duration-300 ${lit ? 'opacity-100' : 'opacity-65'}`}
              >
                <div
                  className={`absolute left-0 top-0 lg:static inline-flex h-11 w-11 items-center justify-center rounded-full transition-colors duration-300 ${
                    lit ? 'bg-[#123D32] text-[#FFCA45]' : 'bg-[#20201E]/10 text-[#686761]'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <div className="lg:mt-4 text-[11px] font-extrabold tracking-[0.16em] text-[#F65D0A]">
                  {st.num}
                </div>
                <h3 className="mt-1 tg-font-display text-xl font-bold text-[#20201E]">
                  {st.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[#686761] max-w-[28ch]">
                  {st.desc}
                </p>
              </li>
            )
          })}
        </ol>
      </div>
    </section>
  )
}
