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
export type PreviewTurnMode = 'fresh' | 'follow-up' | 'validation-error'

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

export interface ParsedBudgetResult {
  hasBudgetExpression: boolean
  value?: number
  error?: string
  includesDeliveryHint?: boolean
}

export interface PreviewTurnResult {
  reply: string
  preferences: ExtractedPreferences
  results: ShowcaseDish[]
  mode: PreviewTurnMode
  validationError?: string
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

export interface SuggestedPromptItem {
  text: string
  kind: 'fresh' | 'follow-up'
  hint: string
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
  'fish', 'prawn', 'chicken', 'mutton', 'egg', 'upma',
]

const ALLERGENS = ['peanut', 'dairy', 'gluten', 'shellfish', 'soy', 'tree_nut', 'egg']

export const DEFAULT_PREFERENCES: ExtractedPreferences = {
  excludeAllergens: [],
  sortBy: 'best',
  forTwo: false,
}

export const SHOWCASE_SUGGESTED_PROMPT_ITEMS: SuggestedPromptItem[] = [
  { text: 'Find spicy vegetarian food under ₹300.', kind: 'fresh', hint: 'New search' },
  { text: 'Which option arrives fastest?', kind: 'follow-up', hint: 'Refines current' },
  { text: 'Show me Jain-friendly meals.', kind: 'fresh', hint: 'New search' },
  { text: 'Find something cheaper.', kind: 'follow-up', hint: 'Refines current' },
  { text: 'Suggest a meal for two.', kind: 'fresh', hint: 'New search' },
]

export const SHOWCASE_SUGGESTED_PROMPTS = SHOWCASE_SUGGESTED_PROMPT_ITEMS.map((item) => item.text)

export const MAX_SUPPORTED_BUDGET = 50000

const CURRENCY_OPT = '(?:₹|rs\\.?|inr)?'
const UNIT_OPT = '(?:rupees?|rs\\.?|inr|₹)?'
const DELIVERY_OPT = '(?:\\s*(?:total|incl\\.?|including)\\s*(?:delivery(?:\\s*fee)?|fees?)?)?'

/**
 * Extract and strictly validate explicit budget expressions.
 * Never silently discards valid low budgets (e.g. ₹0, ₹20, Rs 50).
 * Reports an explicit validation error for negative, malformed, or out-of-range values.
 */
export function extractBudgetConstraint(rawQuery: string): ParsedBudgetResult {
  const q = rawQuery.toLowerCase().trim()
  const includesDeliveryHint = /\b(incl\.?|including|with)\s+delivery\b/.test(q)

  // Detect invalid/negative explicit amounts first (e.g. "under -₹100", "under ₹-50", "budget -200")
  const negativeMatch = q.match(
    /(?:under|below|less than|within|max(?:imum)?|upto|up to|budget(?:\s+of|\s+is|\s*:)?|<=?)\s*(?:-\s*(?:₹|rs\.?|inr)?|(?:₹|rs\.?|inr)\s*-)\s*(\d+(?:\.\d+)?)/,
  ) || q.match(/(?:-\s*(?:₹|rs\.?|inr)\s*(\d+(?:\.\d+)?)|(?:₹|rs\.?|inr)\s*-\s*(\d+(?:\.\d+)?))/)
  if (negativeMatch) {
    return {
      hasBudgetExpression: true,
      error: 'Budget cannot be negative. Enter a non-negative amount in rupees (for example, under ₹300).',
      includesDeliveryHint,
    }
  }

  // Detect malformed budget phrasing where a non-numeric token follows budget keywords
  const malformedMatch = q.match(
    /\b(?:budget\s+(?:of|is|:)|max(?:imum)?\s+budget)\s+(?!₹|rs\.?|inr|\d)([a-z]+)/,
  )
  if (malformedMatch && !['under', 'below', 'around', 'about', 'friendly', 'friendly.'].includes(malformedMatch[1])) {
    return {
      hasBudgetExpression: true,
      error: 'Please enter a numeric budget in rupees (for example, budget of ₹250).',
      includesDeliveryHint,
    }
  }

  // 1) Prefix keywords: "under ₹20", "below Rs 50", "less than 100 rupees", "budget of 250", "under 300 including delivery"
  const prefixRe = new RegExp(
    `(?:\\b(?:under|below|less\\s+than|within|max(?:imum)?|up\\s*to|upto|not\\s+more\\s+than|budget(?:\\s+of|\\s+is|\\s*:)?)|<=?)\\s*${CURRENCY_OPT}\\s*(\\d+(?:\\.\\d+)?)\\s*${UNIT_OPT}${DELIVERY_OPT}`,
  )
  const prefixMatch = q.match(prefixRe)
  if (prefixMatch) {
    return validateParsedBudgetNumber(Number(prefixMatch[1]), includesDeliveryHint)
  }

  // 2) Suffix keywords: "₹300 maximum", "300 max", "300 rupees max", "250 rupees maximum"
  const suffixRe = new RegExp(
    `(?:₹|rs\\.?|inr)?\\s*(\\d+(?:\\.\\d+)?)\\s*${UNIT_OPT}\\s*(?:maximum|max|limit|cap|or\\s+less|total\\s+max)\\b`,
  )
  const suffixMatch = q.match(suffixRe)
  if (suffixMatch) {
    return validateParsedBudgetNumber(Number(suffixMatch[1]), includesDeliveryHint)
  }

  // 3) Standalone currency amount: "₹0", "₹20", "Rs 50", "100 rupees", "250 rs"
  const currencyMatch = q.match(/(?:₹|rs\.?|inr)\s*(\d+(?:\.\d+)?)/)
    || q.match(/(\d+(?:\.\d+)?)\s*(?:rupees?|rs\.?|inr)\b/)
  if (currencyMatch) {
    return validateParsedBudgetNumber(Number(currencyMatch[1]), includesDeliveryHint)
  }

  return { hasBudgetExpression: false, includesDeliveryHint }
}

function validateParsedBudgetNumber(parsed: number, includesDeliveryHint: boolean): ParsedBudgetResult {
  if (!Number.isFinite(parsed) || parsed < 0) {
    return {
      hasBudgetExpression: true,
      error: 'Budget cannot be negative or invalid. Enter a valid amount in rupees (for example, under ₹300).',
      includesDeliveryHint,
    }
  }
  if (parsed > MAX_SUPPORTED_BUDGET) {
    return {
      hasBudgetExpression: true,
      error: `Budget ₹${parsed} exceeds the supported preview range (₹0–₹${MAX_SUPPORTED_BUDGET.toLocaleString('en-IN')}).`,
      includesDeliveryHint,
    }
  }
  return {
    hasBudgetExpression: true,
    value: Math.floor(parsed),
    includesDeliveryHint,
  }
}

export function classifyQueryMode(rawQuery: string, hasPrevious: boolean): 'fresh' | 'follow-up' {
  if (!hasPrevious) return 'fresh'
  const q = rawQuery.toLowerCase().trim()

  // Explicit fresh-search phrasing overrides follow-up inheritance
  if (/\b(start over|new search|fresh search|reset|instead show|show me jain|suggest a meal for two|find spicy vegetarian)\b/.test(q)) {
    return 'fresh'
  }

  const isSortOrCompare = /\b(cheaper|less expensive|lower price|budget friendly|save money|fastest|quickest|soonest|least time|arrives? fastest|express|highest rated|best rated|top rated)\b/.test(q)
  const isRefinementPhrase = /\b(which one|those|these|instead|make it|only|also|same|add|filter|without|no\s+\w+|avoid|exclude|free of|under|below|less than|within|max(?:imum)?|up\s*to|upto|budget)\b/.test(q)
  const startsWithFreshVerb = /^(find|show|suggest|give|get)\s+(me\s+)?(?!something\s+cheaper|cheaper|faster|mild|spicy|no\s|without\s)/.test(q)

  if (startsWithFreshVerb && !isSortOrCompare) {
    return 'fresh'
  }
  if (isSortOrCompare || isRefinementPhrase) {
    return 'follow-up'
  }
  return 'fresh'
}

export interface ParsedPreferencesResult {
  preferences: ExtractedPreferences
  mode: PreviewTurnMode
  validationError?: string
}

export function parsePreviewPreferencesDetailed(
  rawQuery: string,
  prev?: ExtractedPreferences | null,
  prevResults?: ShowcaseDish[],
  options?: { forceMode?: 'fresh' | 'follow-up' },
): ParsedPreferencesResult {
  const q = rawQuery.toLowerCase().trim()
  const budget = extractBudgetConstraint(q)
  const mode = options?.forceMode ?? classifyQueryMode(q, Boolean(prev))

  if (budget.error) {
    const kept: ExtractedPreferences = prev
      ? { ...prev, excludeAllergens: [...prev.excludeAllergens] }
      : { ...DEFAULT_PREFERENCES, excludeAllergens: [] }
    return {
      preferences: kept,
      mode: 'validation-error',
      validationError: budget.error,
    }
  }

  const isFollowUpCheaper = /\b(cheaper|less expensive|lower price|budget friendly|save money)\b/.test(q)
  const isFollowUpFastest = /\b(fastest|quickest|soonest|least time|arrives? fastest|express)\b/.test(q)
  const isFollowUpBetterRated = /\b(highest rated|best rated|top rated)\b/.test(q)
  const isMealForTwo = /\b(for two|for 2|2 people|two people|couple|share)\b/.test(q)

  // Always carry safety-related allergen exclusions forward (removed only explicitly via chip/Reset)
  const carriedAllergens = prev ? [...prev.excludeAllergens] : []

  const base: ExtractedPreferences =
    mode === 'follow-up' && prev
      ? { ...prev, excludeAllergens: carriedAllergens }
      : { ...DEFAULT_PREFERENCES, excludeAllergens: carriedAllergens }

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

  // Budget extraction (never silently discarded!)
  if (budget.hasBudgetExpression && budget.value !== undefined) {
    base.maxTotal = budget.value
  } else if (isFollowUpCheaper && prevResults && prevResults.length > 0) {
    const currentMin = Math.min(...prevResults.map((r) => r.total))
    const currentMax = Math.max(...prevResults.map((r) => r.total))
    const targetCap = currentMax > currentMin ? currentMax - 1 : currentMin - 1
    // Respect tighter existing budget if one is already set
    const lowered = Math.max(0, targetCap)
    base.maxTotal = base.maxTotal !== undefined ? Math.min(base.maxTotal, lowered) : lowered
    base.sortBy = 'cheapest'
  } else if (isFollowUpCheaper) {
    base.sortBy = 'cheapest'
  }

  // Allergen exclusions
  for (const a of ALLERGENS) {
    const token = a.replace('_', '[ _]?')
    const re = new RegExp(`\\b(no|without|avoid|exclude|free of)\\s+${token}s?\\b|\\b${token}[- ]?free\\b`)
    if (re.test(q) && !base.excludeAllergens.includes(a)) {
      base.excludeAllergens.push(a)
    }
  }

  // Cuisine / keyword detection (update on fresh search or when explicitly mentioned in follow-up)
  const matchedCuisine = CUISINE_KEYWORDS.find((entry) => entry.terms.some((t) => q.includes(t)))
  if (matchedCuisine) {
    base.cuisine = matchedCuisine.cuisine
  }
  const matchedKeyword = DISH_KEYWORDS.find((kw) => q.includes(kw))
  if (matchedKeyword) {
    base.keyword = matchedKeyword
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
    if (!budget.hasBudgetExpression && base.maxTotal === undefined) {
      base.maxTotal = 750
    }
  }

  return { preferences: base, mode }
}

export function parsePreviewPreferences(
  rawQuery: string,
  prev?: ExtractedPreferences | null,
  prevResults?: ShowcaseDish[],
): ExtractedPreferences {
  return parsePreviewPreferencesDetailed(rawQuery, prev, prevResults).preferences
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
  options?: { forceMode?: 'fresh' | 'follow-up' },
): PreviewTurnResult {
  const parsed = parsePreviewPreferencesDetailed(rawQuery, prevPrefs, prevResults, options)
  if (parsed.mode === 'validation-error' && parsed.validationError) {
    return {
      reply: parsed.validationError,
      preferences: parsed.preferences,
      results: prevResults ? [...prevResults] : [],
      mode: 'validation-error',
      validationError: parsed.validationError,
      isEmpty: false,
    }
  }
  return buildResultFromPreferences(parsed.preferences, rawQuery, catalog, parsed.mode)
}

export function buildResultFromPreferences(
  prefs: ExtractedPreferences,
  rawQuery = '',
  catalog: ShowcaseDish[] = SHOWCASE_CATALOG,
  mode: PreviewTurnMode = 'follow-up',
): PreviewTurnResult {
  const q = rawQuery.toLowerCase()
  const filtered = filterAndRankCatalog(prefs, catalog)

  // Meal-for-two real calculation (pair of two eligible dishes, prefer same restaurant)
  let pairSummary: PreviewTurnResult['pairSummary'] | undefined
  if (prefs.forTwo && filtered.length >= 1) {
    let pair: [ShowcaseDish, ShowcaseDish] | null = null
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
        mode,
        pairSummary,
        highlightedDishId: pair[0].dishId,
        isEmpty: false,
      }
    }
  }

  const shown = filtered.slice(0, 4)

  if (shown.length === 0) {
    const budgetNote = prefs.maxTotal !== undefined ? ` under ₹${prefs.maxTotal} total (incl. ₹${SHOWCASE_DELIVERY_FEE} delivery)` : ''
    const dietNote = prefs.diet === 'jain' ? ' Jain-friendly' : prefs.diet ? ` ${prefs.diet}` : ''
    return {
      reply: `No${dietNote} dishes in this verified Bengaluru preview slice match all constraints${budgetNote}. Raise your budget, remove a filter chip, or sign in to search all 3,000 dishes across 6 cities.`,
      preferences: prefs,
      results: [],
      mode,
      isEmpty: true,
    }
  }

  // Defensive post-condition: never display a dish above an active single-item maxTotal
  if (!prefs.forTwo && prefs.maxTotal !== undefined) {
    for (const d of shown) {
      if (d.total > prefs.maxTotal) {
        throw new Error(`Budget invariant violated: ${d.name} total ₹${d.total} > ₹${prefs.maxTotal}`)
      }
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
    mode,
    highlightedDishId: top.dishId,
    isEmpty: false,
  }
}
