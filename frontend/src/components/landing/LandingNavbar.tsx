import React, { useEffect, useState } from 'react'
import { ArrowRight, Menu, X } from 'lucide-react'

interface Props {
  isAuthenticated: boolean
  onOpenAuth: (mode?: 'login' | 'signup') => void
  onOpenApp: () => void
}

const LINKS = [
  { id: 'meet-genie', label: 'Meet Genie', href: '#meet-genie' },
  { id: 'explore', label: 'Explore', href: '#explore' },
  { id: 'features', label: 'Features', href: '#features' },
]

export default function LandingNavbar({ isAuthenticated, onOpenAuth, onOpenApp }: Props) {
  const [scrolled, setScrolled] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [activeId, setActiveId] = useState<string>('')

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    const ids = LINKS.map((l) => l.id)
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((en) => {
          if (en.isIntersecting) setActiveId(en.target.id)
        })
      },
      { rootMargin: '-32% 0px -52% 0px', threshold: 0 },
    )
    ids.forEach((id) => {
      const node = document.getElementById(id)
      if (node) obs.observe(node)
    })
    return () => obs.disconnect()
  }, [])

  useEffect(() => {
    if (!mobileOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mobileOpen])

  const scrollTo = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    e.preventDefault()
    setMobileOpen(false)
    if (href === '#top') {
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    const target = document.querySelector(href)
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <header
      className={`sticky top-0 z-50 transition-all duration-200 bg-[#FAF9F5]/95 backdrop-blur-md border-b ${
        scrolled
          ? 'border-[#E5E2DA] shadow-[0_8px_24px_-20px_rgba(23,27,23,0.18)]'
          : 'border-[#E5E2DA]/60'
      }`}
      data-scrolled={scrolled ? 'true' : 'false'}
      data-testid="landing-navbar"
    >
      <div className="tg-container h-16 flex items-center justify-between gap-4">
        {/* Brand Logo + Wordmark */}
        <a
          href="#top"
          onClick={(e) => scrollTo(e, '#top')}
          className="inline-flex items-center gap-2.5 group shrink-0 rounded-xl"
          aria-label="Twiggy Genie Home"
        >
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#F65D0A] text-white shadow-[0_8px_18px_-10px_rgba(246,93,10,0.55)] transition-transform duration-200 group-hover:rotate-[-5deg]">
            <svg
              viewBox="0 0 24 24"
              className="h-5 w-5"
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
          <span className="tg-font-display text-lg font-extrabold tracking-tight text-[#171B17]">
            Twiggy <span className="text-[#C84608]">Genie</span>
          </span>
        </a>

        {/* Desktop Nav Links */}
        <nav aria-label="Primary" className="hidden md:flex items-center gap-7">
          {LINKS.map((link) => (
            <a
              key={link.id}
              href={link.href}
              onClick={(e) => scrollTo(e, link.href)}
              className="tg-nav-link"
              data-active={activeId === link.id ? 'true' : 'false'}
            >
              {link.label}
            </a>
          ))}
        </nav>

        {/* Desktop Actions */}
        <div className="hidden sm:flex items-center gap-2.5 shrink-0">
          {isAuthenticated ? (
            <button
              type="button"
              onClick={onOpenApp}
              data-testid="nav-open-genie"
              className="tg-btn-primary !min-h-[40px] !px-4 text-sm group"
            >
              Open Genie
              <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                data-testid="nav-sign-in"
                className="px-3.5 py-2 text-sm font-semibold text-[#171B17] hover:text-[#C84608] rounded-full transition"
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('signup')}
                data-testid="nav-try-genie"
                className="tg-btn-primary !min-h-[40px] !px-4 text-sm group"
              >
                Try Genie
                <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
              </button>
            </>
          )}
        </div>

        {/* Mobile Actions */}
        <div className="flex sm:hidden items-center gap-2 shrink-0">
          {!mobileOpen && (
            <button
              type="button"
              onClick={isAuthenticated ? onOpenApp : () => onOpenAuth('login')}
              className="inline-flex h-9 items-center rounded-full bg-[#C84608] hover:bg-[#A93805] px-3.5 text-xs font-bold text-white whitespace-nowrap"
            >
              {isAuthenticated ? 'Open Genie' : 'Sign in'}
            </button>
          )}
          <button
            type="button"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-drawer"
            onClick={() => setMobileOpen((v) => !v)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#E5E2DA] bg-white text-[#171B17]"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown */}
      {mobileOpen && (
        <div
          id="mobile-nav-drawer"
          className="md:hidden border-t border-[#E5E2DA] bg-[#FAF9F5] px-5 py-4 shadow-lg"
        >
          <nav className="flex flex-col gap-1.5" aria-label="Mobile navigation">
            {LINKS.map((link) => (
              <a
                key={link.id}
                href={link.href}
                onClick={(e) => scrollTo(e, link.href)}
                className={`py-2.5 text-base font-bold rounded-lg transition-colors ${
                  activeId === link.id ? 'text-[#C84608]' : 'text-[#171B17] hover:text-[#C84608]'
                }`}
              >
                {link.label}
              </a>
            ))}
            <div className="pt-3 mt-1.5 border-t border-[#E5E2DA] flex flex-col gap-2">
              {!isAuthenticated && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false)
                    onOpenAuth('login')
                  }}
                  className="w-full py-2.5 rounded-full border border-[#E5E2DA] bg-white text-sm font-bold text-[#171B17]"
                >
                  Sign in
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false)
                  if (isAuthenticated) onOpenApp()
                  else onOpenAuth('signup')
                }}
                className="tg-btn-primary w-full"
              >
                {isAuthenticated ? 'Open Genie' : 'Try Genie'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </nav>
        </div>
      )}
    </header>
  )
}
