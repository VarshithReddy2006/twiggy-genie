from __future__ import annotations

import asyncio
import json
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from backend.app.database import get_db
from backend.app.models import User
from backend.app.schemas import AddCartItemRequest, PlaceOrderRequest, UpdateCartItemRequest
from backend.app.security import get_current_user
from backend.app.services.commerce import (
    add_to_cart_service,
    cancel_order_service,
    clear_cart_service,
    get_menu_service,
    get_user_usual_service,
    list_orders_service,
    place_order_service,
    preview_order_service,
    search_restaurants_service,
    serialize_cart,
    subscribe_order,
    track_order_service,
    unsubscribe_order,
    update_cart_item_service,
)
from backend.app.services.guardrails import GuardrailViolation

commerce_router = APIRouter(prefix="/api", tags=["commerce"])


def _raise_http(exc: GuardrailViolation):
    raise HTTPException(status_code=exc.status_code, detail=exc.to_dict())


@commerce_router.get("/restaurants")
def list_restaurants(
    query: str | None = Query(default=None),
    city: str | None = Query(default=None),
    cuisine: str | None = Query(default=None),
    veg_only: bool = Query(default=False),
    jain_only: bool = Query(default=False),
    max_price: int | None = Query(default=None, ge=1),
    min_rating: float | None = Query(default=None, ge=0, le=5),
    max_eta: int | None = Query(default=None, ge=1),
    spice_min: int | None = Query(default=None, ge=1, le=5),
    spice_max: int | None = Query(default=None, ge=1, le=5),
    only_open: bool = Query(default=False),
    limit: int = Query(default=20, ge=1, le=120),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    items = search_restaurants_service(
        db,
        current_user,
        query=query,
        city=city,
        cuisine=cuisine,
        veg_only=veg_only,
        jain_only=jain_only,
        max_price=max_price,
        min_rating=min_rating,
        max_eta_minutes=max_eta,
        spice_level_min=spice_min,
        spice_level_max=spice_max,
        only_open=only_open,
        limit=limit,
    )
    return {"restaurants": items, "count": len(items)}


@commerce_router.get("/restaurants/{restaurant_id}/menu")
def get_restaurant_menu(
    restaurant_id: str,
    query: str | None = Query(default=None),
    max_price: int | None = Query(default=None, ge=1),
    spice_min: int | None = Query(default=None, ge=1, le=5),
    spice_max: int | None = Query(default=None, ge=1, le=5),
    include_unsafe: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return get_menu_service(
            db,
            current_user,
            restaurant_id,
            query=query,
            max_price=max_price,
            spice_level_min=spice_min,
            spice_level_max=spice_max,
            include_unsafe=include_unsafe,
        )
    except GuardrailViolation as exc:
        _raise_http(exc)


@commerce_router.get("/cart")
def get_cart(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return serialize_cart(db, current_user)


@commerce_router.post("/cart/items")
def add_cart_item(
    req: AddCartItemRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return add_to_cart_service(db, current_user, req.dish_id, req.quantity)
    except GuardrailViolation as exc:
        _raise_http(exc)


@commerce_router.patch("/cart/items/{dish_id}")
def update_cart_item(
    dish_id: str,
    req: UpdateCartItemRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return update_cart_item_service(db, current_user, dish_id, req.quantity)
    except GuardrailViolation as exc:
        _raise_http(exc)


@commerce_router.delete("/cart/items/{dish_id}")
def remove_cart_item(
    dish_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return update_cart_item_service(db, current_user, dish_id, 0)
    except GuardrailViolation as exc:
        _raise_http(exc)


@commerce_router.delete("/cart")
def clear_cart(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return clear_cart_service(db, current_user)


@commerce_router.post("/orders/preview")
def preview_order(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        return preview_order_service(db, current_user)
    except GuardrailViolation as exc:
        _raise_http(exc)


@commerce_router.post("/orders")
def place_order(
    req: PlaceOrderRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return place_order_service(
            db,
            current_user,
            req.confirmation_id,
            confirm_high_value=req.confirm_high_value,
        )
    except GuardrailViolation as exc:
        _raise_http(exc)


@commerce_router.get("/orders")
def list_orders(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return {"orders": list_orders_service(db, current_user)}


@commerce_router.get("/orders/usual")
def get_usual_order(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return {"usual": get_user_usual_service(db, current_user)}


@commerce_router.get("/orders/{order_id}")
def get_order(
    order_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return track_order_service(db, current_user, order_id)
    except GuardrailViolation as exc:
        _raise_http(exc)


@commerce_router.post("/orders/{order_id}/cancel")
def cancel_order(
    order_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return cancel_order_service(db, current_user, order_id)
    except GuardrailViolation as exc:
        _raise_http(exc)


@commerce_router.get("/orders/{order_id}/stream")
async def stream_order_status(
    order_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        initial = track_order_service(db, current_user, order_id)
    except GuardrailViolation as exc:
        _raise_http(exc)

    oid = initial["order_id"]

    async def event_gen():
        q = subscribe_order(oid)
        try:
            yield f"event: snapshot\ndata: {json.dumps(initial)}\n\n"
            if initial["status"] in ("DELIVERED", "CANCELLED"):
                return
            while True:
                try:
                    ev = await asyncio.wait_for(q.get(), timeout=15.0)
                    yield f"event: status\ndata: {json.dumps(ev)}\n\n"
                    if ev.get("status") in ("DELIVERED", "CANCELLED"):
                        return
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
        finally:
            unsubscribe_order(oid, q)

    return StreamingResponse(
        event_gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
