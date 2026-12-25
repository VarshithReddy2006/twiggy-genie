from __future__ import annotations

from sqlalchemy import event

from backend.app.config import CITY_DEFAULTS
from backend.app.discovery.restaurants import discover_restaurants, normalize_food_query
from backend.app.models import Dish, Restaurant, User


def _make_user(db_session, *, email: str, city: str = "Bengaluru", diet: str = "nonveg", allergens: str = "[]", lat: float | None = None, lng: float | None = None) -> User:
    meta = CITY_DEFAULTS[city]
    u = db_session.query(User).filter(User.email == email).first()
    if u:
        u.city = city
        u.diet = diet
        u.allergens_json = allergens
        u.lat = float(meta["lat"]) if lat is None else lat
        u.lng = float(meta["lng"]) if lng is None else lng
        db_session.commit()
        db_session.refresh(u)
        return u
    u = User(
        email=email,
        password_hash="x",
        name="Test User",
        city=city,
        address=str(meta["address"]),
        lat=float(meta["lat"]) if lat is None else lat,
        lng=float(meta["lng"]) if lng is None else lng,
        diet=diet,
        allergens_json=allergens,
        budget=500,
    )
    db_session.add(u)
    db_session.commit()
    db_session.refresh(u)
    return u


def test_synonym_and_spelling_normalization():
    assert normalize_food_query("Masala Dosai!!") == "masala dosa"
    assert normalize_food_query("Hyderbadi Chicken Biriyani") == "hyderabadi chicken biryani"
    assert normalize_food_query("Golgappa") == "pani puri"
    assert normalize_food_query("Panner Butter Masala") == "paneer butter masala"
    assert normalize_food_query("Aloo Parantha") == "aloo paratha"
    assert normalize_food_query("Chili Paneer") == "chilli paneer"


def test_exact_dish_does_not_leak_unrelated_category_dishes(db_session):
    user = _make_user(db_session, email="m02_exact@test.local", city="Bengaluru", diet="veg")
    out = discover_restaurants(db_session, user, query="Masala Dosa", category="dosa", mode="food")
    assert out["results"], "Expected Masala Dosa options in Bengaluru"
    for item in out["results"]:
        assert "masala dosa" in item["dish_name"].lower(), f"Unexpected dish leaked: {item['dish_name']}"
        assert item["is_open"] is True
        assert item["city"] == "Bengaluru"


def test_alias_query_matches_real_dishes(db_session):
    user = _make_user(db_session, email="m02_alias@test.local", city="Bengaluru", diet="veg")
    out = discover_restaurants(db_session, user, query="Masala Dosai", mode="food")
    assert out["total_matches"] > 0
    assert all("masala dosa" in r["dish_name"].lower() for r in out["results"])


def test_paneer_biryani_never_becomes_chicken_biryani(db_session):
    user = _make_user(db_session, email="m02_biryani@test.local", city="Hyderabad", diet="nonveg")
    out = discover_restaurants(db_session, user, query="Paneer Biryani", mode="food")
    assert out["results"]
    for item in out["results"]:
        assert "paneer" in item["dish_name"].lower()
        assert "chicken" not in item["dish_name"].lower()


def test_grouped_once_per_restaurant_and_offer_consistency(db_session):
    user = _make_user(db_session, email="m02_group@test.local", city="Bengaluru", diet="nonveg")
    out = discover_restaurants(db_session, user, query="Masala Dosa", mode="food")
    rids = [r["restaurant_id"] for r in out["results"]]
    assert len(rids) == len(set(rids)), "Each restaurant must appear only once"
    for item in out["results"]:
        d = db_session.get(Dish, item["dish_id"])
        r = db_session.get(Restaurant, item["restaurant_id"])
        assert d is not None and r is not None
        assert d.restaurant_id == r.id
        assert item["item_price"] == d.price
        expected_fee = 0 if d.price >= 499 else 35
        assert item["delivery_fee"] == expected_fee
        assert item["estimated_total"] == d.price + expected_fee


def test_city_centre_distance_marked_approximate_vs_address(db_session):
    u_city = _make_user(db_session, email="m02_loc_city@test.local", city="Bengaluru")
    out_city = discover_restaurants(db_session, u_city, query="Masala Dosa", mode="food")
    assert out_city["distance_is_approximate"] is True
    assert all(r["distance_is_approximate"] is True for r in out_city["results"])
    assert all("Nearest" not in r["badges"] for r in out_city["results"])

    u_addr = _make_user(db_session, email="m02_loc_addr@test.local", city="Bengaluru", lat=12.9352, lng=77.6245)
    out_addr = discover_restaurants(db_session, u_addr, query="Masala Dosa", mode="food")
    assert out_addr["distance_is_approximate"] is False
    assert all(r["distance_is_approximate"] is False for r in out_addr["results"])


def test_no_n_plus_one_queries(db_session):
    user = _make_user(db_session, email="m02_perf@test.local", city="Hyderabad", diet="nonveg")
    sql_count = 0

    def _count(conn, cursor, statement, parameters, context, executemany):
        nonlocal sql_count
        if statement.lstrip().upper().startswith("SELECT") and ("restaurants" in statement.lower() or "dishes" in statement.lower()):
            sql_count += 1

    event.listen(db_session.bind, "before_cursor_execute", _count)
    try:
        out = discover_restaurants(db_session, user, query="Biryani", mode="food", persist=False)
    finally:
        event.remove(db_session.bind, "before_cursor_execute", _count)
    assert out["results"]
    assert sql_count <= 4, f"Expected bulk fetch (no N+1), saw {sql_count} catalog queries"


def test_restaurant_first_discovery_mode(db_session):
    user = _make_user(db_session, email="m02_restfirst@test.local", city="Bengaluru", diet="veg")
    out = discover_restaurants(db_session, user, query="South Indian", mode="restaurant")
    assert out["results"]
    assert all(r["diet"] == "veg" for r in out["results"])
    assert all(r["is_open"] is True for r in out["results"])


def test_closed_restaurants_always_excluded(db_session):
    closed = db_session.query(Restaurant).filter(Restaurant.is_open.is_(False)).first()
    if not closed:
        return
    user = _make_user(db_session, email="m02_closed@test.local", city=closed.city, diet="nonveg")
    out = discover_restaurants(db_session, user, query="", mode="restaurant", limit=50)
    assert closed.id not in {r["restaurant_id"] for r in out["results"]}
