import React, { useEffect, useRef, useState } from 'react'
import {
  LogOut,
  Send,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  UserCog,
  UtensilsCrossed,
} from 'lucide-react'
import { api, getStoredToken, setStoredToken, streamChat, subscribeOrderStream } from './api'
import AuthScreen from './components/AuthScreen'
import McpModal from './components/McpModal'
import OrderPreviewCard from './components/OrderPreviewCard'
import ProfileModal from './components/ProfileModal'
import SidePanel from './components/SidePanel'
import ToolTraceCard from './components/ToolTraceCard'
import type { CartState, ChatMsg, OrderPreview, OrderRecord, SuggestionsPayload, UserProfile } from './types'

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

export default function App() {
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
  const bottomRef = useRef<HTMLDivElement>(null)
  const orderStreamsRef = useRef<Record<string, () => void>>({})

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
    Promise.all([api.cart(), api.orders(), api.suggestions(), api.history()])
      .then(([c, o, s, h]) => {
        setCart(c)
        setOrders(o.orders)
        setSuggestions(s)
        setMessages(
          h.messages.map((m) => ({
            id: String(m.id),
            role: m.role,
            content: m.content,
            toolCalls: m.tool_calls || [],
          })),
        )
        o.orders.forEach((ord) => ensureOrderStream(ord))
      })
      .catch(() => {})
    return () => {
      Object.values(orderStreamsRef.current).forEach((unsub) => unsub())
      orderStreamsRef.current = {}
    }
  }, [user?.id])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, sending])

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
        // Push live status update into chat (G3)!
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

  async function sendMessage(text: string, opts?: { confirmHighValue?: boolean }) {
    const trimmed = text.trim()
    if (!trimmed || sending) return
    setInput('')
    setSending(true)

    const userMsg: ChatMsg = { id: `u-${Date.now()}`, role: 'user', content: trimmed, toolCalls: [] }
    const asstId = `a-${Date.now() + 1}`
    const asstMsg: ChatMsg = { id: asstId, role: 'assistant', content: '', toolCalls: [], streaming: true }
    setMessages((prev) => [...prev, userMsg, asstMsg])

    try {
      await streamChat(trimmed, {
        confirmHighValue: opts?.confirmHighValue,
        onEvent: (ev, data) => {
          if (ev === 'tool_result') {
            setMessages((prev) =>
              prev.map((m) => (m.id === asstId ? { ...m, toolCalls: [...m.toolCalls, data] } : m)),
            )
          } else if (ev === 'token') {
            setMessages((prev) =>
              prev.map((m) => (m.id === asstId ? { ...m, content: m.content + data.text } : m)),
            )
          } else if (ev === 'cart_update') {
            setCart(data)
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

  async function handleConfirmPreview(preview: OrderPreview) {
    setSending(true)
    try {
      const placed = await api.placeOrder(preview.confirmation_id, preview.requires_second_confirmation)
      setOrders((prev) => [placed, ...prev.filter((o) => o.order_id !== placed.order_id)])
      setCart(await api.cart())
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
  }

  function handleLogout() {
    setStoredToken(null)
    setUser(null)
    setMessages([])
    setCart(null)
    setOrders([])
  }

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FFFBF7] text-slate-500 text-sm">
        Loading Twiggy Genie...
      </div>
    )
  }

  if (!user) {
    return <AuthScreen onAuthed={(u) => setUser(u)} />
  }

  return (
    <div className="h-screen flex flex-col bg-[#FFFBF7] overflow-hidden">
      {/* Header */}
      <header className="h-14 shrink-0 bg-white border-b border-slate-200 px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-orange-500 to-orange-600 text-white flex items-center justify-center shadow-sm">
            <UtensilsCrossed className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="font-extrabold text-sm text-slate-900 leading-none">
              Twiggy <span className="text-orange-600">Genie</span>
            </div>
            <div className="text-[10px] text-slate-500 font-medium mt-0.5 truncate">
              MCP Streamable HTTP · Guardrails in Code
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowProfile(true)}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-semibold transition"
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
            <UserCog className="w-3.5 h-3.5 ml-0.5 opacity-60" />
          </button>

          <button
            onClick={() => setShowMcp(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition"
          >
            <Terminal className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">MCP Connect</span>
          </button>

          <button
            onClick={handleResetChat}
            className="p-2 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            title="Clear chat history"
          >
            <Trash2 className="w-4 h-4" />
          </button>

          <button
            onClick={handleLogout}
            className="p-2 rounded-full text-slate-400 hover:text-red-600 hover:bg-red-50"
            title="Log out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex-1 grid lg:grid-cols-[1fr_390px] min-h-0">
        {/* Chat Column */}
        <main className="flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto px-4 md:px-8 py-6 space-y-5">
            {messages.length === 0 && (
              <div className="max-w-xl mx-auto py-8 text-center">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-100 text-orange-800 text-xs font-bold mb-4">
                  <Sparkles className="w-3.5 h-3.5" />
                  {suggestions?.meal_slot || 'Ready to order'} in {user.city}
                </div>
                <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight">
                  What are you craving today, {user.name.split(' ')[0]}?
                </h2>
                <p className="text-sm text-slate-500 mt-2">
                  Try English or Hinglish. Every dish is filtered against your{' '}
                  <strong className="text-slate-700">{user.diet}</strong> diet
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
            )}

            {messages.map((m) => (
              <div
                key={m.id}
                className={`max-w-2xl mx-auto flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[90%] sm:max-w-[82%] ${
                    m.role === 'user'
                      ? 'bg-orange-600 text-white rounded-2xl rounded-br-sm px-4 py-2.5 text-sm shadow-sm'
                      : 'w-full'
                  }`}
                >
                  {m.role === 'assistant' && <ToolTraceCard calls={m.toolCalls} />}
                  {m.role === 'assistant' ? (
                    <div className="bg-white border border-slate-200 rounded-2xl rounded-bl-sm px-4 py-3 text-sm text-slate-800 shadow-sm whitespace-pre-line leading-relaxed">
                      {m.content ? renderSimpleMarkdown(m.content) : m.streaming ? 'Thinking...' : ''}
                      {m.preview && (
                        <OrderPreviewCard
                          preview={m.preview}
                          onConfirm={handleConfirmPreview}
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
                    <span>{m.content}</span>
                  )}
                </div>
              </div>
            ))}
            <div ref={bottomRef} />
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              sendMessage(input)
            }}
            className="shrink-0 bg-white border-t border-slate-200 p-3 md:px-8"
          >
            <div className="max-w-2xl mx-auto flex items-center gap-2">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={sending}
                placeholder='Ask Genie: "spicy veg under ₹300", "make it two", or "thoda kam spicy"...'
                className="flex-1 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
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
            setCart(await api.cart())
            setSuggestions(await api.suggestions())
          }}
        />
      )}
      {showMcp && <McpModal onClose={() => setShowMcp(false)} />}
    </div>
  )
}
