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
