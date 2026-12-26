import React, { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Clock,
  Flame,
  Info,
  RotateCcw,
  Send,
  Sparkles,
  Star,
  X,
} from 'lucide-react'
import { SHOWCASE_CATALOG } from '../../data/demoCatalog'
import type { ShowcaseDish } from '../../data/demoCatalog'
import {
  DEFAULT_PREFERENCES,
  SHOWCASE_SUGGESTED_PROMPT_ITEMS,
  SHOWCASE_SUGGESTED_PROMPTS,
  buildResultFromPreferences,
  runPreviewQuery,
} from '../../utils/geniePreviewEngine'
import type { ExtractedPreferences, PreviewSort, PreviewTurnMode } from '../../utils/geniePreviewEngine'

interface Props {
  onTryGenie: () => void
  onAskInLiveApp: (prompt: string) => void
  reducedMotion: boolean
}

interface ChatEntry {
  id: string
  role: 'user' | 'assistant'
  text: string
  mode?: PreviewTurnMode
  validationError?: string
  results?: ShowcaseDish[]
  pairSummary?: {
    itemNames: string[]
    subtotal: number
    deliveryFee: number
    total: number
    freeDeliveryUnlocked: boolean
    restaurantName: string
    etaMinutes: number
  }
  highlightedDishId?: string
  isEmpty?: boolean
}

const SORT_LABELS: Record<PreviewSort, string> = {
  best: 'Best match',
  fastest: 'Fastest ETA',
  cheapest: 'Lowest price',
  rating: 'Top rated',
}

function getThumbSrc(dish: ShowcaseDish): string {
  if (dish.image.startsWith('/landing/hero/dishes/')) {
    const file = dish.image.split('/').pop()
    return `/food/thumbs/hero-${file}`
  }
  return dish.image.replace('/food/', '/food/thumbs/')
}

function buildInitialTurn(): { entry: ChatEntry; prefs: ExtractedPreferences; results: ShowcaseDish[] } {
  const initialQuery = SHOWCASE_SUGGESTED_PROMPTS[0]
  const res = runPreviewQuery(initialQuery, null, [], SHOWCASE_CATALOG)
  return {
    entry: {
      id: 'init-assistant',
      role: 'assistant',
      text: res.reply,
      results: res.results,
      highlightedDishId: res.highlightedDishId,
      isEmpty: res.isEmpty,
    },
    prefs: res.preferences,
    results: res.results,
  }
}

export default function ConversationDemo({ onTryGenie, onAskInLiveApp, reducedMotion }: Props) {
  const initial = useRef(buildInitialTurn()).current
  const [messages, setMessages] = useState<ChatEntry[]>([
    { id: 'init-user', role: 'user', text: SHOWCASE_SUGGESTED_PROMPTS[0] },
    initial.entry,
  ])
  const [prefs, setPrefs] = useState<ExtractedPreferences>(initial.prefs)
  const [lastResults, setLastResults] = useState<ShowcaseDish[]>(initial.results)
  const [input, setInput] = useState('')
  const [inputError, setInputError] = useState('')
  const [loading, setLoading] = useState(false)
  const streamEndRef = useRef<HTMLDivElement>(null)
  const timerRef = useRef<number | null>(null)
  const reqSeqRef = useRef(0)

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current)
    }
  }, [])

  const scrollBottom = () => {
    streamEndRef.current?.scrollIntoView({
      behavior: reducedMotion ? 'auto' : 'smooth',
      block: 'nearest',
    })
  }

  const runPrompt = (rawText: string, forceMode?: 'fresh' | 'follow-up') => {
    const trimmed = rawText.trim()
    if (!trimmed) {
      setInputError('Enter a craving, budget, or dietary preference to filter the preview catalogue.')
      return
    }
    if (loading) return
    setInputError('')
    setInput('')

    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text: trimmed }])
    setLoading(true)

    const seq = ++reqSeqRef.current
    const delay = reducedMotion ? 0 : 200
    timerRef.current = window.setTimeout(() => {
      if (seq !== reqSeqRef.current) return
      try {
        const out = runPreviewQuery(trimmed, prefs, lastResults, SHOWCASE_CATALOG, forceMode ? { forceMode } : undefined)
        if (seq !== reqSeqRef.current) return
        if (out.mode === 'validation-error') {
          setMessages((prev) => [
            ...prev,
            {
              id: `val-${Date.now()}`,
              role: 'assistant',
              text: out.reply,
              mode: 'validation-error',
              validationError: out.validationError,
            },
          ])
        } else {
          setPrefs(out.preferences)
          setLastResults(out.results)
          setMessages((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              role: 'assistant',
              text: out.reply,
              mode: out.mode,
              results: out.results,
              pairSummary: out.pairSummary,
              highlightedDishId: out.highlightedDishId,
              isEmpty: out.isEmpty,
            },
          ])
        }
      } catch {
        if (seq !== reqSeqRef.current) return
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            text: 'Could not filter the preview catalogue right now. Please reset or try another prompt.',
            isEmpty: true,
          },
        ])
      } finally {
        if (seq === reqSeqRef.current) {
          setLoading(false)
          window.setTimeout(scrollBottom, 40)
        }
      }
    }, delay)
  }

  const applyPrefsUpdate = (nextPrefs: ExtractedPreferences) => {
    const out = buildResultFromPreferences(nextPrefs, '', SHOWCASE_CATALOG)
    setPrefs(out.preferences)
    setLastResults(out.results)
    setMessages((prev) => [
      ...prev,
      {
        id: `upd-${Date.now()}`,
        role: 'assistant',
        text: out.reply,
        results: out.results,
        pairSummary: out.pairSummary,
        highlightedDishId: out.highlightedDishId,
        isEmpty: out.isEmpty,
      },
    ])
    window.setTimeout(scrollBottom, 40)
  }

  const resetConversation = () => {
    reqSeqRef.current += 1
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    setLoading(false)
    setInput('')
    setInputError('')
    setPrefs({ ...DEFAULT_PREFERENCES, excludeAllergens: [] })
    setLastResults([])
    setMessages([
      {
        id: `welcome-${Date.now()}`,
        role: 'assistant',
        text: 'Conversation reset. Ask for a craving, budget, spice level, or Jain-friendly meal from the verified Bengaluru preview catalogue.',
      },
    ])
  }

  const activeChips: Array<{ id: string; label: string; onRemove: () => void }> = []
  if (prefs.diet) {
    activeChips.push({
      id: 'diet',
      label: `Diet: ${prefs.diet === 'jain' ? 'Jain-friendly' : prefs.diet === 'nonveg' ? 'Non-veg' : prefs.diet === 'egg' ? 'Egg' : 'Veg'}`,
      onRemove: () => applyPrefsUpdate({ ...prefs, diet: undefined }),
    })
  }
  if (prefs.maxTotal !== undefined) {
    activeChips.push({
      id: 'budget',
      label: `Max total: ₹${prefs.maxTotal}`,
      onRemove: () => applyPrefsUpdate({ ...prefs, maxTotal: undefined }),
    })
  }
  if (prefs.spice) {
    activeChips.push({
      id: 'spice',
      label: prefs.spice === 'spicy' ? 'Spicy (≥ 3/5)' : 'Mild (≤ 2/5)',
      onRemove: () => applyPrefsUpdate({ ...prefs, spice: undefined }),
    })
  }
  if (prefs.cuisine) {
    activeChips.push({
      id: 'cuisine',
      label: `Cuisine: ${prefs.cuisine}`,
      onRemove: () => applyPrefsUpdate({ ...prefs, cuisine: undefined }),
    })
  }
  if (prefs.forTwo) {
    activeChips.push({
      id: 'forTwo',
      label: 'Meal for two',
      onRemove: () => applyPrefsUpdate({ ...prefs, forTwo: false }),
    })
  }
  prefs.excludeAllergens.forEach((a) => {
    activeChips.push({
      id: `alg-${a}`,
      label: `No ${a.replace('_', ' ')}`,
      onRemove: () =>
        applyPrefsUpdate({
          ...prefs,
          excludeAllergens: prefs.excludeAllergens.filter((x) => x !== a),
        }),
    })
  })

  return (
    <div
      className="relative rounded-3xl bg-white text-[#171B17] border border-[#E5E2DA] shadow-[0_18px_48px_-26px_rgba(23,27,23,0.16)] overflow-hidden"
      data-testid="conversation-demo"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#E5E2DA] bg-[#FAF9F5] px-4 sm:px-5 py-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#103B30] text-white shrink-0">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-[#171B17] leading-none">
              Genie Interactive Preview
            </div>
            <div className="text-[11px] font-medium text-[#5A5F57] mt-0.5 truncate">
              Verified Bengaluru · Read-only preview
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <label htmlFor="preview-sort-select" className="sr-only">
            Sort preview results
          </label>
          <select
            id="preview-sort-select"
            value={prefs.sortBy}
            onChange={(e) =>
              applyPrefsUpdate({ ...prefs, sortBy: e.target.value as PreviewSort })
            }
            data-testid="demo-sort-select"
            className="h-8 rounded-full border border-[#E5E2DA] bg-white px-2.5 text-[11px] font-semibold text-[#171B17]"
          >
            {(Object.keys(SORT_LABELS) as PreviewSort[]).map((key) => (
              <option key={key} value={key}>
                Sort: {SORT_LABELS[key]}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={resetConversation}
            aria-label="Reset preview conversation"
            data-testid="demo-replay"
            className="inline-flex h-8 items-center gap-1 rounded-full border border-[#E5E2DA] bg-white px-2.5 text-[11px] font-semibold text-[#171B17] hover:border-[#103B30] hover:text-[#103B30] transition"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span className="hidden sm:inline">Reset</span>
          </button>
        </div>
      </div>

      {/* Extracted preferences strip */}
      {activeChips.length > 0 && (
        <div
          className="flex flex-wrap items-center gap-1.5 px-4 sm:px-5 py-2.5 border-b border-[#E5E2DA] bg-white"
          aria-label="Active extracted preferences"
          data-testid="demo-extracted-preferences"
        >
          <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#5A5F57] mr-1">
            Detected:
          </span>
          {activeChips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={chip.onRemove}
              aria-label={`Remove filter ${chip.label}`}
              className="inline-flex items-center gap-1 rounded-full bg-[#EAF2EC] text-[#103B30] border border-[#103B30]/15 px-2.5 py-1 text-[11px] font-semibold hover:bg-[#103B30] hover:text-white transition"
            >
              <span>{chip.label}</span>
              <X className="h-3 w-3 opacity-75" aria-hidden="true" />
            </button>
          ))}
        </div>
      )}

      {/* Conversation thread */}
      <div
        className="p-4 sm:p-5 space-y-4 max-h-[430px] overflow-y-auto bg-white"
        role="log"
        aria-live="polite"
      >
        {messages.map((msg) => (
          <div key={msg.id} className={reducedMotion ? '' : 'tg-demo-enter'}>
            {msg.role === 'user' ? (
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[#103B30] px-4 py-2.5 text-[13px] font-semibold text-white">
                  {msg.text}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div
                  className={`max-w-[94%] rounded-2xl rounded-bl-sm border px-4 py-2.5 text-[13px] leading-relaxed ${
                    msg.mode === 'validation-error'
                      ? 'bg-[#FFF3E4] border-[#C84608]/35 text-[#7C2D05]'
                      : 'bg-[#EAF2EC] border-[#103B30]/10 text-[#171B17]'
                  }`}
                >
                  {msg.mode === 'fresh' && (
                    <span className="mr-1.5 inline-block rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#103B30] border border-[#103B30]/15 align-middle">
                      New search
                    </span>
                  )}
                  {msg.mode === 'follow-up' && (
                    <span className="mr-1.5 inline-block rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#103B30] border border-[#103B30]/15 align-middle">
                      Refined
                    </span>
                  )}
                  {msg.text}
                </div>

                {/* Bundle summary for meal for two */}
                {msg.pairSummary && (
                  <div className="rounded-2xl bg-[#FFF3E4] border border-[#E5D5C0] text-[#171B17] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#9A3404]">
                        Bundle total · Verified pricing
                      </div>
                      <div className="text-sm font-bold mt-0.5 truncate">
                        {msg.pairSummary.itemNames.join(' + ')}
                      </div>
                      <div className="text-xs text-[#4F544E] mt-0.5 tabular-nums">
                        Subtotal ₹{msg.pairSummary.subtotal} ·{' '}
                        {msg.pairSummary.freeDeliveryUnlocked
                          ? 'Free delivery (≥ ₹499)'
                          : `Delivery ₹${msg.pairSummary.deliveryFee}`}{' '}
                        · ~{msg.pairSummary.etaMinutes} min ETA
                      </div>
                    </div>
                    <div className="text-left sm:text-right shrink-0">
                      <div className="text-xl font-extrabold tabular-nums text-[#103B30]">
                        ₹{msg.pairSummary.total}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onAskInLiveApp(
                            `Find ${msg.pairSummary!.itemNames.join(' and ')} from ${msg.pairSummary!.restaurantName}`,
                          )
                        }
                        className="mt-0.5 inline-flex items-center gap-1 text-xs font-bold text-[#9A3404] hover:text-[#103B30] underline underline-offset-4"
                      >
                        Order in live Genie <ArrowRight className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Catalogue recommendation cards using 128x128 optimized thumbs */}
                {msg.results && msg.results.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {msg.results.map((dish) => {
                      const highlighted = msg.highlightedDishId === dish.dishId
                      return (
                        <article
                          key={`${msg.id}-${dish.dishId}`}
                          className={`flex flex-col justify-between rounded-2xl border p-3 transition-colors duration-150 ${
                            highlighted
                              ? 'bg-[#EAF2EC]/55 border-[#103B30]/30'
                              : 'bg-[#FAF9F5] border-[#E5E2DA] hover:border-[#103B30]/30'
                          }`}
                        >
                          <div className="flex gap-3">
                            <div className="relative h-14 w-14 rounded-xl overflow-hidden bg-[#FFF3E4] shrink-0 border border-[#E5E2DA]">
                              <img
                                src={getThumbSrc(dish)}
                                alt={dish.name}
                                width={56}
                                height={56}
                                loading="lazy"
                                decoding="async"
                                className="h-full w-full object-cover"
                              />
                              {dish.imageKind === 'ai-illustrative' && (
                                <span
                                  title="Illustrative AI-generated food photography"
                                  className="absolute bottom-0 inset-x-0 bg-[#171B17]/80 text-white text-[8px] font-semibold text-center leading-tight py-0.5"
                                >
                                  AI photo
                                </span>
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <h3 className="text-[13px] font-bold leading-snug text-[#171B17] truncate">
                                {dish.name}
                              </h3>
                              <p className="text-[11px] text-[#5A5F57] truncate mt-0.5">
                                {dish.restaurantName} · {dish.cuisine}
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] font-semibold text-[#313630]">
                                <span className="inline-flex items-center gap-0.5 tabular-nums">
                                  <Star className="h-3 w-3 fill-[#F6C453] text-[#C84608]" aria-hidden="true" />
                                  {dish.dishRating}
                                </span>
                                <span className="inline-flex items-center gap-0.5 tabular-nums">
                                  <Clock className="h-3 w-3 text-[#103B30]" aria-hidden="true" />
                                  ~{dish.etaMinutes}m
                                </span>
                                {dish.spiceLevel >= 3 && (
                                  <span className="inline-flex items-center gap-0.5 text-[#9A3404]">
                                    <Flame className="h-3 w-3" aria-hidden="true" />
                                    Spicy {dish.spiceLevel}/5
                                  </span>
                                )}
                                {dish.jainFriendly && (
                                  <span className="text-[#103B30]">Jain</span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="mt-2 pt-2 border-t border-[#E5E2DA] flex items-center justify-between gap-2">
                            <div className="text-[11px] text-[#5A5F57] tabular-nums">
                              <strong className="text-[13px] font-extrabold text-[#171B17]">
                                ₹{dish.total}
                              </strong>{' '}
                              <span>(₹{dish.price} + ₹{dish.deliveryFee})</span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                onAskInLiveApp(
                                  `Tell me more about ${dish.name} from ${dish.restaurantName}`,
                                )
                              }
                              className="shrink-0 inline-flex items-center gap-1 text-[11px] font-bold text-[#9A3404] hover:text-[#103B30] transition"
                            >
                              Ask live <ArrowRight className="h-3 w-3" />
                            </button>
                          </div>
                        </article>
                      )
                    })}
                  </div>
                )}

                {msg.isEmpty && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={resetConversation}
                      className="rounded-full border border-[#103B30]/25 bg-white px-3.5 py-1.5 text-xs font-bold text-[#103B30] hover:bg-[#103B30] hover:text-white transition"
                    >
                      Clear filters & restart
                    </button>
                    <button
                      type="button"
                      onClick={onTryGenie}
                      className="rounded-full bg-[#C84608] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#A93805] transition"
                    >
                      Search all 3,000 dishes
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="flex items-center gap-2 text-xs font-semibold text-[#5A5F57]" role="status">
            <span className="inline-block h-2 w-2 rounded-full bg-[#103B30] animate-pulse" />
            Filtering verified catalogue records…
          </div>
        )}

        <div ref={streamEndRef} />
      </div>

      {/* Suggested prompts (clearly indicate fresh searches vs follow-up refinements) */}
      <div className="px-4 sm:px-5 pt-2.5 pb-2 border-t border-[#E5E2DA] bg-[#FAF9F5]">
        <div className="flex items-center gap-1.5 overflow-x-auto tg-snap-row pb-1">
          {SHOWCASE_SUGGESTED_PROMPT_ITEMS.map((sample) => (
            <button
              key={sample.text}
              type="button"
              onClick={() => runPrompt(sample.text, sample.kind)}
              disabled={loading}
              title={sample.kind === 'fresh' ? 'Starts a fresh search (keeps allergen exclusions)' : 'Refines the current search results'}
              className="shrink-0 snap-start min-h-[34px] rounded-full border border-[#E5E2DA] bg-white px-3 py-1 text-[11.5px] font-semibold text-[#171B17] hover:border-[#103B30]/45 hover:bg-[#EAF2EC]/55 transition inline-flex items-center gap-1.5"
            >
              <span>{sample.text}</span>
              <span className="text-[9.5px] font-bold uppercase tracking-wide text-[#5A5F57]">
                {sample.kind === 'fresh' ? 'New' : 'Refine'}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Natural-language composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          runPrompt(input)
        }}
        noValidate
        className="px-4 sm:px-5 pb-4 pt-1 bg-[#FAF9F5]"
        aria-label="Try a preview query against the verified catalogue"
      >
        <label htmlFor="showcase-prompt-input" className="sr-only">
          Ask Genie preview
        </label>
        <div className="flex items-center gap-2 rounded-full border border-[#E5E2DA] bg-white p-1.5 pl-4 focus-within:border-[#103B30] focus-within:ring-2 focus-within:ring-[#103B30]/12 transition">
          <input
            id="showcase-prompt-input"
            type="text"
            value={input}
            onChange={(e) => {
              setInput(e.target.value)
              if (inputError) setInputError('')
            }}
            disabled={loading}
            placeholder="Try: mild dosa, no dairy under ₹400…"
            data-testid="demo-prompt-input"
            className="flex-1 min-w-0 bg-transparent text-sm text-[#171B17] placeholder:text-[#6B7068] focus:outline-none py-1.5"
          />
          <button
            type="submit"
            disabled={loading}
            data-testid="demo-prompt-submit"
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-[#C84608] hover:bg-[#A93805] disabled:opacity-60 px-4 text-xs sm:text-sm font-bold text-white transition"
          >
            <span>Ask</span>
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
        {inputError && (
          <p role="alert" className="mt-1.5 px-3 text-xs font-semibold text-[#C84608]">
            {inputError}
          </p>
        )}

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5A5F57]">
          <span className="inline-flex items-center gap-1">
            <Info className="h-3 w-3 shrink-0 text-[#103B30]" aria-hidden="true" />
            Deterministic catalogue preview · No live LLM or cart writes. Allergen tags are illustrative metadata — always confirm with the restaurant.
          </span>
          <button
            type="button"
            onClick={onTryGenie}
            data-testid="demo-open-live-genie"
            className="inline-flex items-center gap-1 font-bold text-[#103B30] hover:text-[#C84608] transition"
          >
            Open live Genie AI <ArrowRight className="h-3 w-3" />
          </button>
        </div>
      </form>
    </div>
  )
}
