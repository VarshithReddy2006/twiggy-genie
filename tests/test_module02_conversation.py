from __future__ import annotations

from backend.app.agent.genie import run_genie_turn
from backend.app.config import CITY_DEFAULTS, settings
from backend.app.models import User


def _auth_headers(client, email: str, diet: str = "veg", city: str = "Bengaluru") -> tuple[dict[str, str], User]:
    r = client.post("/api/eval/token", json={"diet": diet, "allergens": [], "city": city, "budget": 500, "name": "Conv User"})
    assert r.status_code == 200
    tok = r.json()["token"]
    return {"Authorization": f"Bearer {tok}"}, r.json()


def test_discovery_api_endpoints_and_cross_user_isolation(client):
    h1, _ = _auth_headers(client, "m02_u1@test.local")
    h2, _ = _auth_headers(client, "m02_u2@test.local")

    # Search
    r = client.post("/api/discovery/restaurants", headers=h1, json={"query": "Masala Dosa", "sort": "recommended"})
    assert r.status_code == 200
    data = r.json()
    assert data["type"] == "restaurant_results"
    assert len(data["results"]) >= 2
    rs_id = data["result_set_id"]

    # Sort update
    r_upd = client.patch(f"/api/discovery/results/{rs_id}", headers=h1, json={"sort": "cheapest"})
    assert r_upd.status_code == 200
    assert r_upd.json()["sort"] == "cheapest"
    totals = [x["estimated_total"] for x in r_upd.json()["results"]]
    assert totals == sorted(totals)

    # Cross-user isolation: user 2 cannot mutate or compare user 1's result set
    r_iso = client.patch(f"/api/discovery/results/{rs_id}", headers=h2, json={"sort": "fastest"})
    assert r_iso.status_code == 404
    r_cmp_iso = client.post("/api/discovery/compare", headers=h2, json={"result_set_id": rs_id, "indices": [1, 2]})
    assert r_cmp_iso.status_code == 404

    # Compare for owning user
    r_cmp = client.post("/api/discovery/compare", headers=h1, json={"result_set_id": rs_id, "indices": [1, 2]})
    assert r_cmp.status_code == 200
    cmp_data = r_cmp.json()
    assert cmp_data["type"] == "restaurant_comparison"
    assert len(cmp_data["items"]) == 2
    assert "cheapest" in cmp_data["winners"]

    # Menu preview reuses safe get_menu
    rid = data["results"][0]["restaurant_id"]
    r_menu = client.get(f"/api/discovery/restaurants/{rid}/menu", headers=h1)
    assert r_menu.status_code == 200
    assert len(r_menu.json()["dishes"]) > 0


def test_conversational_discovery_compare_sort_filter_add_zero_llm(client, db_session):
    h, _ = _auth_headers(client, "m02_conv@test.local", diet="veg", city="Bengaluru")
    me = client.get("/api/auth/me", headers=h).json()
    user = db_session.get(User, me["id"])

    # Fresh discovery turn (zero LLM)
    t1 = run_genie_turn(db_session, user, "I want to eat masala dosa", persist_messages=True)
    assert t1.mode == "discovery-v2"
    assert t1.input_tokens == 0
    assert t1.restaurant_results is not None
    assert len(t1.restaurant_results["results"]) >= 2

    # Sort cheapest first (zero LLM)
    t2 = run_genie_turn(db_session, user, "sort by cheapest", persist_messages=True)
    assert t2.mode == "discovery-v2"
    assert t2.restaurant_results_updated is not None
    assert t2.restaurant_results_updated["sort"] == "cheapest"
    cheapest_first = t2.restaurant_results_updated["results"][0]

    # Compare first and second (zero LLM)
    t3 = run_genie_turn(db_session, user, "compare the first and second", persist_messages=True)
    assert t3.mode == "discovery-v2"
    assert t3.restaurant_comparison is not None
    assert len(t3.restaurant_comparison["items"]) == 2

    # Ambiguous "add it" asks a clarifying question
    t_amb = run_genie_turn(db_session, user, "add it", persist_messages=True)
    assert t_amb.mode == "discovery-v2"
    assert t_amb.asked_clarifying_question is True

    # Filter rating above 4.5
    t_filt = run_genie_turn(db_session, user, "above 4.5", persist_messages=True)
    assert t_filt.mode == "discovery-v2"
    payload = t_filt.restaurant_results_updated or t_filt.restaurant_empty_state
    assert payload is not None
    for it in payload["results"]:
        assert it["restaurant_rating"] >= 4.5

    # View menu of the first (after re-running search so list is guaranteed non-empty)
    run_genie_turn(db_session, user, "I want to eat masala dosa", persist_messages=True)
    t_menu = run_genie_turn(db_session, user, "menu of the first", persist_messages=True)
    assert t_menu.mode == "discovery-v2"
    assert any(tc["name"] == "get_menu" for tc in t_menu.tool_calls)

    # Add the first (follows latest sorted order!)
    run_genie_turn(db_session, user, "cheapest first", persist_messages=True)
    t_add = run_genie_turn(db_session, user, "add the first", persist_messages=True)
    assert t_add.mode == "discovery-v2"
    assert any(tc["name"] == "add_to_cart" for tc in t_add.tool_calls)
    assert t_add.cart["item_count"] == 1
    assert t_add.cart["items"][0]["dish_id"] == cheapest_first["dish_id"]

    # Clear history also clears result set
    r_clr = client.delete("/api/chat/history", headers=h)
    assert r_clr.status_code == 200
    r_latest = client.get("/api/discovery/results/latest", headers=h)
    assert r_latest.status_code == 200
    assert r_latest.json() is None


def test_sse_emits_restaurant_results_event(client):
    h, _ = _auth_headers(client, "m02_sse@test.local", diet="veg", city="Bengaluru")
    with client.stream("POST", "/api/chat", headers=h, json={"message": "I want to eat masala dosa"}) as resp:
        assert resp.status_code == 200
        body = "".join(resp.iter_text())
    assert "event: restaurant_results" in body
    assert "event: done" in body


def test_explore_returns_v2_when_enabled_and_legacy_when_disabled(client):
    h, _ = _auth_headers(client, "m02_flag@test.local", diet="veg", city="Bengaluru")
    old = settings.ENABLE_RESTAURANT_DISCOVERY_V2
    try:
        settings.ENABLE_RESTAURANT_DISCOVERY_V2 = True
        r_on = client.post("/api/discovery/explore", headers=h, json={"category": "dosa", "language": "en"})
        assert r_on.status_code == 200
        assert r_on.json()["restaurant_results"] is not None
        assert len(r_on.json()["options"]) > 0

        settings.ENABLE_RESTAURANT_DISCOVERY_V2 = False
        r_off = client.post("/api/discovery/explore", headers=h, json={"category": "dosa", "language": "en"})
        assert r_off.status_code == 200
        assert r_off.json()["restaurant_results"] is None
        assert len(r_off.json()["options"]) > 0

        r_404 = client.post("/api/discovery/restaurants", headers=h, json={"query": "Masala Dosa"})
        assert r_404.status_code == 404
    finally:
        settings.ENABLE_RESTAURANT_DISCOVERY_V2 = old
