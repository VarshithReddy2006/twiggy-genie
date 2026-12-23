from __future__ import annotations

import asyncio
import json
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from backend.app.database import get_db
from backend.app.models import Dish, Restaurant, User
from backend.app.schemas import normalize_allergens, normalize_diet
from backend.app.security import bearer_scheme, get_current_user, get_user_from_token
from backend.app.services.guardrails import GuardrailViolation, check_dish_safety, parse_json_list
from backend.app.services.groups import (
    add_group_item,
    create_group_order,
    list_host_groups,
    place_group_order,
    preview_group_checkout,
    remove_group_item,
    serialize_group_order,
    subscribe_group,
    unsubscribe_group,
)

groups_router = APIRouter(prefix="/api/groups", tags=["groups"])


class CreateGroupRequest(BaseModel):
    restaurant_id: str | None = None


class AddGroupItemRequest(BaseModel):
    participant_name: str = Field(..., min_length=1, max_length=80)
    participant_diet: str = Field(default="nonveg")
    participant_allergens: list[str] = Field(default_factory=list)
    dish_id: str
    quantity: int = Field(default=1, ge=1, le=20)


class PlaceGroupRequest(BaseModel):
    confirmation_id: str
    confirm_high_value: bool = False


def _raise(exc: GuardrailViolation):
    raise HTTPException(status_code=exc.status_code, detail=exc.to_dict())


@groups_router.post("")
def create_group(
    req: CreateGroupRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return create_group_order(db, current_user, req.restaurant_id)
    except GuardrailViolation as exc:
        _raise(exc)


@groups_router.get("")
def my_groups(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return {"groups": list_host_groups(db, current_user)}


@groups_router.get("/{code}")
def get_group(code: str, db: Session = Depends(get_db)):
    try:
        from backend.app.services.groups import _get_group_or_404
        g = _get_group_or_404(db, code)
        return serialize_group_order(db, g)
    except GuardrailViolation as exc:
        _raise(exc)


@groups_router.get("/{code}/restaurants")
def group_restaurants(code: str, db: Session = Depends(get_db)):
    """Public list of open restaurants in the group's city for picking the shared kitchen."""
    try:
        from backend.app.services.groups import _get_group_or_404
        g = _get_group_or_404(db, code)
    except GuardrailViolation as exc:
        _raise(exc)
    rows = (
        db.query(Restaurant)
        .filter(Restaurant.city.ilike(g.city), Restaurant.is_open.is_(True))
        .order_by(Restaurant.rating.desc())
        .all()
    )
    return {
        "restaurants": [
            {"id": r.id, "name": r.name, "cuisine": r.cuisine, "rating": r.rating, "city": r.city, "is_open": r.is_open}
            for r in rows
        ]
    }


@groups_router.get("/{code}/menu/{restaurant_id}")
def group_menu(
    code: str,
    restaurant_id: str,
    diet: str = Query(default="nonveg"),
    allergens: str = Query(default=""),
    db: Session = Depends(get_db),
):
    """Public menu for friends joining via link, pre-tagged with their OWN diet/allergen safety."""
    try:
        from backend.app.services.groups import _get_group_or_404
        g = _get_group_or_404(db, code)
    except GuardrailViolation as exc:
        _raise(exc)
    r = db.get(Restaurant, restaurant_id.strip().upper())
    if not r:
        raise HTTPException(status_code=404, detail={"error_code": "RESTAURANT_NOT_FOUND", "message": "Restaurant not found."})

    try:
        norm_diet = normalize_diet(diet)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail={"error_code": "INVALID_DIET", "message": str(exc)}) from exc
    alg_list = normalize_allergens([x.strip() for x in allergens.split(",") if x.strip()])
    pseudo = User(
        id=-1, email="f@g.local", password_hash="", name="Friend",
        city=g.city, address=g.city, lat=0.0, lng=0.0,
        diet=norm_diet, allergens_json=json.dumps(alg_list), budget=10000,
    )
    dishes = db.query(Dish).filter(Dish.restaurant_id == r.id).order_by(Dish.rating.desc(), Dish.price.asc()).all()
    out = []
    for d in dishes:
        safe, reasons = check_dish_safety(pseudo, d)
        out.append(
            {
                "id": d.id,
                "name": d.name,
                "veg_type": d.veg_type,
                "jain_friendly": d.jain_friendly,
                "spice_level": d.spice_level,
                "allergens": parse_json_list(d.allergens_json),
                "price": d.price,
                "prep_minutes": d.prep_minutes,
                "rating": d.rating,
                "safe_for_user": safe,
                "safety_warnings": reasons,
            }
        )
    return {
        "restaurant": {"id": r.id, "name": r.name, "cuisine": r.cuisine, "is_open": r.is_open, "rating": r.rating},
        "dishes": out,
    }


@groups_router.post("/{code}/items")
def add_item(code: str, req: AddGroupItemRequest, db: Session = Depends(get_db)):
    try:
        return add_group_item(
            db,
            code,
            participant_name=req.participant_name,
            participant_diet=req.participant_diet,
            participant_allergens=req.participant_allergens,
            dish_id=req.dish_id,
            quantity=req.quantity,
        )
    except GuardrailViolation as exc:
        _raise(exc)


@groups_router.delete("/{code}/items/{item_id}")
def delete_item(
    code: str,
    item_id: int,
    edit_token: str | None = Query(default=None),
    credentials=Depends(bearer_scheme),
    db: Session = Depends(get_db),
):
    actor = None
    if credentials and credentials.scheme.lower() == "bearer":
        try:
            actor = get_user_from_token(credentials.credentials, db)
        except HTTPException:
            actor = None
    try:
        return remove_group_item(db, code, item_id, actor_user=actor, edit_token=edit_token)
    except GuardrailViolation as exc:
        _raise(exc)


@groups_router.get("/{code}/stream")
async def stream_group(code: str, db: Session = Depends(get_db)):
    try:
        from backend.app.services.groups import _get_group_or_404
        g = _get_group_or_404(db, code)
        initial = serialize_group_order(db, g)
    except GuardrailViolation as exc:
        _raise(exc)

    gcode = initial["code"]

    async def gen():
        q = subscribe_group(gcode)
        try:
            yield f"event: snapshot\ndata: {json.dumps(initial)}\n\n"
            if initial["status"] in ("ORDERED", "CANCELLED", "EXPIRED"):
                return
            while True:
                try:
                    ev = await asyncio.wait_for(q.get(), timeout=15.0)
                    yield f"event: update\ndata: {json.dumps(ev)}\n\n"
                    if ev.get("status") in ("ORDERED", "CANCELLED", "EXPIRED"):
                        return
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
        finally:
            unsubscribe_group(gcode, q)

    return StreamingResponse(
        gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@groups_router.post("/{code}/checkout")
def checkout_group(
    code: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return preview_group_checkout(db, current_user, code)
    except GuardrailViolation as exc:
        _raise(exc)


@groups_router.post("/{code}/place")
def place_group(
    code: str,
    req: PlaceGroupRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return place_group_order(db, current_user, code, req.confirmation_id, confirm_high_value=req.confirm_high_value)
    except GuardrailViolation as exc:
        _raise(exc)
