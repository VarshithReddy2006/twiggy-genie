import React, { useState } from 'react'
import { ArrowRight, CheckCircle2, Mic, ShieldCheck, Truck, Users } from 'lucide-react'
import { GROUP_DEMO_PICKS, VOICE_EXAMPLES } from '../../data/landingContent'

interface Props {
  reducedMotion: boolean
  onTryGenie: () => void
}

type CapTabId = 'personalisation' | 'voice' | 'group' | 'tracking'

const TABS: Array<{ id: CapTabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'personalisation', label: 'Personalisation', icon: ShieldCheck },
  { id: 'voice', label: 'Voice', icon: Mic },
  { id: 'group', label: 'Group ordering', icon: Users },
  { id: 'tracking', label: 'Order tracking', icon: Truck },
]

const ORDER_STAGES = [
  { label: 'Placed', detail: 'Confirmation ID validated', done: true },
  { label: 'Accepted', detail: 'Kitchen confirmed', done: true },
  { label: 'Preparing', detail: 'Estimated 12 min left', done: true, active: true },
  { label: 'Out for delivery', detail: 'Pending dispatch', done: false },
  { label: 'Delivered', detail: 'Simulated live SSE stream', done: false },
]

export default function CapabilitiesSection({ reducedMotion, onTryGenie }: Props) {
  const [active, setActive] = useState<CapTabId>('personalisation')
  const [voiceLang, setVoiceLang] = useState<'hinglish' | 'english'>('hinglish')

  const onTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = TABS.findIndex((t) => t.id === active)
    if (e.key === 'ArrowRight') {
      e.preventDefault()
      setActive(TABS[(idx + 1) % TABS.length].id)
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      setActive(TABS[(idx - 1 + TABS.length) % TABS.length].id)
    }
  }

  return (
    <section
      id="features"
      className="relative bg-white border-t border-[#E5E2DA] scroll-mt-16"
      style={{ paddingBlock: 'var(--tg-section-y)' }}
      data-testid="landing-capabilities"
    >
      <div className="tg-container">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-[11px] font-bold tracking-[0.18em] uppercase text-[#103B30] mb-2.5">
              Capabilities
            </p>
            <h2
              className="tg-font-display font-extrabold tracking-[-0.03em] leading-[1.04] text-[#171B17]"
              style={{ fontSize: 'var(--tg-section-size)' }}
            >
              Your food.{' '}
              <span className="tg-accent-italic text-[#F65D0A] font-semibold">Your way.</span>
            </h2>
          </div>

          {/* Compact keyboard-accessible feature tabs */}
          <div
            role="tablist"
            aria-label="Product capabilities"
            onKeyDown={onTabKeyDown}
            className="flex items-center gap-1.5 overflow-x-auto tg-snap-row p-1 rounded-full bg-[#FAF9F5] border border-[#E5E2DA]"
          >
            {TABS.map((tab) => {
              const Icon = tab.icon
              const isSelected = tab.id === active
              return (
                <button
                  key={tab.id}
                  id={`cap-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-controls={`cap-panel-${tab.id}`}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => setActive(tab.id)}
                  data-testid={`cap-tab-${tab.id}`}
                  className={`inline-flex items-center gap-1.5 shrink-0 snap-start min-h-[38px] px-3.5 py-1.5 rounded-full text-xs sm:text-[13px] font-semibold transition-all duration-150 ${
                    isSelected
                      ? 'bg-[#103B30] text-white shadow-sm'
                      : 'text-[#4A504A] hover:text-[#171B17]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Tab content card */}
        <div
          id={`cap-panel-${active}`}
          role="tabpanel"
          aria-labelledby={`cap-tab-${active}`}
          key={active}
          className={`rounded-3xl border border-[#E5E2DA] bg-[#FAF9F5] p-6 sm:p-8 lg:p-10 ${
            reducedMotion ? '' : 'tg-panel-enter'
          }`}
        >
          {active === 'personalisation' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-6 space-y-4">
                <h3 className="tg-font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171B17]">
                  Dietary and budget filters in code.
                </h3>
                <p className="text-[15px] leading-relaxed text-[#5A5F57] max-w-[48ch]">
                  Every search, menu lookup, and cart addition checks your dietary rules, 7 allergen tags, open hours, and total budget (delivery fee included) before ranking.
                </p>
                <p className="text-xs leading-relaxed text-[#5A5F57] max-w-[52ch]">
                  Limitation: catalogue allergen tags are illustrative metadata for this hackathon prototype, not a substitute for verifying ingredients directly with a restaurant.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  {['Veg · Jain · Egg · Non-Veg', '7 allergen blocks', 'Fee-inclusive budgets', 'Closed kitchen guard'].map((item) => (
                    <span key={item} className="rounded-full bg-[#EAF2EC] border border-[#103B30]/12 px-3 py-1 text-xs font-semibold text-[#103B30]">
                      {item}
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={onTryGenie}
                  className="mt-2 inline-flex items-center gap-1.5 text-sm font-bold text-[#9A3404] hover:text-[#103B30] transition"
                >
                  Set your dietary profile <ArrowRight className="h-4 w-4" />
                </button>
              </div>
              <div className="lg:col-span-6 rounded-2xl bg-white border border-[#E5E2DA] p-5 space-y-3">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-[#171B17]">Illustrative profile check (static example)</span>
                  <span className="text-[#103B30]">Ananya · Veg · No peanut</span>
                </div>
                <div className="rounded-xl bg-[#EAF2EC] p-3 text-xs text-[#103B30]">
                  <strong className="font-bold">Allowed:</strong> Paneer Butter Masala (₹285 + ₹35 fee = ₹320, within ₹500 budget)
                </div>
                <div className="rounded-xl bg-[#FFF3E4] p-3 text-xs text-[#7C2D05]">
                  <strong className="font-bold">Blocked automatically:</strong> Lemon Rice (D0010) — lists <span className="font-semibold">peanut</span> allergen in catalogue.
                </div>
              </div>
            </div>
          )}

          {active === 'voice' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-6 space-y-4">
                <h3 className="tg-font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171B17]">
                  Speak naturally in English or Hinglish.
                </h3>
                <p className="text-[15px] leading-relaxed text-[#5A5F57] max-w-[48ch]">
                  Inside Genie, tap the microphone only when you want to speak. Powered by Whisper STT with browser speech fallback and optional read-aloud replies.
                </p>
                <div className="inline-flex rounded-full bg-white border border-[#E5E2DA] p-1">
                  {(['hinglish', 'english'] as const).map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => setVoiceLang(lang)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold capitalize transition ${
                        voiceLang === lang ? 'bg-[#103B30] text-white' : 'text-[#5A5F57] hover:text-[#171B17]'
                      }`}
                    >
                      {lang}
                    </button>
                  ))}
                </div>
                <div>
                  <button
                    type="button"
                    onClick={onTryGenie}
                    className="inline-flex items-center gap-1.5 text-sm font-bold text-[#9A3404] hover:text-[#103B30] transition"
                  >
                    Try voice ordering inside Genie <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div className="lg:col-span-6 rounded-2xl bg-white border border-[#E5E2DA] p-5 space-y-3">
                <div className="flex justify-end">
                  <div className="rounded-2xl rounded-br-sm bg-[#103B30] px-4 py-2.5 text-xs font-semibold text-white">
                    “{VOICE_EXAMPLES[voiceLang].user}”
                  </div>
                </div>
                <div className="rounded-2xl rounded-bl-sm bg-[#EAF2EC] px-4 py-2.5 text-xs text-[#171B17]">
                  {VOICE_EXAMPLES[voiceLang].genie}
                </div>
                <p className="text-[11px] text-[#5A5F57] pt-1">
                  {VOICE_EXAMPLES[voiceLang].note}
                </p>
              </div>
            </div>
          )}

          {active === 'group' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-6 space-y-4">
                <h3 className="tg-font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171B17]">
                  One shared link for the whole table.
                </h3>
                <p className="text-[15px] leading-relaxed text-[#5A5F57] max-w-[48ch]">
                  Friends join a live group order URL without signing up, add dishes under their own dietary guardrails, and the host reviews everyone’s split before checkout (with double confirm above ₹2,000).
                </p>
                <button
                  type="button"
                  onClick={onTryGenie}
                  className="inline-flex items-center gap-1.5 text-sm font-bold text-[#9A3404] hover:text-[#103B30] transition"
                >
                  Start a group order in Genie <ArrowRight className="h-4 w-4" />
                </button>
              </div>
              <div className="lg:col-span-6 rounded-2xl bg-white border border-[#E5E2DA] p-5 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold pb-2 border-b border-[#E5E2DA]">
                  <span className="text-[#171B17]">Shared room · /group/CODE</span>
                  <span className="text-[#103B30]">Live SSE sync</span>
                </div>
                {GROUP_DEMO_PICKS.map((p) => (
                  <div key={p.name} className="flex items-center justify-between gap-3 py-1.5 text-xs">
                    <div>
                      <span className="font-bold text-[#171B17]">{p.name}</span>
                      <span className="text-[#5A5F57]"> · {p.dish}</span>
                    </div>
                    <span className="rounded-full bg-[#EAF2EC] px-2.5 py-0.5 text-[11px] font-semibold text-[#103B30] shrink-0">
                      {p.note}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {active === 'tracking' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-6 space-y-4">
                <h3 className="tg-font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171B17]">
                  Real-time SSE order timeline.
                </h3>
                <p className="text-[15px] leading-relaxed text-[#5A5F57] max-w-[48ch]">
                  Once you explicitly confirm an order preview, follow simulated kitchen progress over live Server-Sent Events — with cancellation available before dispatch.
                </p>
                <p className="text-xs font-medium text-[#5A5F57]">
                  Hackathon note: delivery fulfillment is simulated inside the backend (no real restaurants are charged).
                </p>
                <button
                  type="button"
                  onClick={onTryGenie}
                  className="inline-flex items-center gap-1.5 text-sm font-bold text-[#9A3404] hover:text-[#103B30] transition"
                >
                  Open Genie workspace <ArrowRight className="h-4 w-4" />
                </button>
              </div>
              <div className="lg:col-span-6 rounded-2xl bg-white border border-[#E5E2DA] p-5">
                <ol className="space-y-3">
                  {ORDER_STAGES.map((st) => (
                    <li key={st.label} className="flex items-start gap-3">
                      <CheckCircle2
                        className={`h-4 w-4 mt-0.5 shrink-0 ${
                          st.active
                            ? 'text-[#C84608]'
                            : st.done
                              ? 'text-[#103B30]'
                              : 'text-[#C6C2B8]'
                        }`}
                        aria-hidden="true"
                      />
                      <div className="text-xs">
                        <div className={`font-bold ${st.done ? 'text-[#171B17]' : 'text-[#6B7068]'}`}>
                          {st.label}
                        </div>
                        <div className="text-[#5A5F57]">{st.detail}</div>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
