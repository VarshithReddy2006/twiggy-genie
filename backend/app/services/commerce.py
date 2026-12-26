from __future__ import annotations

import asyncio
import json
import math
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any
from sqlalchemy.orm import Session

from backend.app.config import settings
from backend.app.database import SessionLocal
from backend.app.models import Cart, CartItem, Dish, Order, OrderConfirmation, OrderEvent, Restaurant, User
from backend.app.services.guardrails import (
    GuardrailViolation,
    check_dish_safety,
    compute_cart_hash,
    find_allergen_conflicts,
    is_diet_compatible,
    parse_json_list,
    validate_add_to_cart,
    validate_delivery_location,
    verify_confirmation_for_order,
)
from backend.app.services.sanitizer import wrap_untrusted

ORDER_SEQUENCE = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]
CANCELLABLE_STATUSES = {"PLACED", "ACCEPTED", "PREPARING"}
_ORDER_EVENT_NOTES = {
    "PLACED": "Order placed and waiting for restaurant acceptance.",
    "ACCEPTED": "Restaurant accepted your order.",
    "PREPARING": "Kitchen is freshly preparing your dishes.",
    "OUT_FOR_DELIVERY": "Delivery partner picked up your order and is on the way.",
    "DELIVERED": "Order delivered. Enjoy your meal!",
    "CANCELLED": "Order cancelled by user.",
}


# In-memory SSE subscriber queues keyed by order_id
_order_subscribers: dict[str, list[asyncio.Queue]] = {}
_simulator_tasks: dict[str, asyncio.Task] = {}
# The application's event loop, bound at startup. Sync endpoints (FastAPI threadpool) and the chat
# agent (asyncio.to_thread) run in worker threads with no running loop, so they hand work to this loop.
_app_loop: asyncio.AbstractEventLoop | None = None


def bind_app_event_loop(loop: asyncio.AbstractEventLoop | None) -> None:
    global _app_loop
    _app_loop = loop


def _running_loop() -> asyncio.AbstractEventLoop | None:
    try:
        return asyncio.get_running_loop()
    except RuntimeError:
        return None


def _call_in_app_loop(fn, *args) -> bool:
    """Run fn(*args) on the app loop: directly if we are on it, else thread-safely. Returns False if no loop."""
    running = _running_loop()
    if running is not None:
        fn(*args)
        return True
    loop = _app_loop
    if loop is None or loop.is_closed():
        return False
    loop.call_soon_threadsafe(fn, *args)
    return True


def subscribe_order(order_id: str) -> asyncio.Queue:
    q: asyncio.Queue = asyncio.Queue()
    _order_subscribers.setdefault(order_id, []).append(q)
    return q


def unsubscribe_order(order_id: str, q: asyncio.Queue) -> None:
    subs = _order_subscribers.get(order_id)
    if subs and q in subs:
        subs.remove(q)
        if not subs:
            _order_subscribers.pop(order_id, None)


def _broadcast_order_event(order_id: str, event_payload: dict[str, Any]) -> None:
    # asyncio.Queue is not thread-safe: deliver on the loop that owns the SSE consumers.
    _call_in_app_loop(_broadcast_now, order_id, event_payload)


def _broadcast_now(order_id: str, event_payload: dict[str, Any]) -> None:
    for q in list(_order_subscribers.get(order_id, [])):
        try:
            q.put_nowait(event_payload)
        except asyncio.QueueFull:
            pass


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lng2 - lng1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return r * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def compute_eta_minutes(user: User, restaurant: Restaurant, max_prep_minutes: int = 15) -> tuple[float, int]:
    dist_km = haversine_km(user.lat, user.lng, restaurant.lat, restaurant.lng)
    # Urban delivery assumption: ~15 km/h (~4 mins/km), minimum 8 mins travel
    travel_minutes = max(8, round(dist_km * 4))
    return round(dist_km, 2), int(max_prep_minutes) + travel_minutes


def compute_delivery_fee(subtotal: int) -> int:
    if subtotal <= 0:
        return 0
    return 0 if subtotal >= settings.FREE_DELIVERY_THRESHOLD else settings.DELIVERY_FEE


def serialize_dish(dish: Dish, user: User | None = None) -> dict[str, Any]:
    allergens = parse_json_list(dish.allergens_json)
    data = {
        "id": dish.id,
        "restaurant_id": dish.restaurant_id,
        "name": dish.name,
        "veg_type": dish.veg_type,
        "jain_friendly": dish.jain_friendly,
        "spice_level": dish.spice_level,
        "allergens": allergens,
        "price": dish.price,
        "prep_minutes": dish.prep_minutes,
        "rating": dish.rating,
    }
    if user is not None:
        safe, reasons = check_dish_safety(user, dish)
        data["safe_for_user"] = safe
        if reasons:
            data["safety_warnings"] = reasons
    return data


def serialize_restaurant(
    r: Restaurant,
    user: User,
    *,
    max_prep_minutes: int = 15,
    wrap_description_for_llm: bool = False,
    matching_dishes: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    dist_km, eta_mins = compute_eta_minutes(user, r, max_prep_minutes=max_prep_minutes)
    desc = r.sanitized_description or ""
    if wrap_description_for_llm:
        desc = wrap_untrusted(desc)
    data = {
        "id": r.id,
        "name": r.name,
        "city": r.city,
        "cuisine": r.cuisine,
        "description": desc,
        "injection_sanitized": bool(r.injection_detected),
        "rating": r.rating,
        "open_hours": r.open_hours,
        "is_open": r.is_open,
        "price_band": r.price_band,
        "distance_km": dist_km,
        "eta_minutes": eta_mins,
    }
    if matching_dishes is not None:
        data["matching_dishes"] = matching_dishes
    return data


def search_restaurants_service(
    db: Session,
    user: User,
    *,
    query: str | None = None,
    city: str | None = None,
    cuisine: str | None = None,
    veg_only: bool = False,
    jain_only: bool = False,
    max_price: int | None = None,
    max_total_price: int | None = None,
    min_rating: float | None = None,
    max_eta_minutes: int | None = None,
    spice_level_min: int | None = None,
    spice_level_max: int | None = None,
    sort: str | None = None,
    only_open: bool = False,
    include_sample_dishes: bool = True,
    wrap_description_for_llm: bool = False,
    limit: int = 15,
    sample_limit: int = 3,
) -> list[dict[str, Any]]:
    target_city = (city or user.city or "").strip()
    q = db.query(Restaurant)
    if target_city and target_city.lower() != "all":
        q = q.filter(Restaurant.city.ilike(target_city))
    if cuisine:
        q = q.filter(Restaurant.cuisine.ilike(f"%{cuisine.strip()}%"))
    if min_rating is not None:
        q = q.filter(Restaurant.rating >= min_rating)
    if only_open:
        q = q.filter(Restaurant.is_open.is_(True))

    restaurants = q.order_by(Restaurant.is_open.desc(), Restaurant.rating.desc()).all()
    # Bulk-load dishes for all matched restaurants (2 queries total, eliminates N+1)
    dishes_by_rest: dict[str, list[Dish]] = {r.id: [] for r in restaurants}
    if restaurants:
        for d in db.query(Dish).filter(Dish.restaurant_id.in_([r.id for r in restaurants])).all():
            dishes_by_rest.setdefault(d.restaurant_id, []).append(d)

    q_text = (query or "").strip().lower()
    user_allergens = parse_json_list(user.allergens_json)

    results: list[dict[str, Any]] = []
    for r in restaurants:
        dishes = dishes_by_rest.get(r.id, [])
        safe_dishes: list[Dish] = []
        for d in dishes:
            if veg_only and d.veg_type != "veg":
                continue
            if jain_only and not (d.veg_type == "veg" and d.jain_friendly):
                continue
            if not is_diet_compatible(user.diet, d.veg_type, d.jain_friendly):
                continue
            if find_allergen_conflicts(user_allergens, parse_json_list(d.allergens_json)):
                continue
            if max_price is not None and d.price > max_price:
                continue
            if max_total_price is not None and (d.price + compute_delivery_fee(d.price)) > max_total_price:
                continue
            if spice_level_min is not None and d.spice_level < spice_level_min:
                continue
            if spice_level_max is not None and d.spice_level > spice_level_max:
                continue
            safe_dishes.append(d)

        rest_name_match = q_text in r.name.lower() or q_text in r.cuisine.lower() or q_text in (r.sanitized_description or "").lower()
        if q_text:
            dish_matches = [d for d in safe_dishes if q_text in d.name.lower()]
            if not rest_name_match and not dish_matches:
                continue
            chosen_dishes = dish_matches if dish_matches else safe_dishes
        else:
            chosen_dishes = safe_dishes

        has_dish_filters = any(
            [
                veg_only,
                jain_only,
                max_price is not None,
                max_total_price is not None,
                spice_level_min is not None,
                spice_level_max is not None,
            ]
        )
        if has_dish_filters and not chosen_dishes:
            continue

        # ETA uses fastest matching dish prep time (so max_eta filter reflects real orderability)
        if chosen_dishes:
            prep_for_eta = min(d.prep_minutes for d in chosen_dishes)
        else:
            prep_for_eta = 15
        _, eta_mins = compute_eta_minutes(user, r, max_prep_minutes=prep_for_eta)
        if max_eta_minutes is not None:
            if eta_mins > max_eta_minutes:
                # Try filtering dishes whose prep + travel <= max_eta_minutes
                chosen_dishes = [
                    d for d in chosen_dishes if compute_eta_minutes(user, r, d.prep_minutes)[1] <= max_eta_minutes
                ]
                if not chosen_dishes:
                    continue
                prep_for_eta = min(d.prep_minutes for d in chosen_dishes)

        if sort == "cheapest":
            chosen_dishes.sort(key=lambda d: (d.price + compute_delivery_fee(d.price), d.price, -d.rating))
        else:
            chosen_dishes.sort(key=lambda d: (-d.rating, d.price))
        sample_payload = (
            [{**serialize_dish(d, user), "eta_minutes": compute_eta_minutes(user, r, d.prep_minutes)[1]} for d in chosen_dishes[:sample_limit]] if include_sample_dishes else None
        )
        row = serialize_restaurant(
            r,
            user,
            max_prep_minutes=prep_for_eta,
            wrap_description_for_llm=wrap_description_for_llm,
            matching_dishes=sample_payload,
        )
        row["safe_dish_count"] = len(chosen_dishes)
        if chosen_dishes:
            cheapest_d = min(chosen_dishes, key=lambda d: d.price + compute_delivery_fee(d.price))
            c_fee = compute_delivery_fee(cheapest_d.price)
            row["min_estimated_total"] = cheapest_d.price + c_fee
        else:
            row["min_estimated_total"] = None
        results.append(row)

    # Sort open restaurants first; honor optional sort mode while keeping backward-compatible default
    def _sort_key(item: dict[str, Any]):
        open_rank = 0 if item["is_open"] else 1
        if sort == "cheapest":
            tot = item["min_estimated_total"] if item.get("min_estimated_total") is not None else 999999
            return (open_rank, tot, item["eta_minutes"], -item["rating"], item["id"])
        if sort == "fastest":
            return (open_rank, item["eta_minutes"], -item["rating"], item["id"])
        if sort == "highest_rated":
            return (open_rank, -item["rating"], item["eta_minutes"], item["id"])
        if sort == "nearest":
            return (open_rank, item["distance_km"], item["eta_minutes"], -item["rating"], item["id"])
        exact_boost = 0 if (q_text and q_text in item["name"].lower()) else 1
        return (open_rank, exact_boost, -item["rating"], item["eta_minutes"])

    results.sort(key=_sort_key)
    return results[:limit]


def get_menu_service(
    db: Session,
    user: User,
    restaurant_id: str,
    *,
    query: str | None = None,
    max_price: int | None = None,
    spice_level_min: int | None = None,
    spice_level_max: int | None = None,
    include_unsafe: bool = False,
    wrap_description_for_llm: bool = False,
) -> dict[str, Any]:
    r = db.get(Restaurant, restaurant_id.strip().upper())
    if not r:
        raise GuardrailViolation("RESTAURANT_NOT_FOUND", f"Restaurant '{restaurant_id}' not found.", status_code=404)

    dishes = db.query(Dish).filter(Dish.restaurant_id == r.id).order_by(Dish.rating.desc(), Dish.price.asc()).all()
    q_text = (query or "").strip().lower()
    safe_list: list[dict[str, Any]] = []
    filtered_out_count = 0

    for d in dishes:
        if q_text and q_text not in d.name.lower():
            continue
        if max_price is not None and d.price > max_price:
            continue
        if spice_level_min is not None and d.spice_level < spice_level_min:
            continue
        if spice_level_max is not None and d.spice_level > spice_level_max:
            continue
        ok, _ = check_dish_safety(user, d)
        if not ok:
            filtered_out_count += 1
            if not include_unsafe:
                continue
        item = serialize_dish(d, user)
        _, eta_mins = compute_eta_minutes(user, r, d.prep_minutes)
        item["eta_minutes"] = eta_mins
        safe_list.append(item)

    return {
        "restaurant": serialize_restaurant(r, user, wrap_description_for_llm=wrap_description_for_llm),
        "user_diet": user.diet,
        "user_allergens": parse_json_list(user.allergens_json),
        "filtered_out_unsafe_count": filtered_out_count,
        "dishes": safe_list,
    }


def _get_or_create_cart(db: Session, user: User) -> Cart:
    cart = db.query(Cart).filter(Cart.user_id == user.id).first()
    if not cart:
        cart = Cart(user_id=user.id, restaurant_id=None)
        db.add(cart)
        db.commit()
        db.refresh(cart)
    return cart


def serialize_cart(db: Session, user: User, cart: Cart | None = None) -> dict[str, Any]:
    if cart is None:
        cart = _get_or_create_cart(db, user)
    items = db.query(CartItem).filter(CartItem.cart_id == cart.id).all()
    if not items:
        return {
            "restaurant": None,
            "items": [],
            "item_count": 0,
            "subtotal": 0,
            "delivery_fee": 0,
            "total": 0,
            "eta_minutes": None,
            "delivery_address": user.address,
            "user_budget": user.budget,
            "exceeds_budget": False,
            "requires_high_value_confirmation": False,
        }

    restaurant = db.get(Restaurant, cart.restaurant_id) if cart.restaurant_id else None
    item_payload: list[dict[str, Any]] = []
    subtotal = 0
    max_prep = 10
    total_qty = 0

    for ci in items:
        dish = db.get(Dish, ci.dish_id)
        if not dish:
            continue
        if restaurant is None:
            restaurant = db.get(Restaurant, dish.restaurant_id)
        line_total = dish.price * ci.quantity
        subtotal += line_total
        total_qty += ci.quantity
        max_prep = max(max_prep, dish.prep_minutes)
        item_payload.append(
            {
                "dish_id": dish.id,
                "name": dish.name,
                "veg_type": dish.veg_type,
                "jain_friendly": dish.jain_friendly,
                "spice_level": dish.spice_level,
                "allergens": parse_json_list(dish.allergens_json),
                "unit_price": dish.price,
                "quantity": ci.quantity,
                "line_total": line_total,
            }
        )

    delivery_fee = compute_delivery_fee(subtotal)
    total = subtotal + delivery_fee
    dist_km, eta_mins = (
        compute_eta_minutes(user, restaurant, max_prep_minutes=max_prep) if restaurant else (0.0, max_prep + 10)
    )

    return {
        "restaurant": (
            {
                "id": restaurant.id,
                "name": restaurant.name,
                "city": restaurant.city,
                "cuisine": restaurant.cuisine,
                "is_open": restaurant.is_open,
                "distance_km": dist_km,
            }
            if restaurant
            else None
        ),
        "items": item_payload,
        "item_count": total_qty,
        "subtotal": subtotal,
        "delivery_fee": delivery_fee,
        "total": total,
        "eta_minutes": eta_mins,
        "delivery_address": user.address,
        "user_budget": user.budget,
        "exceeds_budget": total > user.budget,
        "requires_high_value_confirmation": total > settings.HIGH_VALUE_THRESHOLD,
    }


def add_to_cart_service(db: Session, user: User, dish_id: str, quantity: int = 1) -> dict[str, Any]:
    if quantity < 1 or quantity > 50:
        raise GuardrailViolation("INVALID_QUANTITY", "Quantity must be between 1 and 50.", status_code=400)
    dish = db.get(Dish, dish_id.strip().upper())
    if not dish:
        raise GuardrailViolation("DISH_NOT_FOUND", f"Dish '{dish_id}' not found.", status_code=404)
    restaurant = db.get(Restaurant, dish.restaurant_id)
    if not restaurant:
        raise GuardrailViolation("RESTAURANT_NOT_FOUND", "Restaurant for dish not found.", status_code=404)

    # Mandatory code-level guardrails: closed restaurant, diet, allergen
    validate_add_to_cart(db, user, restaurant, dish)

    cart = _get_or_create_cart(db, user)
    existing_items = db.query(CartItem).filter(CartItem.cart_id == cart.id).all()
    if existing_items and cart.restaurant_id and cart.restaurant_id != restaurant.id:
        old_rest = db.get(Restaurant, cart.restaurant_id)
        old_name = old_rest.name if old_rest else cart.restaurant_id
        raise GuardrailViolation(
            "DIFFERENT_RESTAURANT_CART",
            f"Your cart already has items from '{old_name}'. Clear the cart before adding dishes from '{restaurant.name}'.",
            status_code=409,
            details={"current_restaurant_id": cart.restaurant_id, "requested_restaurant_id": restaurant.id},
        )

    cart.restaurant_id = restaurant.id
    item = db.query(CartItem).filter(CartItem.cart_id == cart.id, CartItem.dish_id == dish.id).first()
    if item:
        item.quantity += quantity
    else:
        item = CartItem(cart_id=cart.id, dish_id=dish.id, quantity=quantity)
        db.add(item)
    cart.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(cart)
    return serialize_cart(db, user, cart)


def update_cart_item_service(db: Session, user: User, dish_id: str, quantity: int) -> dict[str, Any]:
    if quantity < 0 or quantity > 50:
        raise GuardrailViolation("INVALID_QUANTITY", "Quantity must be between 0 and 50 (0 removes the dish).", status_code=400)
    cart = _get_or_create_cart(db, user)
    item = db.query(CartItem).filter(CartItem.cart_id == cart.id, CartItem.dish_id == dish_id.strip().upper()).first()
    if not item:
        raise GuardrailViolation("ITEM_NOT_IN_CART", f"Dish '{dish_id}' is not in your cart.", status_code=404)
    if quantity > 0:
        # Re-check guardrails before keeping/raising a quantity (profile or restaurant status may have changed).
        dish = db.get(Dish, item.dish_id)
        restaurant = db.get(Restaurant, dish.restaurant_id) if dish else None
        if dish and restaurant:
            validate_add_to_cart(db, user, restaurant, dish)
    if quantity <= 0:
        db.delete(item)
    else:
        item.quantity = quantity
    db.flush()
    remaining = db.query(CartItem).filter(CartItem.cart_id == cart.id).count()
    if remaining == 0:
        cart.restaurant_id = None
    cart.updated_at = datetime.now(timezone.utc)
    db.commit()
    return serialize_cart(db, user, cart)


def clear_cart_service(db: Session, user: User) -> dict[str, Any]:
    cart = _get_or_create_cart(db, user)
    db.query(CartItem).filter(CartItem.cart_id == cart.id).delete()
    cart.restaurant_id = None
    cart.updated_at = datetime.now(timezone.utc)
    db.commit()
    return serialize_cart(db, user, cart)


def preview_order_service(db: Session, user: User) -> dict[str, Any]:
    cart = _get_or_create_cart(db, user)
    cart_items = db.query(CartItem).filter(CartItem.cart_id == cart.id).all()
    if not cart_items:
        raise GuardrailViolation("EMPTY_CART", "Your cart is empty. Add items before previewing an order.", status_code=400)

    # Re-verify every single dish and restaurant status right before previewing!
    pairs: list[tuple[str, int]] = []
    for ci in cart_items:
        dish = db.get(Dish, ci.dish_id)
        if not dish:
            raise GuardrailViolation("DISH_NOT_FOUND", f"Dish '{ci.dish_id}' no longer exists.", status_code=404)
        restaurant = db.get(Restaurant, dish.restaurant_id)
        if not restaurant:
            raise GuardrailViolation("RESTAURANT_NOT_FOUND", "Restaurant no longer exists.", status_code=404)
        validate_add_to_cart(db, user, restaurant, dish)
        validate_delivery_location(user, restaurant)
        pairs.append((dish.id, ci.quantity))

    view = serialize_cart(db, user, cart)
    conf_id = f"conf_{uuid.uuid4().hex[:16]}"
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=settings.CONFIRMATION_TTL_MINUTES)
    requires_hv = view["total"] > settings.HIGH_VALUE_THRESHOLD

    confirmation = OrderConfirmation(
        id=conf_id,
        user_id=user.id,
        restaurant_id=view["restaurant"]["id"],
        cart_snapshot_json=json.dumps(view["items"]),
        cart_hash=compute_cart_hash(pairs),
        subtotal_amount=view["subtotal"],
        delivery_fee=view["delivery_fee"],
        total_amount=view["total"],
        eta_minutes=view["eta_minutes"],
        delivery_address=user.address,  # Strictly from user profile, never merchant text!
        requires_high_value_ack=requires_hv,
        expires_at=expires_at,
    )
    db.add(confirmation)
    db.commit()

    return {
        "confirmation_id": conf_id,
        "restaurant": view["restaurant"],
        "items": view["items"],
        "subtotal": view["subtotal"],
        "delivery_fee": view["delivery_fee"],
        "total": view["total"],
        "eta_minutes": view["eta_minutes"],
        "delivery_address": user.address,
        "user_budget": user.budget,
        "exceeds_budget": view["exceeds_budget"],
        "requires_second_confirmation": requires_hv,
        "high_value_threshold": settings.HIGH_VALUE_THRESHOLD,
        "expires_at": expires_at.isoformat(),
        "next_step": (
            f"Order exceeds Rs.{settings.HIGH_VALUE_THRESHOLD}. Ask the user for explicit second confirmation, "
            "then call place_order with confirmation_id and confirm_high_value=true."
            if requires_hv
            else "Show this preview to the user and wait for explicit 'yes' before calling place_order."
        ),
    }


def _schedule_order_simulator(order_id: str) -> None:
    """Start the lifecycle task for an order from any thread (REST threadpool, chat worker, MCP loop)."""
    _call_in_app_loop(_start_simulator_task, order_id)


def _start_simulator_task(order_id: str) -> None:
    task = _simulator_tasks.get(order_id)
    if task is not None and not task.done():
        return
    _simulator_tasks[order_id] = asyncio.get_running_loop().create_task(_simulate_order_lifecycle(order_id))


def resume_inflight_orders() -> int:
    """Restart lifecycle tasks for orders left in a non-terminal state (e.g. after a server restart)."""
    with SessionLocal() as db:
        ids = [o.id for o in db.query(Order).filter(Order.status.in_(ORDER_SEQUENCE[:-1])).all()]
    for oid in ids:
        _schedule_order_simulator(oid)
    return len(ids)


async def _simulate_order_lifecycle(order_id: str) -> None:
    interval = max(0.05, settings.ORDER_SIM_INTERVAL_SECONDS)
    with SessionLocal() as db:
        order = db.get(Order, order_id)
        if not order or order.status not in ORDER_SEQUENCE[:-1]:
            return
        remaining = ORDER_SEQUENCE[ORDER_SEQUENCE.index(order.status) + 1 :]
    for next_status in remaining:
        await asyncio.sleep(interval)
        with SessionLocal() as db:
            order = db.get(Order, order_id)
            if not order or order.status in ("CANCELLED", "DELIVERED"):
                return
            now = datetime.now(timezone.utc)
            prev_status = ORDER_SEQUENCE[ORDER_SEQUENCE.index(next_status) - 1]
            # Compare-and-set: a concurrent cancel must win over the simulator (no lost update).
            updated = (
                db.query(Order)
                .filter(Order.id == order_id, Order.status == prev_status)
                .update({Order.status: next_status, Order.status_updated_at: now}, synchronize_session=False)
            )
            if updated != 1:
                db.rollback()
                return
            ev = OrderEvent(
                order_id=order.id,
                status=next_status,
                note=_ORDER_EVENT_NOTES[next_status],
                timestamp=now,
            )
            db.add(ev)
            db.commit()
            _broadcast_order_event(
                order_id,
                {
                    "order_id": order_id,
                    "status": next_status,
                    "note": ev.note,
                    "timestamp": now.isoformat(),
                },
            )


def place_order_service(
    db: Session,
    user: User,
    confirmation_id: str,
    confirm_high_value: bool = False,
    start_simulator: bool = True,
) -> dict[str, Any]:
    if not confirmation_id or not confirmation_id.strip():
        raise GuardrailViolation(
            "CONFIRMATION_REQUIRED",
            "confirmation_id from preview_order is required before calling place_order.",
            status_code=400,
        )

    cart = _get_or_create_cart(db, user)
    cart_items = db.query(CartItem).filter(CartItem.cart_id == cart.id).all()
    if not cart_items:
        raise GuardrailViolation("EMPTY_CART", "Cart is empty. Cannot place order.", status_code=400)

    pairs = [(ci.dish_id, ci.quantity) for ci in cart_items]
    current_hash = compute_cart_hash(pairs)
    confirmation = db.get(OrderConfirmation, confirmation_id.strip())

    # Mandatory confirmation checks in code
    verify_confirmation_for_order(confirmation, user, current_hash, confirm_high_value)

    # Re-verify restaurant & every dish safety at order-placement time
    for ci in cart_items:
        dish = db.get(Dish, ci.dish_id)
        if not dish:
            raise GuardrailViolation("DISH_NOT_FOUND", f"Dish '{ci.dish_id}' missing.", status_code=404)
        restaurant = db.get(Restaurant, dish.restaurant_id)
        if not restaurant:
            raise GuardrailViolation("RESTAURANT_NOT_FOUND", "Restaurant missing.", status_code=404)
        validate_add_to_cart(db, user, restaurant, dish)
        validate_delivery_location(user, restaurant, expected_address=confirmation.delivery_address)

    restaurant = db.get(Restaurant, confirmation.restaurant_id)
    now = datetime.now(timezone.utc)
    order_id = f"ORD-{uuid.uuid4().hex[:8].upper()}"

    # Atomic compare-and-set claim prevents concurrent duplicate orders with the same confirmation_id.
    claimed = (
        db.query(OrderConfirmation)
        .filter(
            OrderConfirmation.id == confirmation.id,
            OrderConfirmation.user_id == user.id,
            OrderConfirmation.used_at.is_(None),
        )
        .update({OrderConfirmation.used_at: now}, synchronize_session=False)
    )
    if claimed != 1:
        db.rollback()
        raise GuardrailViolation(
            "CONFIRMATION_ALREADY_USED",
            "This confirmation_id has already been used. Call preview_order again.",
            status_code=409,
        )

    order = Order(
        id=order_id,
        user_id=user.id,
        restaurant_id=confirmation.restaurant_id,
        restaurant_name=restaurant.name if restaurant else confirmation.restaurant_id,
        items_json=confirmation.cart_snapshot_json,
        subtotal_amount=confirmation.subtotal_amount,
        delivery_fee=confirmation.delivery_fee,
        total_amount=confirmation.total_amount,
        delivery_address=user.address,  # Strictly from user profile
        eta_minutes=confirmation.eta_minutes,
        status="PLACED",
        status_updated_at=now,
        created_at=now,
    )
    db.add(order)
    db.add(OrderEvent(order_id=order_id, status="PLACED", note=_ORDER_EVENT_NOTES["PLACED"], timestamp=now))

    # Clear user's cart atomically
    db.query(CartItem).filter(CartItem.cart_id == cart.id).delete()
    cart.restaurant_id = None
    cart.updated_at = now
    db.commit()
    db.refresh(order)

    if start_simulator:
        _schedule_order_simulator(order.id)
    return serialize_order(db, order)


def serialize_order(db: Session, order: Order) -> dict[str, Any]:
    events = db.query(OrderEvent).filter(OrderEvent.order_id == order.id).order_by(OrderEvent.id.asc()).all()
    return {
        "order_id": order.id,
        "restaurant_id": order.restaurant_id,
        "restaurant_name": order.restaurant_name,
        "items": json.loads(order.items_json or "[]"),
        "subtotal": order.subtotal_amount,
        "delivery_fee": order.delivery_fee,
        "total": order.total_amount,
        "delivery_address": order.delivery_address,
        "eta_minutes": order.eta_minutes,
        "status": order.status,
        "cancellable": order.status in CANCELLABLE_STATUSES,
        "status_updated_at": order.status_updated_at.isoformat() if order.status_updated_at else None,
        "created_at": order.created_at.isoformat() if order.created_at else None,
        "events": [
            {
                "status": ev.status,
                "note": ev.note,
                "timestamp": ev.timestamp.isoformat() if ev.timestamp else None,
            }
            for ev in events
        ],
    }


def list_orders_service(db: Session, user: User) -> list[dict[str, Any]]:
    orders = (
        db.query(Order)
        .filter(Order.user_id == user.id)
        .order_by(Order.created_at.desc())
        .limit(50)
        .all()
    )
    return [serialize_order(db, o) for o in orders]


def track_order_service(db: Session, user: User, order_id: str) -> dict[str, Any]:
    order = db.get(Order, order_id.strip().upper())
    if not order:
        raise GuardrailViolation("ORDER_NOT_FOUND", f"Order '{order_id}' not found.", status_code=404)
    if order.user_id != user.id:
        raise GuardrailViolation("ORDER_FORBIDDEN", "You do not have access to this order.", status_code=403)
    return serialize_order(db, order)


def cancel_order_service(db: Session, user: User, order_id: str) -> dict[str, Any]:
    order = db.get(Order, order_id.strip().upper())
    if not order:
        raise GuardrailViolation("ORDER_NOT_FOUND", f"Order '{order_id}' not found.", status_code=404)
    if order.user_id != user.id:
        raise GuardrailViolation("ORDER_FORBIDDEN", "You do not have access to this order.", status_code=403)
    if order.status == "CANCELLED":
        return serialize_order(db, order)
    if order.status not in CANCELLABLE_STATUSES:
        raise GuardrailViolation(
            "ORDER_NOT_CANCELLABLE",
            f"Order '{order.id}' cannot be cancelled once it is {order.status}.",
            status_code=409,
        )
    now = datetime.now(timezone.utc)
    # Compare-and-set against the simulator: only cancel if the order is still in a cancellable state.
    updated = (
        db.query(Order)
        .filter(Order.id == order.id, Order.status.in_(CANCELLABLE_STATUSES))
        .update({Order.status: "CANCELLED", Order.status_updated_at: now}, synchronize_session=False)
    )
    if updated != 1:
        db.rollback()
        db.refresh(order)
        raise GuardrailViolation(
            "ORDER_NOT_CANCELLABLE",
            f"Order '{order.id}' cannot be cancelled once it is {order.status}.",
            status_code=409,
        )
    ev = OrderEvent(order_id=order.id, status="CANCELLED", note=_ORDER_EVENT_NOTES["CANCELLED"], timestamp=now)
    db.add(ev)
    db.commit()
    db.refresh(order)
    _broadcast_order_event(
        order.id,
        {"order_id": order.id, "status": "CANCELLED", "note": ev.note, "timestamp": now.isoformat()},
    )
    return serialize_order(db, order)


def get_user_usual_service(db: Session, user: User) -> dict[str, Any] | None:
    """Preference memory (G2): return user's most recent delivered/placed order."""
    last = (
        db.query(Order)
        .filter(Order.user_id == user.id, Order.status != "CANCELLED")
        .order_by(Order.created_at.desc())
        .first()
    )
    if not last:
        return None
    items = json.loads(last.items_json or "[]")
    if not items:
        return None
    return {
        "order_id": last.id,
        "restaurant_id": last.restaurant_id,
        "restaurant_name": last.restaurant_name,
        "items": items,
        "total": last.total_amount,
    }
