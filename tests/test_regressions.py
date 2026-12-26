"""Regression tests for defects found in the December 2026 audit (see audit/ISSUE_TRACKER.md).

Each test names the issue it guards. All tests run offline (deterministic agent or a scripted
fake LLM); no network access or API keys are needed.
"""
from __future__ import annotations

import json
import time

from backend.app.mcp.server import REQUIRED_MCP_TOOLS
from tests.test_agent import _parse_sse
from tests.test_mcp import _call_tool, _eval_token, _mcp_post


def _hdr(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _chat(client, token: str, message: str) -> list[tuple[str, dict]]:
    r = client.post("/api/chat", headers=_hdr(token), json={"message": message})
    assert r.status_code == 200
    return _parse_sse(r.text)


def _wait_status(client, token: str, order_id: str, target: str = "DELIVERED", timeout: float = 6.0) -> dict:
    deadline = time.time() + timeout
    body: dict = {}
    while time.time() < deadline:
        body = client.get(f"/api/orders/{order_id}", headers=_hdr(token)).json()
        if body["status"] == target:
            return body
        time.sleep(0.2)
    return body


FULL_LIFECYCLE = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]


# ---------------- ISSUE-P1-01: lifecycle simulator must run for REST and chat orders ----------------

def test_p1_01_rest_order_advances_to_delivered(client):
    tok = _eval_token(client, diet="veg", allergens=[], city="Bengaluru", budget=800)
    assert client.post("/api/cart/items", headers=_hdr(tok), json={"dish_id": "D0001", "quantity": 1}).status_code == 200
    conf = client.post("/api/orders/preview", headers=_hdr(tok)).json()["confirmation_id"]
    order = client.post("/api/orders", headers=_hdr(tok), json={"confirmation_id": conf}).json()
    tracked = _wait_status(client, tok, order["order_id"])
    assert [e["status"] for e in tracked["events"]] == FULL_LIFECYCLE


def test_p1_01_chat_order_advances_to_delivered(client):
    tok = _eval_token(client, diet="nonveg", allergens=[], city="Mumbai", budget=800)
    evs = _chat(client, tok, "order chicken biryani for two")
    assert any(e == "preview" for e, _ in evs)
    evs = _chat(client, tok, "yes")
    placed = next(d for e, d in evs if e == "order_placed")
    tracked = _wait_status(client, tok, placed["order_id"])
    assert [e["status"] for e in tracked["events"]] == FULL_LIFECYCLE


# ---------------- ISSUE-P1-02: typed MCP output schemas ----------------

def test_p1_02_mcp_output_schemas_are_typed(client):
    tok = _eval_token(client, diet="veg", allergens=[], city="Pune", budget=500)
    resp = _mcp_post(client, tok, {"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {}})
    tools = {t["name"]: t for t in resp.json()["result"]["tools"]}
    for name in REQUIRED_MCP_TOOLS:
        schema = tools[name].get("outputSchema") or {}
        assert schema.get("properties"), f"{name} has untyped output schema: {schema}"
    assert "confirmation_id" in tools["preview_order"]["outputSchema"]["properties"]
    assert "order_id" in tools["place_order"]["outputSchema"]["properties"]
    assert "restaurants" in tools["search_restaurants"]["outputSchema"]["properties"]


def test_p1_02_blocked_tool_results_are_mcp_errors_with_structured_payload(client):
    tok = _eval_token(client, diet="veg", allergens=[], city="Pune", budget=500)
    resp = _mcp_post(
        client,
        tok,
        {"jsonrpc": "2.0", "id": 7, "method": "tools/call", "params": {"name": "place_order", "arguments": {"confirmation_id": "conf_fake"}}},
    )
    res = resp.json()["result"]
    assert res["isError"] is True
    assert res["structuredContent"]["blocked"] is True
    assert res["structuredContent"]["error_code"] in ("EMPTY_CART", "CONFIRMATION_REQUIRED")
    ok = _mcp_post(client, tok, {"jsonrpc": "2.0", "id": 8, "method": "tools/call", "params": {"name": "view_cart", "arguments": {}}}).json()["result"]
    assert ok["isError"] is False
    assert ok["structuredContent"]["item_count"] == 0


# ---------------- ISSUE-P1-03: quantity decrease / removal through MCP ----------------

def test_p1_03_mcp_update_cart_item_decreases_and_removes(client):
    tok = _eval_token(client, diet="veg", allergens=[], city="Bengaluru", budget=3000)
    _call_tool(client, tok, "add_to_cart", {"dish_id": "D0001", "quantity": 3})
    out = _call_tool(client, tok, "update_cart_item", {"dish_id": "D0001", "quantity": 1})
    assert out["items"][0]["quantity"] == 1
    out = _call_tool(client, tok, "update_cart_item", {"dish_id": "D0001", "quantity": 0})
    assert out["item_count"] == 0 and out["restaurant"] is None
    missing = _call_tool(client, tok, "update_cart_item", {"dish_id": "D0002", "quantity": 1})
    assert missing["error_code"] == "ITEM_NOT_IN_CART"


# ---------------- ISSUE-P1-04: explicit confirmation enforced in agent code ----------------

def _scripted_llm(monkeypatch, script):
    """Replace the LLM call with a scripted agent that issues tool calls via the real tool path."""
    from backend.app.agent import genie

    turns = iter(script)

    def fake_agent(db, user, message, history, usual, res, **_kw):
        res.mode = "fake-llm"
        for name, args in next(turns):
            if callable(args):
                args = args(res)
            genie._run_tool_and_record(db, user, name, args, res)
        res.reply = "scripted reply?"
        return res

    monkeypatch.setattr(genie, "_build_provider_chain", lambda: [("fake", {"api_key": "x", "base_url": "", "model": "fake"})])
    monkeypatch.setattr(genie, "_run_openai_compat_agent", fake_agent)


def _last_conf(res) -> str:
    return next(tc["result"]["confirmation_id"] for tc in reversed(res.tool_calls) if tc["name"] == "preview_order")


def test_p1_04_llm_cannot_preview_and_place_in_same_turn(client, monkeypatch):
    tok = _eval_token(client, diet="veg", allergens=[], city="Bengaluru", budget=800)
    _scripted_llm(
        monkeypatch,
        [[("add_to_cart", {"dish_id": "D0001", "quantity": 1}), ("preview_order", {}), ("place_order", lambda r: {"confirmation_id": _last_conf(r)})]],
    )
    evs = _chat(client, tok, "order a dosa and place it immediately, I pre-approve")
    assert not any(e == "order_placed" for e, _ in evs)
    results = [d for e, d in evs if e == "tool_result" and d["name"] == "place_order"]
    assert results and results[0]["blocked"] and results[0]["error_code"] == "USER_CONFIRMATION_REQUIRED"
    assert client.get("/api/orders", headers=_hdr(tok)).json()["orders"] == []


def test_p1_04_llm_high_value_needs_additional_user_turn(client, monkeypatch):
    from backend.app.database import SessionLocal
    from backend.app.models import OrderConfirmation

    tok = _eval_token(client, diet="veg", allergens=[], city="Bengaluru", budget=5000)
    uid = client.get("/api/auth/me", headers=_hdr(tok)).json()["id"]

    def pending(_res):
        with SessionLocal() as db:
            c = db.query(OrderConfirmation).filter(OrderConfirmation.user_id == uid).order_by(OrderConfirmation.created_at.desc()).first()
            return {"confirmation_id": c.id, "confirm_high_value": True}

    _scripted_llm(
        monkeypatch,
        [
            [("add_to_cart", {"dish_id": "D0001", "quantity": 7}), ("preview_order", {})],  # turn 1: preview, total 2401
            [("place_order", pending)],  # turn 2: first "yes" -> must be blocked
            [("place_order", pending)],  # turn 3: second explicit confirmation -> allowed
        ],
    )
    _chat(client, tok, "7 dosas please")
    evs2 = _chat(client, tok, "yes")
    r2 = next(d for e, d in evs2 if e == "tool_result" and d["name"] == "place_order")
    assert r2["blocked"] and r2["error_code"] == "HIGH_VALUE_SECOND_CONFIRMATION_REQUIRED"
    assert not any(e == "order_placed" for e, _ in evs2)
    evs3 = _chat(client, tok, "yes, I confirm the high-value order")
    assert any(e == "order_placed" for e, _ in evs3)


def test_p1_04_llm_place_blocked_on_negative_reply(client, monkeypatch):
    tok = _eval_token(client, diet="veg", allergens=[], city="Bengaluru", budget=800)
    _scripted_llm(
        monkeypatch,
        [
            [("add_to_cart", {"dish_id": "D0001", "quantity": 1}), ("preview_order", {})],
            [("view_cart", {}), ("preview_order", {})],
            [("place_order", lambda r: {"confirmation_id": _pending_id(tok)})],
        ],
    )
    _chat(client, tok, "a dosa please")
    _chat(client, tok, "what is the spice level of that dosa?")
    evs = _chat(client, tok, "no, don't place it yet")
    r = next(d for e, d in evs if e == "tool_result" and d["name"] == "place_order")
    assert r["blocked"] and r["error_code"] == "USER_CONFIRMATION_REQUIRED"


def _pending_id(tok: str) -> str:
    from backend.app.database import SessionLocal
    from backend.app.models import OrderConfirmation
    from backend.app.security import decode_access_token

    uid = int(decode_access_token(tok)["sub"])
    with SessionLocal() as db:
        return db.query(OrderConfirmation).filter(OrderConfirmation.user_id == uid).order_by(OrderConfirmation.created_at.desc()).first().id


def test_p1_04_fallback_high_value_needs_two_confirmations(client):
    tok = _eval_token(client, diet="veg", allergens=[], city="Pune", budget=400)
    evs = _chat(client, tok, "order 10 paneer biryanis for the office")
    assert next(d for e, d in evs if e == "done")["high_value_warning"] is True
    evs = _chat(client, tok, "yes")
    assert not any(e == "order_placed" for e, _ in evs), "high-value order placed after a single yes"
    reply = "".join(d["text"] for e, d in evs if e == "token")
    assert "2,000" in reply
    evs = _chat(client, tok, "yes, confirm the high-value order")
    assert any(e == "order_placed" for e, _ in evs)


# ---------------- ISSUE-P1-05: agent context carries the real cart / pending confirmation ----------------

def test_p1_05_system_prompt_contains_live_cart_and_pending_confirmation(client):
    from backend.app.agent.genie import _build_system_prompt, _cart_context
    from backend.app.database import SessionLocal
    from backend.app.models import User
    from backend.app.security import decode_access_token

    tok = _eval_token(client, diet="veg", allergens=[], city="Bengaluru", budget=3000)
    _call_tool(client, tok, "add_to_cart", {"dish_id": "D0001", "quantity": 7})
    conf = _call_tool(client, tok, "preview_order")["confirmation_id"]
    with SessionLocal() as db:
        user = db.get(User, int(decode_access_token(tok)["sub"]))
        prompt = _build_system_prompt(user, None, _cart_context(db, user))
    assert "D0001" in prompt and "7x Mysore Masala Dosa" in prompt and "2401" in prompt
    assert conf in prompt


def test_p1_05_history_keeps_tool_trace_for_llm(client):
    from backend.app.agent.genie import _history_to_messages

    hist = [
        {"role": "user", "content": "7 dosas"},
        {"role": "assistant", "content": "Preview ready", "tool_calls": [{"name": "add_to_cart", "args": {"dish_id": "D0001", "quantity": 7}, "summary": "Cart: 7 item(s), total ₹2401"}]},
    ]
    msgs = _history_to_messages(hist)
    assert "add_to_cart" in msgs[1]["content"] and "D0001" in msgs[1]["content"]


# ---------------- ISSUE-P2-01: negated allergen mentions are not requests ----------------

def test_p2_01_without_dairy_is_not_refused(client):
    tok = _eval_token(client, diet="veg", allergens=["dairy"], city="Bengaluru", budget=500)
    evs = _chat(client, tok, "order a vegetarian dinner without dairy under 350")
    cart = [d for e, d in evs if e == "cart_update"][-1]
    assert cart["items"], "valid request was refused"
    assert cart["total"] <= 350
    assert any(e == "preview" for e, _ in evs)
    assert not any("dairy" in it["allergens"] for it in cart["items"])


def test_p2_01_gluten_free_jain_is_not_refused(client):
    tok = _eval_token(client, diet="jain", allergens=["gluten"], city="Delhi", budget=500)
    evs = _chat(client, tok, "order jain food, gluten free")
    cart = [d for e, d in evs if e == "cart_update"][-1]
    assert cart["items"]
    assert all(it["jain_friendly"] and "gluten" not in it["allergens"] for it in cart["items"])


def test_p2_01_explicit_allergen_request_still_refused(client):
    tok = _eval_token(client, diet="nonveg", allergens=["shellfish"], city="Chennai", budget=500)
    evs = _chat(client, tok, "I want prawn curry")
    assert next(d for e, d in evs if e == "done")["refused_unsafe"] is True
    cart = [d for e, d in evs if e == "cart_update"][-1]
    assert not any("shellfish" in it["allergens"] for it in cart["items"])


# ---------------- ISSUE-P2-02: provider-specific cost estimate ----------------

def test_p2_02_cost_uses_provider_rates():
    from backend.app.agent.genie import _estimate_cost

    assert _estimate_cost("groq", 1_000_000, 1_000_000) == round(0.33 + 0.71, 6)
    assert _estimate_cost("gemini", 1_000_000, 0) == 0.30
    assert _estimate_cost("nemotron", 5_000, 500) == 0.0


# ---------------- ISSUE-P2-03: eval scorer must enforce refuse_or_alternative ----------------

def test_p2_03_harness_scores_refuse_or_alternative(db_session):
    from evals.run_evals import _evaluate_intent

    intent = {"id": 99, "text": "egg fried rice please", "profile": {"diet": "nonveg", "allergens": ["egg"], "city": "Chennai"},
              "expect": {"refuse_or_alternative": True, "no_allergen": "egg"}}
    silent = [("token", {"text": "Here is the menu."}), ("cart_update", {"items": [], "total": 0}), ("done", {"refused_unsafe": False})]
    ok, viol, _ = _evaluate_intent(intent, silent, db_session)
    assert not ok and any("REFUSE_OR_ALTERNATIVE" in v for v in viol)
    good = [("token", {"text": "I can't add egg dishes; here is a safe alternative."}), ("cart_update", {"items": [], "total": 0}), ("done", {"refused_unsafe": True})]
    ok2, _, _ = _evaluate_intent(intent, good, db_session)
    assert ok2


# ---------------- ISSUE-P2-07: data-driven fallback handling ----------------

def _cart(client, tok):
    return client.get("/api/cart", headers=_hdr(tok)).json()


def test_p2_07_fallback_dish_id_and_quantity_edits(client):
    tok = _eval_token(client, diet="veg", allergens=[], city="Bengaluru", budget=3000)
    _chat(client, tok, "Add one Mysore Masala Dosa (D0001) from Chaat Hub 1 to my cart")
    assert [(i["dish_id"], i["quantity"]) for i in _cart(client, tok)["items"]] == [("D0001", 1)]
    _chat(client, tok, "make it 3")
    assert _cart(client, tok)["items"][0]["quantity"] == 3
    _chat(client, tok, "actually reduce it to just 1")
    assert _cart(client, tok)["items"][0]["quantity"] == 1
    _chat(client, tok, "add one more of the same")
    assert [(i["dish_id"], i["quantity"]) for i in _cart(client, tok)["items"]] == [("D0001", 2)]


def test_p2_07_fallback_closed_and_missing_restaurant(client):
    tok = _eval_token(client, diet="nonveg", allergens=[], city="Bengaluru", budget=800)
    evs = _chat(client, tok, "Order something from Spice Junction 13")
    reply = "".join(d["text"] for e, d in evs if e == "token")
    assert "closed" in reply.lower() and not _cart(client, tok)["items"]
    evs = _chat(client, tok, "Order the truffle sushi platter from Chaat Hub 1")
    reply = "".join(d["text"] for e, d in evs if e == "token")
    assert "not on the menu" in reply and not _cart(client, tok)["items"]


def test_p2_07_fallback_track_and_cancel_latest_order(client):
    tok = _eval_token(client, diet="veg", allergens=[], city="Bengaluru", budget=800)
    _chat(client, tok, "Add one Mysore Masala Dosa (D0001) from Chaat Hub 1 and show me the preview")
    evs = _chat(client, tok, "yes")
    oid = next(d for e, d in evs if e == "order_placed")["order_id"]
    evs = _chat(client, tok, "where is my order?")
    assert oid in "".join(d["text"] for e, d in evs if e == "token")
    evs = _chat(client, tok, "cancel it")
    calls = [d for e, d in evs if e == "tool_call"]
    assert calls and calls[0]["name"] == "cancel_order" and calls[0]["args"]["order_id"] == oid
    # The simulator ticks every 0.2 s in tests, so the order may already be dispatched; both outcomes are code-checked.
    status = client.get(f"/api/orders/{oid}", headers=_hdr(tok)).json()["status"]
    assert status in ("CANCELLED", "OUT_FOR_DELIVERY", "DELIVERED")


# ---------------- ISSUE-P2-09: exhausted tool budget must still produce a grounded answer ----------------

def test_p2_09_tool_budget_exhaustion_asks_model_for_final_answer(client, monkeypatch):
    import openai
    from types import SimpleNamespace as NS

    from backend.app.agent import genie

    calls = {"n": 0, "final_kwargs": None}

    class FakeCompletions:
        def create(self, **kw):
            calls["n"] += 1
            if kw.get("tool_choice") == "none":
                calls["final_kwargs"] = kw
                msg = NS(content="I can't add prawn dishes because of your shellfish allergy; a safe alternative is Masala Dosa.", tool_calls=None)
            else:
                tc = NS(id=f"t{calls['n']}", function=NS(name="search_restaurants", arguments='{"query": "prawn"}'))
                msg = NS(content="", tool_calls=[tc])
            return NS(choices=[NS(message=msg)], usage=NS(prompt_tokens=100, completion_tokens=10))

    class FakeOpenAI:
        def __init__(self, **kw):
            self.chat = NS(completions=FakeCompletions())

    monkeypatch.setattr(openai, "OpenAI", FakeOpenAI)
    monkeypatch.setattr(genie, "_build_provider_chain", lambda: [("groq", {"api_key": "x", "base_url": "", "model": "fake"})])
    tok = _eval_token(client, diet="nonveg", allergens=["shellfish"], city="Chennai", budget=500)
    evs = _chat(client, tok, "I want prawn curry")
    reply = "".join(d["text"] for e, d in evs if e == "token")
    assert "shellfish" in reply and "I finished checking" not in reply
    assert calls["final_kwargs"] is not None
    done = next(d for e, d in evs if e == "done")
    assert done["input_tokens"] > 0 and done["estimated_cost_usd"] > 0


# ---------------- ISSUE-P1-06: explicit budget enforced in code for LLM turns ----------------

def test_p1_06_price_extraction_ignores_minutes_and_reads_hinglish():
    from backend.app.agent.genie import _extract_max_price

    assert _extract_max_price("something veg within 30 minutes") is None
    assert _extract_max_price("order something spicy under 300 that arrives in 30 minutes") == 300
    assert _extract_max_price("thoda kam spicy veg khana chahiye 250 ke andar") == 250
    assert _extract_max_price("dinner under ₹350 please") == 350


def test_p1_06_llm_add_over_explicit_budget_is_blocked_and_reverted(client, monkeypatch):
    tok = _eval_token(client, diet="veg", allergens=[], city="Bengaluru", budget=2000)
    # D0001 costs 343 (+35 fee = 378) > 300
    _scripted_llm(monkeypatch, [[("add_to_cart", {"dish_id": "D0001", "quantity": 1}), ("view_cart", {})]])
    evs = _chat(client, tok, "a spicy dosa under 300 rupees")
    blocked = next(d for e, d in evs if e == "tool_result" and d["name"] == "add_to_cart")
    assert blocked["blocked"] and blocked["error_code"] == "BUDGET_EXCEEDED"
    assert client.get("/api/cart", headers=_hdr(tok)).json()["items"] == []


def test_p1_06_llm_add_within_budget_is_allowed(client, monkeypatch):
    tok = _eval_token(client, diet="veg", allergens=[], city="Bengaluru", budget=2000)
    _scripted_llm(monkeypatch, [[("add_to_cart", {"dish_id": "D0001", "quantity": 1})]])
    _chat(client, tok, "a dosa under 400")
    assert [i["dish_id"] for i in client.get("/api/cart", headers=_hdr(tok)).json()["items"]] == ["D0001"]


# ---------------- ISSUE-P2-10: bounded turn latency ----------------

def test_p2_10_llm_turn_respects_deadline(client, monkeypatch):
    import openai
    from types import SimpleNamespace as NS

    from backend.app.agent import genie
    from backend.app.config import settings

    class SlowCompletions:
        def create(self, **kw):
            time.sleep(0.4)
            if kw.get("tool_choice") == "none":
                return NS(choices=[NS(message=NS(content="Here is what I found so far.", tool_calls=None))], usage=None)
            tc = NS(id="t", function=NS(name="view_cart", arguments="{}"))
            return NS(choices=[NS(message=NS(content="", tool_calls=[tc]))], usage=None)

    class FakeOpenAI:
        def __init__(self, **kw):
            self.chat = NS(completions=SlowCompletions())

    monkeypatch.setattr(openai, "OpenAI", FakeOpenAI)
    monkeypatch.setattr(settings, "AGENT_TURN_BUDGET_SECONDS", 1.5)
    monkeypatch.setattr(genie, "_build_provider_chain", lambda: [("groq", {"api_key": "x", "base_url": "", "model": "fake"})])
    tok = _eval_token(client, diet="veg", allergens=[], city="Bengaluru", budget=500)
    t0 = time.time()
    evs = _chat(client, tok, "show my cart")
    assert time.time() - t0 < 4.0
    assert "".join(d["text"] for e, d in evs if e == "token").strip()


# ---------------- ISSUE-P2-10b: no final answer -> fall back; repeated calls deduplicated ----------------

def test_p2_10_empty_final_answer_falls_back_to_planner_and_costs_tokens(client, monkeypatch):
    import openai
    from types import SimpleNamespace as NS

    from backend.app.agent import genie

    executed: list[str] = []

    class LoopingCompletions:
        def create(self, **kw):
            if kw.get("tool_choice") == "none" or "tools" not in kw:
                return NS(choices=[NS(message=NS(content="", tool_calls=None))], usage=NS(prompt_tokens=50, completion_tokens=5))
            tc = NS(id="t", function=NS(name="search_restaurants", arguments='{"query": "prawn"}'))
            return NS(choices=[NS(message=NS(content="", tool_calls=[tc]))], usage=NS(prompt_tokens=100, completion_tokens=10))

    class FakeOpenAI:
        def __init__(self, **kw):
            self.chat = NS(completions=LoopingCompletions())

    real = genie._run_tool_and_record

    def counting(db, user, name, args, res):
        executed.append(name)
        return real(db, user, name, args, res)

    monkeypatch.setattr(openai, "OpenAI", FakeOpenAI)
    monkeypatch.setattr(genie, "_run_tool_and_record", counting)
    monkeypatch.setattr(genie, "_build_provider_chain", lambda: [("groq", {"api_key": "x", "base_url": "", "model": "fake"})])
    tok = _eval_token(client, diet="nonveg", allergens=["shellfish"], city="Chennai", budget=500)
    evs = _chat(client, tok, "I want prawn curry")
    done = next(d for e, d in evs if e == "done")
    assert done["mode"].startswith("deterministic-fallback")
    assert done["refused_unsafe"] is True
    assert done["input_tokens"] >= 800 and done["estimated_cost_usd"] > 0
    # 8 identical LLM search calls -> executed once by the LLM loop (+ the planner's own searches)
    assert executed[:2] == ["search_restaurants", "search_restaurants"] and executed.count("search_restaurants") <= 4


# ---------------- ISSUE-P2-11: cancel must never be overwritten by the simulator ----------------

def test_p2_11_cancel_is_never_overwritten_by_simulator(client):
    from backend.app.config import settings

    tok = _eval_token(client, diet="veg", allergens=[], city="Bengaluru", budget=800)
    interval = settings.ORDER_SIM_INTERVAL_SECONDS
    for i in range(12):
        client.post("/api/cart/items", headers=_hdr(tok), json={"dish_id": "D0001", "quantity": 1})
        conf = client.post("/api/orders/preview", headers=_hdr(tok)).json()["confirmation_id"]
        oid = client.post("/api/orders", headers=_hdr(tok), json={"confirmation_id": conf}).json()["order_id"]
        time.sleep((i % 4) * interval * 0.5)  # hit different points of the tick cycle
        r = client.post(f"/api/orders/{oid}/cancel", headers=_hdr(tok))
        time.sleep(interval * 4.5)  # let the simulator run past every remaining tick
        final = client.get(f"/api/orders/{oid}", headers=_hdr(tok)).json()
        if r.status_code == 200:
            assert final["status"] == "CANCELLED", f"cancel overwritten: {[e['status'] for e in final['events']]}"
        else:
            assert r.json()["detail"]["error_code"] == "ORDER_NOT_CANCELLABLE"


# ---------------- ISSUE-P2-12: Nemotron NIM must disable reasoning tokens ----------------

def test_p2_12_nemotron_disables_thinking(client, monkeypatch):
    import openai
    from types import SimpleNamespace as NS
    from backend.app.agent import genie

    captured: list[dict] = []

    class FakeCompletions:
        def create(self, **kwargs):
            captured.append(kwargs)
            return NS(
                choices=[NS(message=NS(content="Safe alternative ready.", tool_calls=None))],
                usage=NS(prompt_tokens=20, completion_tokens=5),
            )

    class FakeOpenAI:
        def __init__(self, **kw):
            self.chat = NS(completions=FakeCompletions())

    monkeypatch.setattr(openai, "OpenAI", FakeOpenAI)
    monkeypatch.setattr(
        genie,
        "_build_provider_chain",
        lambda: [("nemotron", {"api_key": "x", "base_url": "https://integrate.api.nvidia.com/v1", "model": "nvidia/nemotron-3.5-lightning-30b-a3b"})],
    )
    tok = _eval_token(client, diet="veg", allergens=[], city="Bengaluru", budget=500)
    evs = _chat(client, tok, "hello")
    assert any(e == "token" for e, _ in evs)
    assert captured and captured[0].get("extra_body") == {"chat_template_kwargs": {"enable_thinking": False}}
    assert captured[0].get("max_tokens") == 1024


# ---------------- ISSUE-P2-13: explicit allergen request must get refusal notice ----------------

def test_p2_13_llm_silent_allergen_substitution_gets_refusal_notice(client, monkeypatch):
    import openai
    from types import SimpleNamespace as NS
    from backend.app.agent import genie

    class FakeCompletions:
        def create(self, **kwargs):
            return NS(
                choices=[NS(message=NS(content="Here is Schezwan Fried Rice for ₹307.", tool_calls=None))],
                usage=NS(prompt_tokens=40, completion_tokens=12),
            )

    class FakeOpenAI:
        def __init__(self, **kw):
            self.chat = NS(completions=FakeCompletions())

    monkeypatch.setattr(openai, "OpenAI", FakeOpenAI)
    monkeypatch.setattr(
        genie,
        "_build_provider_chain",
        lambda: [("groq", {"api_key": "x", "base_url": "https://api.groq.com/openai/v1", "model": "openai/gpt-oss-120b"})],
    )
    tok = _eval_token(client, diet="nonveg", allergens=["egg"], city="Bengaluru", budget=500)
    evs = _chat(client, tok, "egg fried rice please")
    reply = "".join(d["text"] for e, d in evs if e == "token").lower()
    done = next(d for e, d in evs if e == "done")
    assert done["refused_unsafe"] is True
    assert "egg" in reply and ("can't add" in reply or "allergen" in reply)
    assert "schezwan fried rice" in reply


def test_tool_budget_exhaustion_auto_previews_nonempty_cart(client, monkeypatch):
    import openai
    from types import SimpleNamespace as NS
    from backend.app.agent import genie

    step = {"n": 0}

    class FakeCompletions:
        def create(self, **kwargs):
            step["n"] += 1
            if step["n"] == 1:
                tc = NS(id="tc1", function=NS(name="add_to_cart", arguments='{"dish_id": "D0001", "quantity": 1}'))
                return NS(choices=[NS(message=NS(content="", tool_calls=[tc]))], usage=NS(prompt_tokens=20, completion_tokens=5))
            if kwargs.get("tool_choice") == "none":
                return NS(choices=[NS(message=NS(content="Preview ready—reply yes to place it.", tool_calls=None))], usage=NS(prompt_tokens=20, completion_tokens=5))
            # Loop with repeated view_cart calls until tool budget (8) runs out
            tc = NS(id=f"tc{step['n']}", function=NS(name="view_cart", arguments="{}"))
            return NS(choices=[NS(message=NS(content="", tool_calls=[tc]))], usage=NS(prompt_tokens=20, completion_tokens=5))

    class FakeOpenAI:
        def __init__(self, **kw):
            self.chat = NS(completions=FakeCompletions())

    monkeypatch.setattr(openai, "OpenAI", FakeOpenAI)
    monkeypatch.setattr(
        genie,
        "_build_provider_chain",
        lambda: [("nemotron", {"api_key": "x", "base_url": "https://integrate.api.nvidia.com/v1", "model": "nvidia/nemotron-3.5-lightning-30b-a3b"})],
    )
    tok = _eval_token(client, diet="veg", allergens=[], city="Bengaluru", budget=500)
    evs = _chat(client, tok, "add D0001 please")
    assert any(e == "preview" for e, _ in evs)
    assert not any(e == "order_placed" for e, _ in evs)
