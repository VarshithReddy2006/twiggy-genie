"""Personalised discovery context: everything the recommender and greeting need, gathered once.

Reuses the profile, cart, order history and the existing Open-Meteo integration (with its 10-minute cache).
Weather is optional and time-boxed; it is never invented.
"""
from __future__ import annotations

import json
import re
import time
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Callable

from sqlalchemy.orm import Session

from backend.app.config import CITY_DEFAULTS
from backend.app.discovery.meal_slots import SLOT_LABELS, classify_meal_slot, now_ist, to_ist
from backend.app.discovery.metadata import load_metadata
from backend.app.models import Cart, CartItem, Order, User
from backend.app.services.guardrails import parse_json_list
from backend.app.services.weather import get_city_weather

WEATHER_TIMEOUT_SECONDS = 1.5
_NEGATIVE_TTL = 60.0
_weather_failures: dict[tuple[float, float], float] = {}

_GENERIC_NAMES = re.compile(r"^(twiggy user|eval user\b.*|user|guest)$", re.IGNORECASE)


@dataclass
class DiscoveryContext:
    user_id: int
    first_name: str | None
    city: str
    address: str
    lat: float
    lng: float
    location_precision: str  # "address" (custom coordinates) | "city" (city-centre default, approximate)
    diet: str
    allergens: list[str]
    budget: int
    local_time: datetime
    meal_slot: str
    weather: dict[str, Any] | None
    cart_item_count: int
    cart_restaurant_id: str | None
    ordered_dish_ids: set[str] = field(default_factory=set)
    ordered_dish_counts: dict[str, int] = field(default_factory=dict)
    ordered_categories: set[str] = field(default_factory=set)
    order_count: int = 0
    profile_complete: bool = True
    missing_profile_fields: list[str] = field(default_factory=list)

    @property
    def meal_slot_label(self) -> str:
        return SLOT_LABELS[self.meal_slot]


def first_name_of(name: str | None) -> str | None:
    n = (name or "").strip()
    if not n or _GENERIC_NAMES.match(n):
        return None
    first = re.split(r"[\s(]", n, maxsplit=1)[0].strip()
    return first[:40] or None


def location_precision(user: User) -> str:
    meta = CITY_DEFAULTS.get(user.city)
    if meta and abs(float(meta["lat"]) - user.lat) < 1e-4 and abs(float(meta["lng"]) - user.lng) < 1e-4:
        return "city"
    return "address"


def fetch_weather(user: User, fetch: Callable[..., dict[str, Any] | None] | None = None) -> dict[str, Any] | None:
    fetch = fetch or get_city_weather  # looked up at call time so tests can stub the module attribute
    key = (round(user.lat, 2), round(user.lng, 2))
    failed_at = _weather_failures.get(key)
    if failed_at and time.time() - failed_at < _NEGATIVE_TTL:
        return None  # recently failed: don't make every discovery request wait for the timeout again
    try:
        w = fetch(user.lat, user.lng, city=user.city, timeout_seconds=WEATHER_TIMEOUT_SECONDS)
    except Exception:
        w = None
    if not w or "temp_c" not in w or "condition" not in w:
        _weather_failures[key] = time.time()
        return None
    _weather_failures.pop(key, None)
    return w


def build_context(
    db: Session,
    user: User,
    *,
    now: datetime | None = None,
    weather: dict[str, Any] | None | bool = True,
    weather_fetch: Callable[..., dict[str, Any] | None] | None = None,
) -> DiscoveryContext:
    """weather=True fetches (time-boxed); pass a dict or None to inject a known value (tests, callers)."""
    local = to_ist(now) if now is not None else now_ist()
    w = fetch_weather(user, weather_fetch) if weather is True else (weather or None)

    cart = db.query(Cart).filter(Cart.user_id == user.id).first()
    cart_count = 0
    if cart:
        cart_count = sum(ci.quantity for ci in db.query(CartItem).filter(CartItem.cart_id == cart.id).all())

    counts: dict[str, int] = {}
    orders = db.query(Order).filter(Order.user_id == user.id, Order.status != "CANCELLED").order_by(Order.created_at.desc()).limit(50).all()
    for o in orders:
        for it in json.loads(o.items_json or "[]"):
            did = it.get("dish_id")
            if did:
                counts[did] = counts.get(did, 0) + int(it.get("quantity", 1) or 1)

    meta = load_metadata()
    first = first_name_of(user.name)
    missing = [] if first else ["name"]
    return DiscoveryContext(
        user_id=user.id,
        first_name=first,
        city=user.city,
        address=user.address,
        lat=user.lat,
        lng=user.lng,
        location_precision=location_precision(user),
        diet=user.diet,
        allergens=parse_json_list(user.allergens_json),
        budget=int(user.budget or 0),
        local_time=local,
        meal_slot=classify_meal_slot(local),
        weather=w,
        cart_item_count=cart_count,
        cart_restaurant_id=cart.restaurant_id if cart and cart_count else None,
        ordered_dish_ids=set(counts),
        ordered_dish_counts=counts,
        ordered_categories={(meta.get(i) or {}).get("food_category") for i in counts} - {None},
        order_count=len(orders),
        profile_complete=bool(user.city and user.diet),
        missing_profile_fields=missing,
    )
