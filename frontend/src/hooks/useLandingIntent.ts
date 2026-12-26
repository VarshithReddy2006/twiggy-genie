/**
 * Short-lived validated pending discovery intent stored when a visitor picks a dish
 * on the public landing page before signing in. Contains NO sensitive auth data.
 */
const KEY = 'twiggy_pending_discovery_intent'
const TTL_MS = 15 * 60 * 1000 // 15 min
const SAFE_CAT_RE = /^[a-z0-9:-]{1,60}$/

export interface PendingDiscoveryIntent {
  category: string
  displayName: string
  dishId?: string | null
  createdAt: number
}

export function savePendingIntent(category: string, displayName: string, dishId?: string | null): void {
  try {
    if (!SAFE_CAT_RE.test(category)) return
    const payload: PendingDiscoveryIntent = {
      category,
      displayName: displayName.slice(0, 80),
      dishId: dishId && /^[A-Za-z0-9]{1,16}$/.test(dishId) ? dishId : null,
      createdAt: Date.now(),
    }
    sessionStorage.setItem(KEY, JSON.stringify(payload))
  } catch {
    // ignore storage errors
  }
}

export function consumePendingIntent(): PendingDiscoveryIntent | null {
  try {
    const raw = sessionStorage.getItem(KEY)
    if (!raw) return null
    sessionStorage.removeItem(KEY)
    const parsed = JSON.parse(raw) as PendingDiscoveryIntent
    if (!parsed || typeof parsed.category !== 'string' || !SAFE_CAT_RE.test(parsed.category)) return null
    if (!parsed.createdAt || Date.now() - parsed.createdAt > TTL_MS) return null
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
