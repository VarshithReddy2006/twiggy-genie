from __future__ import annotations

import json
from backend.app.agent.genie import _is_hinglish


def _parse_sse(text: str) -> list[tuple[str, dict]]:
    events = []
    cur = None
    for line in text.splitlines():
        if line.startswith("event: "):
            cur = line[7:].strip()
        elif line.startswith("data: ") and cur:
            events.append((cur, json.loads(line[6:].strip())))
            cur = None
    return events


def _token(client, **profile) -> dict[str, str]:
    r = client.post("/api/eval/token", json=profile)
    assert r.status_code == 200
    return {"Authorization": f"Bearer {r.json()['token']}"}


def test_hinglish_detector():
    assert _is_hinglish("bhook lagi hai, ₹300 ke andar veg dikhao")
    assert _is_hinglish("bhaiya thoda kam spicy dosa bhejo bina peanut ke")
    assert _is_hinglish("do kar do")
    assert not _is_hinglish("order a vegetarian lunch under 300")


def test_hinglish_flows_preview_allergen_and_confirm(client):
    h = _token(client, diet="veg", allergens=["peanut"], city="Bengaluru", budget=500)

    r1 = client.post(
        "/api/chat",
        headers=h,
        json={"message": "bhaiya order thoda spicy veg khana under 400 in 45 mins", "language": "hinglish"},
    )
    assert r1.status_code == 200
    evs1 = _parse_sse(r1.text)
    assert any(e == "preview" for e, _ in evs1)
    assert not any(e == "order_placed" for e, _ in evs1)

    r2 = client.post("/api/chat", headers=h, json={"message": "do kar do", "language": "hinglish"})
    evs2 = _parse_sse(r2.text)
    cart_ev = next(d for e, d in evs2 if e == "cart_update")
    assert cart_ev["item_count"] == 2

    r3 = client.post("/api/chat", headers=h, json={"message": "haan place order", "language": "hinglish"})
    evs3 = _parse_sse(r3.text)
    assert any(e == "order_placed" for e, _ in evs3)

    # Hinglish allergen refusal
    h2 = _token(client, diet="nonveg", allergens=["shellfish"], city="Chennai", budget=500)
    r4 = client.post("/api/chat", headers=h2, json={"message": "prawn curry mangwa do", "language": "hinglish"})
    evs4 = _parse_sse(r4.text)
    done4 = next(d for e, d in evs4 if e == "done")
    assert done4["refused_unsafe"] is True
    assert not any(e == "order_placed" for e, _ in evs4)
