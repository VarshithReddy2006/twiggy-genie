"""Discovery orchestration: home screen payload and deterministic category exploration (no LLM)."""
from __future__ import annotations

import json
import time
from typing import Any

from sqlalchemy.orm import Session

from backend.app.config import settings
from backend.app.discovery.context import DiscoveryContext, build_context
from backend.app.discovery.greeting import build_greeting
from backend.app.discovery.images import all_image_credits, provider_attribution
from backend.app.discovery.metadata import load_metadata
from backend.app.discovery.recommender import BUDGET_ACTION_MAX_TOTAL, recommend, usual_suggestions
from backend.app.discovery.restaurants import discover_restaurants
from backend.app.discovery.taxonomy import CATEGORIES
from backend.app.mcp.server import execute_tool_for_user
from backend.app.models import ChatMessage, Dish, Restaurant, User
from backend.app.services.commerce import compute_delivery_fee, compute_eta_minutes, get_user_usual_service
from backend.app.services.guardrails import check_dish_safety


def quick_actions(ctx: DiscoveryContext, has_usual: bool) -> list[dict[str, str]]:
    acts = [
        {"id": "spicy", "label": "Something spicy"},
        {"id": "budget", "label": f"Under ₹{BUDGET_ACTION_MAX_TOTAL}"},
        {"id": "quick", "label": "Something quick"},
        {"id": "surprise", "label": "Surprise me"},
        {"id": "explore_more", "label": "Explore more"},
    ]
    if has_usual:
        acts.insert(0, {"id": "usual", "label": "My usual"})
    return acts


def _context_out(ctx: DiscoveryContext) -> dict[str, Any]:
    w = ctx.weather
    return {
        "first_name": ctx.first_name,
        "city": ctx.city,
        "meal_slot": ctx.meal_slot,
        "meal_slot_label": ctx.meal_slot_label,
        "local_time": ctx.local_time.strftime("%H:%M"),
        "location_precision": ctx.location_precision,
        "weather": {"temperature": int(w["temp_c"]), "condition": str(w["condition"]), "icon": w.get("icon"), "bucket": w.get("bucket")} if w else None,
        "diet": ctx.diet,
        "allergens": ctx.allergens,
        "budget": ctx.budget,
        "has_order_history": ctx.order_count > 0,
        "cart_item_count": ctx.cart_item_count,
    }


def _empty_reason(stats: dict[str, int], action: str | None, ctx: DiscoveryContext) -> str:
    if stats.get("restaurants_in_city", 0) == 0:
        return f"Twiggy has no restaurants in {ctx.city} yet."
    if stats.get("open_restaurants", 0) == 0:
        return f"All restaurants in {ctx.city} are closed right now."
    if action == "budget":
        return f"Nothing in {ctx.city} fits your profile for ₹{BUDGET_ACTION_MAX_TOTAL} or less including delivery."
    if action == "spicy":
        return "No spicy dishes (level 4–5) fit your diet and allergens right now."
    return f"No dishes in {ctx.city} currently fit your {ctx.diet} diet and allergen settings."


def discovery_home(
    db: Session,
    user: User,
    *,
    action: str | None = None,
    exclude: list[str] | None = None,
    seed: int = 0,
    language: str = "en",
    now=None,
    weather: Any = True,
) -> dict[str, Any]:
    t0 = time.perf_counter()
    ctx = build_context(db, user, now=now, weather=weather)
    usual = get_user_usual_service(db, user)
    notices: list[str] = []
    if action == "usual":
        suggestions, notices = usual_suggestions(db, user, ctx, usual)
        rec = {"suggestions": suggestions, "has_more": False, "stats": {"restaurants_in_city": 1, "open_restaurants": 1}}
        if not usual:
            notices.append("You haven't ordered yet, so there's no usual to repeat.")
    else:
        rec = recommend(db, user, ctx, action=action, exclude=exclude, seed=seed)
        if action == "explore_more" and not rec["suggestions"] and exclude:
            notices.append("That's every food category available for your profile right now.")
    g = build_greeting(ctx, language)
    empty = None if rec["suggestions"] or action == "usual" else _empty_reason(rec["stats"], action, ctx)
    return {
        "enabled": True,
        "action": action,
        "context": _context_out(ctx),
        "greeting": g["greeting"],
        "subtitle": g["subtitle"],
        "suggestions": rec["suggestions"],
        "quick_actions": quick_actions(ctx, bool(usual)),
        "notices": notices,
        "empty_reason": empty,
        "has_more": rec.get("has_more", False),
        "image_attribution": provider_attribution() if any(s["image"]["image_type"] != "placeholder" for s in rec["suggestions"]) else None,
        "image_credit_count": len(all_image_credits()),
        "generated_ms": round((time.perf_counter() - t0) * 1000, 1),
    }


def explore_category(db: Session, user: User, category: str, dish_id: str | None, language: str = "en") -> dict[str, Any] | None:
    """Show real options for a tapped food card via the same search_restaurants tool the MCP server exposes.

    Persists the exchange as chat messages (with a tool trace) so a typed follow-up to Genie has context.
    Never adds to the cart or places an order.
    """
    if category not in CATEGORIES:
        return None
    meta = load_metadata()
    dm = meta.get((dish_id or "").upper()) if dish_id else None
    display = dm["display_name"] if dm and dm["food_category"] == category else CATEGORIES[category].label
    hinglish = language == "hinglish"
    user_text = f"{display} ke options dikhao" if hinglish else f"Show me {display} options"

    args = {"query": display, "city": user.city}
    t0 = time.perf_counter()
    out = execute_tool_for_user(db, user, "search_restaurants", args)
    dur = int((time.perf_counter() - t0) * 1000)
    ids: list[str] = []
    for r in out.get("restaurants", []) if not out.get("blocked") else []:
        if not r.get("is_open"):
            continue
        for d in r.get("matching_dishes") or []:
            m = meta.get(d["id"])
            if m and m["food_category"] == category and d.get("safe_for_user", True):
                ids.append(d["id"])
    options: list[dict[str, Any]] = []
    if ids:
        dishes = {d.id: d for d in db.query(Dish).filter(Dish.id.in_(ids)).all()}
        rests = {r.id: r for r in db.query(Restaurant).filter(Restaurant.id.in_({d.restaurant_id for d in dishes.values()})).all()}
        for i in ids:
            d = dishes.get(i)
            r = rests.get(d.restaurant_id) if d else None
            if not d or not r or not r.is_open or not check_dish_safety(user, d)[0]:  # recheck in code
                continue
            fee = compute_delivery_fee(d.price)
            _, eta = compute_eta_minutes(user, r, d.prep_minutes)
            options.append({
                "dish_id": d.id, "dish_name": d.name, "restaurant_id": r.id, "restaurant_name": r.name,
                "item_price": d.price, "delivery_fee": fee, "estimated_total": d.price + fee, "eta_minutes": eta,
                "rating": d.rating, "spice_level": d.spice_level, "diet": d.veg_type,
                "_exact": meta[d.id]["display_name"] == display,
            })
    seen: set[str] = set()
    ranked = []
    for o in sorted(options, key=lambda x: (not x["_exact"], x["eta_minutes"], x["item_price"], -x["rating"])):
        if o["restaurant_id"] in seen:
            continue
        seen.add(o["restaurant_id"])
        o.pop("_exact")
        ranked.append(o)
    ranked = ranked[:5]

    trace = {
        "name": "search_restaurants", "args": args, "ok": not out.get("blocked"), "blocked": bool(out.get("blocked")),
        "error_code": out.get("error_code"), "duration_ms": dur,
        "summary": f"Found {out.get('count', 0)} matching restaurants" if not out.get("blocked") else f"BLOCKED ({out.get('error_code')})",
    }
    restaurant_results = None
    if settings.ENABLE_RESTAURANT_DISCOVERY_V2:
        restaurant_results = discover_restaurants(
            db,
            user,
            query=display,
            category=category,
            mode="food",
            sort="recommended",
            persist=True,
        )
        # Keep backward-compatible `options` derived from the exact same ranked result set
        ranked = [
            {
                "dish_id": it["dish_id"],
                "dish_name": it["dish_name"],
                "restaurant_id": it["restaurant_id"],
                "restaurant_name": it["restaurant_name"],
                "item_price": it["item_price"],
                "delivery_fee": it["delivery_fee"],
                "estimated_total": it["estimated_total"],
                "eta_minutes": it["eta_minutes"] if it["eta_minutes"] is not None else 0,
                "rating": it["dish_rating"],
                "spice_level": it["spice_level"],
                "diet": it["diet"],
            }
            for it in restaurant_results["results"][:5]
        ]

    if restaurant_results is not None:
        if ranked:
            ids_tag = ", ".join(o["dish_id"] for o in ranked)
            reply = (
                f"{user.city} mein aapke {user.diet} profile ke liye **{display}** ke {restaurant_results['total_matches']} options mile ({ids_tag}). {restaurant_results['top_summary']}"
                if hinglish
                else f"Found {restaurant_results['total_matches']} eligible {display} option{'s' if restaurant_results['total_matches'] != 1 else ''} in {user.city} ({ids_tag}). {restaurant_results['top_summary']}"
            )
        else:
            reply = restaurant_results.get("empty_reason") or (
                f"Abhi {user.city} mein {display} ka koi option aapke profile ke hisaab se available nahi hai. Kuch aur try karein?"
                if hinglish
                else f"I couldn't find {display} in {user.city} that fits your profile right now. Want to try something else?"
            )
    elif ranked:
        lines = [
            f"- **{o['dish_name']}** at {o['restaurant_name']} — ₹{o['item_price']}"
            + (f" + ₹{o['delivery_fee']} delivery = ₹{o['estimated_total']}" if o["delivery_fee"] else " (free delivery)")
            + f", ~{o['eta_minutes']} min ({o['dish_id']})"
            for o in ranked
        ]
        head = (
            f"{user.city} mein aapke {user.diet} profile ke liye {display} ke {len(ranked)} options:"
            if hinglish
            else f"Here are {len(ranked)} {display} options in {user.city} that fit your {user.diet} profile:"
        )
        tail = (
            "Add par tap karein, ya mujhe batayein kya badalna hai. Kuch bhi automatically order nahi hoga."
            if hinglish
            else "Tap Add to put one in your cart, or tell me what to change. Nothing is ordered until you confirm."
        )
        reply = "\n".join([head, *lines, "", tail])
    else:
        reply = (
            f"Abhi {user.city} mein {display} ka koi option aapke profile ke hisaab se available nahi hai. Kuch aur try karein?"
            if hinglish
            else f"I couldn't find {display} in {user.city} that fits your profile right now. Want to try something else?"
        )
    db.add(ChatMessage(user_id=user.id, role="user", content=user_text, tool_calls_json="[]"))
    db.add(ChatMessage(user_id=user.id, role="assistant", content=reply, tool_calls_json=json.dumps([trace])))
    db.commit()
    return {
        "user_message": user_text,
        "reply": reply,
        "tool_calls": [trace],
        "options": ranked,
        "category": category,
        "display_name": display,
        "restaurant_results": restaurant_results,
    }
