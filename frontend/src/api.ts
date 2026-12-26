import type {
  CartState,
  ChatLanguage,
  DiscoveryAction,
  DiscoveryHome,
  DiscoveryMenuPreview,
  Dish,
  ExploreResult,
  GroupOrderView,
  ImageCreditsResponse,
  OrderPreview,
  OrderRecord,
  Restaurant,
  RestaurantComparisonData,
  RestaurantResults,
  RestaurantSortMode,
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

export type ApiErrorKind = 'auth' | 'validation' | 'unavailable' | 'timeout' | 'network' | 'http'

export class ApiError extends Error {
  code?: string
  detail?: unknown
  status?: number
  kind: ApiErrorKind

  constructor(
    message: string,
    opts: { code?: string; detail?: unknown; status?: number; kind: ApiErrorKind },
  ) {
    super(message)
    this.name = 'ApiError'
    this.code = opts.code
    this.detail = opts.detail
    this.status = opts.status
    this.kind = opts.kind
  }
}

const TRANSIENT_STATUSES = new Set([502, 503, 504])
const SAFE_RETRY_METHODS = new Set(['GET', 'HEAD'])
const DEFAULT_TIMEOUT_MS = 15000

function friendlyNetworkMessage(kind: ApiErrorKind, status?: number): string {
  if (kind === 'timeout') {
    return 'The server is taking longer than expected (it may be waking up). Please wait a moment and retry.'
  }
  if (kind === 'unavailable') {
    return `The server is temporarily unavailable${status ? ` (${status})` : ''} — it may be waking up. Please retry in a few seconds.`
  }
  return 'Could not reach the server right now. It may be waking up from idle sleep — please wait a moment and retry.'
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController()
  const outerSignal = init.signal
  const onOuterAbort = () => controller.abort()
  if (outerSignal) {
    if (outerSignal.aborted) controller.abort()
    else outerSignal.addEventListener('abort', onOuterAbort, { once: true })
  }
  const timer = setTimeout(() => controller.abort('timeout'), timeoutMs)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } catch (err: any) {
    if (outerSignal?.aborted) throw err
    const timedOut = controller.signal.aborted
    throw new ApiError(
      friendlyNetworkMessage(timedOut ? 'timeout' : 'network'),
      { kind: timedOut ? 'timeout' : 'network' },
    )
  } finally {
    clearTimeout(timer)
    if (outerSignal) outerSignal.removeEventListener('abort', onOuterAbort)
  }
}

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken()
  const method = (options.method || 'GET').toUpperCase()
  const canRetry = SAFE_RETRY_METHODS.has(method)
  const maxAttempts = canRetry ? 3 : 1
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  }
  if (token) headers.Authorization = `Bearer ${token}`

  let lastErr: unknown = null
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetchWithTimeout(`${API_BASE}${path}`, { ...options, headers })
      if (TRANSIENT_STATUSES.has(res.status)) {
        const err = new ApiError(friendlyNetworkMessage('unavailable', res.status), {
          status: res.status,
          kind: 'unavailable',
        })
        if (attempt < maxAttempts) {
          await sleep(400 * Math.pow(2, attempt - 1))
          continue
        }
        throw err
      }
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        const detail = data?.detail
        const msg =
          typeof detail === 'string'
            ? detail
            : detail?.message || data?.message || `Request failed (${res.status})`
        const kind: ApiErrorKind =
          res.status === 401 || res.status === 403
            ? 'auth'
            : res.status === 400 || res.status === 422
              ? 'validation'
              : 'http'
        throw new ApiError(msg, {
          code: detail?.error_code,
          detail,
          status: res.status,
          kind,
        })
      }
      return data as T
    } catch (err: any) {
      lastErr = err
      if (err?.name === 'AbortError') throw err
      const retryable = err instanceof ApiError && (err.kind === 'unavailable' || err.kind === 'network' || err.kind === 'timeout')
      if (canRetry && retryable && attempt < maxAttempts) {
        await sleep(400 * Math.pow(2, attempt - 1))
        continue
      }
      throw err
    }
  }
  throw lastErr instanceof Error ? lastErr : new ApiError(friendlyNetworkMessage('network'), { kind: 'network' })
}

/** Lightweight single health check for cold-start detection (bounded retry, no continuous polling). */
export async function checkBackendHealth(opts: { maxAttempts?: number; timeoutMs?: number; signal?: AbortSignal } = {}): Promise<boolean> {
  const maxAttempts = opts.maxAttempts ?? 3
  const timeoutMs = opts.timeoutMs ?? 12000
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetchWithTimeout(
        `${API_BASE}/health`,
        { method: 'GET', cache: 'no-store', signal: opts.signal },
        timeoutMs,
      )
      if (res.ok) return true
      if (!TRANSIENT_STATUSES.has(res.status)) return false
    } catch (err: any) {
      if (opts.signal?.aborted || err?.name === 'AbortError') return false
    }
    if (attempt < maxAttempts) {
      await sleep(750 * Math.pow(2, attempt - 1))
    }
  }
  return false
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

  searchRestaurantsV2: (
    payload: {
      query?: string
      category?: string
      mode?: 'food' | 'restaurant'
      sort?: RestaurantSortMode
      min_rating?: number | null
      max_total_price?: number | null
      max_eta_minutes?: number | null
      veg_only?: boolean
      jain_only?: boolean
      lat?: number | null
      lng?: number | null
      location_approved?: boolean
    },
    signal?: AbortSignal,
  ) =>
    apiFetch<RestaurantResults>('/api/discovery/restaurants', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    }),

  updateResultSet: (
    resultSetId: string,
    payload: {
      sort?: RestaurantSortMode
      min_rating?: number | null
      max_total_price?: number | null
      max_eta_minutes?: number | null
      veg_only?: boolean
      jain_only?: boolean
      clear_filters?: boolean
      lat?: number | null
      lng?: number | null
      location_approved?: boolean
    },
    signal?: AbortSignal,
  ) =>
    apiFetch<RestaurantResults>(`/api/discovery/results/${encodeURIComponent(resultSetId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
      signal,
    }),

  compareRestaurants: (
    payload: { result_set_id?: string | null; indices?: number[]; restaurant_ids?: string[] },
    signal?: AbortSignal,
  ) =>
    apiFetch<RestaurantComparisonData>('/api/discovery/compare', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    }),

  discoveryMenu: (restaurantId: string, signal?: AbortSignal) =>
    apiFetch<DiscoveryMenuPreview>(`/api/discovery/restaurants/${encodeURIComponent(restaurantId)}/menu`, {
      signal,
    }),

  history: () =>
    apiFetch<{
      messages: Array<{
        id: number
        role: 'user' | 'assistant'
        content: string
        tool_calls: any[]
        presentation?: {
          restaurant_results?: RestaurantResults | null
          restaurant_comparison?: RestaurantComparisonData | null
          meal_combo?: any | null
          cart_summary?: any | null
          mode?: string
          latency_ms?: number
        } | null
      }>
    }>('/api/chat/history'),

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
    requestId?: string
    onEvent: (event: string, data: any) => void
  },
) {
  const token = getStoredToken()
  const controller = new AbortController()
  // Idle timeout, reset by each SSE chunk (including server heartbeats).
  let timer: ReturnType<typeof setTimeout>
  const resetTimeout = () => {
    clearTimeout(timer)
    timer = setTimeout(() => controller.abort(), 90000)
  }
  resetTimeout()
  try {
    const res = await fetch(`${API_BASE}/api/chat`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        message,
        request_id: opts.requestId,
        confirm_high_value: Boolean(opts.confirmHighValue),
        language: opts.language || 'auto',
      }),
    })
    if (!res.ok || !res.body) throw new Error(`Chat failed (HTTP ${res.status})`)
    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let completed = false
    try {
      while (!completed) {
        const { done, value } = await reader.read()
        if (done) break
        resetTimeout()
        buffer += decoder.decode(value, { stream: true })
        const blocks = buffer.split(/\r?\n\r?\n/)
        buffer = blocks.pop() || ''
        for (const block of blocks) {
          let ev = 'message'
          const lines: string[] = []
          for (const line of block.split(/\r?\n/)) {
            if (line.startsWith('event:')) ev = line.slice(6).trim()
            else if (line.startsWith('data:')) lines.push(line.slice(5).trimStart())
          }
          if (!lines.length) continue
          const data = JSON.parse(lines.join('\n'))
          if (ev === 'error') throw new Error(data.message || 'Chat failed')
          opts.onEvent(ev, data)
          if (ev === 'done') completed = true
        }
      }
      if (!completed) throw new Error('Chat connection ended before completion')
    } finally {
      if (!completed) {
        await reader.cancel().catch(() => {})
      }
    }
  } catch (err) {
    if (controller.signal.aborted) throw new Error('Chat connection timed out')
    throw err
  } finally {
    clearTimeout(timer!)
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
