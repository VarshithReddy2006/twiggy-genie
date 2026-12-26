from __future__ import annotations

import asyncio
import json
import secrets
import uuid
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any
from sqlalchemy.orm import Session

from backend.app.config import settings
from backend.app.models import (
    Dish,
    GroupOrder,
    GroupOrderItem,
    Order,
    OrderConfirmation,
    OrderEvent,
    Restaurant,
    User,
)
from backend.app.schemas import normalize_allergens, normalize_diet
from backend.app.services.commerce import (
    _ORDER_EVENT_NOTES,
    _call_in_app_loop,
    _schedule_order_simulator,
    compute_delivery_fee,
    compute_eta_minutes,
    serialize_order,
)
from backend.app.services.guardrails import (
    GuardrailViolation,
    check_dish_safety,
    compute_cart_hash,
    parse_json_list,
    validate_add_to_cart,
    validate_delivery_location,
    verify_confirmation_for_order,
)

# In-memory SSE subscriber queues keyed by group_code
_group_subscribers: dict[str, list[asyncio.Queue]] = {}


def subscribe_group(code: str) -> asyncio.Queue:
    q: asyncio.Queue = asyncio.Queue()
    _group_subscribers.setdefault(code, []).append(q)
    return q


def unsubscribe_group(code: str, q: asyncio.Queue) -> None:
    subs = _group_subscribers.get(code)
    if subs and q in subs:
        subs.remove(q)
        if not subs:
            _group_subscribers.pop(code, None)


def _broadcast_group(code: str, payload: dict[str, Any]) -> None:
    # asyncio.Queue is not thread-safe: deliver on the serving event loop (fixes sync threadpool SSE bug).
    _call_in_app_loop(_broadcast_group_now, code, payload)


def _broadcast_group_now(code: str, payload: dict[str, Any]) -> None:
    for q in list(_group_subscribers.get(code, [])):
        try:
            q.put_nowait(payload)
        except asyncio.QueueFull:
            pass


def _as_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)


def _make_group_code(db: Session) -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    for _ in range(10):
        code = "GRP-" + "".join(secrets.choice(alphabet) for _ in range(4))
        if not db.get(GroupOrder, code):
            return code
    return f"GRP-{uuid.uuid4().hex[:6].upper()}"


def create_group_order(db: Session, host: User, restaurant_id: str | None = None) -> dict[str, Any]:
    rest_id = None
    if restaurant_id:
        r = db.get(Restaurant, restaurant_id.strip().upper())
        if not r:
            raise GuardrailViolation("RESTAURANT_NOT_FOUND", f"Restaurant '{restaurant_id}' not found.", status_code=404)
        if not r.is_open:
            raise GuardrailViolation("RESTAURANT_CLOSED", f"'{r.name}' is currently closed.", status_code=400)
        rest_id = r.id

    code = _make_group_code(db)
    host_first = (host.name or "Host").strip().split()[0][:40]
    group = GroupOrder(
        id=code,
        host_user_id=host.id,
        host_first_name=host_first,
        restaurant_id=rest_id,
        city=host.city,
        status="OPEN",
        expires_at=datetime.now(timezone.utc) + timedelta(hours=2),
    )
    db.add(group)
    db.commit()
    db.refresh(group)
    return serialize_group_order(db, group)


def _get_group_or_404(db: Session, code: str) -> GroupOrder:
    g = db.get(GroupOrder, code.strip().upper())
    if not g:
        raise GuardrailViolation("GROUP_NOT_FOUND", f"Group order '{code}' not found.", status_code=404)
    return g


def serialize_group_order(db: Session, group: GroupOrder) -> dict[str, Any]:
    restaurant = db.get(Restaurant, group.restaurant_id) if group.restaurant_id else None
    host = db.get(User, group.host_user_id)
    rows = db.query(GroupOrderItem).filter(GroupOrderItem.group_order_id == group.id).order_by(GroupOrderItem.id.asc()).all()

    items_out: list[dict[str, Any]] = []
    by_person: dict[str, dict[str, Any]] = {}
    subtotal = 0
    max_prep = 10
    total_qty = 0

    for row in rows:
        dish = db.get(Dish, row.dish_id)
        if not dish:
            continue
        line_total = dish.price * row.quantity
        subtotal += line_total
        total_qty += row.quantity
        max_prep = max(max_prep, dish.prep_minutes)
        allergens = parse_json_list(row.participant_allergens_json)

        item_dict = {
            "id": row.id,
            "participant_name": row.participant_name,
            "participant_diet": row.participant_diet,
            "participant_allergens": allergens,
            "dish_id": dish.id,
            "name": dish.name,
            "veg_type": dish.veg_type,
            "jain_friendly": dish.jain_friendly,
            "spice_level": dish.spice_level,
            "dish_allergens": parse_json_list(dish.allergens_json),
            "unit_price": dish.price,
            "quantity": row.quantity,
            "line_total": line_total,
        }
        items_out.append(item_dict)

        p = by_person.setdefault(
            row.participant_name,
            {
                "name": row.participant_name,
                "diet": row.participant_diet,
                "allergens": allergens,
                "subtotal": 0,
                "item_count": 0,
                "items": [],
            },
        )
        p["subtotal"] += line_total
        p["item_count"] += row.quantity
        p["items"].append(item_dict)

    delivery_fee = compute_delivery_fee(subtotal)
    total = subtotal + delivery_fee
    eta_mins = None
    if restaurant and host:
        _, eta_mins = compute_eta_minutes(host, restaurant, max_prep_minutes=max_prep)

    expired = _as_utc(group.expires_at) < datetime.now(timezone.utc)
    # Public non-PII summary (NEVER leaks host email/password/JWT/full street address!)
    return {
        "code": group.id,
        "share_path": f"/group/{group.id}",
        "host_name": group.host_first_name,
        "city": group.city,
        "status": "EXPIRED" if (expired and group.status == "OPEN") else group.status,
        "linked_order_id": group.linked_order_id,
        "expires_at": group.expires_at.isoformat() if group.expires_at else None,
        "restaurant": (
            {
                "id": restaurant.id,
                "name": restaurant.name,
                "city": restaurant.city,
                "cuisine": restaurant.cuisine,
                "is_open": restaurant.is_open,
                "rating": restaurant.rating,
            }
            if restaurant
            else None
        ),
        "items": items_out,
        "participants": list(by_person.values()),
        "participant_count": len(by_person),
        "item_count": total_qty,
        "subtotal": subtotal,
        "delivery_fee": delivery_fee,
        "total": total,
        "eta_minutes": eta_mins,
        "requires_high_value_confirmation": total > settings.HIGH_VALUE_THRESHOLD,
    }


def add_group_item(
    db: Session,
    code: str,
    *,
    participant_name: str,
    participant_diet: str,
    participant_allergens: list[str] | None,
    dish_id: str,
    quantity: int = 1,
) -> dict[str, Any]:
    group = _get_group_or_404(db, code)
    if group.status != "OPEN":
        raise GuardrailViolation("GROUP_NOT_OPEN", f"Group order '{group.id}' is {group.status} and not accepting items.", status_code=409)
    if _as_utc(group.expires_at) < datetime.now(timezone.utc):
        raise GuardrailViolation("GROUP_EXPIRED", f"Group order '{group.id}' has expired.", status_code=410)
    if quantity < 1 or quantity > 20:
        raise GuardrailViolation("INVALID_QUANTITY", "Quantity must be between 1 and 20.", status_code=400)

    clean_name = participant_name.strip()[:80]
    if not clean_name:
        raise GuardrailViolation("NAME_REQUIRED", "Please enter your name before adding items.", status_code=400)

    try:
        diet = normalize_diet(participant_diet)
    except ValueError as exc:
        raise GuardrailViolation("INVALID_DIET", str(exc), status_code=400) from exc
    allergens = normalize_allergens(participant_allergens)

    dish = db.get(Dish, dish_id.strip().upper())
    if not dish:
        raise GuardrailViolation("DISH_NOT_FOUND", f"Dish '{dish_id}' not found.", status_code=404)
    restaurant = db.get(Restaurant, dish.restaurant_id)
    if not restaurant:
        raise GuardrailViolation("RESTAURANT_NOT_FOUND", "Restaurant not found.", status_code=404)

    if group.restaurant_id and group.restaurant_id != restaurant.id:
        locked = db.get(Restaurant, group.restaurant_id)
        raise GuardrailViolation(
            "DIFFERENT_RESTAURANT_GROUP",
            f"This group order is locked to '{locked.name if locked else group.restaurant_id}'. Pick a dish from that restaurant.",
            status_code=409,
        )

    # Strictly enforce the FRIEND's own diet & allergen guardrails + closed-restaurant rule in code!
    pseudo_friend = User(
        id=-1,
        email="friend@group.local",
        password_hash="",
        name=clean_name,
        city=group.city,
        address=group.city,
        lat=0.0,
        lng=0.0,
        diet=diet,
        allergens_json=json.dumps(allergens),
        budget=10000,
    )
    validate_add_to_cart(db, pseudo_friend, restaurant, dish)

    group.restaurant_id = restaurant.id
    edit_token = secrets.token_urlsafe(18)
    item = GroupOrderItem(
        group_order_id=group.id,
        participant_name=clean_name,
        participant_diet=diet,
        participant_allergens_json=json.dumps(allergens),
        dish_id=dish.id,
        quantity=quantity,
        edit_token=edit_token,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    db.refresh(group)
    view = serialize_group_order(db, group)
    _broadcast_group(group.id, view)
    # Return the secret edit_token ONLY to the friend who just added this item (never on public GET /stream).
    return {**view, "added_item_id": item.id, "edit_token": edit_token}


def remove_group_item(
    db: Session,
    code: str,
    item_id: int,
    *,
    actor_user: User | None = None,
    edit_token: str | None = None,
) -> dict[str, Any]:
    group = _get_group_or_404(db, code)
    if group.status != "OPEN":
        raise GuardrailViolation("GROUP_NOT_OPEN", f"Group order '{group.id}' is {group.status}.", status_code=409)
    item = db.get(GroupOrderItem, item_id)
    if not item or item.group_order_id != group.id:
        raise GuardrailViolation("ITEM_NOT_FOUND", "Group item not found.", status_code=404)

    is_host = actor_user is not None and actor_user.id == group.host_user_id
    is_owner = bool(edit_token and item.edit_token and secrets.compare_digest(edit_token.strip(), item.edit_token))
    if not is_host and not is_owner:
        raise GuardrailViolation(
            "FORBIDDEN",
            "Only the host or the browser that added this item (valid edit_token) can remove it.",
            status_code=403,
        )

    db.delete(item)
    db.flush()
    remaining = db.query(GroupOrderItem).filter(GroupOrderItem.group_order_id == group.id).count()
    if remaining == 0 and not group.linked_order_id:
        # Leave restaurant locked if host picked it; only clear nothing destructive
        pass
    db.commit()
    db.refresh(group)
    view = serialize_group_order(db, group)
    _broadcast_group(group.id, view)
    return view


def _group_dish_pairs(db: Session, group_id: str) -> list[tuple[str, int]]:
    rows = db.query(GroupOrderItem).filter(GroupOrderItem.group_order_id == group_id).all()
    counts: dict[str, int] = defaultdict(int)
    for r in rows:
        counts[r.dish_id] += r.quantity
    return sorted(counts.items())


def preview_group_checkout(db: Session, host: User, code: str) -> dict[str, Any]:
    """Host-only preview returning a DB confirmation_id covering all friends' combined items."""
    group = _get_group_or_404(db, code)
    if group.host_user_id != host.id:
        raise GuardrailViolation("GROUP_HOST_ONLY", "Only the group order host can checkout.", status_code=403)
    if group.status != "OPEN":
        raise GuardrailViolation("GROUP_NOT_OPEN", f"Group order is already {group.status}.", status_code=409)

    view = serialize_group_order(db, group)
    if not view["items"] or not view["restaurant"]:
        raise GuardrailViolation("EMPTY_GROUP", "No items have been added to this group order yet.", status_code=400)

    restaurant = db.get(Restaurant, view["restaurant"]["id"])
    if not restaurant or not restaurant.is_open:
        raise GuardrailViolation("RESTAURANT_CLOSED", "This restaurant is closed and cannot accept orders.", status_code=400)
    validate_delivery_location(host, restaurant)

    # Re-verify EVERY item against its own member's diet/allergens, and flag any host-level mismatch clearly
    cross_warnings: list[str] = []
    for it in view["items"]:
        dish = db.get(Dish, it["dish_id"])
        if not dish:
            continue
        pseudo = User(
            id=-1, email="f@g.local", password_hash="", name=it["participant_name"],
            city=group.city, address=group.city, lat=0.0, lng=0.0,
            diet=it["participant_diet"], allergens_json=json.dumps(it["participant_allergens"]), budget=10000,
        )
        validate_add_to_cart(db, pseudo, restaurant, dish)
        host_ok, reasons = check_dish_safety(host, dish)
        if not host_ok:
            cross_warnings.append(f"{it['participant_name']}'s {dish.name}: {'; '.join(reasons)}")

    pairs = _group_dish_pairs(db, group.id)
    conf_id = f"conf_{uuid.uuid4().hex[:16]}"
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=settings.CONFIRMATION_TTL_MINUTES)
    requires_hv = view["total"] > settings.HIGH_VALUE_THRESHOLD

    conf = OrderConfirmation(
        id=conf_id,
        user_id=host.id,
        restaurant_id=restaurant.id,
        cart_snapshot_json=json.dumps(view["items"]),
        cart_hash=compute_cart_hash(pairs),
        subtotal_amount=view["subtotal"],
        delivery_fee=view["delivery_fee"],
        total_amount=view["total"],
        eta_minutes=view["eta_minutes"] or 25,
        delivery_address=host.address,
        requires_high_value_ack=requires_hv,
        expires_at=expires_at,
    )
    db.add(conf)
    db.commit()

    return {
        "confirmation_id": conf_id,
        "group_code": group.id,
        "restaurant": view["restaurant"],
        "items": view["items"],
        "participants": view["participants"],
        "subtotal": view["subtotal"],
        "delivery_fee": view["delivery_fee"],
        "total": view["total"],
        "eta_minutes": view["eta_minutes"] or 25,
        "delivery_address": host.address,
        "requires_second_confirmation": requires_hv,
        "high_value_threshold": settings.HIGH_VALUE_THRESHOLD,
        "cross_member_warnings": cross_warnings,
        "expires_at": expires_at.isoformat(),
    }


def place_group_order(
    db: Session,
    host: User,
    code: str,
    confirmation_id: str,
    confirm_high_value: bool = False,
) -> dict[str, Any]:
    group = _get_group_or_404(db, code)
    if group.host_user_id != host.id:
        raise GuardrailViolation("GROUP_HOST_ONLY", "Only the group order host can place the order.", status_code=403)
    if group.status != "OPEN":
        raise GuardrailViolation("GROUP_NOT_OPEN", f"Group order is already {group.status}.", status_code=409)

    pairs = _group_dish_pairs(db, group.id)
    if not pairs:
        raise GuardrailViolation("EMPTY_GROUP", "Group order has no items.", status_code=400)

    conf = db.get(OrderConfirmation, confirmation_id.strip())
    verify_confirmation_for_order(conf, host, compute_cart_hash(pairs), confirm_high_value)

    restaurant = db.get(Restaurant, conf.restaurant_id)
    if not restaurant or not restaurant.is_open:
        raise GuardrailViolation("RESTAURANT_CLOSED", "This restaurant is closed.", status_code=400)
    validate_delivery_location(host, restaurant, expected_address=conf.delivery_address)

    now = datetime.now(timezone.utc)
    order_id = f"ORD-{uuid.uuid4().hex[:8].upper()}"
    # Atomic compare-and-set claim prevents concurrent duplicate group orders with the same confirmation_id.
    claimed_conf = (
        db.query(OrderConfirmation)
        .filter(
            OrderConfirmation.id == conf.id,
            OrderConfirmation.user_id == host.id,
            OrderConfirmation.used_at.is_(None),
        )
        .update({OrderConfirmation.used_at: now}, synchronize_session=False)
    )
    if claimed_conf != 1:
        db.rollback()
        raise GuardrailViolation(
            "CONFIRMATION_ALREADY_USED",
            "This confirmation_id has already been used. Call preview_group_checkout again.",
            status_code=409,
        )
    claimed_group = (
        db.query(GroupOrder)
        .filter(GroupOrder.id == group.id, GroupOrder.status == "OPEN")
        .update({GroupOrder.status: "LOCKED"}, synchronize_session=False)
    )
    if claimed_group != 1:
        db.rollback()
        raise GuardrailViolation(
            "GROUP_NOT_OPEN",
            "This group order is already being placed or is no longer open.",
            status_code=409,
        )

    order = Order(
        id=order_id,
        user_id=host.id,
        restaurant_id=conf.restaurant_id,
        restaurant_name=restaurant.name,
        items_json=conf.cart_snapshot_json,
        subtotal_amount=conf.subtotal_amount,
        delivery_fee=conf.delivery_fee,
        total_amount=conf.total_amount,
        delivery_address=host.address,
        eta_minutes=conf.eta_minutes,
        status="PLACED",
        status_updated_at=now,
        created_at=now,
    )
    db.add(order)
    db.flush()
    db.add(OrderEvent(order_id=order_id, status="PLACED", note=f"Group order {group.id} placed. {_ORDER_EVENT_NOTES['PLACED']}", timestamp=now))
    group.status = "ORDERED"
    group.linked_order_id = order_id
    db.commit()
    db.refresh(order)
    db.refresh(group)

    _schedule_order_simulator(order.id)
    _broadcast_group(group.id, serialize_group_order(db, group))
    return serialize_order(db, order)


def list_host_groups(db: Session, host: User) -> list[dict[str, Any]]:
    rows = (
        db.query(GroupOrder)
        .filter(GroupOrder.host_user_id == host.id)
        .order_by(GroupOrder.created_at.desc())
        .limit(10)
        .all()
    )
    return [serialize_group_order(db, g) for g in rows]
