/**
 * Deterministic read-only catalogue preview engine for the public landing page.
 * Filters strictly against verified records in demoCatalog.ts (no fake dishes,
 * no fake prices/ETAs, no fabricated LLM/tool events, no cart mutations).
 */
import {
  SHOWCASE_CATALOG,
  SHOWCASE_DELIVERY_FEE,
  SHOWCASE_FREE_DELIVERY_THRESHOLD,
} from '../data/demoCatalog.ts'
import type { ShowcaseDish } from '../data/demoCatalog.ts'

export type PreviewSort = 'best' | 'fastest' | 'cheapest' | 'rating'
export type PreviewDiet = 'veg' | 'jain' | 'egg' | 'nonveg'
export type PreviewSpice = 'spicy' | 'mild'

export interface ExtractedPreferences {
  diet?: PreviewDiet
  maxTotal?: number
  spice?: PreviewSpice
  cuisine?: string
  keyword?: string
  excludeAllergens: string[]
  sortBy: PreviewSort
  forTwo: boolean
}

export interface PreviewTurnResult {
  reply: string
  preferences: ExtractedPreferences
  results: ShowcaseDish[]
  /** For "meal for two", transparent bundle pricing based on real dish prices */
  pairSummary?: {
    itemNames: string[]
    subtotal: number
    deliveryFee: number
    total: number
    freeDeliveryUnlocked: boolean
    restaurantName: string
    etaMinutes: number
  }
  highlightedDishId?: string
  isEmpty: boolean
}

const CUISINE_KEYWORDS: Array<{ terms: string[]; cuisine: string }> = [
  { terms: ['south indian', 'dosa', 'idli', 'vada', 'upma'], cuisine: 'South Indian' },
  { terms: ['north indian', 'paneer', 'chole', 'dal', 'paratha', 'rogan'], cuisine: 'North Indian' },
  { terms: ['biryani', 'dum'], cuisine: 'Biryani' },
  { terms: ['street food', 'chaat', 'vada pav', 'pav bhaji', 'pani puri', 'bhel', 'dabeli'], cuisine: 'Street Food' },
  { terms: ['chinese', 'noodles', 'manchurian', 'schezwan', 'hakka'], cuisine: 'Chinese' },
  { terms: ['dessert', 'sweet', 'gulab jamun', 'rasmalai', 'brownie', 'custard', 'chikki'], cuisine: 'Desserts' },
  { terms: ['healthy', 'salad', 'quinoa', 'sprouts', 'khichdi'], cuisine: 'Healthy' },
  { terms: ['seafood', 'fish', 'prawn', 'crab'], cuisine: 'Seafood' },
]

const DISH_KEYWORDS = [
  'biryani', 'dosa', 'paneer', 'chole', 'dal', 'idli', 'vada', 'pav bhaji',
  'noodles', 'rice', 'salad', 'khichdi', 'brownie', 'rasmalai', 'gulab jamun',
  'fish', 'prawn', 'chicken', 'mutton', 'egg',
]

const ALLERGENS = ['peanut', 'dairy', 'gluten', 'shellfish', 'soy', 'tree_nut', 'egg']

export const DEFAULT_PREFERENCES: ExtractedPreferences = {
  excludeAllergens: [],
  sortBy: 'best',
  forTwo: false,
}

export const SHOWCASE_SUGGESTED_PROMPTS = [
  'Find spicy vegetarian food under ₹300.',
  'Which option arrives fastest?',
  'Show me Jain-friendly meals.',
  'Find something cheaper.',
  'Suggest a meal for two.',
]

export function parsePreviewPreferences(
  rawQuery: string,
  prev?: ExtractedPreferences | null,
  prevResults?: ShowcaseDish[],
): ExtractedPreferences {
  const q = rawQuery.toLowerCase().trim()
  const isFollowUpCheaper = /\b(cheaper|less expensive|lower price|budget friendly|save money)\b/.test(q)
  const isFollowUpFastest = /\b(fastest|quickest|soonest|least time|arrives? fastest|express)\b/.test(q)
  const isFollowUpBetterRated = /\b(highest rated|best rated|top rated)\b/.test(q)
  const isMealForTwo = /\b(for two|for 2|2 people|two people|couple|share)\b/.test(q)
  const isFollowUp = isFollowUpCheaper || isFollowUpFastest || isFollowUpBetterRated || /\b(which one|those|these|instead)\b/.test(q)

  const base: ExtractedPreferences = isFollowUp && prev
    ? { ...prev, excludeAllergens: [...prev.excludeAllergens] }
    : { ...DEFAULT_PREFERENCES, excludeAllergens: [] }

  // Diet extraction
  if (/\bjain\b/.test(q)) {
    base.diet = 'jain'
  } else if (/\b(non[- ]?veg|meat|chicken|mutton|fish|prawn|seafood|crab)\b/.test(q)) {
    base.diet = 'nonveg'
  } else if (/\begg\b/.test(q) && !/\bno egg|without egg|egg[- ]?free\b/.test(q)) {
    base.diet = 'egg'
  } else if (/\b(veg|vegetarian|veggie)\b/.test(q)) {
    base.diet = 'veg'
  }

  // Spice extraction
  if (/\b(less spicy|mild|not spicy|low spice|kam spicy)\b/.test(q)) {
    base.spice = 'mild'
  } else if (/\b(spicy|hot|teekha|fiery|masaledar)\b/.test(q)) {
    base.spice = 'spicy'
  }

  // Explicit budget extraction
  const budgetMatch = q.match(/(?:under|below|less than|within|max|upto|up to|<=?)\s*(?:₹|rs\.?|inr)?\s*(\d{2,4})/)
    || q.match(/(?:₹|rs\.?\s*)(\d{2,4})/)
  if (budgetMatch) {
    const parsed = Number(budgetMatch[1])
    if (Number.isFinite(parsed) && parsed >= 50 && parsed <= 5000) {
      base.maxTotal = parsed
    }
  } else if (isFollowUpCheaper && prevResults && prevResults.length > 0) {
    const currentMin = Math.min(...prevResults.map((r) => r.total))
    const currentMax = Math.max(...prevResults.map((r) => r.total))
    const targetCap = currentMax > currentMin ? currentMax - 1 : currentMin - 1
    base.maxTotal = Math.max(1, targetCap)
    base.sortBy = 'cheapest'
  } else if (isFollowUpCheaper) {
    base.sortBy = 'cheapest'
  }

  // Allergen exclusions
  for (const a of ALLERGENS) {
    const token = a.replace('_', '[ _]?')
    const re = new RegExp(`\\b(no|without|avoid|free of)\\s+${token}s?\\b|\\b${token}[- ]?free\\b`)
    if (re.test(q) && !base.excludeAllergens.includes(a)) {
      base.excludeAllergens.push(a)
    }
  }

  // Cuisine / keyword detection
  if (!isFollowUp) {
    for (const entry of CUISINE_KEYWORDS) {
      if (entry.terms.some((t) => q.includes(t))) {
        base.cuisine = entry.cuisine
        break
      }
    }
    for (const kw of DISH_KEYWORDS) {
      if (q.includes(kw)) {
        base.keyword = kw
        break
      }
    }
  }

  // Delivery / sorting intent
  if (isFollowUpFastest) {
    base.sortBy = 'fastest'
  } else if (isFollowUpBetterRated) {
    base.sortBy = 'rating'
  } else if (isFollowUpCheaper) {
    base.sortBy = 'cheapest'
  }

  // Meal for two
  if (isMealForTwo) {
    base.forTwo = true
    if (!budgetMatch && !base.maxTotal) {
      base.maxTotal = 750
    }
  }

  return base
}

export function filterAndRankCatalog(
  prefs: ExtractedPreferences,
  catalog: ShowcaseDish[] = SHOWCASE_CATALOG,
): ShowcaseDish[] {
  let items = catalog.filter((d) => {
    if (prefs.diet === 'jain' && !d.jainFriendly) return false
    if (prefs.diet === 'veg' && d.vegType !== 'veg') return false
    if (prefs.diet === 'egg' && d.vegType !== 'egg' && d.vegType !== 'veg') return false
    if (prefs.diet === 'nonveg' && d.vegType !== 'nonveg') return false

    if (prefs.spice === 'spicy' && d.spiceLevel < 3) return false
    if (prefs.spice === 'mild' && d.spiceLevel > 2) return false

    if (prefs.excludeAllergens.some((a) => d.allergens.includes(a))) return false

    if (!prefs.forTwo && prefs.maxTotal !== undefined && d.total > prefs.maxTotal) return false

    if (prefs.cuisine && prefs.keyword) {
      const nameHit = d.name.toLowerCase().includes(prefs.keyword)
      const cuisineHit = d.cuisine.toLowerCase() === prefs.cuisine.toLowerCase()
      if (!nameHit && !cuisineHit) return false
    } else if (prefs.cuisine) {
      if (d.cuisine.toLowerCase() !== prefs.cuisine.toLowerCase()) return false
    } else if (prefs.keyword) {
      if (!d.name.toLowerCase().includes(prefs.keyword)) return false
    }

    return true
  })

  // Sort strictly using verified catalogue fields
  items = [...items].sort((a, b) => {
    if (prefs.sortBy === 'fastest') {
      return a.etaMinutes - b.etaMinutes || b.dishRating - a.dishRating || a.total - b.total
    }
    if (prefs.sortBy === 'cheapest') {
      return a.total - b.total || a.etaMinutes - b.etaMinutes || b.dishRating - a.dishRating
    }
    if (prefs.sortBy === 'rating') {
      return b.dishRating - a.dishRating || b.restaurantRating - a.restaurantRating || a.etaMinutes - b.etaMinutes
    }
    // Best match: balance dish rating, restaurant rating, and speed
    return (
      b.dishRating + b.restaurantRating * 0.5 - (a.dishRating + a.restaurantRating * 0.5) ||
      a.etaMinutes - b.etaMinutes
    )
  })

  return items
}

export function runPreviewQuery(
  rawQuery: string,
  prevPrefs?: ExtractedPreferences | null,
  prevResults?: ShowcaseDish[],
  catalog: ShowcaseDish[] = SHOWCASE_CATALOG,
): PreviewTurnResult {
  const prefs = parsePreviewPreferences(rawQuery, prevPrefs, prevResults)
  return buildResultFromPreferences(prefs, rawQuery, catalog)
}

export function buildResultFromPreferences(
  prefs: ExtractedPreferences,
  rawQuery = '',
  catalog: ShowcaseDish[] = SHOWCASE_CATALOG,
): PreviewTurnResult {
  const q = rawQuery.toLowerCase()
  const filtered = filterAndRankCatalog(prefs, catalog)

  // Meal-for-two real calculation (pair of two eligible dishes, prefer same restaurant else two top picks)
  let pairSummary: PreviewTurnResult['pairSummary'] | undefined
  if (prefs.forTwo && filtered.length >= 1) {
    let pair: [ShowcaseDish, ShowcaseDish] | null = null
    // Prefer two real dishes from the same open restaurant (realistic single delivery fee)
    const byRest = new Map<string, ShowcaseDish[]>()
    for (const d of filtered) {
      const list = byRest.get(d.restaurantId) || []
      list.push(d)
      byRest.set(d.restaurantId, list)
    }
    for (const list of byRest.values()) {
      if (list.length >= 2) {
        const sub = list[0].price + list[1].price
        const fee = sub >= SHOWCASE_FREE_DELIVERY_THRESHOLD ? 0 : SHOWCASE_DELIVERY_FEE
        if (prefs.maxTotal === undefined || sub + fee <= prefs.maxTotal) {
          pair = [list[0], list[1]]
          break
        }
      }
    }
    if (!pair) {
      const first = filtered[0]
      const sub = first.price * 2
      const fee = sub >= SHOWCASE_FREE_DELIVERY_THRESHOLD ? 0 : SHOWCASE_DELIVERY_FEE
      if (prefs.maxTotal === undefined || sub + fee <= prefs.maxTotal) {
        pair = [first, first]
      }
    }
    if (pair) {
      const subtotal = pair[0].price + pair[1].price
      const fee = subtotal >= SHOWCASE_FREE_DELIVERY_THRESHOLD ? 0 : SHOWCASE_DELIVERY_FEE
      pairSummary = {
        itemNames: pair[0].dishId === pair[1].dishId ? [`2× ${pair[0].name}`] : [pair[0].name, pair[1].name],
        subtotal,
        deliveryFee: fee,
        total: subtotal + fee,
        freeDeliveryUnlocked: fee === 0,
        restaurantName: pair[0].restaurantName,
        etaMinutes: Math.max(pair[0].etaMinutes, pair[1].etaMinutes),
      }
      const displayList = pair[0].dishId === pair[1].dishId ? [pair[0]] : [pair[0], pair[1]]
      return {
        reply: `Here is a real catalogue meal for two from ${pairSummary.restaurantName}: ${pairSummary.itemNames.join(' + ')}. Subtotal ₹${subtotal} ${fee === 0 ? 'unlocks free delivery (≥ ₹499)' : `+ ₹${fee} delivery`} = ₹${pairSummary.total} (~${pairSummary.etaMinutes} min ETA).`,
        preferences: prefs,
        results: displayList,
        pairSummary,
        highlightedDishId: pair[0].dishId,
        isEmpty: false,
      }
    }
  }

  const shown = filtered.slice(0, 4)

  if (shown.length === 0) {
    const budgetNote = prefs.maxTotal ? ` under ₹${prefs.maxTotal} (incl. ₹${SHOWCASE_DELIVERY_FEE} delivery)` : ''
    return {
      reply: `No dishes in this compact preview slice match all of those constraints${budgetNote}. Try raising your budget, clearing a preference chip, or signing in to search all 3,000 dishes across 6 cities.`,
      preferences: prefs,
      results: [],
      isEmpty: true,
    }
  }

  const top = shown[0]
  let reply = `Found ${filtered.length} matching ${filtered.length === 1 ? 'dish' : 'dishes'} in the verified Bengaluru preview catalogue.`
  if (prefs.sortBy === 'fastest' || /\bfastest|quickest\b/.test(q)) {
    reply = `${top.name} from ${top.restaurantName} arrives fastest at ~${top.etaMinutes} min (${top.distanceKm.toFixed(1)} km approx., ₹${top.total} total incl. delivery).`
  } else if (prefs.sortBy === 'cheapest') {
    reply = `Here are the lowest-total matching options — starting with ${top.name} at ₹${top.total} (₹${top.price} + ₹${top.deliveryFee} delivery).`
  } else if (prefs.diet === 'jain') {
    reply = `Showing ${filtered.length} Jain-friendly ${filtered.length === 1 ? 'option' : 'options'} from open kitchens (jain_friendly verified in catalogue).`
  } else if (prefs.maxTotal !== undefined) {
    reply = `Showing ${filtered.length} open ${prefs.diet || ''} ${filtered.length === 1 ? 'option' : 'options'} under ₹${prefs.maxTotal} total (delivery fee included).`.replace(/\s+/g, ' ')
  }

  return {
    reply,
    preferences: prefs,
    results: shown,
    highlightedDishId: top.dishId,
    isEmpty: false,
  }
}
