"""Deterministic, explainable food recommendations for the discovery screen.

Step 1 hard filters (never relaxed): user's city, open restaurant, `check_dish_safety` (diet + allergens,
the same guardrail used by add_to_cart), explicit max total (incl. delivery fee) and explicit max ETA.
Step 2 soft ranking with configurable weights; unavailable components are dropped and the remaining
weights renormalised, so new users (no history) and missing weather are not penalised.
Step 3 diversity: one offer per food category, mild penalty for repeating a restaurant or cuisine.
Step 4 pricing: each suggestion is ONE real (dish, restaurant) offer; its price, fee, total and ETA all
come from that offer, computed with the commerce helpers.
"""
from __future__ import annotations

import json
import os
import random
from dataclasses import dataclass
from typing import Any

from sqlalchemy.orm import Session

from backend.app.discovery.context import DiscoveryContext
from backend.app.discovery.images import resolve_image
from backend.app.discovery.meal_slots import SLOT_LABELS, adjacent_slots
from backend.app.discovery.metadata import load_metadata
from backend.app.discovery.taxonomy import CATEGORIES, build_dish_metadata
from backend.app.models import Dish, Restaurant, User
from backend.app.services.commerce import compute_delivery_fee, compute_eta_minutes
from backend.app.services.guardrails import check_dish_safety

DEFAULT_WEIGHTS: dict[str, float] = {
    "preference": 0.25,
    "meal_time": 0.20,
    "rating": 0.15,
    "eta": 0.15,
    "budget": 0.10,
    "history": 0.10,
    "weather": 0.05,
}

ACTIONS = ("spicy", "budget", "surprise", "explore_more", "usual", "quick")
BUDGET_ACTION_MAX_TOTAL = 150
SPICY_MIN_LEVEL = 4
QUICK_ETA_TARGET = 30


def weights() -> dict[str, float]:
    raw = os.getenv("DISCOVERY_WEIGHTS", "").strip()
    if not raw:
        return dict(DEFAULT_WEIGHTS)
    try:
        w = {**DEFAULT_WEIGHTS, **{k: float(v) for k, v in json.loads(raw).items() if k in DEFAULT_WEIGHTS}}
        if all(v >= 0 for v in w.values()) and sum(w.values()) > 0:
            return w
    except (ValueError, TypeError, AttributeError):
        pass
    return dict(DEFAULT_WEIGHTS)


@dataclass
class Offer:
    dish: Dish
    restaurant: Restaurant
    meta: dict[str, Any]
    price: int
    fee: int
    total: int
    eta: int
    distance_km: float
    score: float = 0.0
    components: dict[str, float] | None = None


def _clamp(x: float) -> float:
    return max(0.0, min(1.0, x))


def eligible_offers(
    db: Session,
    user: User,
    *,
    max_total: int | None = None,
    max_eta: int | None = None,
    min_spice: int | None = None,
) -> tuple[list[Offer], dict[str, int]]:
    """All (dish, restaurant) offers the user may order right now. Two queries, no N+1."""
    meta = load_metadata()
    restaurants = db.query(Restaurant).filter(Restaurant.city.ilike(user.city)).all()
    open_r = {r.id: r for r in restaurants if r.is_open}
    stats = {"restaurants_in_city": len(restaurants), "open_restaurants": len(open_r), "dishes_checked": 0, "unsafe_excluded": 0, "constraint_excluded": 0}
    if not open_r:
        return [], stats
    dishes = db.query(Dish).filter(Dish.restaurant_id.in_(list(open_r))).all()
    offers: list[Offer] = []
    for d in dishes:
        stats["dishes_checked"] += 1
        ok, _ = check_dish_safety(user, d)  # authoritative diet + allergen rule
        if not ok:
            stats["unsafe_excluded"] += 1
            continue
        r = open_r[d.restaurant_id]
        fee = compute_delivery_fee(d.price)
        total = d.price + fee
        dist, eta = compute_eta_minutes(user, r, d.prep_minutes)
        if (max_total is not None and total > max_total) or (max_eta is not None and eta > max_eta) or (
            min_spice is not None and d.spice_level < min_spice
        ):
            stats["constraint_excluded"] += 1
            continue
        m = meta.get(d.id) or build_dish_metadata(
            {"id": d.id, "name": d.name, "veg_type": d.veg_type, "spice_level": d.spice_level}, r.cuisine
        )
        offers.append(Offer(d, r, m, d.price, fee, total, eta, dist))
    return offers, stats


def score_offer(o: Offer, ctx: DiscoveryContext, action: str | None, w: dict[str, float]) -> None:
    comp: dict[str, float] = {}
    # preference: only when the user expressed one (quick action)
    if action == "spicy":
        comp["preference"] = _clamp((o.dish.spice_level - 2) / 3)
    elif action == "quick":
        comp["preference"] = _clamp(1 - (o.eta - 15) / 35)
    elif action == "budget":
        comp["preference"] = _clamp(1 - o.total / BUDGET_ACTION_MAX_TOTAL)
    slots = o.meta.get("meal_slots") or []
    comp["meal_time"] = 1.0 if ctx.meal_slot in slots else (0.4 if adjacent_slots(ctx.meal_slot) & set(slots) else 0.0)
    comp["rating"] = _clamp(((o.dish.rating + o.restaurant.rating) / 2 - 3.0) / 2.0)
    comp["eta"] = _clamp(1 - (o.eta - 15) / 45)
    if ctx.budget > 0:
        comp["budget"] = _clamp(1 - 0.3 * o.total / ctx.budget) if o.total <= ctx.budget else _clamp(0.5 * (1 - (o.total - ctx.budget) / ctx.budget))
    if ctx.ordered_dish_ids:  # only users with history get this component (no penalty for new users)
        if o.dish.id in ctx.ordered_dish_ids:
            comp["history"] = 1.0
        else:
            comp["history"] = 0.6 if o.meta.get("food_category") in ctx.ordered_categories else 0.0
    if ctx.weather and ctx.weather.get("bucket"):
        comp["weather"] = 1.0 if ctx.weather["bucket"] in (o.meta.get("weather_tags") or []) else 0.0
    total_w = sum(w[k] for k in comp)
    o.components = comp
    o.score = round(sum(w[k] * v for k, v in comp.items()) / total_w, 6) if total_w else 0.0


def _reasons(o: Offer, ctx: DiscoveryContext, action: str | None, count: int, fastest_eta: int, max_total: int | None) -> list[str]:
    r: list[str] = []
    if action == "usual" or o.dish.id in ctx.ordered_dish_ids:
        r.append("You ordered this before")
    if action == "spicy":
        r.append(f"Spice level {o.dish.spice_level}/5")
    if action == "budget" and max_total is not None:
        r.append(f"₹{o.total} total incl. delivery")
    if action == "quick" or o.eta <= min(QUICK_ETA_TARGET, fastest_eta + 3):
        r.append(f"About {o.eta} min delivery")
    if ctx.meal_slot in (o.meta.get("meal_slots") or []):
        r.append(f"Suitable for {SLOT_LABELS[ctx.meal_slot].lower()}")
    if ctx.weather and ctx.weather.get("bucket") in (o.meta.get("weather_tags") or []):
        r.append(f"Suits the {str(ctx.weather.get('condition', '')).lower()} weather")
    if ctx.budget and o.total <= ctx.budget and action != "budget":
        r.append(f"Within your ₹{ctx.budget} budget")
    if o.dish.rating >= 4.5:
        r.append(f"Dish rated {o.dish.rating:.1f}")
    if count > 1:
        r.append(f"At {count} restaurants {'near you' if ctx.location_precision == 'address' else 'in ' + ctx.city}")
    seen: list[str] = []
    for x in r:
        if x not in seen:
            seen.append(x)
    return seen[:3]


def _suggestion(o: Offer, group: list[Offer], ctx: DiscoveryContext, action: str | None, fastest_eta: int, max_total: int | None) -> dict[str, Any]:
    cheapest = min(group, key=lambda x: (x.price, x.eta))
    restaurants = {x.restaurant.id for x in group}
    reasons = _reasons(o, ctx, action, len(restaurants), fastest_eta, max_total)
    return {
        "category": o.meta["food_category"],
        "category_label": CATEGORIES.get(o.meta["food_category"], CATEGORIES["other"]).label,
        "image_category": o.meta["image_category"],
        "display_name": o.meta["display_name"],
        "dish_id": o.dish.id,
        "dish_name": o.dish.name,
        "restaurant_id": o.restaurant.id,
        "restaurant_name": o.restaurant.name,
        "image": resolve_image(o.meta, o.dish.veg_type),
        # one offer: these five numbers all describe the same dish at the same restaurant
        "item_price": o.price,
        "delivery_fee": o.fee,
        "estimated_total": o.total,
        "eta_minutes": o.eta,
        "eta_is_approximate": ctx.location_precision == "city",
        # category-wide context, labelled separately in the UI
        "starting_price": cheapest.price,
        "starting_price_dish_id": cheapest.dish.id,
        "starting_price_restaurant_id": cheapest.restaurant.id,
        "restaurant_count": len(restaurants),
        "diet": o.dish.veg_type,
        "jain_friendly": bool(o.dish.jain_friendly),
        "spice_level": o.dish.spice_level,
        "rating": o.dish.rating,
        "restaurant_rating": o.restaurant.rating,
        "reason": reasons[0] if reasons else f"Available in {ctx.city}",
        "reasons": reasons,
        "score": round(o.score, 4),
    }


def recommend(
    db: Session,
    user: User,
    ctx: DiscoveryContext,
    *,
    action: str | None = None,
    exclude: list[str] | None = None,
    limit: int = 5,
    seed: int = 0,
) -> dict[str, Any]:
    max_total = BUDGET_ACTION_MAX_TOTAL if action == "budget" else None
    min_spice = SPICY_MIN_LEVEL if action == "spicy" else None
    offers, stats = eligible_offers(db, user, max_total=max_total, min_spice=min_spice)
    w = weights()
    for o in offers:
        score_offer(o, ctx, action, w)
    if action == "quick":
        offers.sort(key=lambda o: (o.eta, -o.score))
    else:
        offers.sort(key=lambda o: (-o.score, o.eta, o.price, o.dish.id))

    groups: dict[str, list[Offer]] = {}
    for o in offers:
        groups.setdefault(o.meta["food_category"], []).append(o)
    excluded = set(exclude or [])
    fastest_eta = min((o.eta for o in offers), default=0)

    # Greedy diversity: best remaining category, small penalty for repeating restaurant or cuisine.
    candidates = {c: g[0] for c, g in groups.items() if c not in excluded}
    picked: list[str] = []
    used_rest: set[str] = set()
    used_cuisine: dict[str, int] = {}
    want = 1 if action == "surprise" else limit
    if action == "surprise" and candidates:
        top = sorted(candidates, key=lambda c: (-candidates[c].score, c))[:8]
        rng = random.Random(f"{user.id}:{ctx.local_time.date().isoformat()}:{seed}")
        picked = [rng.choice(top)]
    else:
        while candidates and len(picked) < want:
            def adj(c: str) -> float:
                o = candidates[c]
                pen = 0.0 if action == "quick" else (0.05 if o.restaurant.id in used_rest else 0.0) + 0.04 * used_cuisine.get(o.restaurant.cuisine, 0)
                return o.score - pen

            key = (lambda c: (candidates[c].eta, -adj(c), c)) if action == "quick" else (lambda c: (-adj(c), c))
            best = min(candidates, key=key)
            picked.append(best)
            o = candidates.pop(best)
            used_rest.add(o.restaurant.id)
            used_cuisine[o.restaurant.cuisine] = used_cuisine.get(o.restaurant.cuisine, 0) + 1

    suggestions = [_suggestion(groups[c][0], groups[c], ctx, action, fastest_eta, max_total) for c in picked]
    remaining = [c for c in groups if c not in excluded and c not in picked]
    return {
        "suggestions": suggestions,
        "has_more": bool(remaining),
        "eligible_categories": len(groups),
        "eligible_offers": len(offers),
        "stats": stats,
        "max_total": max_total,
        "min_spice": min_spice,
    }


def usual_suggestions(db: Session, user: User, ctx: DiscoveryContext, usual: dict[str, Any] | None) -> tuple[list[dict[str, Any]], list[str]]:
    """Revalidate the last order against today's DB: dish exists, restaurant open and in the user's city,
    diet/allergen safety, current price and ETA. Returns (suggestions, notices)."""
    if not usual:
        return [], []
    notices: list[str] = []
    out: list[dict[str, Any]] = []
    meta = load_metadata()
    for it in usual.get("items", [])[:3]:
        d = db.get(Dish, it.get("dish_id", ""))
        if d is None:
            notices.append(f"{it.get('name', 'A dish')} from your last order is no longer on the menu.")
            continue
        r = db.get(Restaurant, d.restaurant_id)
        if r is None or not r.is_open:
            notices.append(f"{d.name} is unavailable right now: {r.name if r else 'the restaurant'} is closed.")
            continue
        if r.city.lower() != user.city.lower():
            notices.append(f"{d.name} is from {r.city}; your delivery city is now {user.city}.")
            continue
        ok, why = check_dish_safety(user, d)
        if not ok:
            notices.append(f"{d.name} no longer fits your profile: {' '.join(why)}")
            continue
        fee = compute_delivery_fee(d.price)
        dist, eta = compute_eta_minutes(user, r, d.prep_minutes)
        m = meta.get(d.id) or build_dish_metadata({"id": d.id, "name": d.name, "veg_type": d.veg_type, "spice_level": d.spice_level}, r.cuisine)
        o = Offer(d, r, m, d.price, fee, d.price + fee, eta, dist)
        score_offer(o, ctx, "usual", weights())
        s = _suggestion(o, [o], ctx, "usual", eta, None)
        old_price = it.get("unit_price")
        if isinstance(old_price, int) and old_price != d.price:
            s["reasons"] = (s["reasons"] + [f"Price now ₹{d.price} (was ₹{old_price})"])[:3]
        out.append(s)
    return out, notices
