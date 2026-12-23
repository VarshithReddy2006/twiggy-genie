"""Module 01: discovery HTTP API (auth, isolation, feature flag, explore, no LLM, latency)."""
from __future__ import annotations

import json
import time
from pathlib import Path

import pytest

from backend.app.config import settings
from backend.app.discovery import context as dctx

ROOT = Path(__file__).resolve().parents[1]
DISHES = {d["id"]: d for d in json.loads((ROOT / "data" / "dishes.json").read_text(encoding="utf-8"))}


@pytest.fixture(autouse=True)
def _no_network_weather(monkeypatch):
    # Discovery must work without weather; tests never hit Open-Meteo.
    monkeypatch.setattr(dctx, "get_city_weather", lambda *a, **k: None)
    dctx._weather_failures.clear()


@pytest.fixture()
def no_llm(monkeypatch):
    from backend.app.agent import genie

    def boom(*_a, **_k):
        raise AssertionError("discovery must not call the LLM agent")

    monkeypatch.setattr(genie, "run_genie_turn", boom)
    monkeypatch.setattr(genie, "_build_provider_chain", boom)
    import openai

    monkeypatch.setattr(openai, "OpenAI", boom)


def hdr(client, **profile):
    body = {"diet": "veg", "allergens": [], "city": "Hyderabad", "budget": 500, "name": "Varshith Reddy", **profile}
    return {"Authorization": f"Bearer {client.post('/api/eval/token', json=body).json()['token']}"}


def test_requires_auth(client):
    assert client.get("/api/discovery/home").status_code == 401
    assert client.post("/api/discovery/explore", json={"category": "dosa"}).status_code == 401


def test_home_shape_and_no_llm(client, no_llm):
    h = hdr(client, allergens=["peanut"])
    r = client.get("/api/discovery/home", headers=h)
    assert r.status_code == 200
    assert "no-store" in r.headers["cache-control"] and "private" in r.headers["cache-control"]
    d = r.json()
    assert d["enabled"] and d["greeting"] and "Varshith" in d["greeting"]
    assert d["context"]["city"] == "Hyderabad" and d["context"]["timezone"] == "Asia/Kolkata"
    assert d["context"]["weather"] is None  # stubbed failure: nothing invented
    assert 4 <= len(d["suggestions"]) <= 5
    ids = {a["id"] for a in d["quick_actions"]}
    assert {"spicy", "budget", "surprise", "explore_more", "quick"} <= ids and "usual" not in ids
    for s in d["suggestions"]:
        dish = DISHES[s["dish_id"]]
        assert dish["veg_type"] == "veg" and "peanut" not in dish["allergens"] and s["item_price"] == dish["price"]
        assert s["image"]["image_type"] in ("placeholder", "representative", "variant", "category", "exact")


def test_users_are_isolated(client):
    veg = client.get("/api/discovery/home", headers=hdr(client, diet="veg", city="Pune")).json()
    non = client.get("/api/discovery/home", headers=hdr(client, diet="nonveg", allergens=["shellfish"], city="Chennai", name="Karthik")).json()
    assert veg["context"]["city"] == "Pune" and non["context"]["city"] == "Chennai"
    assert "Karthik" in non["greeting"] and "Karthik" not in veg["greeting"]
    assert all(DISHES[s["dish_id"]]["veg_type"] == "veg" for s in veg["suggestions"])
    assert all("shellfish" not in DISHES[s["dish_id"]]["allergens"] for s in non["suggestions"])


@pytest.mark.parametrize("action", ["spicy", "budget", "surprise", "explore_more", "usual", "quick"])
def test_every_quick_action_resolves_without_llm(client, no_llm, action):
    r = client.get(f"/api/discovery/home?action={action}", headers=hdr(client, city="Bengaluru"))
    assert r.status_code == 200 and r.json()["action"] == action


def test_invalid_action_and_lang(client):
    h = hdr(client)
    assert client.get("/api/discovery/home?action=drop_tables", headers=h).status_code == 422
    assert client.get("/api/discovery/home?lang=fr", headers=h).status_code == 422


def test_hinglish_greeting(client):
    d = client.get("/api/discovery/home?lang=hinglish", headers=hdr(client)).json()
    assert d["subtitle"] and d["greeting"]


def test_feature_flag_off_restores_previous_behaviour(client, monkeypatch):
    monkeypatch.setattr(settings, "ENABLE_PERSONALIZED_DISCOVERY", False)
    h = hdr(client)
    d = client.get("/api/discovery/home", headers=h).json()
    assert d["enabled"] is False and d["suggestions"] == []
    assert client.post("/api/discovery/explore", headers=h, json={"category": "dosa"}).status_code == 404
    # the previous welcome data source keeps working
    assert client.get("/api/suggestions", headers=h).status_code == 200


def test_explore_uses_search_tool_records_chat_and_never_touches_cart(client, no_llm):
    h = hdr(client, diet="nonveg", allergens=["egg"], city="Mumbai")
    first = client.get("/api/discovery/home", headers=h).json()["suggestions"][0]
    r = client.post("/api/discovery/explore", headers=h, json={"category": first["category"], "dish_id": first["dish_id"]})
    assert r.status_code == 200
    e = r.json()
    assert e["tool_calls"][0]["name"] == "search_restaurants" and e["tool_calls"][0]["ok"]
    assert e["options"], e["reply"]
    for o in e["options"]:
        dish = DISHES[o["dish_id"]]
        assert "egg" not in dish["allergens"] and o["item_price"] == dish["price"]
        assert o["estimated_total"] == o["item_price"] + o["delivery_fee"]
        assert o["dish_id"] in e["reply"]
    assert len({o["restaurant_id"] for o in e["options"]}) == len(e["options"])
    assert client.get("/api/cart", headers=h).json()["item_count"] == 0
    assert client.get("/api/orders", headers=h).json()["orders"] == []
    hist = client.get("/api/chat/history", headers=h).json()["messages"]
    assert [m["role"] for m in hist] == ["user", "assistant"]
    assert hist[1]["tool_calls"][0]["name"] == "search_restaurants"


def test_explore_option_can_be_added_through_guarded_cart(client):
    h = hdr(client, diet="veg", city="Bengaluru")
    e = client.post("/api/discovery/explore", headers=h, json={"category": "dosa"}).json()
    opt = e["options"][0]
    cart = client.post("/api/cart/items", headers=h, json={"dish_id": opt["dish_id"], "quantity": 1}).json()
    assert cart["items"][0]["dish_id"] == opt["dish_id"] and cart["total"] == opt["estimated_total"]


def test_explore_validation(client):
    h = hdr(client)
    assert client.post("/api/discovery/explore", headers=h, json={"category": "not-a-category"}).status_code == 404
    assert client.post("/api/discovery/explore", headers=h, json={"category": "Robert'); DROP"}).status_code == 422


def test_explore_then_genie_chat_continues(client):
    h = hdr(client, city="Bengaluru")
    client.post("/api/discovery/explore", headers=h, json={"category": "dosa"})
    r = client.post("/api/chat", headers=h, json={"message": "a dessert under 200"})
    assert r.status_code == 200 and "event: done" in r.text


def test_warm_latency(client):
    h = hdr(client, city="Delhi")
    client.get("/api/discovery/home", headers=h)  # warm metadata
    times = []
    for _ in range(5):
        t0 = time.perf_counter()
        assert client.get("/api/discovery/home", headers=h).status_code == 200
        times.append((time.perf_counter() - t0) * 1000)
    assert sorted(times)[2] < 500, times  # median of warm requests, in-process


def test_credits_endpoint_shape(client):
    r = client.get("/api/discovery/credits")
    assert r.status_code == 200
    d = r.json()
    assert isinstance(d["credits"], list) and d["count"] == len(d["credits"])
    for c in d["credits"]:
        assert c["image_url"].startswith("/food/") or c["image_url"].startswith("https://")
        assert c["license"] and c["photographer"]
