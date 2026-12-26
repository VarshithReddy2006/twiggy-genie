"""Typed response models for the discovery API."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class SrcSetItem(BaseModel):
    url: str
    width: int


class FoodImageOut(BaseModel):
    image_type: Literal["exact", "representative", "variant", "category", "placeholder"]
    image_url: str | None = None
    srcset: list[SrcSetItem] = Field(default_factory=list)
    image_alt: str
    icon: str | None = None
    provider: str | None = None
    photographer: str | None = None
    photographer_url: str | None = None
    source_url: str | None = None
    license: str | None = None
    license_url: str | None = None
    attribution_text: str | None = None
    modifications: str | None = None
    avg_color: str | None = None
    illustrative: bool = False


class ImageCreditOut(BaseModel):
    image_category: str
    display_name: str
    image_url: str
    veg_type: str | None = None
    provider: str | None = None
    photographer: str
    photographer_url: str | None = None
    source_url: str | None = None
    license: str = ""
    license_url: str | None = None
    attribution_text: str = ""
    modifications: str = ""
    status: str = "ready"


class SuggestionOut(BaseModel):
    category: str
    category_label: str
    image_category: str
    display_name: str
    dish_id: str
    dish_name: str
    restaurant_id: str
    restaurant_name: str
    image: FoodImageOut
    item_price: int = Field(description="Price of this dish at this restaurant (rupees)")
    delivery_fee: int = Field(description="Delivery fee for one unit of this dish (₹35 below ₹499, else 0)")
    estimated_total: int = Field(description="item_price + delivery_fee for this same offer")
    eta_minutes: int = Field(description="Preparation + travel time for this same offer")
    eta_is_approximate: bool = Field(description="True when the user's location is the city centre default")
    starting_price: int = Field(description="Lowest eligible item price in this category (may be another restaurant)")
    starting_price_dish_id: str
    starting_price_restaurant_id: str
    restaurant_count: int
    diet: Literal["veg", "egg", "nonveg"]
    jain_friendly: bool
    spice_level: int
    rating: float
    restaurant_rating: float
    reason: str
    reasons: list[str]
    score: float


class WeatherOut(BaseModel):
    temperature: int
    condition: str
    icon: str | None = None
    bucket: str | None = None


class ContextOut(BaseModel):
    first_name: str | None
    city: str
    meal_slot: str
    meal_slot_label: str
    local_time: str
    timezone: str = "Asia/Kolkata"
    location_precision: Literal["address", "city"]
    weather: WeatherOut | None
    diet: str
    allergens: list[str]
    budget: int
    has_order_history: bool
    cart_item_count: int


class QuickActionOut(BaseModel):
    id: str
    label: str


class AttributionOut(BaseModel):
    text: str
    url: str


class DiscoveryHomeOut(BaseModel):
    enabled: bool = True
    action: str | None = None
    context: ContextOut | None = None
    greeting: str | None = None
    subtitle: str | None = None
    suggestions: list[SuggestionOut] = Field(default_factory=list)
    quick_actions: list[QuickActionOut] = Field(default_factory=list)
    notices: list[str] = Field(default_factory=list)
    empty_reason: str | None = None
    has_more: bool = False
    image_attribution: AttributionOut | None = None
    image_credit_count: int = 0
    generated_ms: float | None = None


class ExploreRequest(BaseModel):
    category: str = Field(..., min_length=1, max_length=60, pattern=r"^[a-z0-9:-]+$")
    dish_id: str | None = Field(default=None, max_length=16, pattern=r"^[A-Za-z0-9]+$")
    language: Literal["auto", "en", "hinglish"] = "auto"


class ExploreOption(BaseModel):
    dish_id: str
    dish_name: str
    restaurant_id: str
    restaurant_name: str
    item_price: int
    delivery_fee: int
    estimated_total: int
    eta_minutes: int
    rating: float
    spice_level: int
    diet: str


class ToolTraceOut(BaseModel):
    name: str
    args: dict
    ok: bool
    blocked: bool
    error_code: str | None = None
    duration_ms: int
    summary: str


class ExploreOut(BaseModel):
    user_message: str
    reply: str
    tool_calls: list[ToolTraceOut]
    options: list[ExploreOption]
    category: str
    display_name: str
    restaurant_results: "RestaurantResultsOut | None" = None


# ---- Module 02: Intelligent Restaurant Discovery, Ranking & Comparison ----


class RestaurantAlternativeOut(BaseModel):
    dish_id: str
    dish_name: str
    item_price: int
    delivery_fee: int
    estimated_total: int
    eta_minutes: int | None = None
    diet: str
    spice_level: int
    rating: float


class RestaurantResultItemOut(BaseModel):
    restaurant_id: str
    restaurant_name: str
    restaurant_rating: float
    cuisine: str
    city: str
    is_open: bool
    open_hours: str
    distance_km: float | None = None
    distance_is_approximate: bool = True
    eta_minutes: int | None = None
    dish_id: str
    dish_name: str
    dish_rating: float
    spice_level: int
    prep_minutes: int
    food_category: str
    image_category: str
    image_url: str | None = None
    image_alt: str
    image_type: str = "placeholder"
    image_icon: str | None = None
    item_price: int
    delivery_fee: int
    estimated_total: int
    cart_aware_delivery_fee: int
    cart_aware_total: int
    same_restaurant_as_cart: bool = False
    cart_conflict: bool = False
    cart_conflict_restaurant_name: str | None = None
    diet: str
    jain_friendly: bool = False
    match_type: str = "exact"
    badges: list[str] = Field(default_factory=list)
    recommendation_reason: str = ""
    reasons: list[str] = Field(default_factory=list)
    score: float = 0.0
    score_components: dict[str, float] = Field(default_factory=dict)
    previously_ordered: bool = False
    matching_alternatives: list[RestaurantAlternativeOut] = Field(default_factory=list)


class RestaurantResultsOut(BaseModel):
    type: Literal["restaurant_results", "restaurant_empty_state"] = "restaurant_results"
    result_set_id: str
    query: str
    category: str | None = None
    mode: Literal["food", "restaurant"] = "food"
    sort: Literal["recommended", "cheapest", "fastest", "highest_rated", "nearest"] = "recommended"
    filters: dict = Field(default_factory=dict)
    total_matches: int = 0
    returned_count: int = 0
    location_precision: str = "city"
    distance_is_approximate: bool = True
    location_label: str = ""
    sort_notice: str | None = None
    top_summary: str = ""
    empty_reason: str | None = None
    safe_alternative_hint: str | None = None
    results: list[RestaurantResultItemOut] = Field(default_factory=list)
    stats: dict = Field(default_factory=dict)
    generated_ms: float = 0.0


class RestaurantSearchRequest(BaseModel):
    query: str | None = Field(default=None, max_length=160)
    category: str | None = Field(default=None, max_length=60)
    mode: Literal["food", "restaurant"] = "food"
    city: str | None = Field(default=None, max_length=80)
    cuisine: str | None = Field(default=None, max_length=80)
    veg_only: bool = False
    jain_only: bool = False
    min_rating: float | None = Field(default=None, ge=0.0, le=5.0)
    max_dish_price: int | None = Field(default=None, ge=1, le=100000)
    max_total_price: int | None = Field(default=None, ge=1, le=100000)
    max_eta_minutes: int | None = Field(default=None, ge=1, le=300)
    spice_level_min: int | None = Field(default=None, ge=0, le=5)
    spice_level_max: int | None = Field(default=None, ge=0, le=5)
    excluded_restaurant_ids: list[str] = Field(default_factory=list)
    sort: Literal["recommended", "cheapest", "fastest", "highest_rated", "nearest"] = "recommended"
    lat: float | None = Field(default=None, ge=-90.0, le=90.0)
    lng: float | None = Field(default=None, ge=-180.0, le=180.0)
    location_approved: bool = False
    conversation_id: str = Field(default="default", max_length=64)
    limit: int = Field(default=20, ge=1, le=50)


class ResultSetUpdateRequest(BaseModel):
    sort: Literal["recommended", "cheapest", "fastest", "highest_rated", "nearest"] | None = None
    min_rating: float | None = Field(default=None, ge=0.0, le=5.0)
    max_total_price: int | None = Field(default=None, ge=1, le=100000)
    max_eta_minutes: int | None = Field(default=None, ge=1, le=300)
    veg_only: bool | None = None
    jain_only: bool | None = None
    excluded_restaurant_ids: list[str] | None = None
    clear_filters: bool = False
    lat: float | None = Field(default=None, ge=-90.0, le=90.0)
    lng: float | None = Field(default=None, ge=-180.0, le=180.0)
    location_approved: bool = False


class CompareRequest(BaseModel):
    result_set_id: str | None = Field(default=None, max_length=48)
    indices: list[int] | None = Field(default=None, max_length=3)
    restaurant_ids: list[str] | None = Field(default=None, max_length=3)
    conversation_id: str = Field(default="default", max_length=64)


class CompareWinnerOut(BaseModel):
    restaurant_id: str
    restaurant_name: str
    value: str


class CompareOut(BaseModel):
    type: Literal["restaurant_comparison"] = "restaurant_comparison"
    result_set_id: str | None = None
    query: str = ""
    items: list[dict] = Field(default_factory=list)
    winners: dict[str, CompareWinnerOut] = Field(default_factory=dict)
    diffs: dict = Field(default_factory=dict)
    distance_is_approximate: bool = True
    warnings: list[str] = Field(default_factory=list)
    summary: str = ""


ExploreOut.model_rebuild()


