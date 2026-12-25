import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2, RefreshCw, ShieldCheck, Sparkles, Terminal, UtensilsCrossed, WifiOff } from 'lucide-react'
import { ApiError, api, checkBackendHealth, setStoredToken } from '../api'
import type { Diet, UserProfile } from '../types'

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune']
const ALLERGENS = ['dairy', 'egg', 'gluten', 'peanut', 'shellfish', 'soy', 'tree_nut']
const DEMO_LOGINS = [
  { email: 'demo.veg@twiggy.local', label: 'Ananya · Veg · No Peanut', city: 'Bengaluru', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { email: 'demo.jain@twiggy.local', label: 'Rohan · Jain · Strict', city: 'Mumbai', badge: 'bg-amber-50 text-amber-700 border-amber-200' },
  { email: 'demo.nonveg@twiggy.local', label: 'Karthik · Non-Veg · No Shellfish', city: 'Chennai', badge: 'bg-orange-50 text-orange-700 border-orange-200' },
]

interface Props {
  onAuthed: (user: UserProfile) => void
}

export default function AuthScreen({ onAuthed }: Props) {
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [city, setCity] = useState('Bengaluru')
  const [diet, setDiet] = useState<Diet>('veg')
  const [allergens, setAllergens] = useState<string[]>([])
  const [budget, setBudget] = useState(500)
  const [error, setError] = useState('')
  const [errorKind, setErrorKind] = useState<'auth' | 'connection' | null>(null)
  const [loading, setLoading] = useState(false)
  const [serverState, setServerState] = useState<'checking' | 'ready' | 'waking'>('checking')
  const lastHealthReqRef = useRef(0)

  const runHealthCheck = useCallback(async () => {
    const reqId = ++lastHealthReqRef.current
    setServerState('checking')
    const ok = await checkBackendHealth({ maxAttempts: 3, timeoutMs: 12000 })
    if (reqId !== lastHealthReqRef.current) return
    setServerState(ok ? 'ready' : 'waking')
  }, [])

  useEffect(() => {
    runHealthCheck()
    return () => {
      lastHealthReqRef.current += 1
    }
  }, [runHealthCheck])

  const formatAuthError = (err: unknown, fallback: string) => {
    if (err instanceof ApiError) {
      if (err.kind === 'unavailable' || err.kind === 'network' || err.kind === 'timeout') {
        setErrorKind('connection')
        setServerState('waking')
        return 'Backend is waking up or temporarily unreachable. Wait a few seconds and click Retry.'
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
    setError('')
    setErrorKind(null)
    setLoading(true)
    try {
      const res =
        mode === 'login'
          ? await api.login(email, password)
          : await api.signup({ email, password, name: name || 'Twiggy Diner', city, diet, allergens, budget })
      setServerState('ready')
      setStoredToken(res.token)
      onAuthed(res.user)
    } catch (err: unknown) {
      setError(formatAuthError(err, 'Invalid email or password. Please check your credentials.'))
    } finally {
      setLoading(false)
    }
  }

  async function handleDemo(demoEmail: string) {
    setError('')
    setErrorKind(null)
    setLoading(true)
    try {
      const res = await api.login(demoEmail, 'DemoPass123!')
      setServerState('ready')
      setStoredToken(res.token)
      onAuthed(res.user)
    } catch (err: unknown) {
      setError(formatAuthError(err, 'Demo login failed'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#FFFBF7] flex items-center justify-center p-4">
      <div className="w-full max-w-5xl grid md:grid-cols-2 bg-white rounded-3xl shadow-xl shadow-orange-100/70 border border-orange-100 overflow-hidden">
        {/* Left Hero */}
        <div className="bg-gradient-to-br from-slate-900 via-slate-900 to-orange-950 text-white p-8 md:p-10 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2 bg-orange-500/20 border border-orange-400/30 text-orange-300 px-3 py-1 rounded-full text-xs font-semibold mb-6">
              <UtensilsCrossed className="w-3.5 h-3.5" />
              India AI Open · AI Engineer (Build)
            </div>
            <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight leading-tight">
              Twiggy <span className="text-orange-400">Genie</span>
            </h1>
            <p className="mt-3 text-slate-300 text-sm leading-relaxed">
              Order food naturally from any MCP-capable assistant or right here in chat—with{' '}
              <span className="text-white font-semibold">code-level safety guardrails</span> on every diet, allergen,
              budget, and restaurant prompt injection.
            </p>

            <div className="mt-8 space-y-3">
              {[
                { icon: ShieldCheck, title: 'Zero-Bypass Guardrails', desc: 'Allergens, diets & closed kitchens blocked in code' },
                { icon: Terminal, title: 'Remote Streamable HTTP MCP', desc: '8 typed tools live at /mcp with Bearer JWT auth' },
                { icon: Sparkles, title: 'Live Trace & Order Tracking', desc: 'See tool calls, confirmations & SSE status updates' },
              ].map((f) => (
                <div key={f.title} className="flex items-start gap-3">
                  <div className="p-2 rounded-xl bg-white/10 text-orange-300">
                    <f.icon className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold">{f.title}</div>
                    <div className="text-xs text-slate-400">{f.desc}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-8 pt-6 border-t border-white/10">
            <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
              One-Click Demo Profiles
            </div>
            <div className="space-y-2">
              {DEMO_LOGINS.map((d) => (
                <button
                  key={d.email}
                  disabled={loading}
                  onClick={() => handleDemo(d.email)}
                  className="w-full text-left px-3.5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 transition flex items-center justify-between text-xs"
                >
                  <span className="font-semibold text-white">{d.label}</span>
                  <span className="text-orange-300">{d.city} →</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Form */}
        <div className="p-8 md:p-10 flex flex-col justify-center">
          <div className="flex gap-2 bg-slate-100 p-1 rounded-xl mb-6">
            {(['login', 'signup'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => {
                  setMode(tab)
                  setError('')
                }}
                className={`flex-1 py-2 text-sm font-semibold rounded-lg transition ${
                  mode === tab ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {tab === 'login' ? 'Log In' : 'Create Account'}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Full Name</label>
                <input
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
                  placeholder="Varshith Reddy"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Email</label>
              <input
                type="email"
                required
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Password</label>
              <input
                type="password"
                required
                minLength={6}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
                placeholder="Min 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            {mode === 'signup' && (
              <>
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">City</label>
                    <select
                      className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                    >
                      {CITIES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Diet</label>
                    <select
                      className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                      value={diet}
                      onChange={(e) => setDiet(e.target.value as Diet)}
                    >
                      <option value="veg">Veg</option>
                      <option value="jain">Jain</option>
                      <option value="eggetarian">Eggetarian</option>
                      <option value="nonveg">Non-Veg</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Budget (₹)</label>
                    <input
                      type="number"
                      min={50}
                      className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-orange-500"
                      value={budget}
                      onChange={(e) => setBudget(Number(e.target.value))}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">Allergens to Block</label>
                  <div className="flex flex-wrap gap-1.5">
                    {ALLERGENS.map((a) => (
                      <button
                        type="button"
                        key={a}
                        onClick={() => toggleAllergen(a)}
                        className={`px-2.5 py-1 rounded-full text-xs font-medium border transition capitalize ${
                          allergens.includes(a)
                            ? 'bg-red-50 border-red-300 text-red-700'
                            : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {a.replace('_', ' ')}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            {serverState === 'checking' && (
              <div
                className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-800"
                data-testid="server-status-checking"
              >
                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                <span>Connecting to server… if idle, wake-up can take ~30 seconds.</span>
              </div>
            )}

            {serverState === 'waking' && (
              <div
                className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900"
                data-testid="server-status-waking"
              >
                <span className="inline-flex items-center gap-1.5">
                  <WifiOff className="h-3.5 w-3.5 shrink-0" />
                  Server is waking up or unreachable right now.
                </span>
                <button
                  type="button"
                  onClick={runHealthCheck}
                  data-testid="server-retry-btn"
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[10px] font-bold text-amber-900 hover:bg-amber-100"
                >
                  <RefreshCw className="h-3 w-3" /> Retry
                </button>
              </div>
            )}

            {error && (
              <div
                className={`p-2.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 ${
                  errorKind === 'connection'
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
                data-testid="auth-error"
                data-error-kind={errorKind || 'auth'}
              >
                <span>{error}</span>
                {errorKind === 'connection' && (
                  <button
                    type="button"
                    onClick={runHealthCheck}
                    className="shrink-0 rounded-md border border-amber-300 bg-white px-2 py-0.5 text-[10px] font-bold text-amber-900 hover:bg-amber-100"
                  >
                    Retry
                  </button>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-60 text-white font-semibold text-sm transition shadow-sm"
            >
              {loading ? 'Please wait...' : mode === 'login' ? 'Sign In to Genie' : 'Create Safe Account'}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
