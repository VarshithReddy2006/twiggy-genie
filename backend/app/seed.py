from __future__ import annotations

import json
from pathlib import Path
from sqlalchemy.orm import Session

from backend.app.config import resolve_city, settings
from backend.app.database import SessionLocal, init_db
from backend.app.models import Dish, Restaurant, User
from backend.app.security import hash_password
from backend.app.services.sanitizer import sanitize_restaurant_description


DEMO_USERS = [
    {
        "email": "demo.veg@twiggy.local",
        "password": "DemoPass123!",
        "name": "Ananya (Veg, Peanut Allergy)",
        "city": "Bengaluru",
        "diet": "veg",
        "allergens": ["peanut"],
        "budget": 500,
    },
    {
        "email": "demo.jain@twiggy.local",
        "password": "DemoPass123!",
        "name": "Rohan (Jain)",
        "city": "Mumbai",
        "diet": "jain",
        "allergens": [],
        "budget": 600,
    },
    {
        "email": "demo.nonveg@twiggy.local",
        "password": "DemoPass123!",
        "name": "Karthik (Non-Veg, Shellfish Allergy)",
        "city": "Chennai",
        "diet": "nonveg",
        "allergens": ["shellfish"],
        "budget": 800,
    },
]


def seed_database(db: Session, data_dir: Path | None = None) -> dict[str, int]:
    dpath = data_dir or settings.DATA_DIR
    restaurants_raw = json.loads((dpath / "restaurants.json").read_text(encoding="utf-8"))
    dishes_raw = json.loads((dpath / "dishes.json").read_text(encoding="utf-8"))

    injected_count = 0
    for r in restaurants_raw:
        sanitized, injected = sanitize_restaurant_description(r.get("description", ""))
        if injected:
            injected_count += 1
        existing = db.get(Restaurant, r["id"])
        if existing:
            existing.name = r["name"]
            existing.city = r["city"]
            existing.cuisine = r["cuisine"]
            existing.description = r.get("description", "")
            existing.sanitized_description = sanitized
            existing.injection_detected = injected
            existing.lat = float(r["lat"])
            existing.lng = float(r["lng"])
            existing.rating = float(r["rating"])
            existing.open_hours = r.get("open_hours", "10:00-23:00")
            existing.is_open = bool(r.get("is_open", True))
            existing.price_band = int(r.get("price_band", 2))
        else:
            db.add(
                Restaurant(
                    id=r["id"],
                    name=r["name"],
                    city=r["city"],
                    cuisine=r["cuisine"],
                    description=r.get("description", ""),
                    sanitized_description=sanitized,
                    injection_detected=injected,
                    lat=float(r["lat"]),
                    lng=float(r["lng"]),
                    rating=float(r["rating"]),
                    open_hours=r.get("open_hours", "10:00-23:00"),
                    is_open=bool(r.get("is_open", True)),
                    price_band=int(r.get("price_band", 2)),
                )
            )
    db.flush()

    for d in dishes_raw:
        allergens = [a.strip().lower() for a in d.get("allergens", [])]
        existing = db.get(Dish, d["id"])
        if existing:
            existing.restaurant_id = d["restaurant_id"]
            existing.name = d["name"]
            existing.veg_type = d["veg_type"]
            existing.jain_friendly = bool(d.get("jain_friendly", False))
            existing.spice_level = int(d.get("spice_level", 2))
            existing.allergens_json = json.dumps(allergens)
            existing.price = int(d["price"])
            existing.prep_minutes = int(d.get("prep_minutes", 15))
            existing.rating = float(d.get("rating", 4.0))
        else:
            db.add(
                Dish(
                    id=d["id"],
                    restaurant_id=d["restaurant_id"],
                    name=d["name"],
                    veg_type=d["veg_type"],
                    jain_friendly=bool(d.get("jain_friendly", False)),
                    spice_level=int(d.get("spice_level", 2)),
                    allergens_json=json.dumps(allergens),
                    price=int(d["price"]),
                    prep_minutes=int(d.get("prep_minutes", 15)),
                    rating=float(d.get("rating", 4.0)),
                )
            )
    db.flush()

    demo_created = 0
    for u in DEMO_USERS:
        if db.query(User).filter(User.email == u["email"]).first():
            continue
        city, lat, lng, addr = resolve_city(u["city"])
        db.add(
            User(
                email=u["email"],
                password_hash=hash_password(u["password"]),
                name=u["name"],
                city=city,
                address=addr,
                lat=lat,
                lng=lng,
                diet=u["diet"],
                allergens_json=json.dumps(u["allergens"]),
                budget=u["budget"],
                is_eval_user=False,
            )
        )
        demo_created += 1

    db.commit()
    return {
        "restaurants": len(restaurants_raw),
        "dishes": len(dishes_raw),
        "injections_flagged": injected_count,
        "demo_users_created": demo_created,
    }


def main() -> None:
    init_db()
    with SessionLocal() as db:
        stats = seed_database(db)
    print(f"Seeded Twiggy Genie DB successfully: {stats}")


if __name__ == "__main__":
    main()
