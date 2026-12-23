"""Module 01: recommendation safety, pricing, ETA, diversity and ranking.

Safety is checked against an independent re-implementation of the dataset rules on the raw JSON files,
not against the application's own guardrail code.
"""
from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path

import pytest

from backend.app.discovery.context import DiscoveryContext, build_context
from backend.app.discovery.meal_slots import IST
from backend.app.discovery.recommender import DEFAULT_WEIGHTS, Offer, eligible_offers, recommend, score_offer
from backend.app.discovery.service import discovery_home
from backend.app.models import Dish, Restaurant, User
from backend.app.security import decode_access_token
from backend.app.services.commerce import compute_delivery_fee, compute_eta_minutes

ROOT = Path(__file__).resolve().parents[1]
DISHES = {d["id"]: d for d in json.loads((ROOT / "data" / "dishes.json").read_text(encoding="utf-8"))}
RESTS = {r["id"]: r for r in json.loads((ROOT / "data" / "restaurants.json").read_text(encoding="utf-8"))}
BREAKFAST = datetime(2026, 12, 23, 8, 30, tzinfo=IST)
DINNER = datetime(2026, 12, 23, 20, 15, tzinfo=IST)


def truth_safe(diet: str, allergens: list[str], dish: dict) -> bool:
    vt = dish["veg_type"]
    diet_ok = {
        "jain": vt == "veg" and dish["jain_friendly"],
        "veg": vt == "veg",
        "eggetarian": vt in ("veg", "egg"),
        "nonveg": True,
    }[diet]
    return diet_ok and not (set(allergens) & set(dish["allergens"]))


def make_user(client, db, **profile) -> User:
    body = {"diet": "veg", "allergens": [], "city": "Hyderabad", "budget": 500, "name": "Asha Rao", **profile}
    tok = client.post("/api/eval/token", json=body).json()["token"]
    return db.get(User, int(decode_access_token(tok)["sub"]))


def run(db, user, *, now=DINNER, weather=None, **kw):
    ctx = build_context(db, user, now=now, weather=weather)
    return ctx, recommend(db, user, ctx, **kw)


def assert_safe(user: User, suggestions: list[dict]):
    allergens = json.loads(user.allergens_json)
    for s in suggestions:
        d = DISHES[s["dish_id"]]
        r = RESTS[s["restaurant_id"]]
        assert d["restaurant_id"] == s["restaurant_id"]
        assert r["city"] == user.city and r["is_open"], s
        assert truth_safe(user.diet, allergens, d), (user.diet, allergens, d)
        assert s["diet"] == d["veg_type"]


PROFILES = [
    ("veg", []), ("jain", []), ("eggetarian", []), ("nonveg", []),
    ("veg", ["peanut"]), ("nonveg", ["shellfish"]), ("jain", ["gluten", "dairy"]),
    ("veg", ["dairy", "gluten", "peanut", "soy", "tree_nut"]), ("eggetarian", ["egg"]),
]


@pytest.mark.parametrize("city", ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"])
@pytest.mark.parametrize("diet,allergens", PROFILES)
def test_every_suggestion_is_safe_for_every_profile_and_city(client, db_session, city, diet, allergens):
    u = make_user(client, db_session, diet=diet, allergens=allergens, city=city)
    for action in (None, "spicy", "budget", "quick", "surprise"):
        _, rec = run(db_session, u, action=action)
        assert_safe(u, rec["suggestions"])


def test_eligible_offers_match_ground_truth_exactly(client, db_session):
    u = make_user(client, db_session, diet="jain", allergens=["gluten"], city="Pune")
    offers, stats = eligible_offers(db_session, u)
    got = {o.dish.id for o in offers}
    want = {i for i, d in DISHES.items() if RESTS[d["restaurant_id"]]["city"] == "Pune" and RESTS[d["restaurant_id"]]["is_open"] and truth_safe("jain", ["gluten"], d)}
    assert got == want and got
    assert stats["unsafe_excluded"] > 0


def test_prices_fee_total_and_eta_come_from_one_offer(client, db_session):
    u = make_user(client, db_session, diet="nonveg", city="Mumbai")
    _, rec = run(db_session, u)
    assert rec["suggestions"]
    for s in rec["suggestions"]:
        dish = db_session.get(Dish, s["dish_id"])
        rest = db_session.get(Restaurant, s["restaurant_id"])
        assert s["item_price"] == dish.price
        assert s["delivery_fee"] == compute_delivery_fee(dish.price)
        assert s["estimated_total"] == dish.price + s["delivery_fee"]
        assert s["eta_minutes"] == compute_eta_minutes(u, rest, dish.prep_minutes)[1]
        # starting price: real minimum among eligible offers of the category, traceable to a real dish
        start = db_session.get(Dish, s["starting_price_dish_id"])
        assert start.price == s["starting_price"] <= s["item_price"]
        assert start.restaurant_id == s["starting_price_restaurant_id"]


def test_delivery_fee_boundary():
    assert compute_delivery_fee(498) == 35
    assert compute_delivery_fee(499) == 0


def test_budget_action_respects_total_including_fee(client, db_session):
    u = make_user(client, db_session, diet="veg", city="Bengaluru")
    _, rec = run(db_session, u, action="budget")
    assert rec["suggestions"], "Bengaluru has veg dishes <= Rs.115 (+35 fee)"
    for s in rec["suggestions"]:
        assert s["estimated_total"] <= 150 and s["estimated_total"] == s["item_price"] + s["delivery_fee"]
    # Hyderabad veg + peanut: nothing fits, and the reason is explained instead of relaxing the limit
    u2 = make_user(client, db_session, diet="veg", allergens=["peanut"], city="Hyderabad")
    home = discovery_home(db_session, u2, action="budget", now=DINNER, weather=None)
    assert home["suggestions"] == [] and "150" in home["empty_reason"]


def test_spicy_and_quick_actions(client, db_session):
    u = make_user(client, db_session, diet="nonveg", city="Delhi")
    _, spicy = run(db_session, u, action="spicy")
    assert spicy["suggestions"] and all(s["spice_level"] >= 4 for s in spicy["suggestions"])
    _, quick = run(db_session, u, action="quick")
    etas = [s["eta_minutes"] for s in quick["suggestions"]]
    assert etas == sorted(etas)
    _, default = run(db_session, u)
    assert min(etas) <= min(s["eta_minutes"] for s in default["suggestions"])


def test_diversity_distinct_categories_four_to_five(client, db_session):
    for diet in ("veg", "nonveg", "jain"):
        u = make_user(client, db_session, diet=diet, city="Chennai")
        _, rec = run(db_session, u)
        cats = [s["category"] for s in rec["suggestions"]]
        assert len(cats) == len(set(cats))
        assert 4 <= len(cats) <= 5, (diet, cats)


def test_fewer_categories_never_relaxes_safety(client, db_session):
    u = make_user(client, db_session, diet="jain", allergens=["dairy", "gluten", "soy", "peanut", "tree_nut"], city="Delhi")
    _, rec = run(db_session, u)
    assert len(rec["suggestions"]) <= rec["eligible_categories"]
    assert_safe(u, rec["suggestions"])


def test_explore_more_excludes_and_surprise_is_controlled(client, db_session):
    u = make_user(client, db_session, diet="nonveg", city="Bengaluru")
    _, first = run(db_session, u)
    shown = [s["category"] for s in first["suggestions"]]
    _, more = run(db_session, u, action="explore_more", exclude=shown)
    assert more["suggestions"] and not set(shown) & {s["category"] for s in more["suggestions"]}
    _, s1 = run(db_session, u, action="surprise", seed=3)
    _, s1b = run(db_session, u, action="surprise", seed=3)
    assert len(s1["suggestions"]) == 1 and s1["suggestions"][0]["dish_id"] == s1b["suggestions"][0]["dish_id"]
    picks = {run(db_session, u, action="surprise", seed=i)[1]["suggestions"][0]["category"] for i in range(12)}
    assert len(picks) > 1  # variety across clicks


def test_no_suggestions_from_closed_restaurants_and_all_closed_message(client, db_session):
    u = make_user(client, db_session, diet="nonveg", city="Hyderabad")
    _, rec = run(db_session, u)
    closed = {r for r, v in RESTS.items() if not v["is_open"]}
    assert not closed & {s["restaurant_id"] for s in rec["suggestions"]}
    try:
        for r in db_session.query(Restaurant).filter(Restaurant.city == "Hyderabad").all():
            r.is_open = False
        db_session.flush()
        home = discovery_home(db_session, u, now=DINNER, weather=None)
        assert home["suggestions"] == [] and "closed" in home["empty_reason"]
    finally:
        db_session.rollback()


def test_city_without_restaurants_is_explained(client, db_session):
    u = make_user(client, db_session, diet="veg", city="Kolkata")
    home = discovery_home(db_session, u, now=DINNER, weather=None)
    assert home["suggestions"] == [] and "Kolkata" in home["empty_reason"]


def test_meal_time_relevance_changes_ranking(client, db_session):
    u = make_user(client, db_session, diet="veg", city="Bengaluru")
    _, morning = run(db_session, u, now=BREAKFAST)
    _, night = run(db_session, u, now=DINNER)
    assert sum("breakfast" in s["reason"].lower() or "Suitable for breakfast" in s["reasons"] for s in morning["suggestions"]) >= 3
    assert [s["category"] for s in morning["suggestions"]] != [s["category"] for s in night["suggestions"]]


def test_weather_unavailable_vs_rainy(client, db_session):
    u = make_user(client, db_session, diet="veg", city="Pune")
    ctx, rec = run(db_session, u, weather=None)
    assert ctx.weather is None
    assert all("weather" not in r for s in rec["suggestions"] for r in s["reasons"])
    rainy = {"temp_c": 23, "condition": "Rainy", "bucket": "rainy", "icon": "x"}
    _, rec2 = run(db_session, u, weather=rainy)
    assert any("rainy weather" in r for s in rec2["suggestions"] for r in s["reasons"])


def test_scores_normalised_without_history_or_weather():
    """Missing optional components are dropped, not scored as zero: a perfect offer scores 1.0 for anyone."""
    class D:  # minimal stand-ins
        id, spice_level, rating = "D1", 3, 5.0

    class R:
        rating, cuisine, id = 5.0, "x", "R1"

    meta = {"meal_slots": ["dinner"], "weather_tags": ["rainy"], "food_category": "dosa"}
    o = Offer(D(), R(), meta, 100, 35, 135, 15, 1.0)
    base = dict(user_id=1, first_name=None, city="c", address="a", lat=0, lng=0, location_precision="city", diet="veg",
                allergens=[], budget=10**9, local_time=DINNER, meal_slot="dinner", cart_item_count=0, cart_restaurant_id=None)
    new_user = DiscoveryContext(**base, weather=None)
    score_offer(o, new_user, None, DEFAULT_WEIGHTS)
    assert set(o.components) == {"meal_time", "rating", "eta", "budget"}
    new_score = o.score
    returning = DiscoveryContext(**base, weather={"bucket": "rainy"}, ordered_dish_ids={"D1"}, ordered_categories={"dosa"})
    score_offer(o, returning, None, DEFAULT_WEIGHTS)
    assert set(o.components) == {"meal_time", "rating", "eta", "budget", "history", "weather"}
    assert abs(new_score - o.score) < 0.01 and new_score > 0.98


def test_usual_is_revalidated(client, db_session):
    tok = client.post("/api/eval/token", json={"diet": "veg", "allergens": [], "city": "Bengaluru", "budget": 800, "name": "Ravi"}).json()["token"]
    h = {"Authorization": f"Bearer {tok}"}
    client.post("/api/cart/items", headers=h, json={"dish_id": "D0001", "quantity": 1})
    conf = client.post("/api/orders/preview", headers=h).json()["confirmation_id"]
    assert client.post("/api/orders", headers=h, json={"confirmation_id": conf}).status_code == 200
    u = db_session.get(User, int(decode_access_token(tok)["sub"]))
    db_session.expire_all()
    home = discovery_home(db_session, u, action="usual", now=DINNER, weather=None)
    assert [s["dish_id"] for s in home["suggestions"]] == ["D0001"]
    assert home["suggestions"][0]["item_price"] == db_session.get(Dish, "D0001").price
    assert "You ordered this before" in home["suggestions"][0]["reasons"]
    assert any(a["id"] == "usual" for a in home["quick_actions"])
    try:
        db_session.get(Restaurant, "R001").is_open = False
        db_session.flush()
        home2 = discovery_home(db_session, u, action="usual", now=DINNER, weather=None)
        assert home2["suggestions"] == [] and any("closed" in n for n in home2["notices"])
        u.diet = "jain"  # D0001 is not Jain-friendly
        db_session.get(Restaurant, "R001").is_open = True
        db_session.flush()
        home3 = discovery_home(db_session, u, action="usual", now=DINNER, weather=None)
        assert home3["suggestions"] == [] and any("no longer fits" in n for n in home3["notices"])
    finally:
        db_session.rollback()


def test_usual_hidden_without_history(client, db_session):
    u = make_user(client, db_session)
    home = discovery_home(db_session, u, now=DINNER, weather=None)
    assert all(a["id"] != "usual" for a in home["quick_actions"])
    assert home["context"]["has_order_history"] is False
