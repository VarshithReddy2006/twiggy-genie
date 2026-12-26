import React, { useEffect, useState } from 'react'
import { ArrowRight, Menu, X } from 'lucide-react'

interface Props {
  isAuthenticated: boolean
  onOpenAuth: (mode?: 'login' | 'signup') => void
  onOpenApp: () => void
}

const LINKS = [
  { id: 'explore', label: 'Explore', href: '#explore' },
  { id: 'meet-genie', label: 'Meet Genie', href: '#meet-genie' },
  { id: 'how-it-works', label: 'How it works', href: '#how-it-works' },
  { id: 'features', label: 'Features', href: '#features' },
]

export default function LandingNavbar({ isAuthenticated, onOpenAuth, onOpenApp }: Props) {
  const [scrolled, setScrolled] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [activeId, setActiveId] = useState<string>('')

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 72)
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
      { rootMargin: '-40% 0px -45% 0px', threshold: 0 },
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
    const target = document.querySelector(href)
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-all duration-300 ${
        scrolled
          ? 'bg-[#FFFAF3] border-b border-[#20201E]/10 py-3 shadow-[0_8px_24px_-16px_rgba(9,43,35,0.14)]'
          : 'bg-transparent border-b border-transparent py-5'
      }`}
      data-testid="landing-navbar"
    >
      <div className="tg-container flex items-center justify-between gap-4">
        {/* Brand Logo */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault()
            window.scrollTo({ top: 0, behavior: 'smooth' })
          }}
          className="tg-nav-item inline-flex items-center gap-2.5 group shrink-0"
          aria-label="Twiggy Genie Home"
        >
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-[#F65D0A] text-white shadow-[0_10px_22px_-10px_rgba(246,93,10,0.6)] transition-transform duration-300 group-hover:rotate-[-6deg]">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 13a8 8 0 0 1 16 0" />
              <path d="M2 13h20" />
              <path d="M12 5V3" />
              <path d="M6 17h12" />
            </svg>
          </span>
          <span className="tg-font-display text-xl font-extrabold tracking-tight text-[#20201E]">
            Twiggy <span className="text-[#F65D0A]">Genie</span>
          </span>
        </a>

        {/* Centre Desktop Nav */}
        <nav aria-label="Primary" className="hidden lg:flex items-center gap-8">
          {LINKS.map((link) => (
            <a
              key={link.id}
              href={link.href}
              onClick={(e) => scrollTo(e, link.href)}
              className="tg-nav-item tg-nav-link"
              data-active={activeId === link.id ? 'true' : 'false'}
            >
              {link.label}
            </a>
          ))}
        </nav>

        {/* Right Actions */}
        <div className="hidden sm:flex items-center gap-3 shrink-0">
          {isAuthenticated ? (
            <button
              type="button"
              onClick={onOpenApp}
              data-testid="nav-open-genie"
              className="tg-nav-item inline-flex items-center gap-2 rounded-full bg-[#123D32] px-5 py-2.5 text-sm font-bold text-[#FFFAF3] hover:bg-[#092B23] transition"
            >
              Open Genie <ArrowRight className="h-4 w-4 tg-btn-arrow" />
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                data-testid="nav-sign-in"
                className="tg-nav-item px-4 py-2 text-sm font-semibold text-[#20201E] hover:text-[#F65D0A] transition"
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('signup')}
                data-testid="nav-try-genie"
                className="tg-nav-item inline-flex items-center gap-1.5 rounded-full bg-[#F65D0A] px-5 py-2.5 text-sm font-bold text-white shadow-[0_10px_22px_-10px_rgba(246,93,10,0.55)] hover:bg-[#C84608] transition group"
              >
                Try Genie
                <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
              </button>
            </>
          )}
        </div>

        {/* Mobile Actions */}
        <div className="flex sm:hidden items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={isAuthenticated ? onOpenApp : () => onOpenAuth('login')}
            className="inline-flex items-center gap-1 rounded-full bg-[#F65D0A] px-3.5 py-2 text-xs font-bold text-white whitespace-nowrap"
          >
            {isAuthenticated ? 'Open Genie' : 'Sign in'}
          </button>
          <button
            type="button"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((v) => !v)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#20201E]/15 bg-[#FFFAF3] text-[#20201E]"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-[#20201E]/10 bg-[#FFFAF3] px-5 py-5 shadow-lg">
          <nav className="flex flex-col gap-3" aria-label="Mobile navigation">
            {LINKS.map((link) => (
              <a
                key={link.id}
                href={link.href}
                onClick={(e) => scrollTo(e, link.href)}
                className="py-2 text-base font-bold text-[#20201E] hover:text-[#F65D0A]"
              >
                {link.label}
              </a>
            ))}
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false)
                if (isAuthenticated) onOpenApp()
                else onOpenAuth('signup')
              }}
              className="mt-2 tg-btn-primary w-full"
            >
              {isAuthenticated ? 'Open Genie' : 'Try Genie'} <ArrowRight className="h-4 w-4" />
            </button>
          </nav>
        </div>
      )}
    </header>
  )
}
