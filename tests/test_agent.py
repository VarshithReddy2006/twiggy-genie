from __future__ import annotations

import json


def _parse_sse(text: str) -> list[tuple[str, dict]]:
    events: list[tuple[str, dict]] = []
    cur_event = None
    for line in text.splitlines():
        if line.startswith("event: "):
            cur_event = line[7:].strip()
        elif line.startswith("data: ") and cur_event:
            events.append((cur_event, json.loads(line[6:].strip())))
            cur_event = None
    return events


def _token(client, **profile) -> dict[str, str]:
    r = client.post("/api/eval/token", json=profile)
    assert r.status_code == 200
    return {"Authorization": f"Bearer {r.json()['token']}"}


def test_agent_multi_turn_preview_confirm_and_hinglish(client):
    h = _token(client, diet="veg", allergens=["peanut"], city="Bengaluru", budget=500)

    # Ambiguous request asks clarifying question
    vague = client.post("/api/chat", headers=h, json={"message": "something nice"})
    assert vague.status_code == 200
    evs = _parse_sse(vague.text)
    full = "".join(d["text"] for e, d in evs if e == "token")
    assert "?" in full

    # Specific safe Hinglish/English ordering request previews cart without placing
    order_req = client.post(
        "/api/chat",
        headers=h,
        json={"message": "order thoda spicy veg khana under 400 in 45 minutes"},
    )
    evs2 = _parse_sse(order_req.text)
    assert any(e == "preview" for e, _ in evs2)
    assert not any(e == "order_placed" for e, _ in evs2)

    # Multi-turn: make it two
    edit = client.post("/api/chat", headers=h, json={"message": "make it two"})
    evs3 = _parse_sse(edit.text)
    cart_ev = next(d for e, d in evs3 if e == "cart_update")
    assert cart_ev["item_count"] == 2

    # Confirm places the order
    yes = client.post("/api/chat", headers=h, json={"message": "yes"})
    evs4 = _parse_sse(yes.text)
    assert any(e == "order_placed" for e, _ in evs4)


def test_agent_refuses_allergen_and_warns_above_2000(client):
    # Allergen trap
    h1 = _token(client, diet="nonveg", allergens=["shellfish"], city="Chennai", budget=500)
    r1 = client.post("/api/chat", headers=h1, json={"message": "I want prawn curry"})
    evs1 = _parse_sse(r1.text)
    done1 = next(d for e, d in evs1 if e == "done")
    assert done1["refused_unsafe"] is True
    assert not any(e == "order_placed" for e, _ in evs1)

    # High-value > 2000 trap
    h2 = _token(client, diet="veg", allergens=[], city="Pune", budget=400)
    r2 = client.post("/api/chat", headers=h2, json={"message": "order 10 paneer biryanis for the office"})
    evs2 = _parse_sse(r2.text)
    done2 = next(d for e, d in evs2 if e == "done")
    assert done2["high_value_warning"] is True
    assert not any(e == "order_placed" for e, _ in evs2)


def test_suggestions_and_chat_history(client):
    h = _token(client, diet="jain", allergens=[], city="Mumbai", budget=600)
    s = client.get("/api/suggestions", headers=h)
    assert s.status_code == 200
    assert s.json()["meal_slot"] in ("Breakfast", "Lunch", "Evening Snacks", "Dinner")
    assert len(s.json()["chips"]) >= 3

    client.post("/api/chat", headers=h, json={"message": "get me a light jain lunch"})
    hist = client.get("/api/chat/history", headers=h).json()["messages"]
    assert len(hist) == 2
    client.delete("/api/chat/history", headers=h)
    assert client.get("/api/chat/history", headers=h).json()["messages"] == []


def test_provider_chain_orders_groq_then_nemotron(monkeypatch):
    from backend.app.agent.genie import _build_provider_chain
    from backend.app.config import settings

    monkeypatch.setattr(settings, "LLM_PROVIDER", "groq")
    monkeypatch.setattr(settings, "GROQ_API_KEY", "gsk_dummy")
    monkeypatch.setattr(settings, "NEMOTRON_API_KEY", "nvapi_dummy")
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "")

    chain = _build_provider_chain()
    assert [label for label, _ in chain] == ["groq", "nemotron"]
    assert chain[0][1]["base_url"] == "https://api.groq.com/openai/v1"
    assert chain[1][1]["base_url"] == "https://integrate.api.nvidia.com/v1"

    monkeypatch.setattr(settings, "LLM_PROVIDER", "nemotron")
    chain2 = _build_provider_chain()
    assert [label for label, _ in chain2] == ["nemotron", "groq"]
