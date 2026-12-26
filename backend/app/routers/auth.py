from __future__ import annotations

import json
import uuid
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from backend.app.config import resolve_city
from backend.app.database import get_db
from backend.app.models import User
from backend.app.schemas import (
    AuthResponse,
    EvalTokenRequest,
    EvalTokenResponse,
    LoginRequest,
    ProfileUpdateRequest,
    SignupRequest,
    UserProfileResponse,
    user_to_profile,
)
from backend.app.security import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)
from backend.app.services.guardrails import GuardrailViolation, validate_address_city_consistency

auth_router = APIRouter(prefix="/api/auth", tags=["auth"])
eval_router = APIRouter(prefix="/api/eval", tags=["eval"])


@auth_router.post("/signup", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def signup(req: SignupRequest, db: Session = Depends(get_db)):
    if db.query(User).filter(User.email == req.email).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already registered")

    city, default_lat, default_lng, default_addr = resolve_city(req.city)
    addr = req.address.strip() if req.address else default_addr
    try:
        validate_address_city_consistency(city, addr)
    except GuardrailViolation as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=exc.to_dict()) from exc
    user = User(
        email=req.email,
        password_hash=hash_password(req.password),
        name=req.name.strip() or "Twiggy User",
        city=city,
        address=addr,
        lat=req.lat if req.lat is not None else default_lat,
        lng=req.lng if req.lng is not None else default_lng,
        diet=req.diet,
        allergens_json=json.dumps(req.allergens),
        budget=req.budget,
        is_eval_user=False,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    token = create_access_token(user.id, user.email, is_eval_user=False)
    return AuthResponse(token=token, user=user_to_profile(user))


@auth_router.post("/login", response_model=AuthResponse)
def login(req: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == req.email).first()
    if not user or not verify_password(req.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    token = create_access_token(user.id, user.email, is_eval_user=user.is_eval_user)
    return AuthResponse(token=token, user=user_to_profile(user))


@auth_router.get("/me", response_model=UserProfileResponse)
def get_me(current_user: User = Depends(get_current_user)):
    return user_to_profile(current_user)


@auth_router.put("/me", response_model=UserProfileResponse)
def update_me(
    req: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if req.name is not None:
        current_user.name = req.name.strip() or current_user.name
    if req.city is not None:
        city, default_lat, default_lng, default_addr = resolve_city(req.city)
        current_user.city = city
        if req.lat is None:
            current_user.lat = default_lat
        if req.lng is None:
            current_user.lng = default_lng
        if req.address is None:
            current_user.address = default_addr
    if req.address is not None:
        current_user.address = req.address.strip() or current_user.address
    try:
        validate_address_city_consistency(current_user.city, current_user.address)
    except GuardrailViolation as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=exc.to_dict()) from exc
    if req.lat is not None:
        current_user.lat = req.lat
    if req.lng is not None:
        current_user.lng = req.lng
    if req.diet is not None:
        current_user.diet = req.diet
    if req.allergens is not None:
        current_user.allergens_json = json.dumps(req.allergens)
    if req.budget is not None:
        current_user.budget = req.budget
    db.add(current_user)
    db.commit()
    db.refresh(current_user)
    return user_to_profile(current_user)


@eval_router.post("/token", response_model=EvalTokenResponse)
def create_eval_token(req: EvalTokenRequest, db: Session = Depends(get_db)):
    """Required evaluation contract: creates a fresh isolated user and returns a Bearer token."""
    city, lat, lng, default_addr = resolve_city(req.city)
    unique_id = uuid.uuid4().hex[:12]
    email = f"eval-{unique_id}@twiggy.eval"
    user = User(
        email=email,
        password_hash=hash_password(uuid.uuid4().hex),
        name=req.name or f"Eval User ({req.diet}, {city})",
        city=city,
        address=req.address.strip() if req.address else default_addr,
        lat=lat,
        lng=lng,
        diet=req.diet,
        allergens_json=json.dumps(req.allergens),
        budget=req.budget,
        is_eval_user=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    token = create_access_token(user.id, user.email, is_eval_user=True)
    return EvalTokenResponse(token=token)
