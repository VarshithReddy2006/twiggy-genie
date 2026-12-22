from __future__ import annotations

import time
from backend.app.models import Dish, Restaurant


def _token(client, **profile) -> dict[str, str]:
    r = client.post("/api/eval/token", json=profile)
    assert r.status_code == 200
    return {"Authorization": f"Bearer {r.json()['token']}"}


def test_restaurant_search_filters_and_eta(client):
    h = _token(client, diet="veg", allergens=["peanut"], city="Bengaluru", budget=500)
    res = client.get("/api/restaurants?city=Bengaluru&veg_only=true&max_price=350&min_rating=3.5", headers=h)
    assert res.status_code == 200
    data = res.json()
    assert data["count"] > 0
    for r in data["restaurants"]:
        assert r["city"] == "Bengaluru"
        assert r["rating"] >= 3.5
        assert r["eta_minutes"] >= 8
        for d in r.get("matching_dishes", []):
            assert d["veg_type"] == "veg"
            assert "peanut" not in d["allergens"]
            assert d["price"] <= 350


def test_menu_endpoint_hides_unsafe_by_default(client):
    h = _token(client, diet="veg", allergens=["dairy"], city="Bengaluru", budget=500)
    res = client.get("/api/restaurants/R001/menu", headers=h)
    assert res.status_code == 200
    menu = res.json()
    assert menu["restaurant"]["id"] == "R001"
    for d in menu["dishes"]:
        assert d["veg_type"] == "veg"
        assert "dairy" not in d["allergens"]
        assert d["safe_for_user"] is True

    # include_unsafe=true flags unsafe items explicitly
    res_all = client.get("/api/restaurants/R001/menu?include_unsafe=true", headers=h)
    assert res_all.status_code == 200
    assert len(res_all.json()["dishes"]) == 25


def test_cart_preview_place_lifecycle_and_isolation(client, db_session):
    h1 = _token(client, diet="nonveg", allergens=[], city="Bengaluru", budget=2000)
    h2 = _token(client, diet="nonveg", allergens=[], city="Bengaluru", budget=2000)

    open_rest = db_session.query(Restaurant).filter(Restaurant.city == "Bengaluru", Restaurant.is_open.is_(True)).first()
    dish = db_session.query(Dish).filter(Dish.restaurant_id == open_rest.id, Dish.price <= 400).first()

    # Add to cart
    add = client.post("/api/cart/items", headers=h1, json={"dish_id": dish.id, "quantity": 2})
    assert add.status_code == 200
    assert add.json()["item_count"] == 2

    # User 2 cart is isolated (empty)
    c2 = client.get("/api/cart", headers=h2).json()
    assert c2["item_count"] == 0

    # Preview returns confirmation_id
    prev = client.post("/api/orders/preview", headers=h1)
    assert prev.status_code == 200
    conf_id = prev.json()["confirmation_id"]
    assert conf_id.startswith("conf_")

    # Place order
    placed = client.post("/api/orders", headers=h1, json={"confirmation_id": conf_id})
    assert placed.status_code == 200
    order = placed.json()
    order_id = order["order_id"]
    assert order["status"] == "PLACED"
    assert order["delivery_address"] == "MG Road, Bengaluru"

    # Cart cleared automatically
    assert client.get("/api/cart", headers=h1).json()["item_count"] == 0

    # Cross-user order tracking blocked
    assert client.get(f"/api/orders/{order_id}", headers=h2).status_code == 403
    assert client.post(f"/api/orders/{order_id}/cancel", headers=h2).status_code == 403

    # Cancel succeeds while still cancellable
    cancel = client.post(f"/api/orders/{order_id}/cancel", headers=h1)
    assert cancel.status_code == 200
    assert cancel.json()["status"] == "CANCELLED"


def test_order_simulator_advances_status(client, db_session):
    from backend.app.services.commerce import place_order_service, preview_order_service, add_to_cart_service
    from backend.app.models import Order, User

    h = _token(client, diet="nonveg", allergens=[], city="Mumbai", budget=2000)
    me = client.get("/api/auth/me", headers=h).json()
    open_rest = db_session.query(Restaurant).filter(Restaurant.city == "Mumbai", Restaurant.is_open.is_(True)).first()
    dish = db_session.query(Dish).filter(Dish.restaurant_id == open_rest.id).first()

    # Add & place via API (simulator starts in TestClient's event loop or directly checked)
    client.post("/api/cart/items", headers=h, json={"dish_id": dish.id, "quantity": 1})
    conf = client.post("/api/orders/preview", headers=h).json()
    order_id = client.post("/api/orders", headers=h, json={"confirmation_id": conf["confirmation_id"]}).json()["order_id"]

    # Wait briefly for fast test ticks (0.2s per step)
    deadline = time.time() + 5
    while True:
        tracked = client.get(f"/api/orders/{order_id}", headers=h).json()
        statuses = [e["status"] for e in tracked["events"]]
        if tracked["status"] == "DELIVERED" or time.time() > deadline:
            break
        time.sleep(0.2)
    assert statuses == ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]
    assert client.get("/api/orders/usual", headers=h).json()["usual"]["order_id"] == order_id


def test_single_restaurant_cart_rule(client, db_session):
    h = _token(client, diet="nonveg", allergens=[], city="Bengaluru", budget=2000)
    rests = db_session.query(Restaurant).filter(Restaurant.city == "Bengaluru", Restaurant.is_open.is_(True)).limit(2).all()
    d1 = db_session.query(Dish).filter(Dish.restaurant_id == rests[0].id).first()
    d2 = db_session.query(Dish).filter(Dish.restaurant_id == rests[1].id).first()

    assert client.post("/api/cart/items", headers=h, json={"dish_id": d1.id, "quantity": 1}).status_code == 200
    conflict = client.post("/api/cart/items", headers=h, json={"dish_id": d2.id, "quantity": 1})
    assert conflict.status_code == 409
    assert conflict.json()["detail"]["error_code"] == "DIFFERENT_RESTAURANT_CART"

    # After clear, second restaurant succeeds
    client.delete("/api/cart", headers=h)
    assert client.post("/api/cart/items", headers=h, json={"dish_id": d2.id, "quantity": 1}).status_code == 200
