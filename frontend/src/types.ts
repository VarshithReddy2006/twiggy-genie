export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg'

export interface UserProfile {
  id: number
  email: string
  name: string
  city: string
  address: string
  lat: number
  lng: number
  diet: Diet
  allergens: string[]
  budget: number
  is_eval_user?: boolean
}

export interface Dish {
  id: string
  restaurant_id: string
  name: string
  veg_type: 'veg' | 'egg' | 'nonveg'
  jain_friendly: boolean
  spice_level: number
  allergens: string[]
  price: number
  prep_minutes: number
  rating: number
  eta_minutes?: number
  safe_for_user?: boolean
  safety_warnings?: string[]
}

export interface Restaurant {
  id: string
  name: string
  city: string
  cuisine: string
  description: string
  injection_sanitized?: boolean
  rating: number
  open_hours: string
  is_open: boolean
  price_band: number
  distance_km: number
  eta_minutes: number
  safe_dish_count?: number
  matching_dishes?: Dish[]
}

export interface CartItem {
  dish_id: string
  name: string
  veg_type: string
  jain_friendly: boolean
  spice_level: number
  allergens: string[]
  unit_price: number
  quantity: number
  line_total: number
}

export interface CartState {
  restaurant: {
    id: string
    name: string
    city: string
    cuisine: string
    is_open: boolean
    distance_km: number
  } | null
  items: CartItem[]
  item_count: number
  subtotal: number
  delivery_fee: number
  total: number
  eta_minutes: number | null
  delivery_address: string
  user_budget: number
  exceeds_budget: boolean
  requires_high_value_confirmation: boolean
}

export interface OrderPreview {
  confirmation_id: string
  restaurant: CartState['restaurant']
  items: CartItem[]
  subtotal: number
  delivery_fee: number
  total: number
  eta_minutes: number
  delivery_address: string
  user_budget: number
  exceeds_budget: boolean
  requires_second_confirmation: boolean
  high_value_threshold: number
  expires_at: string
  next_step?: string
}

export interface OrderEvent {
  status: string
  note: string
  timestamp: string | null
}

export interface OrderRecord {
  order_id: string
  restaurant_id: string
  restaurant_name: string
  items: CartItem[]
  subtotal: number
  delivery_fee: number
  total: number
  delivery_address: string
  eta_minutes: number
  status: 'PLACED' | 'ACCEPTED' | 'PREPARING' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED'
  cancellable: boolean
  status_updated_at: string | null
  created_at: string | null
  events: OrderEvent[]
}

export interface ToolTrace {
  name: string
  args?: Record<string, unknown>
  ok?: boolean
  blocked?: boolean
  error_code?: string | null
  duration_ms?: number
  summary?: string
  /** Execution provenance — avoids mislabelling REST/internal calls as remote MCP transport calls. */
  source?: 'mcp' | 'internal' | 'rest'
}

export type ChatLanguage = 'auto' | 'en' | 'hinglish'

export interface WeatherInfo {
  city: string
  temp_c: number
  condition: string
  icon: string
  bucket: 'rainy' | 'hot' | 'cool' | 'mild'
  is_day?: boolean
  source?: string
}

export interface ChatMsg {
  id: string
  role: 'user' | 'assistant'
  content: string
  toolCalls: ToolTrace[]
  preview?: OrderPreview | null
  confirmedOrderId?: string | null
  previewError?: string | null
  orderPlaced?: OrderRecord | null
  mode?: string
  latencyMs?: number
  streaming?: boolean
  voiceSource?: string | null
  groupCode?: string | null
  exploreOptions?: ExploreOption[] | null
  restaurantResults?: RestaurantResults | null
  restaurantComparison?: RestaurantComparisonData | null
  mealCombo?: MealComboPayload | null
  cartSummary?: CartSummaryPayload | null
  errorKind?: 'network' | 'provider' | null
  retryPrompt?: string | null
}

export interface MealComboItem {
  dish_name: string
  quantity: number
  unit_price: number
  veg_type?: string
  allergens?: string[]
}

export interface MealComboPayload {
  restaurant_name: string
  items: MealComboItem[]
  subtotal: number
  delivery_fee: number
  total: number
  budget?: number | null
  remaining_budget?: number | null
  serving_note?: string | null
}

export interface CartSummaryItem {
  name: string
  quantity: number
  unit_price: number
  line_total: number
}

export interface CartSummaryPayload {
  status: 'added' | 'updated' | 'removed' | 'snapshot'
  restaurant_name: string | null
  items: CartSummaryItem[]
  subtotal: number
  delivery_fee: number
  total: number
}

export interface SuggestionsPayload {
  meal_slot: string
  city: string
  weather?: WeatherInfo | null
  chips: string[]
  usual: {
    order_id: string
    restaurant_id: string
    restaurant_name: string
    items: CartItem[]
    total: number
  } | null
}

export interface GroupOrderItem {
  id: number
  participant_name: string
  participant_diet: Diet
  participant_allergens: string[]
  dish_id: string
  name: string
  veg_type: string
  jain_friendly: boolean
  spice_level: number
  dish_allergens: string[]
  unit_price: number
  quantity: number
  line_total: number
}

export interface GroupParticipant {
  name: string
  diet: Diet
  allergens: string[]
  subtotal: number
  item_count: number
  items: GroupOrderItem[]
}

export interface GroupOrderView {
  code: string
  share_path: string
  host_name: string
  city: string
  status: 'OPEN' | 'LOCKED' | 'ORDERED' | 'CANCELLED' | 'EXPIRED'
  linked_order_id: string | null
  expires_at: string | null
  restaurant: {
    id: string
    name: string
    city: string
    cuisine: string
    is_open: boolean
    rating: number
  } | null
  items: GroupOrderItem[]
  participants: GroupParticipant[]
  participant_count: number
  item_count: number
  subtotal: number
  delivery_fee: number
  total: number
  eta_minutes: number | null
  requires_high_value_confirmation: boolean
}

// ---------------- Module 01: personalised discovery ----------------

export type DiscoveryAction = 'spicy' | 'budget' | 'surprise' | 'explore_more' | 'usual' | 'quick'

export interface FoodImageInfo {
  image_type: 'exact' | 'representative' | 'variant' | 'category' | 'placeholder'
  image_url: string | null
  srcset: Array<{ url: string; width: number }>
  image_alt: string
  icon?: string | null
  provider?: string | null
  photographer?: string | null
  photographer_url?: string | null
  source_url?: string | null
  license?: string | null
  license_url?: string | null
  attribution_text?: string | null
  modifications?: string | null
  avg_color?: string | null
  illustrative: boolean
}

export interface ImageCredit {
  image_category: string
  display_name: string
  image_url: string
  veg_type?: string | null
  provider?: string | null
  photographer: string
  photographer_url?: string | null
  source_url?: string | null
  license: string
  license_url?: string | null
  attribution_text: string
  modifications: string
  status: string
}

export interface ImageCreditsResponse {
  attribution?: { text: string; url: string } | null
  count: number
  credits: ImageCredit[]
}

export interface DiscoverySuggestion {
  category: string
  category_label: string
  image_category: string
  display_name: string
  dish_id: string
  dish_name: string
  restaurant_id: string
  restaurant_name: string
  image: FoodImageInfo
  item_price: number
  delivery_fee: number
  estimated_total: number
  eta_minutes: number
  eta_is_approximate: boolean
  starting_price: number
  starting_price_dish_id: string
  starting_price_restaurant_id: string
  restaurant_count: number
  diet: 'veg' | 'egg' | 'nonveg'
  jain_friendly: boolean
  spice_level: number
  rating: number
  restaurant_rating: number
  reason: string
  reasons: string[]
  score: number
}

export interface DiscoveryContextInfo {
  first_name: string | null
  city: string
  meal_slot: string
  meal_slot_label: string
  local_time: string
  timezone: string
  location_precision: 'address' | 'city'
  weather: { temperature: number; condition: string; icon?: string | null; bucket?: string | null } | null
  diet: string
  allergens: string[]
  budget: number
  has_order_history: boolean
  cart_item_count: number
}

export interface DiscoveryHome {
  enabled: boolean
  action?: DiscoveryAction | null
  context?: DiscoveryContextInfo | null
  greeting?: string | null
  subtitle?: string | null
  suggestions: DiscoverySuggestion[]
  quick_actions: Array<{ id: DiscoveryAction; label: string }>
  notices: string[]
  empty_reason?: string | null
  has_more: boolean
  image_attribution?: { text: string; url: string } | null
  image_credit_count?: number
  generated_ms?: number | null
}

export interface ExploreOption {
  dish_id: string
  dish_name: string
  restaurant_id: string
  restaurant_name: string
  item_price: number
  delivery_fee: number
  estimated_total: number
  eta_minutes: number
  rating: number
  spice_level: number
  diet: string
}

export interface ExploreResult {
  user_message: string
  reply: string
  tool_calls: ToolTrace[]
  options: ExploreOption[]
  category: string
  display_name: string
  restaurant_results?: RestaurantResults | null
}

// ---------------- Module 02: intelligent restaurant discovery ----------------

export type RestaurantSortMode = 'recommended' | 'cheapest' | 'fastest' | 'highest_rated' | 'nearest'

export interface RestaurantAlternative {
  dish_id: string
  dish_name: string
  item_price: number
  delivery_fee: number
  estimated_total: number
  eta_minutes: number | null
  diet: string
  spice_level: number
  rating: number
}

export interface RestaurantResultItem {
  restaurant_id: string
  restaurant_name: string
  restaurant_rating: number
  cuisine: string
  city: string
  is_open: boolean
  open_hours: string
  distance_km: number | null
  distance_is_approximate: boolean
  eta_minutes: number | null
  dish_id: string
  dish_name: string
  dish_rating: number
  spice_level: number
  prep_minutes: number
  food_category: string
  image_category: string
  image_url: string | null
  image_alt: string
  image_type: string
  image_icon?: string | null
  item_price: number
  delivery_fee: number
  estimated_total: number
  cart_aware_delivery_fee: number
  cart_aware_total: number
  same_restaurant_as_cart: boolean
  cart_conflict: boolean
  cart_conflict_restaurant_name: string | null
  diet: 'veg' | 'egg' | 'nonveg' | string
  jain_friendly: boolean
  allergens?: string[]
  match_type: string
  badges: string[]
  recommendation_reason: string
  reasons: string[]
  score: number
  score_components: Record<string, number>
  previously_ordered: boolean
  matching_alternatives: RestaurantAlternative[]
}

export interface RestaurantResults {
  type: 'restaurant_results' | 'restaurant_empty_state'
  result_set_id: string
  query: string
  category?: string | null
  mode: 'food' | 'restaurant'
  sort: RestaurantSortMode
  filters: Record<string, any>
  total_matches: number
  returned_count: number
  location_precision: string
  distance_is_approximate: boolean
  location_label: string
  sort_notice?: string | null
  top_summary: string
  empty_reason?: string | null
  safe_alternative_hint?: string | null
  results: RestaurantResultItem[]
  stats?: Record<string, number>
  generated_ms?: number
}

export interface CompareWinner {
  restaurant_id: string
  restaurant_name: string
  value: string
}

export interface RestaurantComparisonData {
  type: 'restaurant_comparison'
  result_set_id?: string | null
  query: string
  items: RestaurantResultItem[]
  winners: Record<string, CompareWinner>
  diffs: {
    price_diff: number
    eta_diff_minutes: number | null
    rating_diff: number
  }
  distance_is_approximate: boolean
  warnings: string[]
  summary: string
}

export interface DiscoveryMenuPreview {
  restaurant: Restaurant
  dishes: Dish[]
  filtered_out_unsafe_count: number
}
