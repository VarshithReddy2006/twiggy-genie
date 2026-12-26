import React, { useState } from 'react'
import { ArrowRight, Mic } from 'lucide-react'
import { VOICE_EXAMPLES } from '../../data/landingContent'

interface Props {
  onTryVoice: () => void
  reducedMotion: boolean
}

export default function VoiceOrderingSection({ onTryVoice, reducedMotion }: Props) {
  const [lang, setLang] = useState<'hinglish' | 'english'>('hinglish')
  const [pulseActive, setPulseActive] = useState(true)
  const ex = VOICE_EXAMPLES[lang]

  const bars = [0.35, 0.72, 0.96, 0.54, 0.85, 0.48, 0.9, 0.62, 0.4]

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 items-center gap-10 lg:gap-12">
      {/* Lifestyle Photo */}
      <div className="lg:col-span-6 relative">
        <div className="aspect-[4/3] overflow-hidden rounded-[32px] shadow-[0_30px_60px_-24px_rgba(9,43,35,0.28)] bg-[#FFF1DC]">
          <img
            src="/landing/lifestyle/voice-ordering.webp"
            alt="Smiling young Indian woman speaking a food order naturally on her phone"
            width={1100}
            height={825}
            loading="lazy"
            className="h-full w-full object-cover"
          />
        </div>
        {/* Animated waveform pill */}
        <button
          type="button"
          onClick={() => setPulseActive((v) => !v)}
          aria-label={pulseActive ? 'Pause voice waveform animation' : 'Resume voice waveform animation'}
          aria-pressed={pulseActive}
          className="absolute bottom-4 right-4 sm:right-6 inline-flex items-center gap-3 rounded-full bg-[#123D32] px-5 py-3 text-[#FFFAF3] shadow-[0_18px_36px_-14px_rgba(9,43,35,0.5)]"
        >
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#F65D0A] text-white">
            <Mic className="h-4 w-4" />
          </span>
          <span className="flex items-center gap-1 h-6" aria-hidden="true">
            {bars.map((h, i) => (
              <span
                key={i}
                className={`w-1 rounded-full bg-[#FFCA45] ${!reducedMotion && pulseActive ? 'tg-wave-bar' : ''}`}
                style={{
                  height: `${Math.round(h * 22)}px`,
                  animationDelay: `${i * 0.11}s`,
                  animationPlayState: reducedMotion || !pulseActive ? 'paused' : 'running',
                }}
              />
            ))}
          </span>
        </button>
      </div>

      {/* Editorial Copy */}
      <div className="lg:col-span-6 pt-4 lg:pt-0">
        <div className="inline-flex items-center rounded-full bg-[#FFF1DC] p-1 text-xs font-bold mb-6">
          {(['hinglish', 'english'] as const).map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => setLang(l)}
              data-testid={`voice-lang-${l}`}
              className={`rounded-full px-4 py-1.5 transition capitalize ${
                lang === l ? 'bg-[#123D32] text-[#FFFAF3]' : 'text-[#686761] hover:text-[#20201E]'
              }`}
            >
              {l}
            </button>
          ))}
        </div>

        <h3 className="tg-font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-[#20201E]">
          Speak English or <span className="tg-accent-italic text-[#F65D0A]">Hinglish.</span>
        </h3>

        <div className="mt-6 space-y-3 max-w-md">
          <div className="rounded-2xl rounded-br-sm bg-[#F65D0A] px-4 py-3 text-sm font-semibold text-white">
            “{ex.user}”
          </div>
          <div className="rounded-2xl rounded-bl-sm bg-[#FFF1DC] px-4 py-3 text-sm font-medium text-[#20201E]">
            {ex.genie}
          </div>
        </div>

        <p className="mt-4 text-xs font-medium text-[#686761] max-w-[44ch]">{ex.note}</p>

        <button
          type="button"
          onClick={onTryVoice}
          className="mt-7 tg-btn-secondary"
        >
          Try voice ordering <ArrowRight className="h-4 w-4 tg-btn-arrow" />
        </button>
      </div>
    </div>
  )
}
