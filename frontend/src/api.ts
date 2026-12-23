import type {
  CartState,
  ChatLanguage,
  DiscoveryAction,
  DiscoveryHome,
  Dish,
  ExploreResult,
  GroupOrderView,
  ImageCreditsResponse,
  OrderPreview,
  OrderRecord,
  Restaurant,
  SuggestionsPayload,
  UserProfile,
} from './types'

export const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') || ''

export function getStoredToken(): string | null {
  return localStorage.getItem('twiggy_token')
}

export function setStoredToken(token: string | null) {
  if (token) localStorage.setItem('twiggy_token', token)
  else localStorage.removeItem('twiggy_token')
}

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken()
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  }
  if (token) headers.Authorization = `Bearer ${token}`
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const detail = data?.detail
    const msg =
      typeof detail === 'string'
        ? detail
        : detail?.message || data?.message || `Request failed (${res.status})`
    const err = new Error(msg) as Error & { code?: string; detail?: unknown }
    err.code = detail?.error_code
    err.detail = detail
    throw err
  }
  return data as T
}

export const api = {
  signup: (payload: {
    email: string
    password: string
    name: string
    city: string
    address?: string
    diet: string
    allergens: string[]
    budget: number
  }) => apiFetch<{ token: string; user: UserProfile }>('/api/auth/signup', { method: 'POST', body: JSON.stringify(payload) }),

  login: (email: string, password: string) =>
    apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  me: () => apiFetch<UserProfile>('/api/auth/me'),

  updateMe: (payload: Partial<Pick<UserProfile, 'name' | 'city' | 'address' | 'diet' | 'allergens' | 'budget'>>) =>
    apiFetch<UserProfile>('/api/auth/me', { method: 'PUT', body: JSON.stringify(payload) }),

  suggestions: () => apiFetch<SuggestionsPayload>('/api/suggestions'),

  discoveryHome: (opts: { action?: DiscoveryAction | null; exclude?: string[]; seed?: number; lang?: ChatLanguage } = {}) => {
    const qs = new URLSearchParams()
    if (opts.action) qs.set('action', opts.action)
    if (opts.exclude?.length) qs.set('exclude', opts.exclude.join(','))
    if (opts.seed) qs.set('seed', String(opts.seed))
    if (opts.lang) qs.set('lang', opts.lang)
    const q = qs.toString()
    return apiFetch<DiscoveryHome>(`/api/discovery/home${q ? `?${q}` : ''}`)
  },

  discoveryExplore: (category: string, dish_id: string | null, language: ChatLanguage) =>
    apiFetch<ExploreResult>('/api/discovery/explore', {
      method: 'POST',
      body: JSON.stringify({ category, dish_id, language }),
    }),

  discoveryCredits: () => apiFetch<ImageCreditsResponse>('/api/discovery/credits'),

  history: () =>
    apiFetch<{ messages: Array<{ id: number; role: 'user' | 'assistant'; content: string; tool_calls: any[] }> }>(
      '/api/chat/history',
    ),

  clearHistory: () => apiFetch<{ cleared: boolean }>('/api/chat/history', { method: 'DELETE' }),

  cart: () => apiFetch<CartState>('/api/cart'),

  addCartItem: (dish_id: string, quantity = 1) =>
    apiFetch<CartState>('/api/cart/items', { method: 'POST', body: JSON.stringify({ dish_id, quantity }) }),

  updateCartItem: (dish_id: string, quantity: number) =>
    apiFetch<CartState>(`/api/cart/items/${dish_id}`, { method: 'PATCH', body: JSON.stringify({ quantity }) }),

  clearCart: () => apiFetch<CartState>('/api/cart', { method: 'DELETE' }),

  previewOrder: () => apiFetch<OrderPreview>('/api/orders/preview', { method: 'POST' }),

  placeOrder: (confirmation_id: string, confirm_high_value = false) =>
    apiFetch<OrderRecord>('/api/orders', {
      method: 'POST',
      body: JSON.stringify({ confirmation_id, confirm_high_value }),
    }),

  orders: () => apiFetch<{ orders: OrderRecord[] }>('/api/orders'),

  cancelOrder: (order_id: string) => apiFetch<OrderRecord>(`/api/orders/${order_id}/cancel`, { method: 'POST' }),

  restaurants: (params: Record<string, string>) => {
    const qs = new URLSearchParams(params).toString()
    return apiFetch<{ restaurants: Restaurant[]; count: number }>(`/api/restaurants${qs ? `?${qs}` : ''}`)
  },

  menu: (restaurant_id: string, includeUnsafe = true) =>
    apiFetch<{ restaurant: Restaurant; dishes: Dish[]; filtered_out_unsafe_count: number }>(
      `/api/restaurants/${restaurant_id}/menu?include_unsafe=${includeUnsafe}`,
    ),

  transcribeVoice: async (blob: Blob, filename = 'clip.webm') => {
    const token = getStoredToken()
    const form = new FormData()
    form.append('file', blob, filename)
    const res = await fetch(`${API_BASE}/api/voice/transcribe`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: form,
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      const err = new Error(data?.detail || `Transcription failed (${res.status})`) as Error & { status?: number }
      err.status = res.status
      throw err
    }
    return data as { text: string; provider: string }
  },

  createGroup: (restaurant_id?: string | null) =>
    apiFetch<GroupOrderView>('/api/groups', {
      method: 'POST',
      body: JSON.stringify({ restaurant_id: restaurant_id || null }),
    }),

  myGroups: () => apiFetch<{ groups: GroupOrderView[] }>('/api/groups'),

  getGroup: (code: string) => apiFetch<GroupOrderView>(`/api/groups/${code}`),

  groupRestaurants: (code: string) =>
    apiFetch<{ restaurants: Array<{ id: string; name: string; cuisine: string; rating: number; city: string; is_open: boolean }> }>(
      `/api/groups/${code}/restaurants`,
    ),

  groupMenu: (code: string, restaurant_id: string, diet: string, allergens: string[]) =>
    apiFetch<{ restaurant: any; dishes: Dish[] }>(
      `/api/groups/${code}/menu/${restaurant_id}?diet=${encodeURIComponent(diet)}&allergens=${encodeURIComponent(allergens.join(','))}`,
    ),

  addGroupItem: (
    code: string,
    payload: {
      participant_name: string
      participant_diet: string
      participant_allergens: string[]
      dish_id: string
      quantity?: number
    },
  ) =>
    apiFetch<GroupOrderView & { added_item_id?: number; edit_token?: string }>(`/api/groups/${code}/items`, {
      method: 'POST',
      body: JSON.stringify({ ...payload, quantity: payload.quantity ?? 1 }),
    }),

  removeGroupItem: (code: string, itemId: number, editToken?: string) =>
    apiFetch<GroupOrderView>(
      `/api/groups/${code}/items/${itemId}${editToken ? `?edit_token=${encodeURIComponent(editToken)}` : ''}`,
      { method: 'DELETE' },
    ),

  checkoutGroup: (code: string) =>
    apiFetch<OrderPreview & { group_code: string; cross_member_warnings?: string[] }>(
      `/api/groups/${code}/checkout`,
      { method: 'POST' },
    ),

  placeGroupOrder: (code: string, confirmation_id: string, confirm_high_value = false) =>
    apiFetch<OrderRecord>(`/api/groups/${code}/place`, {
      method: 'POST',
      body: JSON.stringify({ confirmation_id, confirm_high_value }),
    }),
}

export async function streamChat(
  message: string,
  opts: {
    confirmHighValue?: boolean
    language?: ChatLanguage
    onEvent: (event: string, data: any) => void
  },
) {
  const token = getStoredToken()
  const res = await fetch(`${API_BASE}/api/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      message,
      confirm_high_value: Boolean(opts.confirmHighValue),
      language: opts.language || 'auto',
    }),
  })
  if (!res.ok || !res.body) {
    throw new Error(`Chat failed (${res.status})`)
  }
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const blocks = buffer.split('\n\n')
    buffer = blocks.pop() || ''
    for (const block of blocks) {
      let ev = 'message'
      let dataStr = ''
      for (const line of block.split('\n')) {
        if (line.startsWith('event:')) ev = line.slice(6).trim()
        else if (line.startsWith('data:')) dataStr += line.slice(5).trim()
      }
      if (dataStr) {
        try {
          opts.onEvent(ev, JSON.parse(dataStr))
        } catch {
          // ignore malformed keepalive
        }
      }
    }
  }
}

export function subscribeGroupStream(
  code: string,
  onEvent: (event: string, data: GroupOrderView) => void,
): () => void {
  const controller = new AbortController()
  ;(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/groups/${code}/stream`, { signal: controller.signal })
      if (!res.ok || !res.body) return
      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const blocks = buffer.split('\n\n')
        buffer = blocks.pop() || ''
        for (const block of blocks) {
          let ev = 'message'
          let dataStr = ''
          for (const line of block.split('\n')) {
            if (line.startsWith('event:')) ev = line.slice(6).trim()
            else if (line.startsWith('data:')) dataStr += line.slice(5).trim()
          }
          if (dataStr) {
            try {
              onEvent(ev, JSON.parse(dataStr))
            } catch {
              // ignore keepalive
            }
          }
        }
      }
    } catch {
      // aborted
    }
  })()
  return () => controller.abort()
}

export function subscribeOrderStream(
  orderId: string,
  onEvent: (event: string, data: any) => void,
): () => void {
  const token = getStoredToken()
  const controller = new AbortController()
  ;(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/orders/${orderId}/stream`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: controller.signal,
      })
      if (!res.ok || !res.body) return
      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const blocks = buffer.split('\n\n')
        buffer = blocks.pop() || ''
        for (const block of blocks) {
          let ev = 'message'
          let dataStr = ''
          for (const line of block.split('\n')) {
            if (line.startsWith('event:')) ev = line.slice(6).trim()
            else if (line.startsWith('data:')) dataStr += line.slice(5).trim()
          }
          if (dataStr) {
            try {
              onEvent(ev, JSON.parse(dataStr))
            } catch {
              // ignore
            }
          }
        }
      }
    } catch {
      // aborted
    }
  })()
  return () => controller.abort()
}
