from __future__ import annotations

import time
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.orm import Session

from backend.app.config import settings
from backend.app.database import get_db
from backend.app.discovery.images import all_image_credits, provider_attribution
from backend.app.discovery.recommender import ACTIONS
from backend.app.discovery.schemas import DiscoveryHomeOut, ExploreOut, ExploreRequest, ImageCreditOut
from backend.app.discovery.service import discovery_home, explore_category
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
