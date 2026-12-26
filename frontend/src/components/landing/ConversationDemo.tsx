import React, { useEffect, useState } from 'react'
import { ArrowRight, CheckCircle2, Clock, Pause, Play, RotateCcw, ShoppingBag, Sparkles, Star } from 'lucide-react'
import { DEMO_OPTIONS } from '../../data/demoConversation'
import type { DemoDishOption } from '../../data/demoConversation'

interface Props {
  onStepChange: (step: number) => void
  onTryGenie: () => void
  reducedMotion: boolean
}

type MoodChoice = 'filling' | 'light' | 'surprise'

export default function ConversationDemo({ onStepChange, onTryGenie, reducedMotion }: Props) {
  const [mood, setMood] = useState<MoodChoice | null>(null)
  const [stage, setStage] = useState<0 | 1 | 2 | 3>(0) // 0=ask mood, 1=options, 2=fastest highlighted, 3=cart+preview
  const [selectedDish, setSelectedDish] = useState<DemoDishOption | null>(null)
  const [paused, setPaused] = useState(false)

  const options = mood ? DEMO_OPTIONS[mood] : DEMO_OPTIONS.filling
  const fastest = options.find((o) => o.isFastest) || options[0]

  useEffect(() => {
    onStepChange(stage)
  }, [stage, onStepChange])

  // Gentle optional progression once user hasn't interacted; stops on pause or reduced motion
  useEffect(() => {
    if (reducedMotion || paused || stage >= 3) return
    const delay = stage === 0 ? 3200 : stage === 1 ? 3000 : 2600
    const t = window.setTimeout(() => {
      if (stage === 0) {
        setMood('filling')
        setStage(1)
      } else if (stage === 1) {
        setStage(2)
      } else if (stage === 2) {
        setSelectedDish(fastest)
        setStage(3)
      }
    }, delay)
    return () => window.clearTimeout(t)
  }, [stage, paused, reducedMotion, fastest])

  const pickMood = (choice: MoodChoice) => {
    setMood(choice)
    setSelectedDish(null)
    setStage(1)
  }

  const replay = () => {
    setMood(null)
    setSelectedDish(null)
    setStage(0)
    setPaused(false)
  }

  const addDish = (dish: DemoDishOption) => {
    setSelectedDish(dish)
    setStage(3)
  }

  return (
    <div className="relative rounded-[28px] bg-[#FFFAF3] text-[#20201E] shadow-[0_34px_80px_-24px_rgba(0,0,0,0.45)] overflow-hidden" data-testid="conversation-demo">
      {/* Mini header bar */}
      <div className="flex items-center justify-between gap-2 border-b border-[#20201E]/8 bg-[#FFF1DC]/65 px-5 py-3.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#F65D0A] text-white shrink-0">
            <Sparkles className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-[#20201E] leading-none">Genie</div>
            <div className="text-[10px] font-medium text-[#686761] mt-0.5 truncate">Example conversation · Catalogue-backed</div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center gap-1 rounded-full bg-white border border-[#20201E]/10 px-2.5 py-1 text-[11px] font-bold text-[#123D32]">
            <ShoppingBag className="h-3 w-3 text-[#F65D0A]" />
            <span data-testid="demo-cart-count">{stage >= 3 ? 1 : 0}</span>
          </div>
          <button
            type="button"
            onClick={() => setPaused((v) => !v)}
            aria-label={paused ? 'Resume demo' : 'Pause demo'}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#20201E]/12 bg-white text-[#686761] hover:text-[#20201E]"
          >
            {paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
          </button>
          <button
            type="button"
            onClick={replay}
            aria-label="Replay demo"
            data-testid="demo-replay"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#20201E]/12 bg-white text-[#686761] hover:text-[#20201E]"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Chat stream */}
      <div className="p-4 sm:p-5 space-y-3.5 max-h-[540px] overflow-y-auto">
        {/* Step 0: User prompt */}
        <div className="flex justify-end">
          <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[#F65D0A] px-4 py-2.5 text-[13px] font-semibold text-white">
            I’m hungry. Something spicy and vegetarian under ₹300.
          </div>
        </div>

        {/* Genie asks mood */}
        <div className="flex justify-start">
          <div className="max-w-[90%] rounded-2xl rounded-bl-sm bg-[#FFF1DC] px-4 py-2.5 text-[13px] text-[#20201E]">
            <p className="font-medium">Would you like a filling meal or something light?</p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {(['filling', 'light', 'surprise'] as MoodChoice[]).map((choice) => (
                <button
                  key={choice}
                  type="button"
                  onClick={() => pickMood(choice)}
                  data-testid={`demo-mood-${choice}`}
                  className={`rounded-full px-3 py-1 text-[11px] font-bold transition capitalize ${
                    mood === choice
                      ? 'bg-[#123D32] text-[#FFFAF3]'
                      : 'bg-white border border-[#20201E]/12 text-[#20201E] hover:border-[#F65D0A]'
                  }`}
                >
                  {choice === 'surprise' ? 'Surprise me' : choice}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Step 1+: Valid catalogue suggestions */}
        {stage >= 1 && (
          <div className="space-y-2 transition-all duration-500">
            {options.map((opt) => {
              const highlighted = stage >= 2 && opt.dishId === fastest.dishId
              return (
                <div
                  key={opt.dishId}
                  className={`flex items-center gap-3 rounded-2xl p-2.5 border transition-all duration-300 ${
                    highlighted
                      ? 'bg-[#E1F3E8] border-[#123D32]/30 ring-1 ring-[#123D32]/20'
                      : 'bg-white border-[#20201E]/8'
                  }`}
                >
                  <img
                    src={opt.image}
                    alt={opt.name}
                    width={64}
                    height={48}
                    loading="lazy"
                    className="h-12 w-16 rounded-xl object-cover shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[12px] font-bold text-[#20201E]">{opt.name}</span>
                      {highlighted && (
                        <span className="shrink-0 rounded-full bg-[#123D32] px-2 py-0.5 text-[9px] font-bold text-white">
                          Fastest
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 text-[10px] text-[#686761] mt-0.5">
                      <span className="truncate">{opt.restaurantName}</span>
                      <span className="inline-flex items-center gap-0.5"><Clock className="h-2.5 w-2.5" />~{opt.etaMinutes}m</span>
                      <span className="inline-flex items-center gap-0.5"><Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />{opt.rating}</span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[12px] font-extrabold tabular-nums text-[#20201E]">₹{opt.total}</div>
                    <button
                      type="button"
                      onClick={() => addDish(opt)}
                      className="mt-0.5 text-[10px] font-bold text-[#F65D0A] hover:underline"
                    >
                      Add
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Step 2: Fastest question */}
        {stage >= 2 && (
          <>
            <div className="flex justify-end">
              <div className="rounded-2xl rounded-br-sm bg-[#F65D0A] px-4 py-2 text-[12px] font-semibold text-white">
                Which one arrives fastest?
              </div>
            </div>
            <div className="flex justify-start">
              <div className="max-w-[90%] rounded-2xl rounded-bl-sm bg-[#E1F3E8] px-4 py-2.5 text-[12px] text-[#092B23] font-medium">
                <strong>{fastest.name}</strong> from {fastest.restaurantName} is fastest at{' '}
                <strong>~{fastest.etaMinutes} min</strong> ({fastest.distanceKm.toFixed(1)} km approx. from Bengaluru centre).
              </div>
            </div>
          </>
        )}

        {/* Step 3: Confirmation preview (sample only) */}
        {stage >= 3 && (selectedDish || fastest) && (() => {
          const picked = selectedDish || fastest
          return (
            <div className="space-y-2.5">
              <div className="flex justify-end">
                <div className="rounded-2xl rounded-br-sm bg-[#F65D0A] px-4 py-2 text-[12px] font-semibold text-white">
                  Add that one.
                </div>
              </div>
              <div className="rounded-2xl border border-[#123D32]/20 bg-[#123D32] p-4 text-[#FFFAF3]">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#FFCA45]">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Order preview · Sample only
                  </span>
                  <span className="text-[10px] text-[#E1F3E8]/80">Requires confirm</span>
                </div>
                <div className="mt-2.5 flex items-baseline justify-between gap-2 text-sm font-bold">
                  <span className="truncate">{picked.name}</span>
                  <span className="tabular-nums">₹{picked.total}</span>
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px] text-[#E1F3E8]/80 tabular-nums">
                  <span>Item ₹{picked.price} + Delivery ₹{picked.deliveryFee}</span>
                  <span>~{picked.etaMinutes} min ETA</span>
                </div>
                <button
                  type="button"
                  onClick={onTryGenie}
                  className="mt-3 w-full inline-flex items-center justify-center gap-1.5 rounded-full bg-[#FFCA45] px-4 py-2 text-xs font-extrabold text-[#092B23] hover:bg-[#ffd66b] transition"
                >
                  Try it for real in Genie <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )
        })()}
      </div>
    </div>
  )
}
