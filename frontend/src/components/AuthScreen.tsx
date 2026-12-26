import React, { useCallback, useEffect, useId, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  Star,
  WifiOff,
} from 'lucide-react'
import '../styles/auth.css'
import { ApiError, api, checkBackendHealth, setStoredToken } from '../api'
import { peekPendingPrompt } from '../hooks/useLandingIntent'
import type { Diet, UserProfile } from '../types'

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune']
const ALLERGENS = ['dairy', 'egg', 'gluten', 'peanut', 'shellfish', 'soy', 'tree_nut']

// Verified against backend/app/seed.py (credentials are never rendered in the DOM)
const DEMO_PROFILES = [
  {
    email: 'demo.veg@twiggy.local',
    initial: 'A',
    name: 'Ananya',
    summary: 'Vegetarian · No peanut · Bengaluru',
    avatarCls: 'bg-[#EAF2EC] text-[#103B30] border border-[#103B30]/12',
  },
  {
    email: 'demo.jain@twiggy.local',
    initial: 'R',
    name: 'Rohan',
    summary: 'Jain · Mumbai',
    avatarCls: 'bg-[#FFF3E4] text-[#8A4E00] border border-[#C84608]/15',
  },
  {
    email: 'demo.nonveg@twiggy.local',
    initial: 'K',
    name: 'Karthik',
    summary: 'Non-Veg · No shellfish · Chennai',
    avatarCls: 'bg-[#FCEBE3] text-[#9A3404] border border-[#C84608]/15',
  },
]

interface Props {
  initialMode?: 'login' | 'signup'
  onModeChange?: (mode: 'login' | 'signup') => void
  onNavigateHome?: () => void
  onNavigatePreview?: () => void
  onAuthed: (user: UserProfile) => void
}

export default function AuthScreen({
  initialMode = 'login',
  onModeChange,
  onNavigateHome,
  onNavigatePreview,
  onAuthed,
}: Props) {
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [name, setName] = useState('')
  const [city, setCity] = useState('Bengaluru')
  const [diet, setDiet] = useState<Diet>('veg')
  const [allergens, setAllergens] = useState<string[]>([])
  const [budget, setBudget] = useState(500)
  const [error, setError] = useState('')
  const [errorKind, setErrorKind] = useState<'auth' | 'connection' | null>(null)
  const [loading, setLoading] = useState(false)
  const [activeDemo, setActiveDemo] = useState<string | null>(null)
  const [serverState, setServerState] = useState<'checking' | 'ready' | 'unavailable'>('checking')
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null)
  const lastHealthReqRef = useRef(0)

  const nameId = useId()
  const emailId = useId()
  const passwordId = useId()
  const cityId = useId()
  const dietId = useId()
  const budgetId = useId()

  useEffect(() => {
    setMode(initialMode)
    setError('')
    setErrorKind(null)
  }, [initialMode])

  useEffect(() => {
    setPendingPrompt(peekPendingPrompt())
  }, [])

  const runHealthCheck = useCallback(async () => {
    const reqId = ++lastHealthReqRef.current
    setServerState('checking')
    const ok = await checkBackendHealth({ maxAttempts: 2, timeoutMs: 8000 })
    if (reqId !== lastHealthReqRef.current) return
    setServerState(ok ? 'ready' : 'unavailable')
  }, [])

  useEffect(() => {
    runHealthCheck()
    return () => {
      lastHealthReqRef.current += 1
    }
  }, [runHealthCheck])

  const switchMode = (next: 'login' | 'signup') => {
    setMode(next)
    setError('')
    setErrorKind(null)
    onModeChange?.(next)
  }

  const formatAuthError = (err: unknown, fallback: string) => {
    if (err instanceof ApiError) {
      if (err.kind === 'unavailable' || err.kind === 'network' || err.kind === 'timeout') {
        setErrorKind('connection')
        setServerState('unavailable')
        return 'Authentication service is temporarily unreachable. Please retry in a moment.'
      }
      setErrorKind('auth')
      return err.message || fallback
    }
    setErrorKind('auth')
    return err instanceof Error ? err.message : fallback
  }

  const toggleAllergen = (a: string) =>
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]))

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (loading) return
    setError('')
    setErrorKind(null)
    setLoading(true)
    setActiveDemo(null)
    try {
      const res =
        mode === 'login'
          ? await api.login(email.trim(), password)
          : await api.signup({
              email: email.trim(),
              password,
              name: name.trim() || 'Twiggy Diner',
              city,
              diet,
              allergens,
              budget,
            })
      setServerState('ready')
      setStoredToken(res.token)
      onAuthed(res.user)
    } catch (err: unknown) {
      setError(
        formatAuthError(
          err,
          mode === 'login'
            ? 'Invalid email or password. Please check your credentials.'
            : 'Could not create account. Please verify your details.',
        ),
      )
    } finally {
      setLoading(false)
    }
  }

  async function handleDemo(demoEmail: string) {
    if (loading) return
    setError('')
    setErrorKind(null)
    setLoading(true)
    setActiveDemo(demoEmail)
    try {
      const res = await api.login(demoEmail, 'DemoPass123!')
      setServerState('ready')
      setStoredToken(res.token)
      onAuthed(res.user)
    } catch (err: unknown) {
      setError(formatAuthError(err, 'Demo login could not be completed right now.'))
    } finally {
      setLoading(false)
      setActiveDemo(null)
    }
  }

  const goHome = (e: React.MouseEvent) => {
    e.preventDefault()
    if (onNavigateHome) onNavigateHome()
    else window.location.assign('/')
  }

  const goPreview = (e: React.MouseEvent) => {
    e.preventDefault()
    if (onNavigatePreview) onNavigatePreview()
    else window.location.assign('/#meet-genie')
  }

  return (
    <div className="tg-auth-shell min-h-screen lg:grid lg:grid-cols-[minmax(0,46%)_minmax(0,54%)]">
      {/* LEFT — Clean light authentication column */}
      <div className="flex flex-col min-h-screen lg:min-h-0 px-5 sm:px-10 lg:px-12 xl:px-16 py-6 sm:py-8">
        {/* Minimal top bar: Brand + Back to home */}
        <header className="flex items-center justify-between gap-4">
          <a
            href="/"
            onClick={goHome}
            className="inline-flex items-center gap-2.5 group rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#C84608]"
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
            <span className="tg-auth-display text-lg font-extrabold tracking-tight text-[#171B17]">
              Twiggy <span className="text-[#C84608]">Genie</span>
            </span>
          </a>

          <a
            href="/"
            onClick={goHome}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#5A5F57] hover:text-[#171B17] transition rounded-full border border-[#E5E2DA] bg-white px-3.5 py-1.5 shadow-[0_2px_8px_-6px_rgba(23,27,23,0.12)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C84608]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to home</span>
          </a>
        </header>

        {/* Centered form container */}
        <main className="flex-1 flex flex-col justify-center w-full max-w-[420px] mx-auto py-6 sm:py-8">
          <div key={mode} className="tg-auth-enter">
            {/* Heading */}
            <div>
              <h1 className="tg-auth-display text-[2rem] sm:text-[2.4rem] font-extrabold tracking-[-0.03em] leading-[1.06] text-[#171B17]">
                {mode === 'login' ? (
                  <>
                    Welcome <span className="tg-auth-italic text-[#C84608] font-semibold">back.</span>
                  </>
                ) : (
                  <>
                    Meet your new{' '}
                    <span className="tg-auth-italic text-[#C84608] font-semibold">food companion.</span>
                  </>
                )}
              </h1>
              <p className="mt-2.5 text-[15px] leading-relaxed text-[#5A5F57]">
                {mode === 'login'
                  ? 'Your next favourite meal is waiting.'
                  : 'Create an account and discover food your way.'}
              </p>
            </div>

            {/* Optional safe pending-prompt banner (plain text, never auto-executed) */}
            {pendingPrompt && (
              <div
                className="mt-5 rounded-2xl border border-[#F6C453]/70 bg-[#FFF3E4] px-4 py-3 text-xs text-[#171B17]"
                data-testid="auth-pending-prompt"
              >
                <div className="font-bold text-[#103B30]">
                  Continue your request after signing in.
                </div>
                <p className="mt-1 text-[#3E433E] break-words">“{pendingPrompt}”</p>
              </div>
            )}

            {/* Auth Form */}
            <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate={false}>
              {mode === 'signup' && (
                <div>
                  <label htmlFor={nameId} className="block text-[13px] font-semibold text-[#171B17] mb-1.5">
                    Full name
                  </label>
                  <input
                    id={nameId}
                    type="text"
                    required
                    autoComplete="name"
                    placeholder="Your name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full h-11 rounded-xl border border-[#E5E2DA] bg-white px-3.5 text-sm text-[#171B17] placeholder:text-[#6B7068] focus:outline-none focus:border-[#103B30] focus:ring-2 focus:ring-[#103B30]/12 transition duration-150"
                  />
                </div>
              )}

              <div>
                <label htmlFor={emailId} className="block text-[13px] font-semibold text-[#171B17] mb-1.5">
                  Email address
                </label>
                <input
                  id={emailId}
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full h-11 rounded-xl border border-[#E5E2DA] bg-white px-3.5 text-sm text-[#171B17] placeholder:text-[#6B7068] focus:outline-none focus:border-[#103B30] focus:ring-2 focus:ring-[#103B30]/12 transition duration-150"
                />
              </div>

              <div>
                <label htmlFor={passwordId} className="block text-[13px] font-semibold text-[#171B17] mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    id={passwordId}
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    placeholder="Minimum 6 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full h-11 rounded-xl border border-[#E5E2DA] bg-white pl-3.5 pr-11 text-sm text-[#171B17] placeholder:text-[#6B7068] focus:outline-none focus:border-[#103B30] focus:ring-2 focus:ring-[#103B30]/12 transition duration-150"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    data-testid="toggle-password-visibility"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#5A5F57] hover:text-[#171B17] hover:bg-[#FAF9F5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#C84608] transition"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {mode === 'signup' && (
                <div className="space-y-3.5 pt-1">
                  <div className="grid grid-cols-3 gap-2.5 items-start">
                    <div className="min-w-0 flex flex-col">
                      <label htmlFor={cityId} className="block text-[12px] font-semibold text-[#171B17] leading-4 mb-1.5">
                        City
                      </label>
                      <select
                        id={cityId}
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className="tg-auth-field w-full h-10 rounded-xl border border-[#E5E2DA] bg-white px-2.5 text-xs font-medium text-[#171B17] focus:outline-none focus:border-[#103B30] focus:ring-2 focus:ring-[#103B30]/12"
                      >
                        {CITIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="min-w-0 flex flex-col">
                      <label htmlFor={dietId} className="block text-[12px] font-semibold text-[#171B17] leading-4 mb-1.5">
                        Diet
                      </label>
                      <select
                        id={dietId}
                        value={diet}
                        onChange={(e) => setDiet(e.target.value as Diet)}
                        className="tg-auth-field w-full h-10 rounded-xl border border-[#E5E2DA] bg-white px-2.5 text-xs font-medium text-[#171B17] focus:outline-none focus:border-[#103B30] focus:ring-2 focus:ring-[#103B30]/12"
                      >
                        <option value="veg">Veg</option>
                        <option value="jain">Jain</option>
                        <option value="eggetarian">Eggetarian</option>
                        <option value="nonveg">Non-Veg</option>
                      </select>
                    </div>
                    <div className="min-w-0 flex flex-col">
                      <label htmlFor={budgetId} className="block text-[12px] font-semibold text-[#171B17] leading-4 mb-1.5">
                        Budget (₹)
                      </label>
                      <input
                        id={budgetId}
                        type="number"
                        min={50}
                        step={50}
                        value={budget}
                        onChange={(e) => setBudget(Number(e.target.value))}
                        className="tg-auth-field w-full h-10 rounded-xl border border-[#E5E2DA] bg-white px-2.5 text-xs font-medium tabular-nums text-[#171B17] focus:outline-none focus:border-[#103B30] focus:ring-2 focus:ring-[#103B30]/12"
                      />
                    </div>
                  </div>

                  <fieldset>
                    <legend className="text-[12px] font-semibold text-[#171B17] mb-1.5">
                      Allergens to block <span className="font-normal text-[#5A5F57]">(optional)</span>
                    </legend>
                    <div className="flex flex-wrap gap-1.5">
                      {ALLERGENS.map((a) => {
                        const selected = allergens.includes(a)
                        return (
                          <button
                            type="button"
                            key={a}
                            aria-pressed={selected}
                            onClick={() => toggleAllergen(a)}
                            className={`px-2.5 py-1 min-h-[30px] rounded-full text-xs font-medium border transition capitalize focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#C84608] ${
                              selected
                                ? 'bg-[#103B30] border-[#103B30] text-white'
                                : 'bg-white border-[#E5E2DA] text-[#313630] hover:border-[#103B30]/45'
                            }`}
                          >
                            {a.replace('_', ' ')}
                          </button>
                        )
                      })}
                    </div>
                  </fieldset>
                </div>
              )}

              {/* Form error message (only after an auth/validation error) */}
              {error && (
                <div
                  role="alert"
                  className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium flex items-center justify-between gap-2 ${
                    errorKind === 'connection'
                      ? 'bg-[#FFF3E4] border-[#D19E2B]/45 text-[#5C3D00]'
                      : 'bg-red-50 border-red-200 text-red-800'
                  }`}
                  data-testid="auth-error"
                  data-error-kind={errorKind || 'auth'}
                >
                  <span>{error}</span>
                  {errorKind === 'connection' && (
                    <button
                      type="button"
                      onClick={runHealthCheck}
                      className="shrink-0 rounded-lg border border-[#D19E2B]/50 bg-white px-2.5 py-1 text-[11px] font-bold text-[#5C3D00] hover:bg-[#FFF3E4]"
                    >
                      Retry
                    </button>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                data-testid="auth-submit-btn"
                className="w-full h-12 rounded-full bg-[#C84608] hover:bg-[#A93805] disabled:opacity-65 text-white font-bold text-sm tracking-tight shadow-[0_10px_24px_-12px_rgba(200,70,8,0.5)] transition duration-150 inline-flex items-center justify-center gap-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#103B30]"
              >
                {loading && !activeDemo && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>
                  {loading && !activeDemo
                    ? mode === 'login'
                      ? 'Signing in…'
                      : 'Creating account…'
                    : mode === 'login'
                      ? 'Sign in'
                      : 'Create account'}
                </span>
              </button>
            </form>

            {/* Mode switch link */}
            <p className="mt-4 text-center text-[13px] text-[#5A5F57]">
              {mode === 'login' ? (
                <>
                  New to Twiggy Genie?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('signup')}
                    data-testid="switch-to-signup"
                    className="font-bold text-[#103B30] hover:text-[#C84608] underline underline-offset-4 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#C84608] rounded"
                  >
                    Create an account
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    data-testid="switch-to-login"
                    className="font-bold text-[#103B30] hover:text-[#C84608] underline underline-offset-4 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#C84608] rounded"
                  >
                    Sign in
                  </button>
                </>
              )}
            </p>

            {/* Compact Hackathon Demo Access */}
            <section
              className="mt-6 pt-5 border-t border-[#E5E2DA]"
              aria-labelledby="demo-profiles-heading"
            >
              <div className="flex items-baseline justify-between gap-2 mb-3">
                <h2
                  id="demo-profiles-heading"
                  className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#5A5F57]"
                >
                  Try a demo profile
                </h2>
                <span className="text-[11px] font-medium text-[#5A5F57]">
                  Simulated ordering
                </span>
              </div>

              <div className="space-y-2">
                {DEMO_PROFILES.map((d) => {
                  const busy = activeDemo === d.email
                  return (
                    <button
                      key={d.email}
                      type="button"
                      disabled={loading}
                      onClick={() => handleDemo(d.email)}
                      data-testid={`demo-login-${d.name.toLowerCase()}`}
                      className="w-full rounded-2xl border border-[#E5E2DA] bg-white hover:border-[#103B30]/40 hover:shadow-[0_10px_24px_-18px_rgba(16,59,48,0.22)] disabled:opacity-60 px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition duration-150 group focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#C84608]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${d.avatarCls}`}
                          aria-hidden="true"
                        >
                          {d.initial}
                        </span>
                        <div className="min-w-0">
                          <div className="text-[13px] font-bold text-[#171B17] leading-tight">
                            {d.name}
                          </div>
                          <div className="text-[11.5px] text-[#5A5F57] truncate mt-0.5">
                            {d.summary}
                          </div>
                        </div>
                      </div>
                      <span className="shrink-0 text-[#5A5F57] group-hover:text-[#C84608] group-hover:translate-x-0.5 transition-all">
                        {busy ? (
                          <Loader2 className="h-4 w-4 animate-spin text-[#C84608]" aria-hidden="true" />
                        ) : (
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        )}
                      </span>
                    </button>
                  )
                })}
              </div>
            </section>

            {/* Quiet contextual backend status */}
            <div className="mt-5 min-h-[24px]" aria-live="polite">
              {serverState === 'checking' && (
                <p
                  className="inline-flex items-center gap-1.5 text-[11.5px] text-[#5A5F57]"
                  data-testid="server-status-checking"
                >
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  Checking authentication service…
                </p>
              )}

              {serverState === 'ready' && (
                <p
                  className="inline-flex items-center gap-1.5 text-[11.5px] text-[#103B30] font-medium"
                  data-testid="server-status-ready"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-[#198754]" aria-hidden="true" />
                  Service ready
                </p>
              )}

              {serverState === 'unavailable' && (
                <div
                  className="rounded-xl border border-[#D19E2B]/40 bg-[#FFF3E4] px-3 py-2 text-[11.5px] text-[#4A3300] flex flex-wrap items-center justify-between gap-2"
                  data-testid="server-status-unavailable"
                >
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Authentication service is temporarily unreachable.
                  </span>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={runHealthCheck}
                      data-testid="server-retry-btn"
                      className="inline-flex items-center gap-1 font-bold text-[#103B30] hover:text-[#C84608] transition"
                    >
                      <RefreshCw className="h-3 w-3" aria-hidden="true" />
                      Retry
                    </button>
                    <a
                      href="/#meet-genie"
                      onClick={goPreview}
                      className="font-bold text-[#9A3404] hover:underline"
                    >
                      Read-only preview →
                    </a>
                  </div>
                </div>
              )}
            </div>
          </div>
        </main>
      </div>

      {/* RIGHT — Light soft-sage editorial product showcase matching the landing theme */}
      <aside
        aria-label="Product preview"
        className="tg-auth-visual-enter relative bg-[#EAF2EC] border-t lg:border border-[#E5E2DA] text-[#171B17] lg:sticky lg:top-4 lg:m-4 lg:rounded-[28px] overflow-hidden flex flex-col justify-center gap-4 lg:gap-5 p-7 sm:p-9 xl:p-11 lg:h-[calc(100vh-2rem)]"
      >
        {/* Subtle editorial grid + warm cream ambient highlight */}
        <div className="tg-auth-grid pointer-events-none absolute inset-0" aria-hidden="true" />
        <div
          className="pointer-events-none absolute -top-24 -right-20 h-[420px] w-[420px] rounded-full opacity-90"
          style={{
            background: 'radial-gradient(circle, rgba(255,243,228,0.95) 0%, transparent 68%)',
          }}
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-28 -left-20 h-[360px] w-[360px] rounded-full opacity-70"
          style={{
            background: 'radial-gradient(circle, rgba(255,255,255,0.85) 0%, transparent 68%)',
          }}
          aria-hidden="true"
        />

        {/* Visual Headline */}
        <div className="relative z-10 max-w-[460px] mx-auto lg:mx-0">
          <p className="text-[11px] font-bold tracking-[0.18em] uppercase text-[#103B30]">
            Twiggy Genie
          </p>
          <h2 className="tg-auth-display mt-2 text-[1.85rem] sm:text-[2.25rem] xl:text-[2.55rem] font-extrabold tracking-[-0.03em] leading-[1.05] text-[#171B17]">
            Good food begins with a{' '}
            <span className="tg-auth-italic text-[#C84608] font-semibold">conversation.</span>
          </h2>
        </div>

        {/* Center Hero Biryani Dish (enlarged prominence, tighter spacing to recommendation) */}
        <div className="relative z-10 flex items-center justify-center min-h-0">
          <div className="relative w-full max-w-[300px] sm:max-w-[360px] xl:max-w-[410px] aspect-square flex items-center justify-center">
            <div
              className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-[15%] w-[76%] h-[12%] rounded-[50%]"
              style={{
                background:
                  'radial-gradient(ellipse at center, rgba(16,59,48,0.24) 0%, rgba(16,59,48,0.09) 54%, transparent 78%)',
              }}
              aria-hidden="true"
            />
            <img
              src="/landing/hero/dishes/biryani-520.webp"
              srcSet="/landing/hero/dishes/biryani-520.webp 520w, /landing/hero/dishes/biryani.webp 900w"
              sizes="(max-width: 1024px) 320px, 410px"
              alt="Illustrative AI-generated photograph of Hyderabadi dum biryani in a dark ceramic bowl with copper rim"
              width={520}
              height={520}
              loading="eager"
              {...({ fetchpriority: 'high' } as Record<string, string>)}
              decoding="async"
              className="relative z-10 w-full h-full object-contain drop-shadow-[0_24px_30px_rgba(23,27,23,0.18)]"
            />
          </div>
        </div>

        {/* Compact Illustrative Static Preview (brought closer to the image) */}
        <div className="relative z-10 max-w-[430px] w-full mx-auto lg:mx-0 space-y-2">
          <div className="flex justify-end">
            <div className="rounded-2xl rounded-br-sm bg-[#103B30] px-3.5 py-2 text-xs font-semibold text-white shadow-[0_8px_20px_-14px_rgba(16,59,48,0.5)]">
              Spicy vegetarian food under ₹300
            </div>
          </div>

          <div className="rounded-2xl bg-white border border-[#E5E2DA] text-[#171B17] p-3 flex items-center gap-3 shadow-[0_16px_36px_-22px_rgba(16,59,48,0.2)]">
            <img
              src="/food/thumbs/bhel-puri.webp"
              alt="Bhel Puri"
              width={48}
              height={48}
              loading="lazy"
              decoding="async"
              className="h-12 w-12 rounded-xl object-cover shrink-0 border border-[#E5E2DA]/70"
            />
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-bold leading-tight truncate">Bhel Puri</div>
              <div className="text-[11px] text-[#5A5F57] truncate mt-0.5">
                Urban Junction 109 · Street Food
              </div>
              <div className="mt-1 flex items-center gap-2.5 text-[10.5px] font-semibold text-[#313630]">
                <span className="inline-flex items-center gap-0.5 tabular-nums">
                  <Star className="h-3 w-3 fill-[#F6C453] text-[#C84608]" aria-hidden="true" />
                  4.5
                </span>
                <span className="inline-flex items-center gap-0.5 tabular-nums">
                  <Clock className="h-3 w-3 text-[#103B30]" aria-hidden="true" />
                  ~28m
                </span>
                <span className="tabular-nums font-extrabold text-[#171B17]">₹173 total</span>
              </div>
            </div>
          </div>

          <p className="text-[10.5px] text-[#4E574F] pt-0.5">
            Illustrative static example · Not a live request. Hero dish image is AI-generated illustrative photography.
          </p>
        </div>
      </aside>
    </div>
  )
}
