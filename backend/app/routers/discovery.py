from __future__ import annotations

import time
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.orm import Session

from backend.app.config import settings
from backend.app.database import get_db
from backend.app.discovery.images import all_image_credits, provider_attribution
from backend.app.discovery.recommender import ACTIONS
from backend.app.discovery.restaurants import (
    compare_restaurants,
    discover_restaurants,
    get_latest_result_set,
    update_result_set,
)
from backend.app.discovery.schemas import (
    CompareOut,
    CompareRequest,
    DiscoveryHomeOut,
    ExploreOut,
    ExploreRequest,
    ImageCreditOut,
    RestaurantResultsOut,
    RestaurantSearchRequest,
    ResultSetUpdateRequest,
)
from backend.app.discovery.service import discovery_home, explore_category
from backend.app.mcp.server import execute_tool_for_user
from backend.app.models import User
from backend.app.security import get_current_user

discovery_router = APIRouter(prefix="/api/discovery", tags=["discovery"])


@discovery_router.get("/home", response_model=DiscoveryHomeOut)
def get_discovery_home(
    response: Response,
    action: str | None = Query(default=None, max_length=20),
    exclude: str | None = Query(default=None, max_length=600, description="Comma-separated food categories already shown"),
    seed: int = Query(default=0, ge=0, le=1_000_000),
    lang: Literal["auto", "en", "hinglish"] = Query(default="auto"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Personalised discovery screen. Deterministic: no LLM call and no external image search."""
    # Personalised: never cacheable by shared caches.
    response.headers["Cache-Control"] = "private, no-store"
    if not settings.ENABLE_PERSONALIZED_DISCOVERY:
        return DiscoveryHomeOut(enabled=False)
    if action is not None and action not in ACTIONS:
        raise HTTPException(status_code=422, detail=f"action must be one of {list(ACTIONS)}")
    t0 = time.perf_counter()
    payload = discovery_home(
        db,
        current_user,
        action=action,
        exclude=[c.strip() for c in (exclude or "").split(",") if c.strip()][:40],
        seed=seed,
        language="hinglish" if lang == "hinglish" else "en",
    )
    response.headers["Server-Timing"] = f"discovery;dur={(time.perf_counter() - t0) * 1000:.1f}"
    return payload


@discovery_router.post("/explore", response_model=ExploreOut)
def post_discovery_explore(
    req: ExploreRequest,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """A tapped food card: real options from the search_restaurants tool, recorded in chat. Never adds or orders."""
    response.headers["Cache-Control"] = "private, no-store"
    if not settings.ENABLE_PERSONALIZED_DISCOVERY:
        raise HTTPException(status_code=404, detail="Personalised discovery is disabled")
    out = explore_category(db, current_user, req.category, req.dish_id, "hinglish" if req.language == "hinglish" else "en")
    if out is None:
        raise HTTPException(status_code=404, detail="Unknown food category")
    return out


@discovery_router.get("/credits")
def get_discovery_credits(response: Response):
    """Public list of verified food photograph credits, licenses, and modifications."""
    response.headers["Cache-Control"] = "public, max-age=300"
    credits = [ImageCreditOut(**c).model_dump() for c in all_image_credits()]
    return {
        "attribution": provider_attribution(),
        "count": len(credits),
        "credits": credits,
    }


# ---- Module 02: Intelligent Restaurant Discovery, Ranking & Comparison ----


@discovery_router.post("/restaurants", response_model=RestaurantResultsOut)
def post_discovery_restaurants(
    req: RestaurantSearchRequest,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Search, filter, and rank eligible restaurants deterministically (zero LLM)."""
    response.headers["Cache-Control"] = "private, no-store"
    if not settings.ENABLE_RESTAURANT_DISCOVERY_V2:
        raise HTTPException(status_code=404, detail="Restaurant discovery v2 is disabled")
    t0 = time.perf_counter()
    payload = discover_restaurants(
        db,
        current_user,
        query=req.query,
        category=req.category,
        mode=req.mode,
        city=req.city,
        cuisine=req.cuisine,
        veg_only=req.veg_only,
        jain_only=req.jain_only,
        min_rating=req.min_rating,
        max_dish_price=req.max_dish_price,
        max_total_price=req.max_total_price,
        max_eta_minutes=req.max_eta_minutes,
        spice_level_min=req.spice_level_min,
        spice_level_max=req.spice_level_max,
        excluded_restaurant_ids=req.excluded_restaurant_ids,
        sort=req.sort,
        override_lat=req.lat,
        override_lng=req.lng,
        location_approved=req.location_approved,
        conversation_id=req.conversation_id,
        limit=req.limit,
    )
    response.headers["Server-Timing"] = f"restaurants;dur={(time.perf_counter() - t0) * 1000:.1f}"
    return payload


@discovery_router.get("/results/latest", response_model=RestaurantResultsOut | None)
def get_discovery_results_latest(
    response: Response,
    conversation_id: str = Query(default="default", max_length=64),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return the authenticated user's latest persisted restaurant result set."""
    response.headers["Cache-Control"] = "private, no-store"
    if not settings.ENABLE_RESTAURANT_DISCOVERY_V2:
        return None
    return get_latest_result_set(db, current_user, conversation_id=conversation_id)


@discovery_router.patch("/results/{result_set_id}", response_model=RestaurantResultsOut)
def patch_discovery_result_set(
    result_set_id: str,
    req: ResultSetUpdateRequest,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Re-sort or re-filter an active result set against live DB rows (zero LLM)."""
    response.headers["Cache-Control"] = "private, no-store"
    if not settings.ENABLE_RESTAURANT_DISCOVERY_V2:
        raise HTTPException(status_code=404, detail="Restaurant discovery v2 is disabled")
    out = update_result_set(
        db,
        current_user,
        result_set_id,
        sort=req.sort,
        min_rating=req.min_rating,
        max_total_price=req.max_total_price,
        max_eta_minutes=req.max_eta_minutes,
        veg_only=req.veg_only,
        jain_only=req.jain_only,
        excluded_restaurant_ids=req.excluded_restaurant_ids,
        clear_filters=req.clear_filters,
        override_lat=req.lat,
        override_lng=req.lng,
        location_approved=req.location_approved,
    )
    if out is None:
        raise HTTPException(status_code=404, detail="Result set not found")
    return out


@discovery_router.post("/compare", response_model=CompareOut)
def post_discovery_compare(
    req: CompareRequest,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Compare 2–3 restaurants from a result set deterministically with live DB re-validation."""
    response.headers["Cache-Control"] = "private, no-store"
    if not settings.ENABLE_RESTAURANT_DISCOVERY_V2:
        raise HTTPException(status_code=404, detail="Restaurant discovery v2 is disabled")
    out = compare_restaurants(
        db,
        current_user,
        result_set_id=req.result_set_id,
        indices=req.indices,
        restaurant_ids=req.restaurant_ids,
        conversation_id=req.conversation_id,
    )
    if out is None:
        raise HTTPException(status_code=404, detail="Need at least 2 eligible restaurants to compare")
    return out


@discovery_router.get("/restaurants/{restaurant_id}/menu")
def get_discovery_restaurant_menu(
    restaurant_id: str,
    response: Response,
    query: str | None = Query(default=None, max_length=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Lightweight safe menu preview reusing the exact MCP `get_menu` tool handler."""
    response.headers["Cache-Control"] = "private, no-store"
    out = execute_tool_for_user(db, current_user, "get_menu", {"restaurant_id": restaurant_id, "query": query})
    if out.get("blocked"):
        raise HTTPException(status_code=404 if out.get("error_code") == "RESTAURANT_NOT_FOUND" else 400, detail=out.get("message", "Unable to load menu"))
    return out
