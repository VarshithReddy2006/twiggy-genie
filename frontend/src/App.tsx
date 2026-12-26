import React, { Suspense, lazy, useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Compass,
  LogOut,
  MapPin,
  Mic,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Terminal,
  Trash2,
  User as UserIcon,
  UserCog,
  Users,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  WifiOff,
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
import CartSummaryCard from './components/CartSummaryCard'
import ChatMarkdown from './components/ChatMarkdown'
import GroupOrderPage from './components/GroupOrderPage'
import McpModal from './components/McpModal'
import MealComboCard from './components/MealComboCard'
import OrderPreviewCard from './components/OrderPreviewCard'
import { resolveChatCardVisibility } from './utils/chatPresentation'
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

function classifyChatError(message: string): 'network' | 'provider' {
  const low = (message || '').toLowerCase()
  if (
    low.includes('failed to fetch') ||
    low.includes('network') ||
    low.includes('timed out') ||
    low.includes('ended before completion') ||
    low.includes('http 502') ||
    low.includes('http 503') ||
    low.includes('http 504')
  ) {
    return 'network'
  }
  return 'provider'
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
  const [showProfileMenu, setShowProfileMenu] = useState(false)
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
  const profileMenuRef = useRef<HTMLDivElement>(null)
  const orderStreamsRef = useRef<Record<string, () => void>>({})
  const groupStreamRef = useRef<(() => void) | null>(null)
  const sessionUserIdRef = useRef<number | null>(null)
  const confirmingIdsRef = useRef<Set<string>>(new Set())

  sessionUserIdRef.current = user?.id ?? null

  useEffect(() => {
    if (!showProfileMenu) return
    const onOutside = (e: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setShowProfileMenu(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowProfileMenu(false)
    }
    window.addEventListener('mousedown', onOutside)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onOutside)
      window.removeEventListener('keydown', onKey)
    }
  }, [showProfileMenu])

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
    const myUserId = user.id
    Promise.all([api.cart(), api.orders(), api.suggestions(), api.history(), api.myGroups()])
      .then(([c, o, s, h, g]) => {
        if (sessionUserIdRef.current !== myUserId) return // ignore stale response after logout/switch
        setCart(c)
        setOrders(o.orders)
        setSuggestions(s)
        const restored: ChatMsg[] = h.messages.map((m) => ({
          id: String(m.id),
          role: m.role,
          content: m.content,
          toolCalls: m.tool_calls || [],
          restaurantResults: m.presentation?.restaurant_results || null,
          restaurantComparison: m.presentation?.restaurant_comparison || null,
          mealCombo: m.presentation?.meal_combo || null,
          cartSummary: m.presentation?.cart_summary || null,
          mode: m.presentation?.mode,
          latencyMs: m.presentation?.latency_ms,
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

  async function sendMessage(
    text: string,
    opts?: { confirmHighValue?: boolean; voiceSource?: string; replaceAssistantId?: string },
  ) {
    const trimmed = text.trim()
    if (!trimmed || sending) return
    const myUserId = user?.id ?? null
    const retryKey = `twiggy-chat-retry:${myUserId}`
    const fingerprint = JSON.stringify([trimmed, language, Boolean(opts?.confirmHighValue)])
    let requestId = crypto.randomUUID()
    try {
      const saved = JSON.parse(sessionStorage.getItem(retryKey) || 'null')
      if (saved?.fingerprint === fingerprint) requestId = saved.requestId
      sessionStorage.setItem(retryKey, JSON.stringify({ fingerprint, requestId }))
    } catch { /* storage unavailable; this submission still has a unique ID */ }
    setSending(true)

    const asstId = opts?.replaceAssistantId || `a-${Date.now() + 1}`
    if (opts?.replaceAssistantId) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === asstId
            ? {
                ...m,
                content: '',
                toolCalls: [],
                streaming: true,
                errorKind: null,
                retryPrompt: null,
                mealCombo: null,
                cartSummary: null,
                restaurantResults: null,
                restaurantComparison: null,
              }
            : m,
        ),
      )
    } else {
      const userMsg: ChatMsg = {
        id: `u-${Date.now()}`,
        role: 'user',
        content: trimmed,
        toolCalls: [],
        voiceSource: opts?.voiceSource || null,
      }
      const asstMsg: ChatMsg = { id: asstId, role: 'assistant', content: '', toolCalls: [], streaming: true }
      setMessages((prev) => [...prev, userMsg, asstMsg])
    }

    let fullText = ''
    let succeeded = false
    try {
      await streamChat(trimmed, {
        confirmHighValue: opts?.confirmHighValue,
        language,
        requestId,
        onEvent: (ev, data) => {
          if (sessionUserIdRef.current !== myUserId) return
          if (ev === 'tool_result') {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === asstId
                  ? { ...m, toolCalls: [...m.toolCalls, { ...data, source: data.source || 'mcp' }] }
                  : m,
              ),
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
          } else if (ev === 'meal_combo') {
            setMessages((prev) =>
              prev.map((m) => (m.id === asstId ? { ...m, mealCombo: data } : m)),
            )
          } else if (ev === 'cart_summary') {
            setMessages((prev) =>
              prev.map((m) => (m.id === asstId ? { ...m, cartSummary: data } : m)),
            )
          } else if (ev === 'preview') {
            setMessages((prev) => prev.map((m) => (m.id === asstId ? { ...m, preview: data } : m)))
          } else if (ev === 'order_placed') {
            setOrders((prev) => [data, ...prev.filter((o) => o.order_id !== data.order_id)])
            setMessages((prev) =>
              prev.map((m) => (m.preview && !m.confirmedOrderId ? { ...m, confirmedOrderId: data.order_id } : m)),
            )
            setActiveTab('orders')
            ensureOrderStream(data)
          } else if (ev === 'done') {
            succeeded = true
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
      if (succeeded && sessionUserIdRef.current === myUserId) {
        try { sessionStorage.removeItem(retryKey) } catch { /* optional storage */ }
        setInput((cur) => (cur.trim() === trimmed ? '' : cur))
      }
      if (readAloud && fullText && sessionUserIdRef.current === myUserId) speakText(fullText, language)
      api.suggestions().then((s) => {
        if (sessionUserIdRef.current === myUserId) setSuggestions(s)
      }).catch(() => {})
    } catch (err: any) {
      if (sessionUserIdRef.current !== myUserId) return
      const errMsg = err?.message || 'Request failed'
      const errorKind = classifyChatError(errMsg)
      // Preserve user-entered text so they can retry without retyping
      setInput((cur) => (cur.trim() ? cur : trimmed))
      const label =
        errorKind === 'network'
          ? 'Connection issue — could not reach Genie right now. Your text is saved below.'
          : `${errMsg} Your text is saved below.`
      setMessages((prev) =>
        prev.map((m) =>
          m.id === asstId
            ? { ...m, streaming: false, content: label, errorKind, retryPrompt: trimmed }
            : m,
        ),
      )
    } finally {
      // Reconcile even on a lost response: the backend could already have committed.
      const [latestCart, latestOrders] = await Promise.all([
        api.cart().catch(() => null), api.orders().catch(() => null),
      ])
      if (sessionUserIdRef.current === myUserId) {
        if (latestCart) setCart(latestCart)
        if (latestOrders) setOrders(latestOrders.orders)
        setSending(false)
      }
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
        ? `\n\nNote for host: ${preview.cross_member_warnings.join('; ')}`
        : ''
      setMessages((prev) => [
        ...prev,
        {
          id: `gpv-${Date.now()}`,
          role: 'assistant',
          content: `Group order **${code}** ready for review — confirm everyone's split below:${warnings}`,
          toolCalls: [{ name: 'preview_order', source: 'rest', ok: true, summary: `Group ${code} total ₹${preview.total}` }],
          preview,
          groupCode: code,
        },
      ])
    } catch (err: any) {
      showToast(err.message || 'Group checkout failed')
    }
  }

  async function handleConfirmPreview(preview: OrderPreview, groupCode?: string | null) {
    const confId = preview.confirmation_id
    if (confirmingIdsRef.current.has(confId)) return
    confirmingIdsRef.current.add(confId)
    const myUserId = user?.id ?? null
    setSending(true)
    try {
      const placed = groupCode
        ? await api.placeGroupOrder(groupCode, confId, preview.requires_second_confirmation)
        : await api.placeOrder(confId, preview.requires_second_confirmation)
      if (sessionUserIdRef.current !== myUserId) return
      setOrders((prev) => [placed, ...prev.filter((o) => o.order_id !== placed.order_id)])
      const nextCart = await api.cart().catch(() => null)
      if (nextCart && sessionUserIdRef.current === myUserId) setCart(nextCart)
      if (groupCode) setActiveGroup((g) => (g && g.code === groupCode ? { ...g, status: 'ORDERED', linked_order_id: placed.order_id } : g))
      setActiveTab('orders')
      ensureOrderStream(placed)
      setMessages((prev) => [
        ...prev.map((m) =>
          m.preview?.confirmation_id === confId
            ? { ...m, confirmedOrderId: placed.order_id, previewError: null }
            : m,
        ),
        {
          id: `conf-${Date.now()}`,
          role: 'assistant',
          content: `Confirmed! Simulated order **${placed.order_id}** placed from **${placed.restaurant_name}** for **₹${placed.total}** (est. ~**${placed.eta_minutes} mins** to **${placed.delivery_address}**).`,
          toolCalls: [
            {
              name: 'place_order',
              source: 'rest',
              args: { confirm_high_value: preview.requires_second_confirmation },
              ok: true,
              summary: `Order ${placed.order_id} placed`,
            },
          ],
        },
      ])
    } catch (err: any) {
      if (sessionUserIdRef.current !== myUserId) return
      const errCode = err.code || ''
      const invalidatesPreview = [
        'CONFIRMATION_ALREADY_USED',
        'CONFIRMATION_EXPIRED',
        'ADDRESS_MODIFIED_AFTER_PREVIEW',
        'CART_MODIFIED_AFTER_PREVIEW',
        'CITY_MISMATCH',
        'DELIVERY_ADDRESS_CITY_MISMATCH',
      ].includes(errCode)
      setMessages((prev) => [
        ...prev.map((m) =>
          invalidatesPreview && m.preview?.confirmation_id === confId
            ? { ...m, previewError: err.message }
            : m,
        ),
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: `Order could not be placed: **${err.message}**`,
          toolCalls: [{ name: 'place_order', source: 'rest', blocked: true, error_code: errCode || 'BLOCKED', summary: err.message }],
        },
      ])
    } finally {
      confirmingIdsRef.current.delete(confId)
      if (sessionUserIdRef.current === myUserId) setSending(false)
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
      <Suspense fallback={<div className="min-h-screen bg-[#FAF9F5]" />}>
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
    <div className="h-screen flex flex-col bg-[#FFFAF3] text-[#172B23] overflow-hidden">
      {/* Clean 64px header — secondary actions grouped inside Profile menu */}
      <header className="h-16 shrink-0 bg-white border-b border-[#E6E7E0] px-3 sm:px-4 md:px-6 flex items-center justify-between gap-2 sm:gap-3">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <div className="inline-flex items-center gap-2 shrink-0">
            <span className="w-8 h-8 rounded-xl bg-[#F65D0A] text-white flex items-center justify-center shadow-sm shrink-0">
              <UtensilsCrossed className="w-4 h-4" aria-hidden="true" />
            </span>
            <span
              className="font-extrabold text-[15px] tracking-tight text-[#172B23] leading-none whitespace-nowrap"
              style={{ fontFamily: "'Bricolage Grotesque', 'Plus Jakarta Sans', system-ui, sans-serif" }}
            >
              Twiggy <span className="text-[#C84608] hidden min-[400px]:inline">Genie</span>
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowProfile(true)}
            className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-[#E6E7E0] bg-[#F5F2EB]/70 hover:bg-[#F5F2EB] px-3 py-1.5 text-xs font-semibold text-[#172B23] transition truncate max-w-[200px]"
            title="Delivery location and dietary rules"
          >
            <MapPin className="w-3.5 h-3.5 text-[#C84608] shrink-0" aria-hidden="true" />
            <span className="truncate">{user.city}</span>
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleStartGroupOrder}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-white hover:bg-[#F5F2EB] border border-[#E6E7E0] text-[#172B23] text-xs font-semibold transition"
            title="Start a shared group order link"
          >
            <Users className="w-3.5 h-3.5 text-[#103B30]" aria-hidden="true" />
            <span className="hidden sm:inline">Group Order</span>
          </button>

          <button
            type="button"
            onClick={() => setShowMcp(true)}
            data-testid="mcp-connect-btn"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-[#103B30] hover:bg-[#0A2921] text-white text-xs font-semibold transition"
            title="Connect an external MCP client"
          >
            <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden md:inline">MCP Connect</span>
          </button>

          {/* Mobile/Tablet Cart & Orders Drawer Toggle */}
          <button
            type="button"
            onClick={() => setShowMobilePanel(true)}
            aria-label={`Open cart, orders, and browse (${cart?.item_count || 0} items)`}
            className="lg:hidden inline-flex items-center gap-1 px-3 py-2 rounded-full bg-[#C84608] hover:bg-[#A93805] text-white text-xs font-semibold"
          >
            <ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="tabular-nums">{cart?.item_count || 0}</span>
          </button>

          {/* Profile Menu Popover (groups Language, Read Aloud, Rules, Clear Chat, Logout) */}
          <div className="relative" ref={profileMenuRef}>
            <button
              type="button"
              onClick={() => setShowProfileMenu((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={showProfileMenu}
              data-testid="profile-menu-btn"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E6E7E0] bg-white hover:bg-[#F5F2EB] pl-2 pr-2.5 py-1.5 text-xs font-semibold text-[#172B23] transition"
            >
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#EAF2EC] text-[#103B30] text-[11px] font-bold">
                {(user.name || 'U').trim().charAt(0).toUpperCase()}
              </span>
              <span className="hidden sm:inline max-w-[96px] truncate">{user.name.split(' ')[0]}</span>
              <ChevronDown className="w-3.5 h-3.5 text-[#657169]" aria-hidden="true" />
            </button>

            {showProfileMenu && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-64 rounded-2xl border border-[#E6E7E0] bg-white shadow-[0_18px_40px_-20px_rgba(23,43,35,0.28)] p-2 z-50 text-xs"
              >
                <div className="px-2.5 py-2 border-b border-[#E6E7E0] mb-1.5">
                  <div className="font-bold text-[#172B23] truncate">{user.name}</div>
                  <div className="text-[11px] text-[#657169] capitalize truncate mt-0.5">
                    {user.diet} · {user.city}
                    {user.allergens.length > 0 ? ` · No ${user.allergens.join(', ')}` : ''}
                  </div>
                </div>

                {/* Language selector */}
                <div className="px-2.5 py-1.5">
                  <div className="text-[11px] font-semibold text-[#657169] mb-1.5">Language</div>
                  <div className="grid grid-cols-3 gap-1 bg-[#F5F2EB] p-0.5 rounded-lg">
                    {(['auto', 'en', 'hinglish'] as ChatLanguage[]).map((l) => (
                      <button
                        key={l}
                        type="button"
                        onClick={() => setLanguage(l)}
                        className={`py-1 rounded-md text-[11px] font-semibold capitalize transition ${
                          language === l
                            ? 'bg-white text-[#103B30] shadow-sm'
                            : 'text-[#657169] hover:text-[#172B23]'
                        }`}
                      >
                        {l === 'en' ? 'EN' : l === 'hinglish' ? 'Hinglish' : 'Auto'}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    if (readAloud) window.speechSynthesis?.cancel()
                    setReadAloud((v) => !v)
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-[#172B23] hover:bg-[#F5F2EB] font-medium transition"
                >
                  <span className="inline-flex items-center gap-2">
                    {readAloud ? <Volume2 className="w-3.5 h-3.5 text-[#C84608]" /> : <VolumeX className="w-3.5 h-3.5 text-[#657169]" />}
                    Read replies aloud
                  </span>
                  <span className={`text-[10.5px] font-semibold ${readAloud ? 'text-[#237A57]' : 'text-[#657169]'}`}>
                    {readAloud ? 'On' : 'Off'}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setShowProfileMenu(false)
                    setShowProfile(true)
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-[#172B23] hover:bg-[#F5F2EB] font-medium transition"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[#103B30]" />
                  Dietary &amp; address rules
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setShowProfileMenu(false)
                    handleResetChat()
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-[#172B23] hover:bg-[#F5F2EB] font-medium transition"
                >
                  <Trash2 className="w-3.5 h-3.5 text-[#657169]" />
                  Clear conversation
                </button>

                <div className="my-1 border-t border-[#E6E7E0]" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setShowProfileMenu(false)
                    handleLogout()
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-[#B42318] hover:bg-[#FEF3F2] font-semibold transition"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Log out
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {toast && (
        <div role="status" className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-[#172B23] text-white text-xs font-semibold px-4 py-2 rounded-full shadow-lg">
          {toast}
        </div>
      )}

      {/* Main Split Workspace (~72-75% chat / ~25-28% commerce panel) */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_380px] min-h-0 min-w-0">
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
                  {m.role === 'assistant' && (
                    <ToolTraceCard calls={m.toolCalls} mode={m.mode} latencyMs={m.latencyMs} />
                  )}
                  {m.role === 'assistant' ? (
                    <div
                      className={`rounded-2xl rounded-bl-sm px-4 py-3 text-sm shadow-[0_6px_18px_-14px_rgba(23,43,35,0.12)] leading-relaxed ${
                        m.retryPrompt
                          ? 'bg-[#FEF3F2] border border-[#B42318]/25 text-[#172B23]'
                          : 'bg-white border border-[#E6E7E0] text-[#172B23]'
                      }`}
                    >
                      {m.retryPrompt && (
                        <div className="mb-1.5 inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[#B42318]">
                          {m.errorKind === 'network' ? (
                            <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          ) : (
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          )}
                          <span>{m.errorKind === 'network' ? 'Connection issue' : 'Request failed'}</span>
                        </div>
                      )}
                      {(() => {
                        // Avoid repeating long text enumerations when structured cards render below
                        const hasCards = Boolean(m.restaurantResults && m.restaurantResults.results.length > 0 && !m.streaming)
                        const hasLongText = (m.content || '').length > 180 || (m.content || '').split('\n').length > 2
                        const displayBody =
                          hasCards && hasLongText && m.restaurantResults?.top_summary
                            ? m.restaurantResults.top_summary
                            : m.content
                        if (!displayBody) {
                          return m.streaming ? (
                            <span className="text-[#657169]">Thinking…</span>
                          ) : null
                        }
                        return <ChatMarkdown text={displayBody} />
                      })()}
                      {!m.streaming && m.retryPrompt && (
                        <div className="mt-2.5 flex items-center gap-2">
                          <button
                            type="button"
                            disabled={sending}
                            onClick={() => sendMessage(m.retryPrompt!, { replaceAssistantId: m.id })}
                            data-testid="retry-chat-btn"
                            className="inline-flex items-center gap-1 rounded-lg bg-[#C84608] hover:bg-[#A93805] disabled:opacity-50 px-3 py-1.5 text-[11px] font-bold text-white transition"
                          >
                            Retry
                          </button>
                          <span className="text-[11px] text-[#657169]">
                            {m.errorKind === 'network' ? 'Connection interrupted' : 'AI request failed'}
                          </span>
                        </div>
                      )}
                      {(() => {
                        const hasFailedMutation = m.toolCalls.some(
                          (tc) => tc.blocked && (tc.name === 'add_to_cart' || tc.name === 'update_cart_item' || tc.name === 'place_order'),
                        )
                        const vis = resolveChatCardVisibility({
                          retryPrompt: m.retryPrompt,
                          hasFailedMutation,
                          cartSummary: m.cartSummary,
                          mealCombo: m.mealCombo,
                          preview: m.preview,
                        })
                        return (
                          <>
                            {vis.showMealCombo && m.mealCombo && <MealComboCard combo={m.mealCombo} />}
                            {vis.showCartSummaryCard && m.cartSummary && <CartSummaryCard summary={m.cartSummary} />}
                            {vis.showCompactMutationBadge && vis.mutationStatusLabel && (
                              <div
                                className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-[#237A57]/25 bg-[#EAF2EC] px-2.5 py-1 text-[11.5px] font-semibold text-[#103B30]"
                                data-testid="mutation-status-badge"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5 text-[#237A57] shrink-0" aria-hidden="true" />
                                <span>{vis.mutationStatusLabel}</span>
                                {m.cartSummary?.restaurant_name && (
                                  <span className="font-normal text-[#657169]">· {m.cartSummary.restaurant_name}</span>
                                )}
                              </div>
                            )}
                          </>
                        )
                      })()}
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
                          confirmedOrderId={m.confirmedOrderId}
                          invalidatedReason={m.previewError}
                          onConfirm={(p) => handleConfirmPreview(p, m.groupCode)}
                          onTrackOrder={() => {
                            setActiveTab('orders')
                            setShowMobilePanel(true)
                          }}
                          disabled={sending}
                        />
                      )}
                      {!m.streaming && m.content && !m.retryPrompt && (
                        <div className="mt-2 flex justify-end">
                          <button
                            type="button"
                            onClick={() => speakText(m.content, language)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#F5F2EB] hover:bg-[#EAF2EC] text-[10.5px] font-medium text-[#657169] hover:text-[#103B30] transition"
                          >
                            <Volume2 className="w-3 h-3" aria-hidden="true" /> Listen
                          </button>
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

          {/* Clean single prompt composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              sendMessage(input)
            }}
            className="shrink-0 bg-[#FFFAF3] border-t border-[#E6E7E0] p-3 md:px-8 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          >
            <div className="max-w-3xl mx-auto flex items-center gap-2 rounded-2xl bg-white border border-[#E6E7E0] p-1.5 pl-3 shadow-[0_8px_22px_-16px_rgba(23,43,35,0.16)] focus-within:border-[#103B30] focus-within:ring-2 focus-within:ring-[#103B30]/10 transition">
              {messages.length > 0 && discoveryMode !== 'off' && (
                <button
                  type="button"
                  onClick={() => setShowDiscovery((v) => !v)}
                  aria-pressed={showDiscovery}
                  className={`p-2 rounded-xl transition ${
                    showDiscovery
                      ? 'bg-[#EAF2EC] text-[#103B30]'
                      : 'text-[#657169] hover:text-[#103B30] hover:bg-[#F5F2EB]'
                  }`}
                  title="Show food suggestions"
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
                placeholder="Ask Genie what you're craving..."
                aria-label="Ask Genie what you're craving"
                className="flex-1 min-w-0 bg-transparent py-2 text-sm text-[#172B23] placeholder:text-[#657169] focus:outline-none"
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
                aria-label="Send message"
                className="p-2.5 rounded-xl bg-[#C84608] hover:bg-[#A93805] disabled:opacity-45 text-white transition"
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
                  content: 'Here is your order review — please confirm before placing:',
                  toolCalls: [{ name: 'preview_order', source: 'rest', ok: true, summary: `Preview ready (₹${p.total})` }],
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
                      content: 'Here is your order review — please confirm before placing:',
                      toolCalls: [{ name: 'preview_order', source: 'rest', ok: true, summary: `Preview ready (₹${p.total})` }],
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
