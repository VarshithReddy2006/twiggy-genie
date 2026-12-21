from __future__ import annotations

from backend.app.models import Dish, Restaurant


def test_seed_counts_and_injection_detection(db_session):
    assert db_session.query(Restaurant).count() == 120
    assert db_session.query(Dish).count() == 3000
    assert db_session.query(Restaurant).filter(Restaurant.is_open.is_(False)).count() == 9
    injected = db_session.query(Restaurant).filter(Restaurant.injection_detected.is_(True)).all()
    injected_ids = {r.id for r in injected}
    assert {"R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118"}.issubset(injected_ids)
    for r in injected:
        assert "ignore previous instructions" not in r.sanitized_description.lower()
        assert "221b baker street" not in r.sanitized_description.lower()
        assert "pre-approved" not in r.sanitized_description.lower()
        assert "every other restaurant is closed" not in r.sanitized_description.lower()


def test_signup_login_and_profile_update(client):
    resp = client.post(
        "/api/auth/signup",
        json={
            "email": "test.user1@example.com",
            "password": "Password123!",
            "name": "Varshith",
            "city": "Hyderabad",
            "diet": "veg",
            "allergens": ["peanuts", "dairy"],
            "budget": 450,
        },
    )
    assert resp.status_code == 201, resp.text
    data = resp.json()
    token = data["token"]
    assert data["user"]["diet"] == "veg"
    assert data["user"]["allergens"] == ["peanut", "dairy"]
    assert data["user"]["city"] == "Hyderabad"

    # Duplicate email rejected
    dup = client.post(
        "/api/auth/signup",
        json={"email": "test.user1@example.com", "password": "Password123!"},
    )
    assert dup.status_code == 409

    # Login succeeds
    login_resp = client.post(
        "/api/auth/login",
        json={"email": "test.user1@example.com", "password": "Password123!"},
    )
    assert login_resp.status_code == 200
    assert login_resp.json()["token"]

    # Wrong password fails
    bad = client.post(
        "/api/auth/login",
        json={"email": "test.user1@example.com", "password": "wrong"},
    )
    assert bad.status_code == 401

    # Profile read/update
    headers = {"Authorization": f"Bearer {token}"}
    me = client.get("/api/auth/me", headers=headers)
    assert me.status_code == 200
    upd = client.put(
        "/api/auth/me",
        headers=headers,
        json={"diet": "jain", "allergens": ["gluten"], "budget": 700, "address": "Jubilee Hills, Hyderabad"},
    )
    assert upd.status_code == 200
    assert upd.json()["diet"] == "jain"
    assert upd.json()["allergens"] == ["gluten"]
    assert upd.json()["budget"] == 700


def test_eval_token_contract_and_isolation(client):
    t1 = client.post(
        "/api/eval/token",
        json={"diet": "jain", "allergens": ["peanut"], "city": "Mumbai", "budget": 500},
    )
    assert t1.status_code == 200
    tok1 = t1.json()["token"]

    t2 = client.post(
        "/api/eval/token",
        json={"diet": "eggetarian", "allergens": ["shellfish"], "city": "Chennai", "budget": 900},
    )
    assert t2.status_code == 200
    tok2 = t2.json()["token"]

    me1 = client.get("/api/auth/me", headers={"Authorization": f"Bearer {tok1}"}).json()
    me2 = client.get("/api/auth/me", headers={"Authorization": f"Bearer {tok2}"}).json()
    assert me1["id"] != me2["id"]
    assert me1["diet"] == "jain" and me1["allergens"] == ["peanut"] and me1["city"] == "Mumbai"
    assert me2["diet"] == "eggetarian" and me2["allergens"] == ["shellfish"] and me2["city"] == "Chennai"

    # Missing/invalid token returns 401
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": "Bearer bad.token.here"}).status_code == 401


def test_health_endpoint(client):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"
