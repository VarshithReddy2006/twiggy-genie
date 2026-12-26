import React from 'react'
import { GITHUB_REPO_URL } from '../../data/landingContent'

interface Props {
  onOpenCredits: () => void
  onOpenApp: () => void
}

export default function LandingFooter({ onOpenCredits, onOpenApp }: Props) {
  return (
    <footer className="bg-[#FAF9F5] border-t border-[#E5E2DA] text-[#5A5F57] py-10">
      <div className="tg-container flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#F65D0A] text-white">
              <svg
                viewBox="0 0 24 24"
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.3"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M4 13a8 8 0 0 1 16 0" />
                <path d="M2 13h20" />
                <path d="M12 5V3" />
                <path d="M6 17h12" />
              </svg>
            </span>
            <span className="tg-font-display text-base font-extrabold text-[#171B17]">
              Twiggy <span className="text-[#C84608]">Genie</span>
            </span>
          </div>
          <p className="text-xs leading-relaxed max-w-[54ch]">
            India AI Open Round 2 hackathon prototype. Food delivery and checkout fulfillment are simulated; hero dish imagery is AI-generated illustrative photography.
          </p>
        </div>

        <nav aria-label="Footer links" className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-semibold">
          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="text-[#171B17] hover:text-[#C84608] transition"
          >
            GitHub
          </a>
          <a
            href={`${GITHUB_REPO_URL}#readme`}
            target="_blank"
            rel="noreferrer"
            className="text-[#171B17] hover:text-[#C84608] transition"
          >
            Documentation
          </a>
          <button
            type="button"
            onClick={onOpenApp}
            className="text-[#171B17] hover:text-[#C84608] transition"
          >
            Live demo
          </button>
          <button
            type="button"
            onClick={onOpenCredits}
            data-testid="footer-image-credits"
            className="text-[#171B17] hover:text-[#C84608] transition"
          >
            Image credits
          </button>
        </nav>
      </div>
    </footer>
  )
}
