/**
 * Short-lived validated pending discovery intent / prompt stored when a visitor picks a dish
 * or asks Genie from the public landing page before signing in. Contains NO sensitive auth data.
 *
 * Security / safety policy: pending prompts are ALWAYS restored into the chat composer
 * for explicit user review and submission — never auto-executed.
 */
const KEY = 'twiggy_pending_discovery_intent'
const PROMPT_KEY = 'twiggy_pending_hero_prompt'
export const PENDING_TTL_MS = 15 * 60 * 1000 // 15 min
const MAX_CLOCK_SKEW_MS = 60 * 1000 // reject far-future forged timestamps
const SAFE_CAT_RE = /^[a-z0-9:-]{1,60}$/

export interface PendingDiscoveryIntent {
  category: string
  displayName: string
  dishId?: string | null
  createdAt: number
}

function getStorage(storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null) {
  if (storage !== undefined) return storage
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage : null
  } catch {
    return null
  }
}

export function sanitizePromptInput(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240)
}

export function savePendingIntent(category: string, displayName: string, dishId?: string | null): void {
  const store = getStorage()
  if (!store) return
  try {
    if (!SAFE_CAT_RE.test(category)) return
    const payload: PendingDiscoveryIntent = {
      category,
      displayName: displayName.slice(0, 80),
      dishId: dishId && /^[A-Za-z0-9]{1,16}$/.test(dishId) ? dishId : null,
      createdAt: Date.now(),
    }
    store.setItem(KEY, JSON.stringify(payload))
  } catch {
    // ignore storage errors
  }
}

export function clearPendingIntent(storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null): void {
  const store = getStorage(storage)
  try {
    store?.removeItem(KEY)
  } catch {
    // ignore storage errors
  }
}

export function consumePendingIntent(): PendingDiscoveryIntent | null {
  const store = getStorage()
  if (!store) return null
  try {
    const raw = store.getItem(KEY)
    if (!raw) return null
    store.removeItem(KEY)
    const parsed = JSON.parse(raw) as PendingDiscoveryIntent
    if (!parsed || typeof parsed.category !== 'string' || !SAFE_CAT_RE.test(parsed.category)) return null
    if (
      typeof parsed.createdAt !== 'number' ||
      !Number.isFinite(parsed.createdAt) ||
      Date.now() - parsed.createdAt > PENDING_TTL_MS ||
      parsed.createdAt > Date.now() + MAX_CLOCK_SKEW_MS
    ) {
      return null
    }
    return {
      category: parsed.category,
      displayName: String(parsed.displayName || parsed.category).slice(0, 80),
      dishId: parsed.dishId && /^[A-Za-z0-9]{1,16}$/.test(parsed.dishId) ? parsed.dishId : null,
      createdAt: parsed.createdAt,
    }
  } catch {
    return null
  }
}

export function savePendingPrompt(
  rawPrompt: unknown,
  opts?: { storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null; now?: number },
): string {
  const prompt = sanitizePromptInput(rawPrompt)
  if (!prompt) return ''
  const store = getStorage(opts?.storage)
  if (!store) return prompt
  try {
    const now = opts?.now ?? Date.now()
    store.setItem(PROMPT_KEY, JSON.stringify({ prompt, createdAt: now }))
  } catch {
    // ignore storage errors
  }
  return prompt
}

export function clearPendingPrompt(storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null): void {
  const store = getStorage(storage)
  try {
    store?.removeItem(PROMPT_KEY)
  } catch {
    // ignore storage errors
  }
}

/**
 * Non-destructive read of a valid pending prompt (e.g., to display a plain-text
 * preview banner on /login without consuming it before authentication succeeds).
 */
export function peekPendingPrompt(opts?: {
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null
  now?: number
}): string | null {
  const store = getStorage(opts?.storage)
  if (!store) return null
  try {
    const raw = store.getItem(PROMPT_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { prompt?: unknown; createdAt?: unknown }
    if (!parsed || typeof parsed !== 'object' || typeof parsed.prompt !== 'string') return null
    if (typeof parsed.createdAt !== 'number' || !Number.isFinite(parsed.createdAt)) return null
    const now = opts?.now ?? Date.now()
    if (now - parsed.createdAt > PENDING_TTL_MS || parsed.createdAt > now + MAX_CLOCK_SKEW_MS) {
      return null
    }
    const clean = sanitizePromptInput(parsed.prompt)
    return clean || null
  } catch {
    return null
  }
}

export function consumePendingPrompt(opts?: {
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null
  now?: number
}): string | null {
  const store = getStorage(opts?.storage)
  if (!store) return null
  try {
    const raw = store.getItem(PROMPT_KEY)
    if (!raw) return null
    // Always remove immediately so malformed/expired/replayed prompts never linger
    store.removeItem(PROMPT_KEY)
    const parsed = JSON.parse(raw) as { prompt?: unknown; createdAt?: unknown }
    if (!parsed || typeof parsed !== 'object' || typeof parsed.prompt !== 'string') return null
    if (typeof parsed.createdAt !== 'number' || !Number.isFinite(parsed.createdAt)) return null
    const now = opts?.now ?? Date.now()
    if (now - parsed.createdAt > PENDING_TTL_MS || parsed.createdAt > now + MAX_CLOCK_SKEW_MS) {
      return null
    }
    const clean = sanitizePromptInput(parsed.prompt)
    return clean || null
  } catch {
    return null
  }
}
