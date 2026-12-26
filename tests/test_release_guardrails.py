"""Release-gate regression tests for delivery location validation and atomic duplicate-order prevention."""
from __future__ import annotations

import concurrent.futures
import threading

from fastapi.testclient import TestClient

from backend.app.main import app


def _find_open_safe_dish(client: TestClient, headers: dict, city: str) -> tuple[dict, dict]:
    resp = client.get(f"/api/restaurants?city={city}&only_open=true&limit=15", headers=headers)
    assert resp.status_code == 200, resp.text
    for rest in resp.json()["restaurants"]:
        menu = client.get(f"/api/restaurants/{rest['id']}/menu?include_unsafe=false", headers=headers)
        assert menu.status_code == 200, menu.text
        dishes = menu.json().get("dishes") or []
        if dishes:
            return rest, dishes[0]
    raise AssertionError(f"No open safe dish found in {city}")


def test_cross_city_address_rejected_on_profile_update(client: TestClient):
    tok = client.post(
        "/api/eval/token",
        json={"city": "Chennai", "diet": "veg", "allergens": ["peanut"], "budget": 600},
    ).json()["token"]
    hdr = {"Authorization": f"Bearer {tok}"}

    res = client.put("/api/auth/me", json={"address": "Banjara Hills, Hyderabad"}, headers=hdr)
    assert res.status_code == 400
    assert res.json()["detail"]["error_code"] == "DELIVERY_ADDRESS_CITY_MISMATCH"


def test_changed_address_after_preview_invalidates_confirmation(client: TestClient):
    tok = client.post(
        "/api/eval/token",
        json={"city": "Chennai", "diet": "veg", "allergens": ["peanut"], "budget": 600},
    ).json()["token"]
    hdr = {"Authorization": f"Bearer {tok}"}
    _, dish = _find_open_safe_dish(client, hdr, "Chennai")

    assert client.post("/api/cart/items", json={"dish_id": dish["id"], "quantity": 1}, headers=hdr).status_code == 200
    preview = client.post("/api/orders/preview", json={}, headers=hdr)
    assert preview.status_code == 200
    conf_id = preview.json()["confirmation_id"]

    assert client.put("/api/auth/me", json={"address": "Adyar, Chennai"}, headers=hdr).status_code == 200
    blocked = client.post("/api/orders", json={"confirmation_id": conf_id}, headers=hdr)
    assert blocked.status_code == 409
    assert blocked.json()["detail"]["error_code"] == "ADDRESS_MODIFIED_AFTER_PREVIEW"

    # Fresh preview at updated address succeeds
    preview2 = client.post("/api/orders/preview", json={}, headers=hdr)
    assert preview2.status_code == 200
    placed = client.post("/api/orders", json={"confirmation_id": preview2.json()["confirmation_id"]}, headers=hdr)
    assert placed.status_code == 200
    assert placed.json()["delivery_address"] == "Adyar, Chennai"


def test_concurrent_duplicate_personal_order_creates_single_order():
    client = TestClient(app)
    tok = client.post(
        "/api/eval/token",
        json={"city": "Bengaluru", "diet": "veg", "allergens": ["peanut"], "budget": 600},
    ).json()["token"]
    hdr = {"Authorization": f"Bearer {tok}"}
    _, dish = _find_open_safe_dish(client, hdr, "Bengaluru")

    assert client.post("/api/cart/items", json={"dish_id": dish["id"], "quantity": 1}, headers=hdr).status_code == 200
    conf_id = client.post("/api/orders/preview", json={}, headers=hdr).json()["confirmation_id"]

    barrier = threading.Barrier(6)

    def attempt(_i: int) -> tuple[int, str | None]:
        barrier.wait()
        c = TestClient(app)
        res = c.post("/api/orders", json={"confirmation_id": conf_id}, headers=hdr)
        body = res.json()
        return res.status_code, body.get("order_id") or (body.get("detail") or {}).get("error_code")

    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
        outcomes = list(ex.map(attempt, range(6)))

    successes = [o for o in outcomes if o[0] == 200]
    assert len(successes) == 1, f"Expected exactly 1 HTTP 200, got {outcomes}"
    orders = client.get("/api/orders", headers=hdr).json()["orders"]
    assert len(orders) == 1, f"Expected exactly 1 order in DB, got {len(orders)}"


def test_concurrent_duplicate_group_order_creates_single_order():
    client = TestClient(app)
    tok = client.post(
        "/api/eval/token",
        json={"city": "Bengaluru", "diet": "veg", "allergens": ["peanut"], "budget": 600},
    ).json()["token"]
    hdr = {"Authorization": f"Bearer {tok}"}
    rest, dish = _find_open_safe_dish(client, hdr, "Bengaluru")

    code = client.post("/api/groups", headers=hdr, json={"restaurant_id": rest["id"]}).json()["code"]
    added = client.post(
        f"/api/groups/{code}/items",
        json={
            "participant_name": "Rohan",
            "participant_diet": "veg",
            "participant_allergens": ["peanut"],
            "dish_id": dish["id"],
            "quantity": 1,
        },
    )
    assert added.status_code == 200
    conf_id = client.post(f"/api/groups/{code}/checkout", headers=hdr).json()["confirmation_id"]

    barrier = threading.Barrier(4)

    def attempt(_i: int) -> tuple[int, str | None]:
        barrier.wait()
        c = TestClient(app)
        res = c.post(f"/api/groups/{code}/place", headers=hdr, json={"confirmation_id": conf_id})
        body = res.json()
        return res.status_code, body.get("order_id") or (body.get("detail") or {}).get("error_code")

    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
        outcomes = list(ex.map(attempt, range(4)))

    successes = [o for o in outcomes if o[0] == 200]
    assert len(successes) == 1, f"Expected exactly 1 HTTP 200, got {outcomes}"
    orders = client.get("/api/orders", headers=hdr).json()["orders"]
    assert len(orders) == 1, f"Expected exactly 1 group order in DB, got {len(orders)}"
