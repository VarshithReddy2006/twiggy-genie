from __future__ import annotations

import json

from backend.app.config import CITY_DEFAULTS
from backend.app.discovery.restaurants import discover_restaurants
from backend.app.models import Dish, Order, Restaurant, User


def _user(db_session, email: str, city: str = "Bengaluru", lat: float = 12.9352, lng: float = 77.6245) -> User:
    meta = CITY_DEFAULTS[city]
    u = db_session.query(User).filter(User.email == email).first()
    if u:
        return u
    u = User(
        email=email,
        password_hash="x",
        name="Rank User",
        city=city,
        address=str(meta["address"]),
        lat=lat,
        lng=lng,
        diet="nonveg",
        allergens_json="[]",
        budget=600,
    )
    db_session.add(u)
    db_session.commit()
    db_session.refresh(u)
    return u


def test_all_five_sort_modes_order_correctly(db_session):
    u = _user(db_session, "m02_sort@test.local", city="Hyderabad", lat=17.4126, lng=78.4482)

    cheap = discover_restaurants(db_session, u, query="Biryani", sort="cheapest", persist=False)["results"]
    assert len(cheap) >= 2
    totals = [r["estimated_total"] for r in cheap]
    assert totals == sorted(totals)

    fast = discover_restaurants(db_session, u, query="Biryani", sort="fastest", persist=False)["results"]
    etas = [r["eta_minutes"] for r in fast]
    assert etas == sorted(etas)

    rated = discover_restaurants(db_session, u, query="Biryani", sort="highest_rated", persist=False)["results"]
    rats = [r["restaurant_rating"] for r in rated]
    assert rats == sorted(rats, reverse=True)

    near = discover_restaurants(db_session, u, query="Biryani", sort="nearest", persist=False)["results"]
    dists = [r["distance_km"] for r in near]
    assert dists == sorted(dists)

    rec = discover_restaurants(db_session, u, query="Biryani", sort="recommended", persist=False)["results"]
    scores = [r["score"] for r in rec]
    assert scores == sorted(scores, reverse=True)
    assert "Best overall" in rec[0]["badges"]


def test_badges_mathematically_justified_and_capped(db_session):
    u = _user(db_session, "m02_badges@test.local")
    out = discover_restaurants(db_session, u, query="Masala Dosa", sort="recommended", persist=False)
    items = out["results"]
    assert len(items) >= 2
    min_total = min(x["estimated_total"] for x in items)
    min_eta = min(x["eta_minutes"] for x in items)
    max_rat = max(x["restaurant_rating"] for x in items)
    min_dist = min(x["distance_km"] for x in items)

    for it in items:
        assert len(it["badges"]) <= 2
        if "Best price" in it["badges"]:
            assert it["estimated_total"] == min_total
        if "Fastest delivery" in it["badges"]:
            assert it["eta_minutes"] == min_eta
        if "Highest rated" in it["badges"]:
            assert it["restaurant_rating"] == max_rat
        if "Nearest" in it["badges"]:
            assert it["distance_is_approximate"] is False
            assert it["distance_km"] == min_dist


def test_previously_ordered_badge_verified_from_db(db_session):
    u = _user(db_session, "m02_prev@test.local")
    base = discover_restaurants(db_session, u, query="Masala Dosa", persist=False)["results"]
    assert base
    target = base[0]
    order_id = "ORD-M02TEST1"
    if not db_session.get(Order, order_id):
        db_session.add(
            Order(
                id=order_id,
                user_id=u.id,
                restaurant_id=target["restaurant_id"],
                restaurant_name=target["restaurant_name"],
                items_json=json.dumps([{"dish_id": target["dish_id"], "quantity": 1}]),
                subtotal_amount=target["item_price"],
                delivery_fee=target["delivery_fee"],
                total_amount=target["estimated_total"],
                delivery_address=u.address,
                eta_minutes=20,
                status="DELIVERED",
            )
        )
        db_session.commit()

    after = discover_restaurants(db_session, u, query="Masala Dosa", persist=False)["results"]
    matched = next(x for x in after if x["restaurant_id"] == target["restaurant_id"])
    assert matched["previously_ordered"] is True
    assert "Previously ordered" in matched["badges"]


def test_nearest_sort_warns_when_city_centre_default(db_session):
    meta = CITY_DEFAULTS["Bengaluru"]
    u = _user(db_session, "m02_nearwarn@test.local", lat=float(meta["lat"]), lng=float(meta["lng"]))
    out = discover_restaurants(db_session, u, query="Masala Dosa", sort="nearest", persist=False)
    assert out["distance_is_approximate"] is True
    assert out["sort_notice"] is not None
    assert "approximate" in out["sort_notice"].lower()


def test_deterministic_stability_repeated_calls(db_session):
    u = _user(db_session, "m02_det@test.local")
    a = [r["restaurant_id"] for r in discover_restaurants(db_session, u, query="Masala Dosa", persist=False)["results"]]
    b = [r["restaurant_id"] for r in discover_restaurants(db_session, u, query="Masala Dosa", persist=False)["results"]]
    assert a == b
