from __future__ import annotations

import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parents[2]
load_dotenv(BASE_DIR / ".env")


def _normalize_database_url(url: str) -> str:
    url = url.strip().strip("'\"")
    # Neon/Render sometimes supply postgres:// which SQLAlchemy expects as postgresql://
    if url.startswith("postgres://"):
        url = url.replace("postgres://", "postgresql://", 1)
    # SQLAlchemy 2.1+ defaults postgresql:// to psycopg v3; keep psycopg2 URLs if explicitly set.
    return url


DEV_JWT_SECRET = "dev-only-twiggy-genie-secret-change-in-prod-2026"


class Settings:
    DATABASE_URL: str = _normalize_database_url(
        os.getenv("DATABASE_URL", f"sqlite:///{BASE_DIR / 'twiggy.db'}")
    )
    JWT_SECRET: str = os.getenv("JWT_SECRET", DEV_JWT_SECRET)
    JWT_ALGORITHM: str = os.getenv("JWT_ALGORITHM", "HS256")
    JWT_EXPIRE_HOURS: int = int(os.getenv("JWT_EXPIRE_HOURS", "72"))

    LLM_PROVIDER: str = os.getenv("LLM_PROVIDER", "groq").lower()

    # Primary: Groq (OpenAI-compatible)
    GROQ_API_KEY: str = os.getenv("GROQ_API_KEY", "")
    GROQ_BASE_URL: str = os.getenv("GROQ_BASE_URL", "https://api.groq.com/openai/v1")
    GROQ_MODEL: str = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")

    # Fallback: NVIDIA Nemotron via NVIDIA NIM (OpenAI-compatible)
    NEMOTRON_API_KEY: str = os.getenv("NEMOTRON_API_KEY", "")
    NEMOTRON_BASE_URL: str = os.getenv("NEMOTRON_BASE_URL", "https://integrate.api.nvidia.com/v1")
    NEMOTRON_MODEL: str = os.getenv("NEMOTRON_MODEL", "nvidia/nemotron-3.5-lightning-30b-a3b")

    # Optional: Gemini / generic OpenAI-compatible fallback
    GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "")
    GEMINI_MODEL: str = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")

    OPENAI_API_KEY: str = os.getenv("OPENAI_API_KEY", "")
    OPENAI_BASE_URL: str = os.getenv("OPENAI_BASE_URL", "")
    OPENAI_MODEL: str = os.getenv("OPENAI_MODEL", "llama-3.3-70b-versatile")

    ORDER_SIM_INTERVAL_SECONDS: float = float(os.getenv("ORDER_SIM_INTERVAL_SECONDS", "12"))
    # Wall-clock budget for one Genie turn across all LLM steps; the agent answers with what it has when it runs out.
    AGENT_TURN_BUDGET_SECONDS: float = float(os.getenv("AGENT_TURN_BUDGET_SECONDS", "60"))
    CONFIRMATION_TTL_MINUTES: int = int(os.getenv("CONFIRMATION_TTL_MINUTES", "10"))
    # Module 01: personalised visual discovery screen (set to false to restore the previous welcome screen)
    ENABLE_PERSONALIZED_DISCOVERY: bool = os.getenv("ENABLE_PERSONALIZED_DISCOVERY", "true").strip().lower() in ("1", "true", "yes", "on")
    # Module 02: intelligent restaurant discovery, ranking & comparison (set to false to restore Module 01 explore view)
    ENABLE_RESTAURANT_DISCOVERY_V2: bool = os.getenv("ENABLE_RESTAURANT_DISCOVERY_V2", "true").strip().lower() in ("1", "true", "yes", "on")
    HIGH_VALUE_THRESHOLD: int = 2000
    FREE_DELIVERY_THRESHOLD: int = 499
    DELIVERY_FEE: int = 35

    CORS_ORIGINS: list[str] = [
        o.strip().rstrip("/")
        for o in os.getenv(
            "CORS_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000",
        ).split(",")
        if o.strip()
    ]

    DATA_DIR: Path = Path(os.getenv("DATA_DIR", str(BASE_DIR / "data")))


settings = Settings()

VALID_DIETS: tuple[str, ...] = ("veg", "jain", "eggetarian", "nonveg")
VALID_ALLERGENS: tuple[str, ...] = (
    "dairy",
    "egg",
    "gluten",
    "peanut",
    "shellfish",
    "soy",
    "tree_nut",
)

CITY_DEFAULTS: dict[str, dict[str, object]] = {
    "Bengaluru": {"lat": 12.9716, "lng": 77.5946, "address": "MG Road, Bengaluru"},
    "Mumbai": {"lat": 19.0760, "lng": 72.8777, "address": "Bandra West, Mumbai"},
    "Delhi": {"lat": 28.6139, "lng": 77.2090, "address": "Connaught Place, New Delhi"},
    "Hyderabad": {"lat": 17.3850, "lng": 78.4867, "address": "Banjara Hills, Hyderabad"},
    "Chennai": {"lat": 13.0827, "lng": 80.2707, "address": "T. Nagar, Chennai"},
    "Pune": {"lat": 18.5204, "lng": 73.8567, "address": "Koregaon Park, Pune"},
}


def resolve_city(city: str | None) -> tuple[str, float, float, str]:
    if not city:
        return "Bengaluru", 12.9716, 77.5946, "MG Road, Bengaluru"
    normalized = city.strip().lower()
    aliases = {"bangalore": "Bengaluru", "new delhi": "Delhi", "bombay": "Mumbai", "madras": "Chennai"}
    if normalized in aliases:
        name = aliases[normalized]
        meta = CITY_DEFAULTS[name]
        return name, float(meta["lat"]), float(meta["lng"]), str(meta["address"])
    for name, meta in CITY_DEFAULTS.items():
        if name.lower() == normalized:
            return name, float(meta["lat"]), float(meta["lng"]), str(meta["address"])
    return city.strip(), 12.9716, 77.5946, f"{city.strip()} Central"
