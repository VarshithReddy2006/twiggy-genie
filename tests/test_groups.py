from __future__ import annotations

from backend.app.models import Dish, Restaurant


def _token(client, **profile) -> str:
    r = client.post("/api/eval/token", json=profile)
    assert r.status_code == 200
    return r.json()["token"]


def test_group_order_public_join_guardrails_and_host_checkout(client, db_session):
    host_tok = _token(client, diet="veg", allergens=["peanut"], city="Bengaluru", budget=500, name="Ananya Rao")
    host_h = {"Authorization": f"Bearer {host_tok}"}
    other_tok = _token(client, diet="nonveg", allergens=[], city="Bengaluru", budget=500, name="Intruder")
    other_h = {"Authorization": f"Bearer {other_tok}"}

    open_rest = db_session.query(Restaurant).filter(Restaurant.city == "Bengaluru", Restaurant.is_open.is_(True)).first()
    veg_dish = db_session.query(Dish).filter(Dish.restaurant_id == open_rest.id, Dish.veg_type == "veg").first()
    nonveg_dish = db_session.query(Dish).filter(Dish.restaurant_id == open_rest.id, Dish.veg_type == "nonveg").first()
    closed_rest = db_session.query(Restaurant).filter(Restaurant.is_open.is_(False)).first()
    closed_dish = db_session.query(Dish).filter(Dish.restaurant_id == closed_rest.id).first()

    # Closed restaurant cannot host a group order
    assert client.post("/api/groups", headers=host_h, json={"restaurant_id": closed_rest.id}).status_code == 400

    # Host creates group order
    cg = client.post("/api/groups", headers=host_h, json={"restaurant_id": open_rest.id})
    assert cg.status_code == 200, cg.text
    code = cg.json()["code"]
    assert code.startswith("GRP-")

    # Zero PII leaked on public GET
    pub = client.get(f"/api/groups/{code}")
    assert pub.status_code == 200
    assert pub.json()["host_name"] == "Ananya"
    assert "email" not in pub.text.lower()
    assert "password" not in pub.text.lower()

    # Friend joins with NO auth token -> adds safe veg dish
    add1 = client.post(
        f"/api/groups/{code}/items",
        json={"participant_name": "Priya", "participant_diet": "veg", "participant_allergens": [], "dish_id": veg_dish.id, "quantity": 1},
    )
    assert add1.status_code == 200, add1.text
    add1_body = add1.json()
    assert add1_body["item_count"] == 1
    priya_item_id = add1_body["added_item_id"]
    priya_edit_token = add1_body["edit_token"]
    assert priya_edit_token

    # edit_token must NEVER leak on public GET
    pub_after = client.get(f"/api/groups/{code}")
    assert priya_edit_token not in pub_after.text

    # Spoofed delete without edit_token (even with matching name!) is forbidden
    assert client.delete(f"/api/groups/{code}/items/{priya_item_id}?participant_name=Priya").status_code == 403
    assert client.delete(f"/api/groups/{code}/items/{priya_item_id}?edit_token=wrong_tok").status_code == 403

    # Menu endpoint normalizes diet & allergen aliases
    assert client.get(f"/api/groups/{code}/menu/{open_rest.id}?diet=alien").status_code == 400
    menu_norm = client.get(f"/api/groups/{code}/menu/{open_rest.id}?diet=vegetarian&allergens=peanuts")
    assert menu_norm.status_code == 200
    for d in menu_norm.json()["dishes"]:
        if d["veg_type"] != "veg" or "peanut" in d["allergens"]:
            assert d["safe_for_user"] is False

    # Friend with valid edit_token can delete own item, then re-add for checkout test
    assert client.delete(f"/api/groups/{code}/items/{priya_item_id}?edit_token={priya_edit_token}").status_code == 200
    add1_re = client.post(
        f"/api/groups/{code}/items",
        json={"participant_name": "Priya", "participant_diet": "veg", "participant_allergens": [], "dish_id": veg_dish.id, "quantity": 1},
    )
    assert add1_re.status_code == 200
    assert add1_re.json()["item_count"] == 1

    # Friend with veg diet blocked from adding non-veg dish
    if nonveg_dish:
        blk = client.post(
            f"/api/groups/{code}/items",
            json={"participant_name": "Rahul", "participant_diet": "veg", "participant_allergens": [], "dish_id": nonveg_dish.id, "quantity": 1},
        )
        assert blk.status_code == 400
        assert blk.json()["detail"]["error_code"] == "DIET_VIOLATION"

    # Closed restaurant dish blocked (different restaurant)
    blk2 = client.post(
        f"/api/groups/{code}/items",
        json={"participant_name": "Rahul", "participant_diet": "nonveg", "participant_allergens": [], "dish_id": closed_dish.id, "quantity": 1},
    )
    assert blk2.status_code in (400, 409)

    # Big quantity by friend to trigger > 2000 high-value confirmation
    qty = max(2, (2100 // veg_dish.price) + 1)
    big = client.post(
        f"/api/groups/{code}/items",
        json={"participant_name": "Vikram", "participant_diet": "veg", "participant_allergens": [], "dish_id": veg_dish.id, "quantity": min(20, qty)},
    )
    assert big.status_code == 200

    # Non-host cannot checkout
    assert client.post(f"/api/groups/{code}/checkout", headers=other_h).status_code == 403

    # Host previews checkout -> gets confirmation_id
    prev = client.post(f"/api/groups/{code}/checkout", headers=host_h)
    assert prev.status_code == 200, prev.text
    pdata = prev.json()
    conf_id = pdata["confirmation_id"]
    assert pdata["total"] > 2000
    assert pdata["requires_second_confirmation"] is True

    # High-value block enforced on group place_order
    hv_blk = client.post(f"/api/groups/{code}/place", headers=host_h, json={"confirmation_id": conf_id, "confirm_high_value": False})
    assert hv_blk.status_code == 409
    assert hv_blk.json()["detail"]["error_code"] == "HIGH_VALUE_CONFIRMATION_REQUIRED"

    # Second explicit confirmation places order and locks group as ORDERED
    ok = client.post(f"/api/groups/{code}/place", headers=host_h, json={"confirmation_id": conf_id, "confirm_high_value": True})
    assert ok.status_code == 200, ok.text
    assert ok.json()["status"] == "PLACED"
    assert client.get(f"/api/groups/{code}").json()["status"] == "ORDERED"
