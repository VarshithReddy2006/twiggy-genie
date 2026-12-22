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
  orderPlaced?: OrderRecord | null
  mode?: string
  latencyMs?: number
  streaming?: boolean
  voiceSource?: string | null
  groupCode?: string | null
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
