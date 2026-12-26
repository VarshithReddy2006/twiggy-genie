"""Module 02: Intelligent restaurant discovery, ranking, comparison, and conversational follow-ups.

Principles:
- Authoritative safety: ALWAYS calls `guardrails.check_dish_safety(user, dish)` before ranking.
  Never infers diet/allergen safety from images, names, or generated metadata.
- Authoritative pricing/ETA: reuses `haversine_km`, `compute_delivery_fee`, and the urban delivery
  formula (`prep + max(8, round(dist_km * 4))`) from `services/commerce.py`.
- Two-query bulk fetch (restaurants + dishes) to avoid N+1 database queries.
- Zero LLM calls for search, sorting, filtering, comparison, or ordinal references.
- Exact dish matching stays distinct from variant/category matching; never silently substitutes
  a different dish (e.g. Masala Dosa never becomes Plain Dosa).
- Result sets are stored in `discovery_result_sets` scoped to `(user_id, conversation_id)`.
"""
from __future__ import annotations

import json
import math
import os
import re
import time
import uuid
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy.orm import Session

from backend.app.config import CITY_DEFAULTS, settings
from backend.app.discovery.images import resolve_image
from backend.app.discovery.metadata import load_metadata
from backend.app.discovery.taxonomy import CATEGORIES, base_name, build_dish_metadata, normalize_name, slugify
from backend.app.models import Cart, CartItem, Dish, DiscoveryResultSet, Order, Restaurant, User
from backend.app.services.commerce import compute_delivery_fee, haversine_km
from backend.app.services.guardrails import check_dish_safety, parse_json_list

SORT_MODES: tuple[str, ...] = ("recommended", "cheapest", "fastest", "highest_rated", "nearest")

DEFAULT_RESTAURANT_WEIGHTS: dict[str, float] = {
    "relevance": 0.25,
    "eta": 0.20,
    "rating": 0.20,
    "price": 0.15,
    "distance": 0.10,
    "preference": 0.10,
}

# Deterministic synonym / spelling normalization rules (token or phrase -> canonical form).
_PHRASE_SYNONYMS: tuple[tuple[str, str], ...] = (
    ("gol gappa", "pani puri"),
    ("golgappa", "pani puri"),
    ("golgappe", "pani puri"),
    ("puchka", "pani puri"),
    ("phuchka", "pani puri"),
    ("channa bhature", "chole bhature"),
    ("chana bhature", "chole bhature"),
    ("butter paneer", "paneer butter masala"),
    ("paneer makhani", "paneer butter masala"),
    ("kathi roll", "kathi roll"),
    ("frankie", "kathi roll"),
    ("veg fried rice", "fried rice"),
    ("hakka noodle", "hakka noodles"),
)

_TOKEN_SYNONYMS: dict[str, str] = {
    "dosai": "dosa",
    "dosas": "dosa",
    "thosai": "dosa",
    "biriyani": "biryani",
    "briyani": "biryani",
    "biryanis": "biryani",
    "panner": "paneer",
    "panir": "paneer",
    "kadhai": "kadai",
    "karahi": "kadai",
    "parantha": "paratha",
    "parota": "paratha",
    "parotta": "paratha",
    "parathas": "paratha",
    "khichri": "khichdi",
    "khichadi": "khichdi",
    "chili": "chilli",
    "manchuria": "manchurian",
    "idlis": "idli",
    "idly": "idli",
    "vadas": "vada",
    "vadai": "vada",
    "rolls": "roll",
    "salads": "salad",
    "thalis": "thali",
    "brownies": "brownie",
    "prawns": "prawn",
    "shrimp": "prawn",
    "chiken": "chicken",
    "muton": "mutton",
    "omelet": "omelette",
    "vegetable": "veg",
    "vegetarian": "veg",
    "hyderbadi": "hyderabadi",
    "hydrabadi": "hyderabadi",
}

_STOP_WORDS = {
    "i", "me", "my", "want", "to", "eat", "have", "get", "some", "a", "an", "the", "for",
    "in", "at", "from", "near", "nearby", "with", "show", "find", "give", "search",
    "restaurants", "restaurant", "options", "option", "places", "place", "serving",
    "good", "best", "top", "please", "pls", "ki", "ka", "ke", "dikhao", "chahiye",
    "khana", "khani", "milega", "batao", "mujhe", "koi",
}

# Category aliases users type for broad browsing (food-first category discovery).
_CATEGORY_QUERY_MAP: dict[str, str] = {
    "dosa": "dosa",
    "idli": "idli",
    "vada": "vada",
    "upma": "upma",
    "paratha": "paratha",
    "chole bhature": "chole-bhature",
    "biryani": "biryani",
    "fried rice": "fried-rice",
    "noodles": "noodles",
    "indo chinese": "indo-chinese",
    "chinese": "indo-chinese",
    "chaat": "chaat",
    "paneer": "paneer-curry",
    "paneer curry": "paneer-curry",
    "dal": "dal",
    "chicken curry": "chicken-curry",
    "mutton curry": "mutton-curry",
    "mutton": "mutton-curry",
    "roll": "roll",
    "kathi roll": "roll",
    "fish": "fish",
    "seafood": "seafood-curry",
    "thali": "thali",
    "salad": "salad",
    "khichdi": "khichdi",
    "sweet": "indian-sweets",
    "sweets": "indian-sweets",
    "indian sweets": "indian-sweets",
    "dessert": "dessert",
    "desserts": "dessert",
    "pav snacks": "pav-snacks",
    "snacks": "pav-snacks",
    "rice": "flavoured-rice",
    "grill bowl": "grill-bowl",
}


def get_ranking_weights() -> dict[str, float]:
    raw = os.getenv("DISCOVERY_RESTAURANT_WEIGHTS", "").strip()
    if not raw:
        return dict(DEFAULT_RESTAURANT_WEIGHTS)
    try:
        parsed = json.loads(raw)
        w = {**DEFAULT_RESTAURANT_WEIGHTS, **{k: float(v) for k, v in parsed.items() if k in DEFAULT_RESTAURANT_WEIGHTS}}
        if all(v >= 0 for v in w.values()) and sum(w.values()) > 0:
            return w
    except (ValueError, TypeError, AttributeError):
        pass
    return dict(DEFAULT_RESTAURANT_WEIGHTS)


def normalize_food_query(text: str) -> str:
    """Normalize casing, punctuation, spacing, common misspellings, and regional synonyms."""
    s = (text or "").lower()
    s = re.sub(r"[^a-z0-9\s]", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    for src, dst in _PHRASE_SYNONYMS:
        s = re.sub(rf"\b{re.escape(src)}\b", dst, s)
    tokens = [_TOKEN_SYNONYMS.get(t, t) for t in s.split()]
    return " ".join(tokens)


def strip_query_filler(text: str) -> str:
    norm = normalize_food_query(text)
    toks = [t for t in norm.split() if t not in _STOP_WORDS]
    return " ".join(toks)


def _clamp(x: float) -> float:
    return max(0.0, min(1.0, x))


def _is_valid_coord(lat: float | None, lng: float | None) -> bool:
    if lat is None or lng is None:
        return False
    try:
        la, ln = float(lat), float(lng)
    except (TypeError, ValueError):
        return False
    return math.isfinite(la) and math.isfinite(ln) and -90.0 <= la <= 90.0 and -180.0 <= ln <= 180.0


def resolve_user_location(
    user: User,
    *,
    override_lat: float | None = None,
    override_lng: float | None = None,
    location_approved: bool = False,
) -> dict[str, Any]:
    """Location priority:
    1. Valid user-approved current coordinates.
    2. Valid saved address coordinates (if different from city-centre default).
    3. City-centre default (marked approximate).
    4. City-level fallback without distance if even city default is absent.
    """
    if location_approved and _is_valid_coord(override_lat, override_lng):
        return {
            "lat": float(override_lat),
            "lng": float(override_lng),
            "precision": "current",
            "distance_is_approximate": False,
            "has_coordinates": True,
            "label": "your current location",
        }
    city_default = CITY_DEFAULTS.get(user.city)
    if _is_valid_coord(user.lat, user.lng):
        is_city_default = bool(
            city_default
            and abs(float(city_default["lat"]) - float(user.lat)) < 1e-4
            and abs(float(city_default["lng"]) - float(user.lng)) < 1e-4
        )
        if not is_city_default:
            return {
                "lat": float(user.lat),
                "lng": float(user.lng),
                "precision": "address",
                "distance_is_approximate": False,
                "has_coordinates": True,
                "label": user.address or user.city,
            }
        return {
            "lat": float(user.lat),
            "lng": float(user.lng),
            "precision": "city",
            "distance_is_approximate": True,
            "has_coordinates": True,
            "label": f"{user.city} centre (approx.)",
        }
    if city_default:
        return {
            "lat": float(city_default["lat"]),
            "lng": float(city_default["lng"]),
            "precision": "city",
            "distance_is_approximate": True,
            "has_coordinates": True,
            "label": f"{user.city} centre (approx.)",
        }
    return {
        "lat": None,
        "lng": None,
        "precision": "city_only",
        "distance_is_approximate": True,
        "has_coordinates": False,
        "label": user.city,
    }


def compute_location_eta(
    loc: dict[str, Any],
    restaurant: Restaurant,
    prep_minutes: int,
) -> tuple[float | None, int | None]:
    """Reuse exact `services/commerce.py` formula: `prep + max(8, round(dist_km * 4))`."""
    if not loc.get("has_coordinates") or not _is_valid_coord(restaurant.lat, restaurant.lng):
        return None, None
    dist_km = haversine_km(float(loc["lat"]), float(loc["lng"]), float(restaurant.lat), float(restaurant.lng))
    travel_minutes = max(8, round(dist_km * 4))
    return round(dist_km, 2), int(prep_minutes) + travel_minutes


def _match_dish(
    dish: Dish,
    dish_meta: dict[str, Any],
    *,
    norm_query: str,
    category: str | None,
) -> tuple[str | None, float]:
    """Return `(match_type, relevance_score)` or `(None, 0.0)`.

    Strict dish integrity:
    - Exact normalized base-name match -> ("exact", 1.0)
    - Explicit category tap -> ("category", 0.90 if norm_query also exact else 0.80)
    - All query tokens present in dish name -> ("variant", 0.85)
    - Broad category keyword (e.g. "biryani", "dosa") -> ("category", 0.78)
    Never turns "masala dosa" into "plain dosa" or "paneer biryani" into "chicken biryani".
    """
    norm_dish = normalize_food_query(dish_meta.get("display_name") or base_name(dish.name))
    dish_cat = dish_meta.get("food_category")
    dish_tokens = set(norm_dish.split())

    if category and norm_query:
        if norm_dish == norm_query:
            return "exact", 1.0
        q_tokens = set(norm_query.split())
        if q_tokens and q_tokens.issubset(dish_tokens):
            return "variant", 0.88
        if dish_cat == category:
            # When the user explicitly tapped a specific dish like "Masala Dosa", keep exact/variant
            # dishes ahead and only include same-category dishes if the query IS the category label.
            cat_label = normalize_food_query(CATEGORIES[category].label) if category in CATEGORIES else ""
            if norm_query == cat_label or norm_query == category.replace("-", " "):
                return "category", 0.82
        return None, 0.0

    if category:
        return ("category", 0.85) if dish_cat == category else (None, 0.0)

    if not norm_query:
        return "browse", 0.70

    if norm_dish == norm_query:
        return "exact", 1.0

    # Check if query is a broad category alias (e.g. "dosa", "biryani", "chinese", "desserts")
    mapped_cat = _CATEGORY_QUERY_MAP.get(norm_query)
    if mapped_cat and dish_cat == mapped_cat:
        # Boost if query tokens are literally in the dish name (e.g. "biryani" in "Hyderabadi Chicken Biryani")
        q_tokens = set(norm_query.split())
        if q_tokens and q_tokens.issubset(dish_tokens):
            return "category", 0.82
        return "category", 0.76

    # All meaningful query tokens must match dish tokens (exact token match avoids "egg" in "veggie").
    q_tokens = set(norm_query.split())
    if q_tokens and q_tokens.issubset(dish_tokens):
        return "variant", 0.85

    return None, 0.0


def _match_restaurant_text(r: Restaurant, norm_query: str) -> float:
    if not norm_query:
        return 0.70
    r_name = normalize_food_query(r.name)
    r_cuisine = normalize_food_query(r.cuisine)
    r_desc = normalize_food_query(r.sanitized_description or "")
    if norm_query == r_name or norm_query in r_name:
        return 0.92
    if norm_query == r_cuisine or norm_query in r_cuisine:
        return 0.82
    q_tokens = set(norm_query.split())
    haystack = set((r_name + " " + r_cuisine + " " + r_desc).split())
    if q_tokens and q_tokens.issubset(haystack):
        return 0.72
    return 0.0


@dataclass
class _CartSnapshot:
    restaurant_id: str | None = None
    restaurant_name: str | None = None
    subtotal: int = 0
    item_count: int = 0


def _load_cart_snapshot(db: Session, user: User) -> _CartSnapshot:
    cart = db.query(Cart).filter(Cart.user_id == user.id).first()
    if not cart or not cart.restaurant_id:
        return _CartSnapshot()
    items = db.query(CartItem).filter(CartItem.cart_id == cart.id).all()
    if not items:
        return _CartSnapshot()
    dish_ids = [ci.dish_id for ci in items]
    dishes = {d.id: d for d in db.query(Dish).filter(Dish.id.in_(dish_ids)).all()}
    subtotal = sum((dishes[ci.dish_id].price * ci.quantity) for ci in items if ci.dish_id in dishes)
    item_count = sum(ci.quantity for ci in items)
    rest = db.get(Restaurant, cart.restaurant_id)
    return _CartSnapshot(
        restaurant_id=cart.restaurant_id,
        restaurant_name=rest.name if rest else cart.restaurant_id,
        subtotal=int(subtotal),
        item_count=int(item_count),
    )


def _load_order_history(db: Session, user: User) -> tuple[set[str], set[str], set[str]]:
    """Return `(ordered_dish_ids, ordered_restaurant_ids, ordered_categories)` from non-cancelled orders."""
    orders = (
        db.query(Order)
        .filter(Order.user_id == user.id, Order.status != "CANCELLED")
        .order_by(Order.created_at.desc())
        .limit(50)
        .all()
    )
    meta = load_metadata()
    dish_ids: set[str] = set()
    rest_ids: set[str] = set()
    cats: set[str] = set()
    for o in orders:
        if o.restaurant_id:
            rest_ids.add(o.restaurant_id)
        try:
            items = json.loads(o.items_json or "[]")
        except (ValueError, TypeError):
            items = []
        for it in items:
            did = it.get("dish_id")
            if did:
                dish_ids.add(did)
                c = (meta.get(did) or {}).get("food_category")
                if c:
                    cats.add(c)
    return dish_ids, rest_ids, cats


@dataclass
class _Candidate:
    restaurant: Restaurant
    dish: Dish
    meta: dict[str, Any]
    match_type: str
    relevance_score: float
    distance_km: float | None
    eta_minutes: int | None
    item_price: int
    delivery_fee: int
    estimated_total: int
    cart_aware_delivery_fee: int
    cart_aware_total: int
    same_restaurant_as_cart: bool
    cart_conflict: bool
    cart_conflict_restaurant_name: str | None
    alternatives: list[dict[str, Any]] = field(default_factory=list)
    previously_ordered: bool = False
    score: float = 0.0
    score_components: dict[str, float] = field(default_factory=dict)
    badges: list[str] = field(default_factory=list)
    recommendation_reason: str = ""
    reasons: list[str] = field(default_factory=list)


def _format_image_for_dish(dish: Dish, meta: dict[str, Any]) -> dict[str, Any]:
    return resolve_image(meta, dish.veg_type)


def _build_reason(c: _Candidate, loc: dict[str, Any], top_flags: dict[str, bool]) -> tuple[str, list[str]]:
    reasons: list[str] = []
    if c.previously_ordered:
        reasons.append("Ordered before")
    if top_flags.get("fastest") and c.eta_minutes is not None:
        reasons.append(f"Fastest at ~{c.eta_minutes} min")
    elif c.eta_minutes is not None:
        reasons.append(f"~{c.eta_minutes} min delivery")
    if top_flags.get("cheapest"):
        reasons.append(f"Lowest total at ₹{c.estimated_total}")
    elif c.delivery_fee == 0:
        reasons.append("Free delivery")
    if top_flags.get("highest_rated"):
        reasons.append(f"Top rated at {c.restaurant.rating:.1f}★")
    elif c.restaurant.rating >= 4.4:
        reasons.append(f"Rated {c.restaurant.rating:.1f}★")
    if top_flags.get("nearest") and c.distance_km is not None and not loc["distance_is_approximate"]:
        reasons.append(f"Nearest at {c.distance_km:.1f} km")
    elif c.distance_km is not None:
        suffix = " (approx.)" if loc["distance_is_approximate"] else ""
        reasons.append(f"{c.distance_km:.1f} km away{suffix}")
    if c.match_type == "variant":
        reasons.append(f"Matching variant: {base_name(c.dish.name)}")
    dedup: list[str] = []
    for r in reasons:
        if r not in dedup:
            dedup.append(r)
    return (dedup[0] if dedup else "Eligible in your city"), dedup[:3]


def _serialize_result(c: _Candidate, loc: dict[str, Any]) -> dict[str, Any]:
    img = _format_image_for_dish(c.dish, c.meta)
    cat = c.meta.get("food_category") or "other"
    return {
        "restaurant_id": c.restaurant.id,
        "restaurant_name": c.restaurant.name,
        "restaurant_rating": round(float(c.restaurant.rating), 1),
        "cuisine": c.restaurant.cuisine,
        "city": c.restaurant.city,
        "is_open": bool(c.restaurant.is_open),
        "open_hours": c.restaurant.open_hours,
        "distance_km": c.distance_km,
        "distance_is_approximate": bool(loc["distance_is_approximate"]),
        "eta_minutes": c.eta_minutes,
        "dish_id": c.dish.id,
        "dish_name": c.dish.name,
        "dish_rating": round(float(c.dish.rating), 1),
        "spice_level": int(c.dish.spice_level),
        "prep_minutes": int(c.dish.prep_minutes),
        "food_category": cat,
        "image_category": c.meta.get("image_category") or cat,
        "image_url": img.get("image_url"),
        "image_alt": img.get("image_alt") or c.dish.name,
        "image_type": img.get("image_type") or "placeholder",
        "image_icon": img.get("icon"),
        "item_price": int(c.item_price),
        "delivery_fee": int(c.delivery_fee),
        "estimated_total": int(c.estimated_total),
        "cart_aware_delivery_fee": int(c.cart_aware_delivery_fee),
        "cart_aware_total": int(c.cart_aware_total),
        "same_restaurant_as_cart": bool(c.same_restaurant_as_cart),
        "cart_conflict": bool(c.cart_conflict),
        "cart_conflict_restaurant_name": c.cart_conflict_restaurant_name,
        "diet": c.dish.veg_type,
        "jain_friendly": bool(c.dish.jain_friendly),
        "allergens": parse_json_list(c.dish.allergens_json),
        "match_type": c.match_type,
        "badges": list(c.badges),
        "recommendation_reason": c.recommendation_reason,
        "reasons": list(c.reasons),
        "score": round(float(c.score), 4),
        "score_components": c.score_components,
        "previously_ordered": bool(c.previously_ordered),
        "matching_alternatives": list(c.alternatives),
    }


def _apply_ranking_and_badges(
    candidates: list[_Candidate],
    *,
    sort: str,
    loc: dict[str, Any],
    has_history: bool,
    weights: dict[str, float],
) -> list[_Candidate]:
    if not candidates:
        return []

    etas = [c.eta_minutes for c in candidates if c.eta_minutes is not None]
    min_eta, max_eta = (min(etas), max(etas)) if etas else (0, 0)
    ratings = [float(c.restaurant.rating) for c in candidates]
    min_rat, max_rat = min(ratings), max(ratings)
    totals = [c.estimated_total for c in candidates]
    min_tot, max_tot = min(totals), max(totals)
    dists = [c.distance_km for c in candidates if c.distance_km is not None]
    min_dist, max_dist = (min(dists), max(dists)) if dists else (0.0, 0.0)

    is_approx = bool(loc.get("distance_is_approximate"))
    has_coords = bool(loc.get("has_coordinates"))

    for c in candidates:
        comp: dict[str, float] = {}
        comp["relevance"] = _clamp(c.relevance_score)
        if c.eta_minutes is not None:
            comp["eta"] = 1.0 if max_eta == min_eta else _clamp(1.0 - (c.eta_minutes - min_eta) / (max_eta - min_eta))
        abs_rat = _clamp((float(c.restaurant.rating) - 3.0) / 2.0)
        if max_rat == min_rat:
            comp["rating"] = abs_rat
        else:
            rel_rat = _clamp((float(c.restaurant.rating) - min_rat) / (max_rat - min_rat))
            comp["rating"] = 0.5 * rel_rat + 0.5 * abs_rat
        comp["price"] = 1.0 if max_tot == min_tot else _clamp(1.0 - (c.estimated_total - min_tot) / (max_tot - min_tot))
        if has_coords and c.distance_km is not None:
            raw_d = 1.0 if max_dist == min_dist else _clamp(1.0 - (c.distance_km - min_dist) / (max_dist - min_dist))
            # Mild damping avoids double-counting distance alongside travel-time ETA
            comp["distance"] = raw_d * (0.7 if is_approx else 0.85)
        if has_history:
            comp["preference"] = 1.0 if c.previously_ordered else 0.0

        active_w = sum(weights[k] for k in comp if k in weights)
        c.score_components = {k: round(v, 3) for k, v in comp.items()}
        c.score = (sum(weights[k] * v for k, v in comp.items() if k in weights) / active_w) if active_w > 0 else 0.0

    # Sort deterministically with stable tie-breaks
    def _sort_key(c: _Candidate):
        eta_val = c.eta_minutes if c.eta_minutes is not None else 9999
        dist_val = c.distance_km if c.distance_km is not None else 9999.0
        tie = (eta_val, c.estimated_total, -float(c.restaurant.rating), c.restaurant.id, c.dish.id)
        if sort == "cheapest":
            return (c.estimated_total, -c.score, *tie)
        if sort == "fastest":
            return (eta_val, -c.score, c.estimated_total, -float(c.restaurant.rating), c.restaurant.id, c.dish.id)
        if sort == "highest_rated":
            return (-float(c.restaurant.rating), -c.score, *tie)
        if sort == "nearest":
            return (dist_val, -c.score, *tie)
        return (-round(c.score, 6), *tie)

    candidates.sort(key=_sort_key)

    # Dynamic mathematically-justified badges (max 2 per card)
    n = len(candidates)
    spread_price = max_tot > min_tot
    spread_eta = bool(etas) and max_eta > min_eta
    spread_rat = max_rat > min_rat
    spread_dist = bool(dists) and max_dist > min_dist and not is_approx

    for idx, c in enumerate(candidates):
        is_best = sort == "recommended" and idx == 0
        is_cheapest = n >= 2 and spread_price and c.estimated_total == min_tot
        is_fastest = n >= 2 and spread_eta and c.eta_minutes == min_eta
        is_highest = n >= 2 and spread_rat and float(c.restaurant.rating) == max_rat
        is_nearest = n >= 2 and spread_dist and c.distance_km == min_dist

        badges: list[str] = []
        if is_best:
            badges.append("Best overall")
        if c.previously_ordered:
            badges.append("Previously ordered")
        if is_fastest:
            badges.append("Fastest delivery")
        if is_cheapest:
            badges.append("Best price")
        if is_highest:
            badges.append("Highest rated")
        if is_nearest:
            badges.append("Nearest")
        c.badges = badges[:2]

        reason, reasons = _build_reason(
            c,
            loc,
            {"fastest": is_fastest, "cheapest": is_cheapest, "highest_rated": is_highest, "nearest": is_nearest},
        )
        c.recommendation_reason = reason
        c.reasons = reasons

    return candidates


def _build_top_summary(items: list[dict[str, Any]], query_label: str, city: str) -> str:
    if not items:
        return f"No eligible restaurants in {city} currently match {query_label}."
    top = items[0]
    parts = [f"{top['restaurant_name']} leads for {query_label}"]
    if top.get("restaurant_rating") is not None:
        parts.append(f"{top['restaurant_rating']:.1f}★ rating")
    if top.get("eta_minutes") is not None:
        parts.append(f"~{top['eta_minutes']} min ETA")
    parts.append(f"₹{top['estimated_total']} total")
    return parts[0] + " — " + ", ".join(parts[1:]) + "."


def _persist_result_set(
    db: Session,
    user: User,
    *,
    result_set_id: str | None = None,
    conversation_id: str = "default",
    query: str,
    category: str | None,
    mode: str,
    sort: str,
    filters: dict[str, Any],
    items: list[dict[str, Any]],
    location: dict[str, Any],
) -> DiscoveryResultSet:
    now_id = result_set_id or f"results_{uuid.uuid4().hex[:12]}"
    existing = db.get(DiscoveryResultSet, now_id) if result_set_id else None
    if existing and existing.user_id != user.id:
        # Never overwrite another user's result set
        now_id = f"results_{uuid.uuid4().hex[:12]}"
        existing = None
    if existing:
        existing.query = query[:160]
        existing.category = category[:64] if category else None
        existing.mode = mode[:24]
        existing.sort = sort[:24]
        existing.filters_json = json.dumps(filters)
        existing.items_json = json.dumps(items)
        existing.location_json = json.dumps(location)
        row = existing
    else:
        row = DiscoveryResultSet(
            id=now_id,
            user_id=user.id,
            conversation_id=(conversation_id or "default")[:64],
            query=query[:160],
            category=category[:64] if category else None,
            mode=mode[:24],
            sort=sort[:24],
            filters_json=json.dumps(filters),
            items_json=json.dumps(items),
            location_json=json.dumps(location),
        )
        db.add(row)
    db.commit()
    db.refresh(row)
    return row


def discover_restaurants(
    db: Session,
    user: User,
    *,
    query: str | None = None,
    category: str | None = None,
    mode: str = "food",  # "food" | "restaurant"
    city: str | None = None,
    cuisine: str | None = None,
    veg_only: bool = False,
    jain_only: bool = False,
    min_rating: float | None = None,
    max_dish_price: int | None = None,
    max_total_price: int | None = None,
    max_eta_minutes: int | None = None,
    spice_level_min: int | None = None,
    spice_level_max: int | None = None,
    excluded_restaurant_ids: list[str] | None = None,
    excluded_dish_ids: list[str] | None = None,
    sort: str = "recommended",
    override_lat: float | None = None,
    override_lng: float | None = None,
    location_approved: bool = False,
    conversation_id: str = "default",
    result_set_id: str | None = None,
    persist: bool = True,
    limit: int = 20,
) -> dict[str, Any]:
    """Unified Module 02 restaurant discovery engine (2 DB queries for catalog, zero LLM calls)."""
    t0 = time.perf_counter()
    if sort not in SORT_MODES:
        sort = "recommended"
    mode = mode if mode in ("food", "restaurant") else "food"
    target_city = (city or user.city or "").strip()
    norm_q = normalize_food_query(query or "")
    cat_key = category.strip().lower() if category and category.strip().lower() in CATEGORIES else None
    excl_rest = {x.strip().upper() for x in (excluded_restaurant_ids or []) if x}
    excl_dish = {x.strip().upper() for x in (excluded_dish_ids or []) if x}

    loc = resolve_user_location(
        user,
        override_lat=override_lat,
        override_lng=override_lng,
        location_approved=location_approved,
    )
    cart_snap = _load_cart_snapshot(db, user)
    ord_dishes, ord_rests, ord_cats = _load_order_history(db, user)
    has_history = bool(ord_dishes or ord_rests)
    meta_map = load_metadata()

    # Query 1: restaurants in city (filter closed restaurants right after counting them)
    r_query = db.query(Restaurant)
    if target_city and target_city.lower() != "all":
        r_query = r_query.filter(Restaurant.city.ilike(target_city))
    if cuisine:
        r_query = r_query.filter(Restaurant.cuisine.ilike(f"%{cuisine.strip()}%"))
    all_city_rests = r_query.all()

    open_rests: dict[str, Restaurant] = {}
    stats = {
        "restaurants_in_city": len(all_city_rests),
        "closed_excluded": 0,
        "rating_excluded": 0,
        "unsafe_dishes_excluded": 0,
        "constraint_dishes_excluded": 0,
        "restaurants_matched": 0,
        "db_queries": 2,
    }
    for r in all_city_rests:
        if r.id in excl_rest:
            continue
        if not r.is_open:
            stats["closed_excluded"] += 1
            continue
        if min_rating is not None and float(r.rating) < float(min_rating):
            stats["rating_excluded"] += 1
            continue
        open_rests[r.id] = r

    # Query 2: bulk-load all dishes for open restaurants (no N+1)
    dishes_by_rest: dict[str, list[Dish]] = {rid: [] for rid in open_rests}
    if open_rests:
        all_dishes = db.query(Dish).filter(Dish.restaurant_id.in_(list(open_rests))).all()
        for d in all_dishes:
            dishes_by_rest.setdefault(d.restaurant_id, []).append(d)

    candidates: list[_Candidate] = []
    for rid, r in open_rests.items():
        rest_dishes = dishes_by_rest.get(rid, [])
        if not rest_dishes:
            continue

        rest_text_rel = _match_restaurant_text(r, norm_q) if mode == "restaurant" else 0.0
        same_cart = bool(cart_snap.restaurant_id and cart_snap.restaurant_id == r.id)
        cart_conflict = bool(cart_snap.restaurant_id and cart_snap.restaurant_id != r.id)

        eligible_matches: list[tuple[Dish, dict[str, Any], str, float, float | None, int | None, int, int, int, int]] = []
        for d in rest_dishes:
            if d.id in excl_dish:
                continue
            # Authoritative safety check (diet + allergens)
            safe, _ = check_dish_safety(user, d)
            if not safe:
                stats["unsafe_dishes_excluded"] += 1
                continue
            if veg_only and d.veg_type != "veg":
                stats["constraint_dishes_excluded"] += 1
                continue
            if jain_only and not (d.veg_type == "veg" and d.jain_friendly):
                stats["constraint_dishes_excluded"] += 1
                continue
            if spice_level_min is not None and d.spice_level < spice_level_min:
                stats["constraint_dishes_excluded"] += 1
                continue
            if spice_level_max is not None and d.spice_level > spice_level_max:
                stats["constraint_dishes_excluded"] += 1
                continue

            dm = meta_map.get(d.id) or build_dish_metadata(
                {"id": d.id, "name": d.name, "veg_type": d.veg_type, "spice_level": d.spice_level}, r.cuisine
            )
            if mode == "restaurant" and not cat_key:
                # Restaurant-first: match restaurant text OR matching dishes
                dish_mt, dish_rel = _match_dish(d, dm, norm_query=norm_q, category=None)
                if rest_text_rel > 0:
                    mt, rel = ("restaurant", max(rest_text_rel, dish_rel))
                elif dish_mt is not None:
                    mt, rel = (dish_mt, dish_rel)
                else:
                    continue
            else:
                mt, rel = _match_dish(d, dm, norm_query=norm_q, category=cat_key)
                if mt is None:
                    continue

            dist_km, eta_mins = compute_location_eta(loc, r, d.prep_minutes)
            if max_eta_minutes is not None:
                if eta_mins is None or eta_mins > int(max_eta_minutes):
                    stats["constraint_dishes_excluded"] += 1
                    continue

            item_price = int(d.price)
            if max_dish_price is not None and item_price > int(max_dish_price):
                stats["constraint_dishes_excluded"] += 1
                continue

            standalone_fee = compute_delivery_fee(item_price)
            standalone_total = item_price + standalone_fee
            if same_cart:
                new_sub = cart_snap.subtotal + item_price
                cart_fee = compute_delivery_fee(new_sub)
                cart_total = new_sub + cart_fee
                effective_total_for_limit = item_price + cart_fee
            else:
                cart_fee = standalone_fee
                cart_total = standalone_total
                effective_total_for_limit = standalone_total

            if max_total_price is not None and effective_total_for_limit > int(max_total_price):
                stats["constraint_dishes_excluded"] += 1
                continue

            eligible_matches.append(
                (d, dm, mt, rel, dist_km, eta_mins, item_price, standalone_fee, standalone_total, cart_fee)
            )

        if not eligible_matches:
            continue

        # Pick 1 consistent representative offer per restaurant
        eligible_matches.sort(
            key=lambda t: (
                -t[3],  # relevance
                t[8] if sort == "cheapest" else 0,  # total
                t[5] if t[5] is not None else 9999,  # eta
                t[6],  # item price
                -float(t[0].rating),  # dish rating
                t[0].id,
            )
        )
        rep = eligible_matches[0]
        d, dm, mt, rel, dist_km, eta_mins, item_price, s_fee, s_total, c_fee = rep
        c_total = (cart_snap.subtotal + item_price + c_fee) if same_cart else s_total

        alts = [
            {
                "dish_id": ad.id,
                "dish_name": ad.name,
                "item_price": int(ap),
                "delivery_fee": int(af),
                "estimated_total": int(at),
                "eta_minutes": ae,
                "diet": ad.veg_type,
                "spice_level": int(ad.spice_level),
                "rating": round(float(ad.rating), 1),
            }
            for ad, _adm, _amt, _arel, _adist, ae, ap, af, at, _acf in eligible_matches[1:4]
        ]

        prev_ord = (d.id in ord_dishes) or (r.id in ord_rests)
        candidates.append(
            _Candidate(
                restaurant=r,
                dish=d,
                meta=dm,
                match_type=mt,
                relevance_score=rel,
                distance_km=dist_km,
                eta_minutes=eta_mins,
                item_price=item_price,
                delivery_fee=s_fee,
                estimated_total=s_total,
                cart_aware_delivery_fee=c_fee,
                cart_aware_total=c_total,
                same_restaurant_as_cart=same_cart,
                cart_conflict=cart_conflict,
                cart_conflict_restaurant_name=cart_snap.restaurant_name if cart_conflict else None,
                alternatives=alts,
                previously_ordered=prev_ord,
            )
        )

    stats["restaurants_matched"] = len(candidates)
    weights = get_ranking_weights()
    ranked = _apply_ranking_and_badges(candidates, sort=sort, loc=loc, has_history=has_history, weights=weights)
    serialized = [_serialize_result(c, loc) for c in ranked[: max(1, min(limit, 50))]]

    display_query = (query or "").strip() or (CATEGORIES[cat_key].label if cat_key else "Eligible restaurants")
    filters_payload = {
        "city": target_city,
        "cuisine": cuisine,
        "veg_only": veg_only,
        "jain_only": jain_only,
        "min_rating": min_rating,
        "max_dish_price": max_dish_price,
        "max_total_price": max_total_price,
        "max_eta_minutes": max_eta_minutes,
        "spice_level_min": spice_level_min,
        "spice_level_max": spice_level_max,
        "excluded_restaurant_ids": sorted(excl_rest),
        "excluded_dish_ids": sorted(excl_dish),
    }

    rs_id = result_set_id or f"results_{uuid.uuid4().hex[:12]}"
    if persist:
        row = _persist_result_set(
            db,
            user,
            result_set_id=result_set_id,
            conversation_id=conversation_id,
            query=display_query,
            category=cat_key,
            mode=mode,
            sort=sort,
            filters=filters_payload,
            items=serialized,
            location=loc,
        )
        rs_id = row.id

    empty_reason: str | None = None
    safe_alternative_hint: str | None = None
    if not serialized:
        if stats["restaurants_in_city"] == 0:
            empty_reason = f"No restaurants are listed in {target_city} yet."
        elif stats["closed_excluded"] == stats["restaurants_in_city"]:
            empty_reason = f"All restaurants in {target_city} are currently closed."
        elif max_total_price is not None:
            empty_reason = f"No open restaurant in {target_city} has an eligible {display_query} for ₹{max_total_price} or less including delivery."
            safe_alternative_hint = "Try increasing your budget slightly or exploring another dish."
        elif min_rating is not None:
            empty_reason = f"No eligible restaurants in {target_city} serving {display_query} are rated {min_rating:.1f}★ or above."
            safe_alternative_hint = "Try lowering the minimum rating filter."
        else:
            empty_reason = f"No open restaurants in {target_city} match {display_query} for your {user.diet} profile and allergen filters."
            safe_alternative_hint = "Try broadening the dish name or picking a suggested category."

    nearest_notice = (
        "Distances are approximate from your city centre — share your location for exact distance."
        if sort == "nearest" and loc.get("distance_is_approximate")
        else None
    )

    return {
        "type": "restaurant_results" if serialized else "restaurant_empty_state",
        "result_set_id": rs_id,
        "query": display_query,
        "category": cat_key,
        "mode": mode,
        "sort": sort,
        "filters": filters_payload,
        "total_matches": stats["restaurants_matched"],
        "returned_count": len(serialized),
        "location_precision": loc["precision"],
        "distance_is_approximate": bool(loc["distance_is_approximate"]),
        "location_label": loc["label"],
        "sort_notice": nearest_notice,
        "top_summary": _build_top_summary(serialized, display_query, target_city),
        "empty_reason": empty_reason,
        "safe_alternative_hint": safe_alternative_hint,
        "results": serialized,
        "stats": stats,
        "generated_ms": round((time.perf_counter() - t0) * 1000, 1),
    }


def build_results_from_dish_ids(
    db: Session,
    user: User,
    dish_ids: list[str],
    *,
    query: str,
    sort: str = "recommended",
    conversation_id: str = "default",
    limit: int = 8,
    persist: bool = True,
) -> dict[str, Any] | None:
    """Build a verified RestaurantResults card payload from explicit catalogue dish IDs (zero LLM)."""
    seen_rests: set[str] = set()
    ordered_ids: list[str] = []
    for raw in dish_ids:
        did = str(raw or "").strip().upper()
        if did and did not in ordered_ids:
            ordered_ids.append(did)
    if not ordered_ids:
        return None

    loc = resolve_user_location(user)
    cart_snap = _load_cart_snapshot(db, user)
    ord_dishes, ord_rests, _ = _load_order_history(db, user)
    has_history = bool(ord_dishes or ord_rests)
    meta_map = load_metadata()

    dishes = db.query(Dish).filter(Dish.id.in_(ordered_ids)).all()
    dish_by_id = {d.id: d for d in dishes}
    rest_ids = list({d.restaurant_id for d in dishes})
    rest_by_id = {r.id: r for r in db.query(Restaurant).filter(Restaurant.id.in_(rest_ids)).all()} if rest_ids else {}

    candidates: list[_Candidate] = []
    for did in ordered_ids:
        d = dish_by_id.get(did)
        if not d:
            continue
        r = rest_by_id.get(d.restaurant_id)
        if not r or not r.is_open or r.id in seen_rests:
            continue
        safe, _ = check_dish_safety(user, d)
        if not safe:
            continue
        seen_rests.add(r.id)
        dm = meta_map.get(d.id) or build_dish_metadata(
            {"id": d.id, "name": d.name, "veg_type": d.veg_type, "spice_level": d.spice_level}, r.cuisine
        )
        dist_km, eta_mins = compute_location_eta(loc, r, d.prep_minutes)
        item_price = int(d.price)
        s_fee = compute_delivery_fee(item_price)
        s_total = item_price + s_fee
        same_cart = bool(cart_snap.restaurant_id and cart_snap.restaurant_id == r.id)
        cart_conflict = bool(cart_snap.restaurant_id and cart_snap.restaurant_id != r.id)
        c_fee = compute_delivery_fee(cart_snap.subtotal + item_price) if same_cart else s_fee
        c_total = (cart_snap.subtotal + item_price + c_fee) if same_cart else s_total
        candidates.append(
            _Candidate(
                restaurant=r,
                dish=d,
                meta=dm,
                match_type="exact",
                relevance_score=1.0,
                distance_km=dist_km,
                eta_minutes=eta_mins,
                item_price=item_price,
                delivery_fee=s_fee,
                estimated_total=s_total,
                cart_aware_delivery_fee=c_fee,
                cart_aware_total=c_total,
                same_restaurant_as_cart=same_cart,
                cart_conflict=cart_conflict,
                cart_conflict_restaurant_name=cart_snap.restaurant_name if cart_conflict else None,
                alternatives=[],
                previously_ordered=(d.id in ord_dishes) or (r.id in ord_rests),
            )
        )
        if len(candidates) >= limit:
            break

    if not candidates:
        return None

    use_sort = sort if sort in SORT_MODES else "recommended"
    ranked = _apply_ranking_and_badges(candidates, sort=use_sort, loc=loc, has_history=has_history, weights=get_ranking_weights())
    serialized = [_serialize_result(c, loc) for c in ranked]
    filters_payload = {"city": user.city}
    rs_id = f"results_{uuid.uuid4().hex[:12]}"
    if persist:
        row = _persist_result_set(
            db,
            user,
            conversation_id=conversation_id,
            query=query,
            category=None,
            mode="food",
            sort=use_sort,
            filters=filters_payload,
            items=serialized,
            location=loc,
        )
        rs_id = row.id

    return {
        "type": "restaurant_results",
        "result_set_id": rs_id,
        "query": query,
        "category": None,
        "mode": "food",
        "sort": use_sort,
        "filters": filters_payload,
        "total_matches": len(serialized),
        "returned_count": len(serialized),
        "location_precision": loc["precision"],
        "distance_is_approximate": bool(loc["distance_is_approximate"]),
        "location_label": loc["label"],
        "sort_notice": None,
        "top_summary": _build_top_summary(serialized, query, user.city),
        "empty_reason": None,
        "safe_alternative_hint": None,
        "results": serialized,
        "stats": {"restaurants_matched": len(serialized)},
        "generated_ms": 0.0,
    }


def get_result_set(db: Session, user: User, result_set_id: str) -> DiscoveryResultSet | None:
    row = db.get(DiscoveryResultSet, result_set_id)
    if not row or row.user_id != user.id:
        return None
    return row


def get_latest_result_set(db: Session, user: User, conversation_id: str = "default") -> dict[str, Any] | None:
    row = (
        db.query(DiscoveryResultSet)
        .filter(DiscoveryResultSet.user_id == user.id, DiscoveryResultSet.conversation_id == conversation_id)
        .order_by(DiscoveryResultSet.updated_at.desc())
        .first()
    )
    if not row:
        return None
    items = json.loads(row.items_json or "[]")
    loc = json.loads(row.location_json or "{}")
    filters = json.loads(row.filters_json or "{}")
    return {
        "type": "restaurant_results" if items else "restaurant_empty_state",
        "result_set_id": row.id,
        "query": row.query,
        "category": row.category,
        "mode": row.mode,
        "sort": row.sort,
        "filters": filters,
        "total_matches": len(items),
        "returned_count": len(items),
        "location_precision": loc.get("precision", "city"),
        "distance_is_approximate": bool(loc.get("distance_is_approximate", True)),
        "location_label": loc.get("label", user.city),
        "sort_notice": None,
        "top_summary": _build_top_summary(items, row.query, filters.get("city") or user.city),
        "empty_reason": None if items else f"No eligible restaurants match {row.query}.",
        "safe_alternative_hint": None,
        "results": items,
        "stats": {},
        "generated_ms": 0.0,
    }


def clear_user_result_sets(db: Session, user: User, conversation_id: str | None = None) -> int:
    q = db.query(DiscoveryResultSet).filter(DiscoveryResultSet.user_id == user.id)
    if conversation_id:
        q = q.filter(DiscoveryResultSet.conversation_id == conversation_id)
    deleted = q.delete()
    db.commit()
    return int(deleted)


def update_result_set(
    db: Session,
    user: User,
    result_set_id: str,
    *,
    sort: str | None = None,
    min_rating: float | None = None,
    max_total_price: int | None = None,
    max_eta_minutes: int | None = None,
    veg_only: bool | None = None,
    jain_only: bool | None = None,
    spice_level_min: int | None = None,
    spice_level_max: int | None = None,
    max_dish_price: int | None = None,
    clear_budget: bool = False,
    excluded_restaurant_ids: list[str] | None = None,
    clear_filters: bool = False,
    override_lat: float | None = None,
    override_lng: float | None = None,
    location_approved: bool = False,
    query_override: str | None = None,
    clear_query: bool = False,
) -> dict[str, Any] | None:
    """Re-run an existing result set against live DB data with updated sort/filters (zero LLM)."""
    row = get_result_set(db, user, result_set_id)
    if not row:
        return None
    old_filters = {} if clear_filters else json.loads(row.filters_json or "{}")
    old_loc = json.loads(row.location_json or "{}")
    use_lat = override_lat if location_approved else (old_loc.get("lat") if old_loc.get("precision") == "current" else None)
    use_lng = override_lng if location_approved else (old_loc.get("lng") if old_loc.get("precision") == "current" else None)
    use_approved = bool(location_approved or old_loc.get("precision") == "current")

    excl = list(old_filters.get("excluded_restaurant_ids") or [])
    if excluded_restaurant_ids:
        for rid in excluded_restaurant_ids:
            if rid.upper() not in excl:
                excl.append(rid.upper())

    if clear_budget:
        eff_max_total = None
        eff_max_dish = None
    else:
        eff_max_total = old_filters.get("max_total_price") if max_total_price is None else max_total_price
        eff_max_dish = old_filters.get("max_dish_price") if max_dish_price is None else max_dish_price
        # Switching to explicit dish-price budget drops old delivery-inclusive cap (and vice versa)
        if max_dish_price is not None and max_total_price is None:
            eff_max_total = None
        elif max_total_price is not None and max_dish_price is None:
            eff_max_dish = None

    eff_query = None if clear_query else (query_override if query_override is not None else _clean_persisted_query(row.query))

    return discover_restaurants(
        db,
        user,
        query=eff_query,
        category=None if clear_query else row.category,
        mode=row.mode,
        city=old_filters.get("city") or user.city,
        cuisine=old_filters.get("cuisine"),
        veg_only=old_filters.get("veg_only", False) if veg_only is None else bool(veg_only),
        jain_only=old_filters.get("jain_only", False) if jain_only is None else bool(jain_only),
        min_rating=old_filters.get("min_rating") if min_rating is None else min_rating,
        max_dish_price=eff_max_dish,
        max_total_price=eff_max_total,
        max_eta_minutes=old_filters.get("max_eta_minutes") if max_eta_minutes is None else max_eta_minutes,
        spice_level_min=old_filters.get("spice_level_min") if spice_level_min is None else (None if spice_level_min == 0 else spice_level_min),
        spice_level_max=old_filters.get("spice_level_max") if spice_level_max is None else (None if spice_level_max == 0 else spice_level_max),
        excluded_restaurant_ids=excl,
        excluded_dish_ids=old_filters.get("excluded_dish_ids"),
        sort=sort if sort in SORT_MODES else row.sort,
        override_lat=use_lat,
        override_lng=use_lng,
        location_approved=use_approved,
        conversation_id=row.conversation_id,
        result_set_id=row.id,
        persist=True,
    )


def compare_restaurants(
    db: Session,
    user: User,
    *,
    result_set_id: str | None = None,
    indices: list[int] | None = None,
    restaurant_ids: list[str] | None = None,
    conversation_id: str = "default",
) -> dict[str, Any] | None:
    """Compare 2–3 restaurants deterministically with live DB re-validation."""
    row = get_result_set(db, user, result_set_id) if result_set_id else None
    if row is None and not restaurant_ids:
        row = (
            db.query(DiscoveryResultSet)
            .filter(DiscoveryResultSet.user_id == user.id, DiscoveryResultSet.conversation_id == conversation_id)
            .order_by(DiscoveryResultSet.updated_at.desc())
            .first()
        )
    if row is None and not restaurant_ids:
        return None

    stored_items = json.loads(row.items_json or "[]") if row else []
    stored_loc = json.loads(row.location_json or "{}") if row else {}
    loc = (
        resolve_user_location(
            user,
            override_lat=stored_loc.get("lat"),
            override_lng=stored_loc.get("lng"),
            location_approved=stored_loc.get("precision") == "current",
        )
        if stored_loc
        else resolve_user_location(user)
    )

    chosen: list[dict[str, Any]] = []
    if indices and stored_items:
        for idx in indices:
            if 1 <= idx <= len(stored_items):
                it = stored_items[idx - 1]
                if it["restaurant_id"] not in {x["restaurant_id"] for x in chosen}:
                    chosen.append(it)
    elif restaurant_ids:
        by_rid = {it["restaurant_id"]: it for it in stored_items}
        for rid in restaurant_ids:
            u = rid.strip().upper()
            if u in by_rid and u not in {x["restaurant_id"] for x in chosen}:
                chosen.append(by_rid[u])
    elif len(stored_items) >= 2:
        chosen = stored_items[: min(3, len(stored_items))]

    if len(chosen) < 2:
        return None
    chosen = chosen[:3]

    # Re-validate live DB prices, open status, and safety for each compared offer
    warnings: list[str] = []
    live_items: list[dict[str, Any]] = []
    for it in chosen:
        r = db.get(Restaurant, it["restaurant_id"])
        d = db.get(Dish, it["dish_id"])
        if not r or not d:
            warnings.append(f"{it['restaurant_name']} is no longer available.")
            continue
        if not r.is_open:
            warnings.append(f"{r.name} is currently closed.")
        ok, reasons = check_dish_safety(user, d)
        if not ok:
            warnings.append(f"{d.name} at {r.name} is blocked by your profile ({'; '.join(reasons)}).")
            continue
        fee = compute_delivery_fee(d.price)
        dist_km, eta_mins = compute_location_eta(loc, r, d.prep_minutes)
        if d.price != it.get("item_price"):
            warnings.append(f"Price updated for {d.name} at {r.name}: ₹{it.get('item_price')} → ₹{d.price}.")
        live_items.append(
            {
                **it,
                "restaurant_name": r.name,
                "restaurant_rating": round(float(r.rating), 1),
                "is_open": bool(r.is_open),
                "item_price": int(d.price),
                "delivery_fee": int(fee),
                "estimated_total": int(d.price + fee),
                "distance_km": dist_km,
                "distance_is_approximate": bool(loc["distance_is_approximate"]),
                "eta_minutes": eta_mins,
            }
        )

    if len(live_items) < 2:
        return None

    cheapest = min(live_items, key=lambda x: (x["estimated_total"], x["restaurant_id"]))
    max_total = max(live_items, key=lambda x: x["estimated_total"])
    fastest = min(live_items, key=lambda x: (x["eta_minutes"] if x["eta_minutes"] is not None else 9999, x["restaurant_id"]))
    max_eta = max(live_items, key=lambda x: x["eta_minutes"] if x["eta_minutes"] is not None else -1)
    highest = max(live_items, key=lambda x: (x["restaurant_rating"], -x["estimated_total"]))
    min_rat = min(live_items, key=lambda x: x["restaurant_rating"])

    price_diff = int(max_total["estimated_total"] - cheapest["estimated_total"])
    eta_diff = (
        int(max_eta["eta_minutes"] - fastest["eta_minutes"])
        if max_eta.get("eta_minutes") is not None and fastest.get("eta_minutes") is not None
        else None
    )
    rating_diff = round(float(highest["restaurant_rating"] - min_rat["restaurant_rating"]), 1)

    winners: dict[str, dict[str, Any]] = {
        "cheapest": {"restaurant_id": cheapest["restaurant_id"], "restaurant_name": cheapest["restaurant_name"], "value": f"₹{cheapest['estimated_total']} total"},
        "fastest": {"restaurant_id": fastest["restaurant_id"], "restaurant_name": fastest["restaurant_name"], "value": f"~{fastest['eta_minutes']} min" if fastest.get("eta_minutes") is not None else "N/A"},
        "highest_rated": {"restaurant_id": highest["restaurant_id"], "restaurant_name": highest["restaurant_name"], "value": f"{highest['restaurant_rating']:.1f}★"},
    }
    if not loc["distance_is_approximate"] and all(x.get("distance_km") is not None for x in live_items):
        nearest = min(live_items, key=lambda x: x["distance_km"])
        winners["nearest"] = {"restaurant_id": nearest["restaurant_id"], "restaurant_name": nearest["restaurant_name"], "value": f"{nearest['distance_km']:.1f} km"}

    summary_parts: list[str] = []
    if price_diff > 0:
        summary_parts.append(f"**{cheapest['restaurant_name']}** is ₹{price_diff} cheaper total (₹{cheapest['estimated_total']} vs ₹{max_total['estimated_total']})")
    else:
        summary_parts.append(f"All compared options share the same ₹{cheapest['estimated_total']} total")
    if eta_diff and eta_diff > 0:
        summary_parts.append(f"**{fastest['restaurant_name']}** is ~{eta_diff} min faster (~{fastest['eta_minutes']} min vs ~{max_eta['eta_minutes']} min)")
    if rating_diff > 0:
        summary_parts.append(f"**{highest['restaurant_name']}** leads on rating ({highest['restaurant_rating']:.1f}★ vs {min_rat['restaurant_rating']:.1f}★)")

    summary = ". ".join(summary_parts) + "."
    if warnings:
        summary += " Note: " + " ".join(warnings)

    return {
        "type": "restaurant_comparison",
        "result_set_id": row.id if row else None,
        "query": row.query if row else "",
        "items": live_items,
        "winners": winners,
        "diffs": {
            "price_diff": price_diff,
            "eta_diff_minutes": eta_diff,
            "rating_diff": rating_diff,
        },
        "distance_is_approximate": bool(loc["distance_is_approximate"]),
        "warnings": warnings,
        "summary": summary,
    }


_NON_DISH_QUERY_RE = re.compile(
    r"^(?:eligible\s+restaurants|verified\s+options|safe\s+alternatives|cheapest\s+(?:vegetarian\s+)?options?|show\s+me\b|find\s+me\b|suggest\b|recommend\b|make\s+it\b|which\s+one\b|what\s+is\b|keep\s+it\b)",
    re.I,
)


def _clean_persisted_query(raw: str | None) -> str | None:
    """Never treat conversational instruction sentences as literal dish queries."""
    s = (raw or "").strip()
    if not s or _NON_DISH_QUERY_RE.search(s) or len(s.split()) > 4:
        return None
    return s


_ORDINAL_MAP: dict[str, int] = {
    "first": 1, "1st": 1, "one": 1, "pehla": 1, "pehli": 1, "pehle": 1,
    "second": 2, "2nd": 2, "two": 2, "doosra": 2, "dusra": 2, "doosri": 2,
    "third": 3, "3rd": 3, "three": 3, "teesra": 3, "tisra": 3,
    "fourth": 4, "4th": 4, "four": 4,
    "fifth": 5, "5th": 5, "five": 5,
}


def _extract_ordinals(low: str, total_count: int) -> list[int]:
    found: list[int] = []
    # Drop pronoun "one" after an ordinal (e.g. "the second one" -> "the second")
    cleaned = re.sub(
        r"\b(first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th|last|akhiri|aakhiri)\s+one\b",
        r"\1",
        low,
    )
    # Match "#1", "#2", "option 2", "number 3"
    for m in re.finditer(r"(?:#|option\s+|number\s+|no\.?\s*)(\d+)", cleaned):
        n = int(m.group(1))
        if n not in found:
            found.append(n)
    # Match word/ordinal tokens
    for tok in re.findall(r"\b[a-z0-9]+\b", cleaned):
        if tok in _ORDINAL_MAP:
            n = _ORDINAL_MAP[tok]
            if n not in found:
                found.append(n)
    if re.search(r"\b(?:last|akhiri|aakhiri)\b", cleaned) and total_count > 0:
        if total_count not in found:
            found.append(total_count)
    # Match "compare 1 and 3" style bare digits when "compare" is present
    if "compare" in cleaned and len(found) < 2:
        for m in re.finditer(r"\b([1-9])\b", cleaned):
            n = int(m.group(1))
            if n not in found:
                found.append(n)
    return found


_DISCOVERY_PHRASE_RE = re.compile(
    r"\b("
    r"compare|which\s+(?:one\s+)?is\s+(?:cheaper|faster|closer|better|highest|nearest)|"
    r"show\s+(?:me\s+)?(?:restaurants|options|places|more)|"
    r"(?:suggest|recommend|find|show)\s+(?:me\s+)?(?:something|some)\s+(?:spicy|mild|veg|vegetarian|jain|cheap|fast|quick|healthy|light|desserts?|sweets?)|"
    r"find\s+(?:me\s+)?(?:a\s+|some\s+)?(?:good\s+|best\s+)?(?:veg|vegetarian|jain|spicy|cheap|fast|quick)?\s*(?:restaurants|places|options)|"
    r"where\s+can\s+i\s+(?:get|eat|order)|"
    r"sort\s+by|cheapest\s+(?:first|option|one)|fastest\s+(?:first|option|one)|highest\s+rated|nearest\s+(?:first|option|one)|"
    r"above\s+\d(?:\.\d)?|rating\s*(?:above|over|>=?)\s*\d|"
    r"remove\s+(?:the\s+)?expensive|filter\s+(?:by|under|above)|"
    r"view\s+menu|show\s+menu|menu\s+(?:of|for)|"
    r"i\s+want\s+(?:to\s+eat\s+)?(?:a\s+|some\s+)?(?:good\s+)?(?:masala\s+dosa|dosa|idli|vada|biryani|paratha|paneer|chole|dal|noodles|fried\s+rice|chaat|pav\s+bhaji|vada\s+pav|thali|salad|khichdi|roll)"
    r")\b",
    re.I,
)

# Explicit ordering intents belong to the cart/order flow, not discovery-only mode.
_EXPLICIT_ORDER_RE = re.compile(
    r"\b(place\s+(?:the\s+|this\s+|my\s+)?order|don'?t\s+place|do\s+not\s+place|checkout|confirm|cancel\s+order|track\s+order|my\s+usual)\b",
    re.I,
)


def detect_conversational_discovery_action(
    db: Session,
    user: User,
    message: str,
    *,
    conversation_id: str = "default",
) -> dict[str, Any] | None:
    """Resolve deterministic Module 02 follow-ups or clear discovery-only requests (zero LLM).

    Returns a dict describing the action taken (with `reply`, `tool_calls`, and structured payloads),
    or `None` to let the existing agent handle ordering/eval/general turns untouched.
    """
    text = (message or "").strip()
    low = text.lower()
    if not text or _EXPLICIT_ORDER_RE.search(low):
        return None

    latest = (
        db.query(DiscoveryResultSet)
        .filter(DiscoveryResultSet.user_id == user.id, DiscoveryResultSet.conversation_id == conversation_id)
        .order_by(DiscoveryResultSet.updated_at.desc())
        .first()
    )
    items = json.loads(latest.items_json or "[]") if latest else []

    # --- A. Follow-ups on an active result set ---
    if latest and items:
        ords = _extract_ordinals(low, len(items))
        valid_ords = [o for o in ords if 1 <= o <= len(items)]

        # 1. Compare Nth and Mth (or "which is cheaper/faster/closer")
        if re.search(r"\bcompare\b|\bvs\.?\b|\bversus\b|which\s+(?:one\s+)?is\s+(?:cheaper|faster|closer|better\s+rated|highest\s+rated|nearest)", low):
            if "compare" in low and len(valid_ords) == 1:
                return {
                    "kind": "clarify",
                    "reply": f"Which other option from your {latest.query} list would you like to compare with #{valid_ords[0]} ({items[valid_ords[0]-1]['restaurant_name']})?",
                    "asked_clarifying_question": True,
                    "tool_calls": [],
                }
            target_indices = valid_ords[:3] if len(valid_ords) >= 2 else [1, 2]
            if len(items) < 2:
                return {
                    "kind": "clarify",
                    "reply": f"There's only one option in your {latest.query} list ({items[0]['restaurant_name']}). Want to broaden the search?",
                    "asked_clarifying_question": True,
                    "tool_calls": [],
                }
            comp = compare_restaurants(db, user, result_set_id=latest.id, indices=target_indices)
            if comp:
                return {
                    "kind": "comparison",
                    "restaurant_comparison": comp,
                    "reply": comp["summary"],
                    "tool_calls": [],
                }

        # 2. Sort / filter / refine existing result set
        new_sort: str | None = None
        if re.search(r"\b(?:sort\s+(?:by\s+)?cheap|cheapest(?:\s+first)?|lowest\s+price|make\s+(?:it|that)\s+(?:the\s+)?cheaper|something\s+cheaper|cheaper\s+options?|which\s+(?:of\s+these\s+)?(?:dishes\s+)?is\s+cheapest)\b", low):
            new_sort = "cheapest"
        elif re.search(r"\b(?:sort\s+(?:by\s+)?fast|fastest(?:\s+first)?|quickest|which\s+(?:one\s+)?arrives?\s+fastest)\b", low):
            new_sort = "fastest"
        elif re.search(r"\b(?:sort\s+(?:by\s+)?rat|highest\s+rated|best\s+rated)\b", low):
            new_sort = "highest_rated"
        elif re.search(r"\b(?:sort\s+(?:by\s+)?near|nearest(?:\s+first)?|closest)\b", low):
            new_sort = "nearest"
        elif re.search(r"\bsort\s+(?:by\s+)?recommend", low):
            new_sort = "recommended"

        m_rat = re.search(r"(?:rating\s*)?(?:above|over|>=?)\s*([1-5](?:\.\d)?)", low)
        m_price = re.search(
            r"(?:under|below|less\s+than|max|maximum|upto|up\s+to|increase\s+(?:my\s+)?budget\s+to|budget\s+(?:of|to|is)|nothing\s+above|no\s+more\s+than|at\s+most|only\s+have)\s*₹?\s*(?:rs\.?\s*)?(\d{2,5})",
            low,
        )
        clear_budget = bool(re.search(r"\b(?:forget|clear|remove|drop|no)\s+(?:the\s+)?(?:previous\s+)?budget\b", low))
        exclude_del = bool(re.search(r"\b(?:exclud\w*|without|before)\s+delivery\b|\bdish\s+price\b|\bitem\s+price\b", low))
        remove_exp = bool(re.search(r"\b(?:remove|hide|drop)\s+(?:the\s+)?expensive\b", low))
        veg_followup = True if (re.search(r"\b(?:veg|vegetarian)\b", low) and not re.search(r"\bnon[\s-]?veg\b", low)) else None
        jain_followup = True if re.search(r"\bjain\b", low) else None
        non_spicy = bool(re.search(r"\b(?:non[\s-]?spicy|not\s+spicy|mild|less\s+spicy|kam\s+spicy)\b", low))
        spicy_followup = bool(re.search(r"\b(?:spicy|teekha)\b", low)) and not non_spicy
        diff_rest = bool(re.search(r"\bdifferent\s+restaurant\b|\banother\s+restaurant\b", low))
        m_dessert = bool(re.search(r"\bdesserts?\b|\bsweets?\b", low))

        if (
            (new_sort or m_rat or m_price or clear_budget or exclude_del or remove_exp
             or veg_followup is not None or jain_followup is not None or non_spicy or spicy_followup
             or diff_rest or m_dessert)
            and not re.search(r"\bits\s+menu\b", low)
        ):
            min_r = float(m_rat.group(1)) if m_rat else None
            max_tot: int | None = None
            max_dish: int | None = None
            old_f = json.loads(latest.filters_json or "{}")
            if m_price:
                raw_p = int(m_price.group(1))
                if exclude_del:
                    max_dish = raw_p
                else:
                    max_tot = raw_p
            elif exclude_del and old_f.get("max_total_price") is not None:
                max_dish = int(old_f["max_total_price"])
            elif remove_exp and items:
                totals = sorted(x["estimated_total"] for x in items)
                max_tot = totals[len(totals) // 2]
            excl_rids = [items[0]["restaurant_id"]] if (diff_rest and items) else None
            updated = update_result_set(
                db,
                user,
                latest.id,
                sort=new_sort,
                min_rating=min_r,
                max_total_price=max_tot,
                max_dish_price=max_dish,
                clear_budget=clear_budget,
                veg_only=veg_followup,
                jain_only=jain_followup,
                spice_level_max=2 if non_spicy else (0 if spicy_followup else None),
                spice_level_min=4 if spicy_followup else (0 if non_spicy else None),
                excluded_restaurant_ids=excl_rids,
                query_override="dessert" if m_dessert else None,
                clear_query=(diff_rest and not m_dessert),
            )
            if updated:
                reply = (
                    f"Updated your **{updated['query']}** results ({updated['total_matches']} match"
                    + ("" if updated["total_matches"] == 1 else "es")
                    + f", sorted by **{updated['sort'].replace('_', ' ')}**)."
                )
                if updated.get("empty_reason"):
                    reply = updated["empty_reason"]
                elif updated.get("sort_notice"):
                    reply += f" {updated['sort_notice']}"
                return {
                    "kind": "updated",
                    "restaurant_results": updated,
                    "is_update": True,
                    "reply": reply,
                    "tool_calls": [],
                }

        # 2b. Tell me more about the Nth option (grounded detail reply)
        if valid_ords and re.search(r"\b(?:tell\s+me\s+(?:more\s+)?about|details?\s+(?:of|about|for)|more\s+info)\b", low):
            target = items[valid_ords[0] - 1]
            algs = ", ".join(target.get("allergens") or []) or "none listed in catalogue — confirm with restaurant"
            fee_txt = "Free delivery" if target.get("delivery_fee") == 0 else f"₹{target['delivery_fee']} delivery"
            return {
                "kind": "clarify",
                "reply": (
                    f"**{target['dish_name']}** at **{target['restaurant_name']}** ({target['cuisine']}, {target['restaurant_rating']:.1f}★): "
                    f"₹{target['item_price']} + {fee_txt} = **₹{target['estimated_total']} total**, "
                    f"ETA ~{target['eta_minutes']} min, {target['diet']}, spice {target['spice_level']}/5. "
                    f"Allergens: {algs}."
                ),
                "tool_calls": [],
            }

        # 3. View menu of Nth option (or "its menu" -> top option)
        if re.search(r"\bmenu\b", low) and (valid_ords or re.search(r"\bits\s+menu\b", low)):
            idx = valid_ords[0] - 1 if valid_ords else 0
            target = items[idx]
            return {
                "kind": "menu",
                "restaurant_id": target["restaurant_id"],
                "restaurant_name": target["restaurant_name"],
                "sort": "cheapest" if "cheapest" in low else None,
                "tool_calls": [],
            }

        # 4. Add Nth option to cart (English + Hinglish "wala add karo")
        if valid_ords and re.search(r"\b(?:add|pick|choose|select|take|order|wala\s+add|add\s+karo|kar\s+do)\b", low):
            if len(valid_ords) > 1:
                return {
                    "kind": "clarify",
                    "reply": f"You mentioned multiple options ({', '.join(f'#{i}' for i in valid_ords)}). Which one should I add to your cart?",
                    "asked_clarifying_question": True,
                    "tool_calls": [],
                }
            target = items[valid_ords[0] - 1]
            return {
                "kind": "add_dish",
                "dish_id": target["dish_id"],
                "restaurant_id": target["restaurant_id"],
                "restaurant_name": target["restaurant_name"],
                "dish_name": target["dish_name"],
                "expected_price": target["item_price"],
                "tool_calls": [],
            }

        # 5. Ambiguous "add it" / "add that" when multiple results exist
        if not valid_ords and re.search(r"^\s*(?:add|order|pick|take)\s+(?:it|that|this|one)\s*[.!?]?\s*$", low) and len(items) > 1:
            names = ", ".join(f"#{i+1} {it['restaurant_name']}" for i, it in enumerate(items[:3]))
            return {
                "kind": "clarify",
                "reply": f"Which option would you like to add? For example: {names}.",
                "asked_clarifying_question": True,
                "tool_calls": [],
            }

    # --- B. Fresh natural-language discovery-only request (never steals explicit "order <dish>" or named menu flows!) ---
    if re.search(r"\b(?:menu\s+of|menu\s+for|what\s+does\b.*\bserve)\b", low):
        return None
    if re.search(r"\b(?:order|buy|deliver|send|add)\b", low) and not re.search(r"\b(?:where\s+can\s+i|restaurants|options|places)\b", low):
        return None
    if not _DISCOVERY_PHRASE_RE.search(low):
        return None

    m_price = re.search(r"(?:under|below|less\s+than|max)\s*₹?\s*(?:rs\.?\s*)?(\d{2,5})", low)
    max_total = int(m_price.group(1)) if m_price else None
    m_rat = re.search(r"(?:rating\s*)?(?:above|over|>=?)\s*([1-5](?:\.\d)?)", low)
    min_r = float(m_rat.group(1)) if m_rat else None
    veg_only = bool(re.search(r"\b(?:veg|vegetarian)\b", low)) and not bool(re.search(r"\bnon[\s-]?veg\b", low))
    jain_only = bool(re.search(r"\bjain\b", low))
    spice_min = 4 if (re.search(r"\b(?:spicy|teekha|hot)\b", low) and not re.search(r"\b(?:less\s+spicy|kam\s+spicy|not\s+spicy)\b", low)) else None
    spice_max = 2 if re.search(r"\b(?:mild|less\s+spicy|kam\s+spicy)\b", low) else None

    # Strip price/rating/constraint noise before matching food query
    cleaned = re.sub(r"(?:under|below|less\s+than|max)\s*₹?\s*(?:rs\.?\s*)?\d{2,5}", " ", low)
    cleaned = re.sub(r"(?:rating\s*)?(?:above|over|>=?)\s*[1-5](?:\.\d)?", " ", cleaned)
    cleaned = re.sub(r"\b(?:including\s+delivery|incl\s+delivery|dinner|lunch|breakfast|brunch|snacks?|veg|vegetarian|jain|non[\s-]?veg|spicy|teekha|mild|food|serving|suggest|recommend|something|some|anything|cheap|cheapest|fast|fastest|quick|quickest|healthy|light)\b", " ", cleaned)
    food_q = strip_query_filler(cleaned)

    is_rest_first = bool(re.search(r"\b(?:good|best|top)?\s*(?:veg|vegetarian|jain|south\s+indian|north\s+indian|chinese)?\s*restaurant", low)) and not (food_q in _CATEGORY_QUERY_MAP)
    mode = "restaurant" if (is_rest_first and not food_q) else "food"

    sort = "recommended"
    if re.search(r"\bcheapest\b", low):
        sort = "cheapest"
    elif re.search(r"\bfastest|quickest\b", low):
        sort = "fastest"
    elif re.search(r"\bhighest\s+rated|best\s+rated\b", low):
        sort = "highest_rated"
    elif re.search(r"\bnearest|closest\b", low):
        sort = "nearest"

    # Let the agent handle restaurant-first prompts with cuisines/descriptions if no clear dish keyword
    results = discover_restaurants(
        db,
        user,
        query=food_q if food_q else None,
        mode=mode,
        veg_only=veg_only,
        jain_only=jain_only,
        min_rating=min_r,
        max_total_price=max_total,
        spice_level_min=spice_min,
        spice_level_max=spice_max,
        sort=sort,
        conversation_id=conversation_id,
        persist=True,
    )
    return {
        "kind": "results",
        "restaurant_results": results,
        "reply": results["top_summary"] if results["results"] else (results["empty_reason"] or "No matching restaurants found."),
        "tool_calls": [],
    }
