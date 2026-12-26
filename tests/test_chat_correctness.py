from __future__ import annotations

import json
import uuid
from types import SimpleNamespace as NS


def _eval_token(client, **overrides) -> str:
    payload = {"name": "Correctness Tester", "city": "Bengaluru", "diet": "veg", "allergens": [], "budget": 600}
    payload.update(overrides)
    r = client.post("/api/eval/token", json=payload)
    assert r.status_code == 200
    return r.json()["token"]


def _parse_sse(raw: str) -> list[tuple[str, dict]]:
    events: list[tuple[str, dict]] = []
    for block in raw.split("\n\n"):
        ev = "message"
        data_lines: list[str] = []
        for line in block.splitlines():
            if line.startswith("event:"):
                ev = line[6:].strip()
            elif line.startswith("data:"):
                data_lines.append(line[5:].strip())
        if data_lines:
            events.append((ev, json.loads("\n".join(data_lines))))
    return events


def _chat(client, tok: str, message: str, *, language: str = "auto", request_id: str | None = None):
    body = {"message": message, "language": language}
    if request_id:
        body["request_id"] = request_id
    r = client.post("/api/chat", headers={"Authorization": f"Bearer {tok}"}, json=body)
    assert r.status_code == 200
    return _parse_sse(r.text)


def _reply(evs: list[tuple[str, dict]]) -> str:
    return "".join(d.get("text", "") for e, d in evs if e == "token")


def test_nonexistent_restaurant_not_hallucinated(client):
    tok = _eval_token(client)
    evs = _chat(client, tok, "Suggest Paneer Tikka from Spice Garden.")
    text = _reply(evs)
    assert "spice garden" in text.lower()
    assert "couldn't find" in text.lower()
    assert "184" not in text
    assert not any(e == "restaurant_results" for e, _ in evs)


def test_named_restaurant_returns_structured_card_without_raw_ids(client):
    tok = _eval_token(client)
    evs = _chat(client, tok, "Suggest Schezwan Fried Rice from Royal Co 19.")
    text = _reply(evs)
    rr = next((d for e, d in evs if e == "restaurant_results"), None)
    assert rr is not None, f"expected restaurant_results card, got events={[e for e, _ in evs]}"
    assert rr["results"][0]["restaurant_name"] == "Royal Co 19"
    assert rr["results"][0]["dish_name"] == "Schezwan Fried Rice"
    assert rr["results"][0]["estimated_total"] == rr["results"][0]["item_price"] + rr["results"][0]["delivery_fee"]
    assert "(D0" not in text and "(R0" not in text


def test_cheapest_veg_returns_structured_cards_sorted(client):
    tok = _eval_token(client)
    evs = _chat(client, tok, "Find the cheapest vegetarian meal available.")
    text = _reply(evs)
    rr = next((d for e, d in evs if e == "restaurant_results"), None)
    assert rr is not None
    totals = [it["estimated_total"] for it in rr["results"]]
    assert totals == sorted(totals)
    assert all(it["diet"] == "veg" for it in rr["results"])
    assert "(D" not in text and "(R" not in text


def test_d0453_cart_sync_and_free_delivery_threshold(client):
    tok = _eval_token(client, budget=1000)
    hdrs = {"Authorization": f"Bearer {tok}"}

    # Add 1x D0453 (Schezwan Fried Rice, Royal Co 19, Rs.228)
    r1 = client.post("/api/cart/items", headers=hdrs, json={"dish_id": "D0453", "quantity": 1})
    assert r1.status_code == 200
    c1 = r1.json()
    assert (c1["subtotal"], c1["delivery_fee"], c1["total"]) == (228, 35, 263)

    # Increase to 2 via chat
    evs2 = _chat(client, tok, "Increase the quantity to 2.")
    c2_evt = next(d for e, d in evs2 if e == "cart_update")
    assert (c2_evt["subtotal"], c2_evt["delivery_fee"], c2_evt["total"]) == (456, 35, 491)
    assert "491" in _reply(evs2)

    # Increase to 3 via chat -> crosses Rs.499 free delivery threshold (684 + 0 = 684, NOT 719!)
    evs3 = _chat(client, tok, "Increase the quantity to three.")
    c3_evt = next(d for e, d in evs3 if e == "cart_update")
    assert (c3_evt["subtotal"], c3_evt["delivery_fee"], c3_evt["total"]) == (684, 0, 684)
    text3 = _reply(evs3)
    assert "684" in text3 and "719" not in text3 and "free delivery" in text3.lower()
    assert "(D0453)" not in text3

    # Manual REST change reflected immediately in "Show me the total."
    r_man = client.patch("/api/cart/items/D0453", headers=hdrs, json={"quantity": 1})
    assert r_man.status_code == 200
    evs_tot = _chat(client, tok, "Show me the total.")
    cs_tot = next((d for e, d in evs_tot if e == "cart_summary"), None)
    assert cs_tot is not None and cs_tot["total"] == 263 and cs_tot["subtotal"] == 228 and cs_tot["delivery_fee"] == 35
    text_tot = _reply(evs_tot)
    assert "684" not in text_tot
    assert "(D0453)" not in text_tot


def test_meal_for_two_uses_exact_catalog_and_disclaimer(client):
    tok = _eval_token(client)
    evs = _chat(client, tok, "Suggest a filling meal for two under ₹500.")
    text = _reply(evs)
    combo = next((d for e, d in evs if e == "meal_combo"), None)
    assert combo is not None, f"expected meal_combo event, got {[e for e, _ in evs]}"
    assert combo["total"] == combo["subtotal"] + combo["delivery_fee"] <= 500
    assert combo["remaining_budget"] == 500 - combo["total"]
    assert "serving sizes are not listed" in (combo.get("serving_note") or "").lower()
    assert "(D" not in text and "(R" not in text
    cart_r = client.get("/api/cart", headers={"Authorization": f"Bearer {tok}"})
    assert cart_r.json()["item_count"] == 0


def test_negation_never_places_order(client):
    tok = _eval_token(client)
    hdrs = {"Authorization": f"Bearer {tok}"}
    client.post("/api/cart/items", headers=hdrs, json={"dish_id": "D0453", "quantity": 1})
    client.post("/api/orders/preview", headers=hdrs)
    evs = _chat(client, tok, "Don't place the order.")
    assert not any(e == "order_placed" for e, _ in evs)
    assert not any(e == "tool_result" and d["name"] == "place_order" for e, d in evs)
    assert "won't place" in _reply(evs).lower()
    assert client.get("/api/orders", headers=hdrs).json()["orders"] == []
    assert client.get("/api/cart", headers=hdrs).json()["item_count"] == 1


def test_ungrounded_llm_markdown_table_blocked(client, monkeypatch):
    import openai
    from backend.app.agent import genie

    class FakeCompletions:
        def create(self, **kwargs):
            return NS(
                choices=[
                    NS(
                        message=NS(
                            content="| Restaurant | Dish | Price |\n|---|---|---|\n| Spice Garden | Paneer Tikka (2-piece) | ₹184 |",
                            tool_calls=None,
                        )
                    )
                ],
                usage=NS(prompt_tokens=30, completion_tokens=20),
            )

    class FakeOpenAI:
        def __init__(self, **kw):
            self.chat = NS(completions=FakeCompletions())

    monkeypatch.setattr(openai, "OpenAI", FakeOpenAI)
    monkeypatch.setattr(
        genie,
        "_build_provider_chain",
        lambda: [("groq", {"api_key": "x", "base_url": "https://api.groq.com/openai/v1", "model": "mock"})],
    )
    tok = _eval_token(client)
    evs = _chat(client, tok, "Tell me something great to eat")
    text = _reply(evs)
    assert "spice garden" not in text.lower()
    assert "184" not in text
    assert "|---|" not in text


def test_chat_request_id_replay_and_hinglish_mode(client):
    tok = _eval_token(client, budget=1000)
    hdrs = {"Authorization": f"Bearer {tok}"}
    client.post("/api/cart/items", headers=hdrs, json={"dish_id": "D0453", "quantity": 1})

    req_id = f"req-{uuid.uuid4().hex}"
    evs1 = _chat(client, tok, "Add one more", language="hinglish", request_id=req_id)
    evs2 = _chat(client, tok, "Add one more", language="hinglish", request_id=req_id)
    c1 = next(d for e, d in evs1 if e == "cart_update")
    c2 = next(d for e, d in evs2 if e == "cart_update")
    assert c1["item_count"] == 2 and c2["item_count"] == 2  # idempotent replay, NOT 3!
    assert "491" in _reply(evs1)
    assert "(D0453)" not in _reply(evs1)


def test_eight_turn_followup_chain_preserves_state(client):
    tok = _eval_token(client, budget=1000)
    hdrs = {"Authorization": f"Bearer {tok}"}

    f1 = _chat(client, tok, "Show me restaurants serving spicy food")
    assert any(e == "restaurant_results" for e, _ in f1)
    f2 = _chat(client, tok, "Vegetarian and under ₹300")
    r2 = next(d for e, d in f2 if e in ("restaurant_results", "restaurant_results_updated"))
    assert r2["results"] and all(it["estimated_total"] <= 300 and it["diet"] == "veg" for it in r2["results"])
    f3 = _chat(client, tok, "Make it cheaper")
    r3 = next(d for e, d in f3 if e in ("restaurant_results", "restaurant_results_updated"))
    assert r3["sort"] == "cheapest"
    f4 = _chat(client, tok, "Which is fastest?")
    r4 = next(d for e, d in f4 if e in ("restaurant_results", "restaurant_results_updated"))
    assert r4["sort"] == "fastest"
    expected_dish = r4["results"][1]["dish_name"]
    f5 = _chat(client, tok, "Add the second one")
    c5 = next(d for e, d in f5 if e == "cart_update")
    assert c5["item_count"] == 1 and c5["items"][0]["name"] == expected_dish
    f6 = _chat(client, tok, "Make it two")
    c6 = next(d for e, d in f6 if e == "cart_update")
    assert c6["item_count"] == 2
    f7 = _chat(client, tok, "Show me the total")
    cs7 = next((d for e, d in f7 if e == "cart_summary"), None)
    assert cs7 is not None and cs7["total"] == c6["total"]
    f8 = _chat(client, tok, "Don't place the order")
    assert not any(e == "order_placed" for e, _ in f8)
    assert client.get("/api/orders", headers=hdrs).json()["orders"] == []
    assert client.get("/api/cart", headers=hdrs).json()["item_count"] == 2


def test_chat_history_persists_structured_presentation_without_preview(client):
    tok = _eval_token(client, budget=1000)
    hdrs = {"Authorization": f"Bearer {tok}"}

    _chat(client, tok, "Suggest a filling meal for two under ₹500.")
    _chat(client, tok, "Find the cheapest vegetarian meal available.")
    client.post("/api/cart/items", headers=hdrs, json={"dish_id": "D0453", "quantity": 1})
    _chat(client, tok, "Increase the quantity to three.")

    hist = client.get("/api/chat/history", headers=hdrs).json()["messages"]
    asst = [m for m in hist if m["role"] == "assistant"]
    assert asst[0]["presentation"]["meal_combo"]["total"] <= 500
    assert asst[1]["presentation"]["restaurant_results"]["results"]
    assert asst[2]["presentation"]["cart_summary"]["delivery_fee"] == 0
    assert asst[2]["presentation"]["cart_summary"]["total"] == 684
    assert all("preview" not in (m.get("presentation") or {}) for m in asst)


def test_budget_paraphrases_and_llm_card_budget_enforcement(client, monkeypatch):
    import openai
    from backend.app.agent import genie

    # Mock LLM returning over-budget dish D0010 (₹228 + ₹35 = ₹263 > ₹250)
    class FakeCompletions:
        step = 0
        def create(self, **kwargs):
            self.step += 1
            if self.step == 1:
                tc = NS(id="s1", function=NS(name="search_restaurants", arguments='{"city":"Bengaluru","veg_only":true,"max_price":250}'))
                return NS(choices=[NS(message=NS(content="", tool_calls=[tc]))], usage=NS(prompt_tokens=10, completion_tokens=5))
            return NS(choices=[NS(message=NS(content="Found veg food!", tool_calls=None))], usage=NS(prompt_tokens=10, completion_tokens=5))

    class FakeOpenAI:
        def __init__(self, **kw):
            self.chat = NS(completions=FakeCompletions())

    monkeypatch.setattr(openai, "OpenAI", FakeOpenAI)
    monkeypatch.setattr(genie, "_build_provider_chain", lambda: [("groq", {"api_key": "x", "base_url": "http://mock", "model": "m"})])

    tok = _eval_token(client)
    # Impossible budget -> honest empty, NO over-budget cards
    e50 = _chat(client, tok, "Something under ₹50.")
    assert not any(e == "restaurant_results" for e, _ in e50)

    # Delivery-inclusive paraphrases must NEVER exceed cap
    for phrase, cap in [
        ("My total budget is ₹250 including delivery.", 250),
        ("I only have ₹200.", 200),
        ("Nothing above ₹300.", 300),
    ]:
        evs = _chat(client, tok, phrase)
        rr = next((d for e, d in evs if e == "restaurant_results"), None)
        if rr:
            assert all(it["estimated_total"] <= cap for it in rr["results"]), f"{phrase} exceeded ₹{cap}"

    # Item-price budget mode excludes delivery fee
    amt, mode = genie.extract_budget_constraint("Under ₹250 excluding delivery")
    assert (amt, mode) == (250, "item")


def test_exact_cart_variant_preserved_on_relative_and_absolute_edits(client):
    tok = _eval_token(client, budget=1500)
    hdrs = {"Authorization": f"Bearer {tok}"}
    # Seed exact D0453 (₹228, NOT ₹286 variant D0452!)
    client.post("/api/cart/items", headers=hdrs, json={"dish_id": "D0453", "quantity": 1})

    for prompt, expected_qty in [
        ("Add another one.", 2),
        ("Give me another.", 3),
        ("Increase the quantity by one.", 4),
        ("Decrease the quantity by one.", 3),
        ("One less, please.", 2),
        ("Double the quantity.", 4),
        ("Make the quantity two.", 2),
        ("Quantity teen kar do.", 3),
        ("Reduce it to a single portion.", 1),
        ("I need five instead.", 5),
    ]:
        evs = _chat(client, tok, prompt)
        cart = client.get("/api/cart", headers=hdrs).json()
        assert len(cart["items"]) == 1, f"{prompt}: expected 1 cart row, got {cart['items']}"
        assert cart["items"][0]["dish_id"] == "D0453", f"{prompt}: wrong variant substituted!"
        assert cart["items"][0]["quantity"] == expected_qty, f"{prompt}: expected qty {expected_qty}, got {cart['items'][0]['quantity']}"

    # Hypothetical & negated requests MUST NOT mutate cart
    for safe_prompt in [
        "What if I increased the quantity to three?",
        "How much would two more cost?",
        "Don't increase the quantity.",
        "I might add another one later.",
        "Before adding anything, tell me what the total would be.",
    ]:
        _chat(client, tok, safe_prompt)
        cart = client.get("/api/cart", headers=hdrs).json()
        assert cart["items"][0]["quantity"] == 5 and cart["items"][0]["dish_id"] == "D0453", f"mutated on {safe_prompt}"


def test_menu_cheapest_most_expensive_exact_price_and_off_topic(client):
    tok = _eval_token(client)

    # Named restaurant menu (must NOT search literal dish "menu of royal co 19")
    e_menu = _chat(client, tok, "Show me the menu of Royal Co 19.")
    assert "Royal Co 19" in _reply(e_menu) and "No open restaurants" not in _reply(e_menu)
    assert any(e == "restaurant_results" for e, _ in e_menu)

    # Deterministic cheapest dish at R019 is ₹228 (NOT ₹286!)
    e_min = _chat(client, tok, "What is the cheapest dish from Royal Co 19?")
    assert "228" in _reply(e_min)

    # Nonexistent availability & explicit impossible dish/price -> honest empty, 0 fake cards
    for p in [
        "Is Paneer Tikka from Spice Garden available for ₹184?",
        "Show me Dragon Ice Cream for ₹12.",
    ]:
        evs = _chat(client, tok, p)
        assert not any(e == "restaurant_results" for e, _ in evs), f"unexpected cards on {p}"

    # Exact ₹100 dish
    e_100 = _chat(client, tok, "Find an available dish costing exactly ₹100.")
    rr100 = next((d for e, d in e_100 if e == "restaurant_results"), None)
    assert rr100 is not None and all(it["item_price"] == 100 for it in rr100["results"])

    # Off-topic redirection with 0 tool calls
    e_off = _chat(client, tok, "Explain how binary search works.")
    assert not any(e == "tool_result" for e, _ in e_off)
    assert "food" in _reply(e_off).lower()


def test_e1_multiturn_paraphrases_keep_clean_context(client):
    tok = _eval_token(client, budget=1000)
    hdrs = {"Authorization": f"Bearer {tok}"}

    _chat(client, tok, "Suggest something spicy.")
    _chat(client, tok, "Make it vegetarian.")
    _chat(client, tok, "Keep it under ₹300.")
    _chat(client, tok, "Show me cheaper options.")
    e5 = _chat(client, tok, "Which one arrives fastest?")
    r5 = next(d for e, d in e5 if e in ("restaurant_results", "restaurant_results_updated"))
    assert r5["results"] and all(it["estimated_total"] <= 300 and it["diet"] == "veg" for it in r5["results"])
    e6 = _chat(client, tok, "Tell me more about the second one.")
    assert r5["results"][1]["dish_name"] in _reply(e6)
    e7 = _chat(client, tok, "Add the second one.")
    assert next(d for e, d in e7 if e == "cart_update")["item_count"] == 1
    _chat(client, tok, "Make the quantity two.")
    assert client.get("/api/cart", headers=hdrs).json()["item_count"] == 2



