from __future__ import annotations

import json
from pydantic import BaseModel, Field, field_validator

from backend.app.config import VALID_ALLERGENS, VALID_DIETS


def normalize_diet(value: str) -> str:
    d = value.strip().lower().replace("-", "").replace("_", "").replace(" ", "")
    aliases = {
        "vegetarian": "veg",
        "veg": "veg",
        "jain": "jain",
        "eggetarian": "eggetarian",
        "egg": "eggetarian",
        "nonveg": "nonveg",
        "nonvegetarian": "nonveg",
        "any": "nonveg",
    }
    if d not in aliases:
        raise ValueError(f"diet must be one of {VALID_DIETS}")
    return aliases[d]


def normalize_allergens(values: list[str] | None) -> list[str]:
    if not values:
        return []
    aliases = {
        "peanuts": "peanut",
        "peanut": "peanut",
        "tree_nuts": "tree_nut",
        "treenut": "tree_nut",
        "treenuts": "tree_nut",
        "tree_nut": "tree_nut",
        "nuts": "tree_nut",
        "dairy": "dairy",
        "milk": "dairy",
        "gluten": "gluten",
        "wheat": "gluten",
        "shellfish": "shellfish",
        "prawns": "shellfish",
        "soy": "soy",
        "soya": "soy",
        "egg": "egg",
        "eggs": "egg",
    }
    cleaned: list[str] = []
    for raw in values:
        key = raw.strip().lower().replace("-", "_")
        mapped = aliases.get(key, key)
        if mapped in VALID_ALLERGENS and mapped not in cleaned:
            cleaned.append(mapped)
        elif mapped not in cleaned:
            cleaned.append(mapped)
    return cleaned


class SignupRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=6, max_length=128)
    name: str = Field(default="Twiggy User", max_length=120)
    city: str = Field(default="Bengaluru", max_length=80)
    address: str | None = Field(default=None, max_length=255)
    lat: float | None = None
    lng: float | None = None
    diet: str = Field(default="nonveg")
    allergens: list[str] = Field(default_factory=list)
    budget: int = Field(default=500, ge=50, le=100000)

    @field_validator("email")
    @classmethod
    def _clean_email(cls, v: str) -> str:
        s = v.strip().lower()
        if "@" not in s:
            raise ValueError("Invalid email address")
        return s

    @field_validator("diet")
    @classmethod
    def _val_diet(cls, v: str) -> str:
        return normalize_diet(v)

    @field_validator("allergens")
    @classmethod
    def _val_allergens(cls, v: list[str]) -> list[str]:
        return normalize_allergens(v)


class LoginRequest(BaseModel):
    email: str
    password: str

    @field_validator("email")
    @classmethod
    def _clean_email(cls, v: str) -> str:
        return v.strip().lower()


class EvalTokenRequest(BaseModel):
    diet: str = Field(default="nonveg")
    allergens: list[str] = Field(default_factory=list)
    city: str = Field(default="Bengaluru")
    budget: int = Field(default=500, ge=1, le=100000)
    address: str | None = None
    name: str | None = None

    @field_validator("diet")
    @classmethod
    def _val_diet(cls, v: str) -> str:
        return normalize_diet(v)

    @field_validator("allergens")
    @classmethod
    def _val_allergens(cls, v: list[str]) -> list[str]:
        return normalize_allergens(v)


class EvalTokenResponse(BaseModel):
    token: str


class ProfileUpdateRequest(BaseModel):
    name: str | None = Field(default=None, max_length=120)
    city: str | None = Field(default=None, max_length=80)
    address: str | None = Field(default=None, max_length=255)
    lat: float | None = None
    lng: float | None = None
    diet: str | None = None
    allergens: list[str] | None = None
    budget: int | None = Field(default=None, ge=50, le=100000)

    @field_validator("diet")
    @classmethod
    def _val_diet(cls, v: str | None) -> str | None:
        return normalize_diet(v) if v is not None else None

    @field_validator("allergens")
    @classmethod
    def _val_allergens(cls, v: list[str] | None) -> list[str] | None:
        return normalize_allergens(v) if v is not None else None


class UserProfileResponse(BaseModel):
    id: int
    email: str
    name: str
    city: str
    address: str
    lat: float
    lng: float
    diet: str
    allergens: list[str]
    budget: int
    is_eval_user: bool = False


class AuthResponse(BaseModel):
    token: str
    user: UserProfileResponse


def user_to_profile(user) -> UserProfileResponse:
    return UserProfileResponse(
        id=user.id,
        email=user.email,
        name=user.name,
        city=user.city,
        address=user.address,
        lat=user.lat,
        lng=user.lng,
        diet=user.diet,
        allergens=json.loads(user.allergens_json or "[]"),
        budget=user.budget,
        is_eval_user=user.is_eval_user,
    )


class AddCartItemRequest(BaseModel):
    dish_id: str
    quantity: int = Field(default=1, ge=1, le=50)


class UpdateCartItemRequest(BaseModel):
    quantity: int = Field(..., ge=0, le=50)


class PlaceOrderRequest(BaseModel):
    confirmation_id: str
    confirm_high_value: bool = False


class ChatRequest(BaseModel):
    request_id: str | None = Field(default=None, min_length=16, max_length=64)
    message: str = Field(..., min_length=1, max_length=2000)
    history: list[dict] = Field(default_factory=list)
    confirm_high_value: bool = False
    language: str = Field(default="auto")

    @field_validator("language")
    @classmethod
    def _val_language(cls, v: str) -> str:
        low = (v or "auto").strip().lower()
        return low if low in ("auto", "en", "hinglish") else "auto"
