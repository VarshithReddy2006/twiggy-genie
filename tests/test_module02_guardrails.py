from __future__ import annotations

import json

import pytest

from backend.app.config import CITY_DEFAULTS
from backend.app.discovery.restaurants import compare_restaurants, discover_restaurants
from backend.app.models import Cart, CartItem, Dish, Restaurant, User
from backend.app.services.guardrails import check_dish_safety, parse_json_list


def _make_user(db_session, email: str, *, diet: str, allergens: list[str] | None = None, city: str = "Bengaluru") -> User:
    meta = CITY_DEFAULTS[city]
    u = db_session.query(User).filter(User.email == email).first()
    if u:
        u.diet = diet
        u.allergens_json = json.dumps(allergens or [])
        u.city = city
        db_session.commit()
        db_session.refresh(u)
        return u
    u = User(
        email=email,
        password_hash="x",
        name="Guard User",
        city=city,
        address=str(meta["address"]),
        lat=float(meta["lat"]),
        lng=float(meta["lng"]),
        diet=diet,
        allergens_json=json.dumps(allergens or []),
        budget=500,
    )
    db_session.add(u)
    db_session.commit()
    db_session.refresh(u)
    return u


@pytest.mark.parametrize("diet", ["veg", "jain", "eggetarian", "nonveg"])
def test_all_four_diets_strictly_enforced(db_session, diet: str):
    u = _make_user(db_session, f"m02_diet_{diet}@test.local", diet=diet)
    out = discover_restaurants(db_session, u, query="", mode="restaurant", limit=50, persist=False)
    for item in out["results"]:
        d = db_session.get(Dish, item["dish_id"])
        ok, reasons = check_dish_safety(u, d)
        assert ok is True, f"Unsafe dish leaked for diet={diet}: {d.name} ({reasons})"
        for alt in item["matching_alternatives"]:
            ad = db_session.get(Dish, alt["dish_id"])
            ok_alt, _ = check_dish_safety(u, ad)
            assert ok_alt is True


def test_single_and_multi_allergen_exclusion(db_session):
    u = _make_user(db_session, "m02_allergy@test.local", diet="nonveg", allergens=["peanut", "dairy"])
    out = discover_restaurants(db_session, u, query="", mode="restaurant", limit=50, persist=False)
    for item in out["results"]:
        d = db_session.get(Dish, item["dish_id"])
        allergens = set(parse_json_list(d.allergens_json))
        assert not (allergens & {"peanut", "dairy"}), f"Allergen leak in {d.name}: {allergens}"


def test_delivery_inclusive_budget_filtering(db_session):
    u = _make_user(db_session, "m02_budget@test.local", diet="nonveg")
    out = discover_restaurants(db_session, u, query="Masala Dosa", max_total_price=200, persist=False)
    for item in out["results"]:
        assert item["estimated_total"] <= 200
        assert item["estimated_total"] == item["item_price"] + item["delivery_fee"]


def test_free_delivery_threshold_498_vs_499(db_session):
    from backend.app.services.commerce import compute_delivery_fee

    assert compute_delivery_fee(498) == 35
    assert compute_delivery_fee(499) == 0


def test_cart_conflict_flagged_without_clearing_cart(db_session):
    u = _make_user(db_session, "m02_conflict@test.local", diet="nonveg")
    rests = discover_restaurants(db_session, u, query="Masala Dosa", persist=False)["results"]
    assert len(rests) >= 2
    r0, r1 = rests[0], rests[1]

    cart = db_session.query(Cart).filter(Cart.user_id == u.id).first()
    if not cart:
        cart = Cart(user_id=u.id, restaurant_id=r0["restaurant_id"])
        db_session.add(cart)
        db_session.flush()
    else:
        db_session.query(CartItem).filter(CartItem.cart_id == cart.id).delete()
        cart.restaurant_id = r0["restaurant_id"]
    db_session.add(CartItem(cart_id=cart.id, dish_id=r0["dish_id"], quantity=1))
    db_session.commit()

    after = discover_restaurants(db_session, u, query="Masala Dosa", persist=False)["results"]
    other = next(x for x in after if x["restaurant_id"] == r1["restaurant_id"])
    same = next(x for x in after if x["restaurant_id"] == r0["restaurant_id"])
    assert other["cart_conflict"] is True
    assert other["cart_conflict_restaurant_name"] == r0["restaurant_name"]
    assert same["same_restaurant_as_cart"] is True
    assert same["cart_conflict"] is False

    # Existing cart was NEVER silently cleared
    still = db_session.query(CartItem).filter(CartItem.cart_id == cart.id).all()
    assert len(still) == 1 and still[0].dish_id == r0["dish_id"]


def test_compare_revalidates_live_price_change_and_closure(db_session):
    u = _make_user(db_session, "m02_liveval@test.local", diet="nonveg")
    res = discover_restaurants(db_session, u, query="Masala Dosa", persist=True)
    assert len(res["results"]) >= 2
    r0, r1 = res["results"][0], res["results"][1]

    d0 = db_session.get(Dish, r0["dish_id"])
    old_price = d0.price
    rest1 = db_session.get(Restaurant, r1["restaurant_id"])
    old_open = rest1.is_open
    try:
        d0.price = old_price + 25
        rest1.is_open = False
        db_session.commit()
        comp = compare_restaurants(db_session, u, result_set_id=res["result_set_id"], indices=[1, 2])
        assert comp is not None
        assert any("Price updated" in w for w in comp["warnings"])
        assert any("closed" in w.lower() for w in comp["warnings"])
    finally:
        d0.price = old_price
        rest1.is_open = old_open
        db_session.commit()
