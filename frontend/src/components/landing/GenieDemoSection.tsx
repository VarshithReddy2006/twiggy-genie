import React, { useState } from 'react'
import { DEMO_HIGHLIGHTS } from '../../data/demoConversation'
import ConversationDemo from './ConversationDemo'

interface Props {
  reducedMotion: boolean
  onTryGenie: () => void
}

export default function GenieDemoSection({ reducedMotion, onTryGenie }: Props) {
  const [step, setStep] = useState(0)

  return (
    <section
      id="meet-genie"
      className="relative bg-[#123D32] text-[#FFFAF3] scroll-mt-16 overflow-hidden"
      style={{ paddingBlock: 'var(--tg-section-y)' }}
      data-testid="landing-meet-genie"
    >
      {/* Subtle organic radial glow (static, GPU-cheap) */}
      <div
        className="pointer-events-none absolute -top-28 -right-28 h-[480px] w-[480px] rounded-full bg-[#FFCA45]/10"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-32 -left-24 h-[420px] w-[420px] rounded-full bg-[#F65D0A]/12"
        aria-hidden="true"
      />

      <div className="tg-container relative z-10 grid grid-cols-1 lg:grid-cols-12 items-center gap-12 lg:gap-10">
        {/* LEFT SIDE */}
        <div className="lg:col-span-5">
          <p className="text-[11px] font-extrabold tracking-[0.18em] uppercase text-[#FFCA45] mb-4">
            Meet Genie
          </p>
          <h2
            className="tg-font-display font-extrabold tracking-[-0.03em] leading-[1.0] text-[#FFFAF3]"
            style={{ fontSize: 'var(--tg-section-size)' }}
          >
            Hungry?
            <br />
            <span className="tg-accent-italic text-[#FFCA45]">Let’s talk.</span>
          </h2>
          <p className="mt-5 max-w-[40ch] text-[var(--tg-body-size)] leading-relaxed text-[#E1F3E8]/85">
            Skip the endless scrolling. Tell Genie what you feel like eating and discover options that fit your preferences.
          </p>

          <ul className="mt-9 space-y-4">
            {DEMO_HIGHLIGHTS.map((h) => {
              const active = step >= h.id
              return (
                <li
                  key={h.id}
                  className={`flex items-center gap-3.5 transition-all duration-400 ${
                    active ? 'opacity-100 translate-x-1' : 'opacity-45'
                  }`}
                >
                  <span
                    className={`h-2.5 w-2.5 rounded-full transition-colors duration-300 shrink-0 ${
                      step === h.id ? 'bg-[#F65D0A] ring-4 ring-[#F65D0A]/25' : active ? 'bg-[#FFCA45]' : 'bg-[#E1F3E8]/40'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="tg-font-display text-lg sm:text-xl font-bold tracking-tight">
                    {h.label}
                  </span>
                </li>
              )
            })}
          </ul>
        </div>

        {/* RIGHT SIDE — Live Interactive Miniature Genie */}
        <div className="lg:col-span-7">
          <ConversationDemo
            onStepChange={setStep}
            onTryGenie={onTryGenie}
            reducedMotion={reducedMotion}
          />
        </div>
      </div>

      {/* Organic transition curve back to Warm Ivory */}
      <svg
        viewBox="0 0 1440 100"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-0 bottom-[-1px] h-12 sm:h-20 w-full text-[#FFFAF3]"
        aria-hidden="true"
      >
        <path d="M0 100 L1440 100 L1440 24 C 960 112, 420 -8, 0 70 Z" fill="currentColor" />
      </svg>
    </section>
  )
}
