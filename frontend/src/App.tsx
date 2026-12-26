import React, { Suspense, lazy, useEffect, useRef, useState } from 'react'
import {
  Compass,
  LogOut,
  Mic,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Terminal,
  Trash2,
  UserCog,
  Users,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import {
  api,
  getStoredToken,
  setStoredToken,
  streamChat,
  subscribeGroupStream,
  subscribeOrderStream,
} from './api'
import AuthScreen from './components/AuthScreen'
import GroupOrderPage from './components/GroupOrderPage'
import McpModal from './components/McpModal'
import OrderPreviewCard from './components/OrderPreviewCard'
import ProfileModal from './components/ProfileModal'
import SidePanel from './components/SidePanel'
import ToolTraceCard from './components/ToolTraceCard'
import VoiceButton from './components/VoiceButton'
import DiscoveryWelcome from './components/discovery/DiscoveryWelcome'
import ExploreOptionsCard from './components/discovery/ExploreOptionsCard'
import RestaurantComparison from './components/discovery/RestaurantComparison'
import RestaurantResults from './components/discovery/RestaurantResults'
import {
  clearPendingIntent,
  clearPendingPrompt,
  consumePendingIntent,
  consumePendingPrompt,
  savePendingIntent,
  savePendingPrompt,
} from './hooks/useLandingIntent'
import type {
  CartState,
  ChatLanguage,
  ChatMsg,
  DiscoverySuggestion,
  ExploreOption,
  GroupOrderView,
  OrderPreview,
  OrderRecord,
  RestaurantResultItem,
  SuggestionsPayload,
  UserProfile,
} from './types'

const LandingPage = lazy(() => import('./pages/LandingPage'))
const LANDING_ENABLED =
  String(import.meta.env.VITE_ENABLE_CINEMATIC_LANDING ?? 'true').trim().toLowerCase() !== 'false'

function renderSimpleMarkdown(text: string) {
  const parts = text.split(/(\*\*.*?\*\*)/g)
  return parts.map((p, i) =>
    p.startsWith('**') && p.endsWith('**') ? (
      <strong key={i} className="font-bold text-slate-900">
        {p.slice(2, -2)}
      </strong>
    ) : (
      <span key={i}>{p}</span>
    ),
  )
}

function speakText(raw: string, lang: ChatLanguage) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
  window.speechSynthesis.cancel()
  const clean = raw
    .replace(/\*\*/g, '')
    .replace(/[#_`]/g, '')
    .replace(/₹/g, 'rupees ')
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, '')
    .trim()
  if (!clean) return
  const utter = new SpeechSynthesisUtterance(clean)
  utter.lang = lang === 'hinglish' ? 'en-IN' : 'en-IN'
  utter.rate = 1.02
  window.speechSynthesis.speak(utter)
}

export default function App() {
  const [pathname, setPathname] = useState(() => window.location.pathname)

  useEffect(() => {
    const onPop = () => setPathname(window.location.pathname)
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const navigate = (to: string) => {
    if (window.location.pathname !== to) {
      window.history.pushState({}, '', to)
      setPathname(to)
    }
    window.scrollTo({ top: 0 })
  }

  // Public shareable group-order route (/group/GRP-XXXX) works with NO login!
  const groupMatch = pathname.match(/^\/group\/([A-Za-z0-9-]+)\/?$/)
  if (groupMatch) {
    return <GroupOrderPage code={groupMatch[1].toUpperCase()} />
  }
  return <GenieWorkspace pathname={pathname} navigate={navigate} />
}

function GenieWorkspace({ pathname, navigate }: { pathname: string; navigate: (to: string) => void }) {
  const [user, setUser] = useState<UserProfile | null>(null)
  const [booting, setBooting] = useState(true)
  const [messages, setMessages] = useState<ChatMsg[]>([])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [cart, setCart] = useState<CartState | null>(null)
  const [orders, setOrders] = useState<OrderRecord[]>([])
  const [suggestions, setSuggestions] = useState<SuggestionsPayload | null>(null)
  const [activeTab, setActiveTab] = useState<'cart' | 'orders' | 'browse'>('cart')
  const [showProfile, setShowProfile] = useState(false)
  const [showMcp, setShowMcp] = useState(false)
  const [showMobilePanel, setShowMobilePanel] = useState(false)
  const [language, setLanguage] = useState<ChatLanguage>('auto')
  const [readAloud, setReadAloud] = useState(false)
  const [activeGroup, setActiveGroup] = useState<GroupOrderView | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  // Module 01: personalised discovery. 'off' when the backend flag is disabled or the screen can't load.
  const [discoveryMode, setDiscoveryMode] = useState<'unknown' | 'on' | 'off'>('unknown')
  const [showDiscovery, setShowDiscovery] = useState(false)
  const [discoveryKey, setDiscoveryKey] = useState(0)
  const bottomRef = useRef<HTMLDivElement>(null)
  const composerInputRef = useRef<HTMLInputElement>(null)
  const orderStreamsRef = useRef<Record<string, () => void>>({})
  const groupStreamRef = useRef<(() => void) | null>(null)

  function showToast(msg: string) {
    setToast(msg)
    setTimeout(() => setToast(null), 3500)
  }

  useEffect(() => {
    const tok = getStoredToken()
    if (!tok) {
      setBooting(false)
      return
    }
    api
      .me()
      .then((u) => setUser(u))
      .catch(() => setStoredToken(null))
      .finally(() => setBooting(false))
  }, [])

  useEffect(() => {
    if (!user) return
    Promise.all([api.cart(), api.orders(), api.suggestions(), api.history(), api.myGroups()])
      .then(([c, o, s, h, g]) => {
        setCart(c)
        setOrders(o.orders)
        setSuggestions(s)
        const restored: ChatMsg[] = h.messages.map((m) => ({
          id: String(m.id),
          role: m.role,
          content: m.content,
          toolCalls: m.tool_calls || [],
        }))
        setMessages((prev) => (prev.length ? prev : restored))
        o.orders.forEach((ord) => ensureOrderStream(ord))
        const openGrp = g.groups?.find((x) => x.status === 'OPEN')
        if (openGrp) bindGroup(openGrp)
      })
      .catch(() => {})
    return () => {
      Object.values(orderStreamsRef.current).forEach((unsub) => unsub())
      orderStreamsRef.current = {}
      groupStreamRef.current?.()
      groupStreamRef.current = null
    }
  }, [user?.id])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, sending])

  function bindGroup(grp: GroupOrderView) {
    setActiveGroup(grp)
    groupStreamRef.current?.()
    if (grp.status === 'OPEN') {
      groupStreamRef.current = subscribeGroupStream(grp.code, (_ev, data) => {
        setActiveGroup(data)
      })
    }
  }

  function ensureOrderStream(order: OrderRecord) {
    if (order.status === 'DELIVERED' || order.status === 'CANCELLED') return
    if (orderStreamsRef.current[order.order_id]) return
    const unsub = subscribeOrderStream(order.order_id, (ev, data) => {
      if (ev === 'status') {
        setOrders((prev) =>
          prev.map((o) =>
            o.order_id === data.order_id
              ? {
                  ...o,
                  status: data.status,
                  cancellable: ['PLACED', 'ACCEPTED', 'PREPARING'].includes(data.status),
                  events: [...o.events, data],
                }
              : o,
          ),
        )
        setMessages((prev) => [
          ...prev,
          {
            id: `live-${data.order_id}-${data.status}-${Date.now()}`,
            role: 'assistant',
            content: `🛵 **Live Update (${data.order_id}):** Status is now **${data.status.replace(/_/g, ' ')}** — ${data.note}`,
            toolCalls: [],
          },
        ])
        if (data.status === 'DELIVERED' || data.status === 'CANCELLED') {
          orderStreamsRef.current[data.order_id]?.()
          delete orderStreamsRef.current[data.order_id]
        }
      }
    })
    orderStreamsRef.current[order.order_id] = unsub
  }

  async function sendMessage(text: string, opts?: { confirmHighValue?: boolean; voiceSource?: string }) {
    const trimmed = text.trim()
    if (!trimmed || sending) return
    setInput('')
    setSending(true)

    const userMsg: ChatMsg = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      toolCalls: [],
      voiceSource: opts?.voiceSource || null,
    }
    const asstId = `a-${Date.now() + 1}`
    const asstMsg: ChatMsg = { id: asstId, role: 'assistant', content: '', toolCalls: [], streaming: true }
    setMessages((prev) => [...prev, userMsg, asstMsg])

    let fullText = ''
    try {
      await streamChat(trimmed, {
        confirmHighValue: opts?.confirmHighValue,
        language,
        onEvent: (ev, data) => {
          if (ev === 'tool_result') {
            setMessages((prev) =>
              prev.map((m) => (m.id === asstId ? { ...m, toolCalls: [...m.toolCalls, data] } : m)),
            )
          } else if (ev === 'token') {
            fullText += data.text
            setMessages((prev) =>
              prev.map((m) => (m.id === asstId ? { ...m, content: m.content + data.text } : m)),
            )
          } else if (ev === 'cart_update') {
            setCart(data)
          } else if (ev === 'restaurant_results' || ev === 'restaurant_results_updated' || ev === 'restaurant_empty_state') {
            setMessages((prev) =>
              prev.map((m) => (m.id === asstId ? { ...m, restaurantResults: data } : m)),
            )
          } else if (ev === 'restaurant_comparison') {
            setMessages((prev) =>
              prev.map((m) => (m.id === asstId ? { ...m, restaurantComparison: data } : m)),
            )
          } else if (ev === 'preview') {
            setMessages((prev) => prev.map((m) => (m.id === asstId ? { ...m, preview: data } : m)))
          } else if (ev === 'order_placed') {
            setOrders((prev) => [data, ...prev.filter((o) => o.order_id !== data.order_id)])
            setActiveTab('orders')
            ensureOrderStream(data)
          } else if (ev === 'done') {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === asstId
                  ? { ...m, streaming: false, mode: data.mode, latencyMs: data.latency_ms }
                  : m,
              ),
            )
          }
        },
      })
      if (readAloud && fullText) speakText(fullText, language)
      api.suggestions().then(setSuggestions).catch(() => {})
    } catch (err: any) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === asstId
            ? { ...m, streaming: false, content: `Something went wrong: ${err.message}` }
            : m,
        ),
      )
    } finally {
      setSending(false)
    }
  }

  // A tapped food card: deterministic exploration via the backend's search_restaurants tool (no LLM, no cart change).
  async function handleSelectSuggestion(item: DiscoverySuggestion) {
    if (sending) return
    setSending(true)
    setShowDiscovery(false)
    const userId = `u-${Date.now()}`
    const asstId = `a-${Date.now() + 1}`
    const label = language === 'hinglish' ? `${item.display_name} ke options dikhao` : `Show me ${item.display_name} options`
    setMessages((prev) => [
      ...prev,
      { id: userId, role: 'user', content: label, toolCalls: [] },
      { id: asstId, role: 'assistant', content: '', toolCalls: [], streaming: true },
    ])
    try {
      const res = await api.discoveryExplore(item.category, item.dish_id, language)
      setMessages((prev) =>
        prev.map((m) =>
          m.id === userId
            ? { ...m, content: res.user_message }
            : m.id === asstId
              ? {
                  ...m,
                  content: res.reply,
                  toolCalls: res.tool_calls,
                  exploreOptions: res.restaurant_results ? null : res.options,
                  restaurantResults: res.restaurant_results || null,
                  streaming: false,
                  mode: res.restaurant_results ? 'discovery-v2' : 'discovery',
                }
              : m,
        ),
      )
    } catch (err: any) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === asstId
            ? { ...m, streaming: false, content: `I couldn't load those options (${err.message}). You can still type what you'd like below.` }
            : m,
        ),
      )
    } finally {
      setSending(false)
    }
  }

  async function handleAddOption(opt: ExploreOption) {
    try {
      const updated = await api.addCartItem(opt.dish_id, 1) // existing guarded cart path
      setCart(updated)
      setActiveTab('cart')
      showToast(`Added ${opt.dish_name} to your cart. Nothing is ordered until you confirm a preview.`)
    } catch (err: any) {
      showToast(err.message || 'Could not add to cart')
    }
  }

  async function handleAddRestaurantDish(dishId: string, dishName: string, _restaurantName: string) {
    try {
      const updated = await api.addCartItem(dishId, 1) // existing guarded cart path
      setCart(updated)
      setActiveTab('cart')
      showToast(`Added ${dishName} to your cart. Nothing is ordered until you confirm a preview.`)
    } catch (err: any) {
      showToast(err.message || 'Could not add to cart')
    }
  }

  async function handleStartGroupOrder() {
    try {
      const grp = await api.createGroup(cart?.restaurant?.id || null)
      bindGroup(grp)
      setActiveTab('cart')
      const shareUrl = `${window.location.origin}/group/${grp.code}`
      navigator.clipboard?.writeText(shareUrl).catch(() => {})
      showToast(`Group ${grp.code} created! Link copied to clipboard.`)
    } catch (err: any) {
      showToast(err.message || 'Could not start group order')
    }
  }

  async function handleCheckoutGroup(code: string) {
    try {
      const preview = await api.checkoutGroup(code)
      const warnings = preview.cross_member_warnings?.length
        ? `\n\n⚠️ Note for host: ${preview.cross_member_warnings.join('; ')}`
        : ''
      setMessages((prev) => [
        ...prev,
        {
          id: `gpv-${Date.now()}`,
          role: 'assistant',
          content: `Group order **${code}** ready for checkout — review everyone's split and confirm below:${warnings}`,
          toolCalls: [{ name: 'preview_order', ok: true, summary: `Group ${code} total ₹${preview.total}` }],
          preview,
          groupCode: code,
        },
      ])
    } catch (err: any) {
      showToast(err.message || 'Group checkout failed')
    }
  }

  async function handleConfirmPreview(preview: OrderPreview, groupCode?: string | null) {
    setSending(true)
    try {
      const placed = groupCode
        ? await api.placeGroupOrder(groupCode, preview.confirmation_id, preview.requires_second_confirmation)
        : await api.placeOrder(preview.confirmation_id, preview.requires_second_confirmation)
      setOrders((prev) => [placed, ...prev.filter((o) => o.order_id !== placed.order_id)])
      setCart(await api.cart())
      if (groupCode) setActiveGroup((g) => (g && g.code === groupCode ? { ...g, status: 'ORDERED', linked_order_id: placed.order_id } : g))
      setActiveTab('orders')
      ensureOrderStream(placed)
      setMessages((prev) => [
        ...prev,
        {
          id: `conf-${Date.now()}`,
          role: 'assistant',
          content: `Confirmed! Order **${placed.order_id}** placed from **${placed.restaurant_name}** for **₹${placed.total}** (ETA ~**${placed.eta_minutes} mins** to **${placed.delivery_address}**).`,
          toolCalls: [
            {
              name: 'place_order',
              args: { confirmation_id: preview.confirmation_id, confirm_high_value: preview.requires_second_confirmation },
              ok: true,
              summary: `Order ${placed.order_id} placed`,
            },
          ],
        },
      ])
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: `Order blocked by safety check: **${err.message}**`,
          toolCalls: [{ name: 'place_order', blocked: true, error_code: err.code || 'BLOCKED', summary: err.message }],
        },
      ])
    } finally {
      setSending(false)
    }
  }

  async function handleResetChat() {
    await api.clearHistory()
    setMessages([])
    setShowDiscovery(false)
    setDiscoveryKey((k) => k + 1) // a new conversation shows fresh discovery suggestions
  }

  useEffect(() => {
    if (!user) return
    const pendingPrompt = consumePendingPrompt()
    if (pendingPrompt) {
      // Safe handoff: restore into the composer for explicit user review & submission
      // (never auto-execute potentially consequential or order-related prompts)
      setInput(pendingPrompt)
      showToast('Prompt restored — review and tap Send to ask Genie.')
      window.setTimeout(() => composerInputRef.current?.focus(), 120)
      return
    }
    const pending = consumePendingIntent()
    if (!pending) return
    const userId = `u-intent-${Date.now()}`
    const asstId = `a-intent-${Date.now() + 1}`
    setShowDiscovery(false)
    setMessages((prev) => [
      ...prev,
      { id: userId, role: 'user', content: `Show me ${pending.displayName} options`, toolCalls: [] },
      { id: asstId, role: 'assistant', content: '', toolCalls: [], streaming: true },
    ])
    api
      .discoveryExplore(pending.category, pending.dishId || null, language)
      .then((res) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === userId
              ? { ...m, content: res.user_message }
              : m.id === asstId
                ? {
                    ...m,
                    content: res.reply,
                    toolCalls: res.tool_calls,
                    exploreOptions: res.restaurant_results ? null : res.options,
                    restaurantResults: res.restaurant_results || null,
                    streaming: false,
                    mode: res.restaurant_results ? 'discovery-v2' : 'discovery',
                  }
                : m,
          ),
        )
      })
      .catch(() => {
        setMessages((prev) => prev.filter((m) => m.id !== userId && m.id !== asstId))
      })
  }, [user?.id])

  function handleLandingSelectFood(category: string, name: string) {
    if (user) {
      navigate('/app')
      // Trigger directly for already-authenticated users (no lingering pending intent)
      const userId = `u-land-${Date.now()}`
      const asstId = `a-land-${Date.now() + 1}`
      setShowDiscovery(false)
      setMessages((prev) => [
        ...prev,
        { id: userId, role: 'user', content: `Show me ${name} options`, toolCalls: [] },
        { id: asstId, role: 'assistant', content: '', toolCalls: [], streaming: true },
      ])
      api
        .discoveryExplore(category, null, language)
        .then((res) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === userId
                ? { ...m, content: res.user_message }
                : m.id === asstId
                  ? {
                      ...m,
                      content: res.reply,
                      toolCalls: res.tool_calls,
                      exploreOptions: res.restaurant_results ? null : res.options,
                      restaurantResults: res.restaurant_results || null,
                      streaming: false,
                      mode: res.restaurant_results ? 'discovery-v2' : 'discovery',
                    }
                  : m,
            ),
          )
        })
        .catch(() => {
          setMessages((prev) => prev.filter((m) => m.id !== userId && m.id !== asstId))
        })
      return
    }
    savePendingIntent(category, name)
    navigate('/login')
  }

  function handleLandingSubmitPrompt(prompt: string) {
    const clean = savePendingPrompt(prompt)
    if (!clean) return
    if (user) {
      // Restore into composer safely for explicit review & submission
      const restored = consumePendingPrompt()
      navigate('/app')
      if (restored) {
        setInput(restored)
        showToast('Prompt ready — review and tap Send to ask Genie.')
        window.setTimeout(() => composerInputRef.current?.focus(), 120)
      }
      return
    }
    navigate('/login')
  }

  function handleLogout() {
    window.speechSynthesis?.cancel()
    clearPendingPrompt()
    clearPendingIntent()
    setStoredToken(null)
    setUser(null)
    setMessages([])
    setCart(null)
    setOrders([])
    setActiveGroup(null)
    if (LANDING_ENABLED) navigate('/')
  }

  // Public cinematic landing page at "/" — never blocked on backend health or auth booting!
  if (LANDING_ENABLED && pathname === '/') {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#10271F]" />}>
        <LandingPage
          isAuthenticated={Boolean(user)}
          onOpenAuth={(m) => navigate(m === 'signup' ? '/signup' : '/login')}
          onOpenApp={() => navigate('/app')}
          onSelectFood={handleLandingSelectFood}
          onSubmitPrompt={handleLandingSubmitPrompt}
        />
      </Suspense>
    )
  }

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FFFBF7] text-slate-500 text-sm">
        Loading Twiggy Genie...
      </div>
    )
  }

  if (!user) {
    return (
      <AuthScreen
        initialMode={pathname === '/signup' ? 'signup' : 'login'}
        onModeChange={(m) => navigate(m === 'signup' ? '/signup' : '/login')}
        onNavigateHome={() => navigate('/')}
        onNavigatePreview={() => {
          navigate('/')
          window.setTimeout(() => {
            document.getElementById('meet-genie')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }, 120)
        }}
        onAuthed={(u) => {
          setUser(u)
          if (LANDING_ENABLED && (pathname === '/login' || pathname === '/signup' || pathname === '/onboarding')) {
            navigate('/app')
          }
        }}
      />
    )
  }

  const weather = suggestions?.weather

  // Previous welcome screen, kept as-is: shown when ENABLE_PERSONALIZED_DISCOVERY=false or discovery can't load.
  const legacyWelcome = (
    <div className="max-w-xl mx-auto py-6 text-center" data-testid="genie-welcome" data-variant="legacy">
      <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight">
        What are you craving today, {user.name.split(' ')[0]}?
      </h2>
      <p className="text-sm text-slate-500 mt-2">
        Type or tap the <Mic className="w-3.5 h-3.5 inline text-orange-600" /> mic in English or Hinglish.
        Every dish is checked against your <strong className="text-slate-700">{user.diet}</strong> diet
        {user.allergens.length > 0 && (
          <>
            {' '}and blocked for <strong className="text-red-600">{user.allergens.join(', ')}</strong>
          </>
        )}{' '}
        in code.
      </p>

      <div className="mt-6 grid sm:grid-cols-2 gap-2.5 text-left">
        {(suggestions?.chips || [
          'Order something spicy under ₹300 in 30 mins',
          'Thoda kam spicy veg khana under ₹350',
          'Something nice',
          'Order 10 paneer biryanis for the office',
        ]).map((chip) => (
          <button
            key={chip}
            onClick={() => sendMessage(chip)}
            className="p-3 rounded-2xl bg-white hover:bg-orange-50 border border-slate-200 hover:border-orange-300 text-xs font-semibold text-slate-700 transition shadow-sm"
          >
            “{chip}”
          </button>
        ))}
      </div>
    </div>
  )

  return (
    <div className="h-screen flex flex-col bg-[#FFFBF7] overflow-hidden">
      {/* Header matching approved mockup */}
      <header className="h-14 shrink-0 bg-white border-b border-slate-200 px-3 md:px-4 flex items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-center gap-2.5 min-w-0 shrink-0">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-orange-500 to-orange-600 text-white flex items-center justify-center shadow-sm">
            <UtensilsCrossed className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="font-extrabold text-sm text-slate-900 leading-none">
              Twiggy <span className="text-orange-600">Genie</span>
            </div>
            <div className="hidden xl:block text-[10px] text-orange-700 bg-orange-50 px-1.5 py-0.5 rounded font-semibold mt-0.5">
              MCP Streamable HTTP · Guardrails in Code
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* B2: Auto | EN | Hinglish toggle */}
          <div className="hidden md:flex items-center bg-slate-100 p-0.5 rounded-full border border-slate-200 text-[11px] font-semibold">
            {(['auto', 'en', 'hinglish'] as ChatLanguage[]).map((l) => (
              <button
                key={l}
                onClick={() => setLanguage(l)}
                className={`px-2.5 py-1 rounded-full transition capitalize ${
                  language === l
                    ? 'bg-white text-orange-600 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {l === 'en' ? 'EN' : l === 'hinglish' ? 'Hinglish' : 'Auto'}
              </button>
            ))}
          </div>

          {/* B1: Read Aloud Toggle */}
          <button
            onClick={() => {
              if (readAloud) window.speechSynthesis?.cancel()
              setReadAloud((v) => !v)
            }}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border text-xs font-semibold transition ${
              readAloud
                ? 'bg-orange-50 border-orange-300 text-orange-700'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
            title="Auto-read Genie replies aloud"
          >
            {readAloud ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span className="hidden lg:inline">Read Aloud</span>
          </button>

          {/* B3: Group Order button */}
          <button
            onClick={handleStartGroupOrder}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white hover:bg-orange-50 border border-orange-200 text-orange-700 text-xs font-semibold transition"
            title="Start a shared group order link"
          >
            <Users className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Group Order</span>
          </button>

          {/* Safety profile pill */}
          <button
            onClick={() => setShowProfile(true)}
            className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-semibold transition"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span className="capitalize">{user.diet}</span>
            <span>·</span>
            <span>{user.city}</span>
            {user.allergens.length > 0 && (
              <>
                <span>·</span>
                <span className="text-red-700">no {user.allergens.join(', ')}</span>
              </>
            )}
            <UserCog className="w-3 h-3 ml-0.5 opacity-60" />
          </button>

          <button
            onClick={() => setShowMcp(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition"
          >
            <Terminal className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">MCP Connect</span>
          </button>

          {/* Mobile/Tablet Cart & Orders Drawer Toggle */}
          <button
            onClick={() => setShowMobilePanel(true)}
            className="lg:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-orange-600 text-white text-xs font-bold"
            title="Open Cart, Orders & Browse"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>{cart?.item_count || 0}</span>
          </button>

          <button
            onClick={handleResetChat}
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            title="Clear chat history"
          >
            <Trash2 className="w-4 h-4" />
          </button>

          <button
            onClick={handleLogout}
            className="p-1.5 rounded-full text-slate-400 hover:text-red-600 hover:bg-red-50"
            title="Log out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {toast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white text-xs font-semibold px-4 py-2 rounded-full shadow-lg">
          {toast}
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_390px] min-h-0 min-w-0">
        {/* Chat Column */}
        <main className="flex flex-col min-h-0 min-w-0 overflow-hidden">
          {/* B4: Weather + Time-of-Day strip (hidden while the discovery welcome already shows the same context) */}
          {suggestions && !(messages.length === 0 && discoveryMode !== 'off') && (
            <div className="shrink-0 px-4 md:px-8 pt-3">
              <div className="max-w-3xl mx-auto bg-white border border-slate-200 rounded-2xl px-3.5 py-2 flex items-center gap-2.5 overflow-x-auto shadow-sm">
                <span className="shrink-0 inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 pr-2.5 border-r border-slate-200">
                  {weather ? (
                    <>
                      <span>{weather.icon}</span>
                      <span>
                        {weather.temp_c}°C · {weather.condition}
                      </span>
                      <span className="text-slate-400">·</span>
                    </>
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-orange-500" />
                  )}
                  <span>
                    {suggestions.meal_slot} in {user.city}
                  </span>
                </span>
                <div className="flex items-center gap-1.5">
                  {suggestions.chips.slice(0, 2).map((chip) => (
                    <button
                      key={chip}
                      onClick={() => sendMessage(chip)}
                      className="shrink-0 px-3 py-1 rounded-full bg-slate-50 hover:bg-orange-50 border border-slate-200 hover:border-orange-300 text-[11px] font-semibold text-slate-700 transition"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          <div className="flex-1 overflow-y-auto overflow-x-hidden px-4 md:px-8 py-5 space-y-5 min-w-0">
            {messages.length === 0 && (
              <div className="max-w-5xl mx-auto">
                <DiscoveryWelcome
                  language={language}
                  onSelect={handleSelectSuggestion}
                  busy={sending}
                  refreshKey={`${discoveryKey}-${user.name}-${user.diet}-${user.city}-${user.allergens.join(',')}-${user.budget}`}
                  onModeChange={setDiscoveryMode}
                  fallback={legacyWelcome}
                />
              </div>
            )}

            {messages.map((m) => (
              <div
                key={m.id}
                className={`max-w-3xl mx-auto flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[92%] sm:max-w-[82%] ${
                    m.role === 'user'
                      ? 'bg-orange-600 text-white rounded-2xl rounded-br-sm px-4 py-2.5 text-sm shadow-sm'
                      : 'w-full'
                  }`}
                >
                  {m.role === 'assistant' && <ToolTraceCard calls={m.toolCalls} />}
                  {m.role === 'assistant' ? (
                    <div className="bg-white border border-slate-200 rounded-2xl rounded-bl-sm px-4 py-3 text-sm text-slate-800 shadow-sm whitespace-pre-line leading-relaxed">
                      {m.content ? renderSimpleMarkdown(m.content) : m.streaming ? 'Thinking...' : ''}
                      {!m.streaming && m.content && (
                        <div className="mt-2 flex justify-end">
                          <button
                            onClick={() => speakText(m.content, language)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-50 hover:bg-orange-50 border border-slate-200 text-[10px] font-semibold text-slate-600 hover:text-orange-700 transition"
                          >
                            <Volume2 className="w-3 h-3" /> Listen
                          </button>
                        </div>
                      )}
                      {m.restaurantResults ? (
                        <RestaurantResults
                          initial={m.restaurantResults}
                          onAdd={handleAddRestaurantDish}
                          busy={sending}
                          onNotify={showToast}
                        />
                      ) : m.exploreOptions && m.exploreOptions.length > 0 ? (
                        <ExploreOptionsCard options={m.exploreOptions} onAdd={handleAddOption} disabled={sending} />
                      ) : null}
                      {m.restaurantComparison && (
                        <RestaurantComparison
                          data={m.restaurantComparison}
                          onAdd={(it: RestaurantResultItem) => handleAddRestaurantDish(it.dish_id, it.dish_name, it.restaurant_name)}
                          disabled={sending}
                        />
                      )}
                      {m.preview && (
                        <OrderPreviewCard
                          preview={m.preview}
                          onConfirm={(p) => handleConfirmPreview(p, m.groupCode)}
                          disabled={sending}
                        />
                      )}
                      {!m.streaming && m.mode && (
                        <div className="mt-2 pt-1.5 border-t border-slate-100 text-[10px] text-slate-400 flex items-center justify-between">
                          <span>engine: {m.mode}</span>
                          {typeof m.latencyMs === 'number' && <span>{m.latencyMs}ms</span>}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <div>{m.content}</div>
                      {m.voiceSource && (
                        <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/20 text-[10px] font-semibold">
                          <Mic className="w-2.5 h-2.5" /> {m.voiceSource}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {messages.length > 0 && showDiscovery && discoveryMode !== 'off' && (
              <div className="max-w-5xl mx-auto">
                <DiscoveryWelcome
                  compact
                  language={language}
                  onSelect={handleSelectSuggestion}
                  busy={sending}
                  refreshKey={`${discoveryKey}-${user.name}-${user.diet}-${user.city}-${user.allergens.join(',')}-${user.budget}`}
                  onClose={() => setShowDiscovery(false)}
                  onModeChange={setDiscoveryMode}
                  fallback={null}
                />
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Input Bar with Voice Button (B1) */}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              sendMessage(input)
            }}
            className="shrink-0 bg-white border-t border-slate-200 p-3 md:px-8"
          >
            <div className="max-w-3xl mx-auto flex items-center gap-2">
              {messages.length > 0 && discoveryMode !== 'off' && (
                <button
                  type="button"
                  onClick={() => setShowDiscovery((v) => !v)}
                  aria-pressed={showDiscovery}
                  className={`p-3 rounded-2xl border transition ${
                    showDiscovery
                      ? 'bg-orange-50 border-orange-300 text-orange-700'
                      : 'bg-white border-slate-200 text-slate-500 hover:text-orange-700 hover:border-orange-300'
                  }`}
                  title="Discover food"
                  aria-label="Show food suggestions"
                  data-testid="discover-toggle"
                >
                  <Compass className="w-4 h-4" />
                </button>
              )}
              <input
                ref={composerInputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={sending}
                placeholder="Ask Genie in English or Hinglish... or tap mic to speak"
                className="flex-1 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
              <VoiceButton
                disabled={sending}
                language={language}
                onTranscript={(text, source) => sendMessage(text, { voiceSource: source })}
                onError={(msg) => showToast(msg)}
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                className="p-3 rounded-2xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white transition shadow-sm"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </form>
        </main>

        {/* Right Panel */}
        <div className="hidden lg:block min-h-0 h-full">
          <SidePanel
            user={user}
            cart={cart}
            orders={orders}
            activeGroup={activeGroup}
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            onCartChange={setCart}
            onPreviewFromCart={(p) =>
              setMessages((prev) => [
                ...prev,
                {
                  id: `pv-${Date.now()}`,
                  role: 'assistant',
                  content: 'Here is your order preview—please confirm before I place it:',
                  toolCalls: [{ name: 'preview_order', ok: true, summary: `Preview ${p.confirmation_id} (₹${p.total})` }],
                  preview: p,
                },
              ])
            }
            onCheckoutGroup={handleCheckoutGroup}
            onCloseGroup={() => {
              groupStreamRef.current?.()
              groupStreamRef.current = null
              setActiveGroup(null)
            }}
            onOrderCancelled={(o) =>
              setOrders((prev) => prev.map((x) => (x.order_id === o.order_id ? o : x)))
            }
          />
        </div>
      </div>

      {showProfile && (
        <ProfileModal
          user={user}
          onClose={() => setShowProfile(false)}
          onUpdated={async (u) => {
            setUser(u)
            setDiscoveryKey((k) => k + 1)
            setCart(await api.cart())
            setSuggestions(await api.suggestions())
          }}
        />
      )}
      {showMcp && <McpModal onClose={() => setShowMcp(false)} />}

      {/* Mobile/Tablet Slide-Over Drawer for Cart, Orders, Group Order & Browse */}
      {showMobilePanel && (
        <div className="fixed inset-0 z-50 lg:hidden flex justify-end bg-slate-900/40 backdrop-blur-sm">
          <div className="w-full max-w-sm h-full bg-white flex flex-col shadow-2xl">
            <div className="h-12 px-4 border-b border-slate-200 flex items-center justify-between">
              <span className="font-bold text-sm text-slate-900">Cart · Orders · Browse</span>
              <button
                onClick={() => setShowMobilePanel(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4 text-slate-600" />
              </button>
            </div>
            <div className="flex-1 min-h-0">
              <SidePanel
                user={user}
                cart={cart}
                orders={orders}
                activeGroup={activeGroup}
                activeTab={activeTab}
                setActiveTab={setActiveTab}
                onCartChange={setCart}
                onPreviewFromCart={(p) => {
                  setShowMobilePanel(false)
                  setMessages((prev) => [
                    ...prev,
                    {
                      id: `pv-${Date.now()}`,
                      role: 'assistant',
                      content: 'Here is your order preview—please confirm before I place it:',
                      toolCalls: [{ name: 'preview_order', ok: true, summary: `Preview ${p.confirmation_id} (₹${p.total})` }],
                      preview: p,
                    },
                  ])
                }}
                onCheckoutGroup={(c) => {
                  setShowMobilePanel(false)
                  handleCheckoutGroup(c)
                }}
                onCloseGroup={() => {
                  groupStreamRef.current?.()
                  groupStreamRef.current = null
                  setActiveGroup(null)
                }}
                onOrderCancelled={(o) =>
                  setOrders((prev) => prev.map((x) => (x.order_id === o.order_id ? o : x)))
                }
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
