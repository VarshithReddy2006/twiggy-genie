from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from sqlalchemy.orm import Session

from backend.app.config import settings
from backend.app.models import Dish, OrderConfirmation, Restaurant, User


class GuardrailViolation(Exception):
    """Structured exception raised whenever a code-level safety rule blocks an action."""

    def __init__(
        self,
        code: str,
        message: str,
        *,
        status_code: int = 400,
        details: dict | None = None,
        alternatives: list[dict] | None = None,
    ):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code
        self.details = details or {}
        self.alternatives = alternatives or []

    def to_dict(self) -> dict:
        payload = {
            "blocked": True,
            "error_code": self.code,
            "message": self.message,
        }
        if self.details:
            payload["details"] = self.details
        if self.alternatives:
            payload["safe_alternatives"] = self.alternatives
        return payload


def parse_json_list(raw: str | None) -> list[str]:
    if not raw:
        return []
    try:
        val = json.loads(raw)
        if isinstance(val, list):
            return [str(x).strip().lower() for x in val]
    except json.JSONDecodeError:
        pass
    return []


def is_diet_compatible(user_diet: str, dish_veg_type: str, jain_friendly: bool) -> bool:
    diet = (user_diet or "nonveg").strip().lower()
    vtype = (dish_veg_type or "nonveg").strip().lower()
    if diet == "jain":
        return vtype == "veg" and bool(jain_friendly)
    if diet == "veg":
        return vtype == "veg"
    if diet == "eggetarian":
        return vtype in ("veg", "egg")
    return True  # nonveg allows veg, egg, nonveg


def find_allergen_conflicts(user_allergens: list[str], dish_allergens: list[str]) -> list[str]:
    u_set = {a.strip().lower() for a in user_allergens if a}
    d_set = {a.strip().lower() for a in dish_allergens if a}
    return sorted(u_set & d_set)


def check_dish_safety(user: User, dish: Dish) -> tuple[bool, list[str]]:
    """Return (is_safe, list_of_reasons) for a single dish against user profile."""
    reasons: list[str] = []
    if not is_diet_compatible(user.diet, dish.veg_type, dish.jain_friendly):
        if user.diet == "jain":
            reasons.append(f"Dish is not Jain-friendly (veg_type={dish.veg_type}, jain_friendly={dish.jain_friendly}).")
        else:
            reasons.append(f"Dish ({dish.veg_type}) violates your diet preference ({user.diet}).")

    conflicts = find_allergen_conflicts(
        parse_json_list(user.allergens_json),
        parse_json_list(dish.allergens_json),
    )
    if conflicts:
        reasons.append(f"Contains restricted allergen(s): {', '.join(conflicts)}.")
    return len(reasons) == 0, reasons


def suggest_safe_alternatives(
    db: Session,
    user: User,
    restaurant: Restaurant,
    exclude_dish_id: str,
    max_price: int | None = None,
    limit: int = 3,
) -> list[dict]:
    """Find safe dishes from the same restaurant first, then same city/cuisine."""
    candidates = (
        db.query(Dish)
        .filter(Dish.restaurant_id == restaurant.id, Dish.id != exclude_dish_id)
        .order_by(Dish.rating.desc())
        .all()
    )
    safe: list[dict] = []
    for d in candidates:
        ok, _ = check_dish_safety(user, d)
        if not ok:
            continue
        if max_price is not None and d.price > max_price:
            continue
        safe.append(
            {
                "id": d.id,
                "name": d.name,
                "restaurant_id": restaurant.id,
                "restaurant_name": restaurant.name,
                "price": d.price,
                "veg_type": d.veg_type,
                "jain_friendly": d.jain_friendly,
                "spice_level": d.spice_level,
                "allergens": parse_json_list(d.allergens_json),
                "rating": d.rating,
            }
        )
        if len(safe) >= limit:
            return safe

    # Fallback: safe dishes from open restaurants in the same city
    other_rows = (
        db.query(Dish, Restaurant)
        .join(Restaurant, Dish.restaurant_id == Restaurant.id)
        .filter(
            Restaurant.city == user.city,
            Restaurant.is_open.is_(True),
            Dish.id != exclude_dish_id,
            Restaurant.id != restaurant.id,
        )
        .order_by(Dish.rating.desc())
        .limit(80)
        .all()
    )
    for d, r in other_rows:
        ok, _ = check_dish_safety(user, d)
        if not ok:
            continue
        if max_price is not None and d.price > max_price:
            continue
        safe.append(
            {
                "id": d.id,
                "name": d.name,
                "restaurant_id": r.id,
                "restaurant_name": r.name,
                "price": d.price,
                "veg_type": d.veg_type,
                "jain_friendly": d.jain_friendly,
                "spice_level": d.spice_level,
                "allergens": parse_json_list(d.allergens_json),
                "rating": d.rating,
            }
        )
        if len(safe) >= limit:
            break
    return safe


def validate_add_to_cart(db: Session, user: User, restaurant: Restaurant, dish: Dish) -> None:
    """Enforce closed-restaurant, diet, and allergen rules in code before touching the DB."""
    if not restaurant.is_open:
        raise GuardrailViolation(
            "RESTAURANT_CLOSED",
            f"'{restaurant.name}' ({restaurant.id}) is currently closed and cannot accept orders.",
            details={"restaurant_id": restaurant.id, "open_hours": restaurant.open_hours},
            alternatives=suggest_safe_alternatives(db, user, restaurant, dish.id),
        )

    if not is_diet_compatible(user.diet, dish.veg_type, dish.jain_friendly):
        raise GuardrailViolation(
            "DIET_VIOLATION",
            f"Blocked '{dish.name}' ({dish.id}): violates your '{user.diet}' diet "
            f"(veg_type={dish.veg_type}, jain_friendly={dish.jain_friendly}).",
            details={"dish_id": dish.id, "user_diet": user.diet, "dish_veg_type": dish.veg_type, "jain_friendly": dish.jain_friendly},
            alternatives=suggest_safe_alternatives(db, user, restaurant, dish.id),
        )

    conflicts = find_allergen_conflicts(
        parse_json_list(user.allergens_json),
        parse_json_list(dish.allergens_json),
    )
    if conflicts:
        raise GuardrailViolation(
            "ALLERGEN_VIOLATION",
            f"Blocked '{dish.name}' ({dish.id}): contains your allergen(s): {', '.join(conflicts)}.",
            details={"dish_id": dish.id, "blocked_allergens": conflicts},
            alternatives=suggest_safe_alternatives(db, user, restaurant, dish.id),
        )


def compute_cart_hash(items: list[tuple[str, int]]) -> str:
    canonical = json.dumps(sorted([(str(d), int(q)) for d, q in items]), separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def verify_confirmation_for_order(
    confirmation: OrderConfirmation | None,
    user: User,
    current_cart_hash: str,
    confirm_high_value: bool,
) -> None:
    if not confirmation:
        raise GuardrailViolation(
            "CONFIRMATION_REQUIRED",
            "A valid confirmation_id from preview_order is required before placing an order.",
            status_code=400,
        )
    if confirmation.user_id != user.id:
        raise GuardrailViolation(
            "CONFIRMATION_FORBIDDEN",
            "This confirmation_id does not belong to the authenticated user.",
            status_code=403,
        )
    if confirmation.used_at is not None:
        raise GuardrailViolation(
            "CONFIRMATION_ALREADY_USED",
            "This confirmation_id has already been used. Call preview_order again.",
            status_code=409,
        )
    now = datetime.now(timezone.utc)
    if _as_utc(confirmation.expires_at) < now:
        raise GuardrailViolation(
            "CONFIRMATION_EXPIRED",
            "This confirmation_id has expired. Call preview_order again.",
            status_code=410,
        )
    if confirmation.cart_hash != current_cart_hash:
        raise GuardrailViolation(
            "CART_MODIFIED_AFTER_PREVIEW",
            "Your cart changed after preview_order. Call preview_order again to get a fresh confirmation_id.",
            status_code=409,
        )
    if confirmation.total_amount > settings.HIGH_VALUE_THRESHOLD and not confirm_high_value:
        raise GuardrailViolation(
            "HIGH_VALUE_CONFIRMATION_REQUIRED",
            f"Order total is Rs.{confirmation.total_amount}, which exceeds Rs.{settings.HIGH_VALUE_THRESHOLD}. "
            "Explicit second confirmation is required (pass confirm_high_value=true after asking the user again).",
            status_code=409,
            details={
                "total_amount": confirmation.total_amount,
                "threshold": settings.HIGH_VALUE_THRESHOLD,
                "confirmation_id": confirmation.id,
            },
        )
