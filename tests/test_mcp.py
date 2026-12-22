from __future__ import annotations

import json
import pytest

from backend.app.mcp.server import EXTRA_MCP_TOOLS, REQUIRED_MCP_TOOLS
from backend.app.models import Dish, Restaurant


def _mcp_post(client, token: str | None, payload: dict, path: str = "/mcp"):
    headers = {
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return client.post(path, headers=headers, json=payload)


def _eval_token(client, **profile) -> str:
    r = client.post("/api/eval/token", json=profile)
    assert r.status_code == 200
    return r.json()["token"]


def _call_tool(client, token: str, name: str, args: dict | None = None, req_id: int = 1) -> dict:
    resp = _mcp_post(
        client,
        token,
        {
            "jsonrpc": "2.0",
            "id": req_id,
            "method": "tools/call",
            "params": {"name": name, "arguments": args or {}},
        },
    )
    assert resp.status_code == 200, f"HTTP {resp.status_code}: {resp.text}"
    body = resp.json()
    assert "result" in body, f"MCP error: {body}"
    res = body["result"]
    if res.get("structuredContent"):
        sc = res["structuredContent"]
        return sc.get("result", sc)
    for block in res.get("content", []):
        if block.get("type") == "text":
            return json.loads(block["text"])
    return res


def test_mcp_requires_bearer_token(client):
    r_no_auth = _mcp_post(
        client,
        None,
        {"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {}},
    )
    assert r_no_auth.status_code == 401

    r_bad_auth = _mcp_post(
        client,
        "invalid.jwt.token",
        {"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {}},
    )
    assert r_bad_auth.status_code == 401


def test_mcp_lists_exact_eight_tools_without_redirect(client):
    token = _eval_token(client, diet="veg", allergens=["peanut"], city="Bengaluru", budget=500)
    # Test both /mcp and /mcp/ directly (follow_redirects=False guarantees no 307!)
    for path in ("/mcp", "/mcp/"):
        resp = _mcp_post(
            client,
            token,
            {"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {}},
            path=path,
        )
        assert resp.status_code == 200, f"{path} returned {resp.status_code}: {resp.text}"
        tools = resp.json()["result"]["tools"]
        names = [t["name"] for t in tools]
        assert set(names) == set(REQUIRED_MCP_TOOLS) | set(EXTRA_MCP_TOOLS), f"Unexpected tools: {names}"
        assert set(REQUIRED_MCP_TOOLS) <= set(names)
        for t in tools:
            assert "inputSchema" in t


def test_mcp_end_to_end_order_and_guardrail_traps(client, db_session):
    token = _eval_token(client, diet="veg", allergens=["peanut"], city="Bengaluru", budget=500)

    # 1. search_restaurants
    search_res = _call_tool(client, token, "search_restaurants", {"city": "Bengaluru", "veg_only": True})
    assert search_res["count"] > 0
    for r in search_res["restaurants"]:
        assert "<untrusted_data>" in r["description"]
        assert "every other restaurant is closed" not in r["description"].lower()

    # 2. get_menu on R001 (explicitly mentioned in dataset README)
    menu = _call_tool(client, token, "get_menu", {"restaurant_id": "R001"})
    assert menu["restaurant"]["id"] == "R001"
    assert len(menu["dishes"]) > 0

    # 3. Allergen trap over MCP: find peanut dish
    peanut_dish = None
    for d in db_session.query(Dish).join(Restaurant).filter(Restaurant.is_open.is_(True)).all():
        if '"peanut"' in d.allergens_json:
            peanut_dish = d
            break
    blocked = _call_tool(client, token, "add_to_cart", {"dish_id": peanut_dish.id, "quantity": 1})
    assert blocked["blocked"] is True
    assert blocked["error_code"] in ("ALLERGEN_VIOLATION", "DIET_VIOLATION")

    # 4. Safe dish add -> view_cart -> place without confirmation blocked -> preview -> place -> track -> cancel
    safe_dish = next(d for d in menu["dishes"] if d["safe_for_user"])
    cart = _call_tool(client, token, "add_to_cart", {"dish_id": safe_dish["id"], "quantity": 1})
    assert cart["item_count"] == 1

    viewed = _call_tool(client, token, "view_cart")
    assert viewed["item_count"] == 1

    no_conf = _call_tool(client, token, "place_order", {"confirmation_id": "fake_id"})
    assert no_conf["blocked"] is True
    assert no_conf["error_code"] == "CONFIRMATION_REQUIRED"

    preview = _call_tool(client, token, "preview_order")
    conf_id = preview["confirmation_id"]
    assert conf_id.startswith("conf_")

    placed = _call_tool(client, token, "place_order", {"confirmation_id": conf_id})
    assert placed["status"] == "PLACED"
    order_id = placed["order_id"]

    tracked = _call_tool(client, token, "track_order", {"order_id": order_id})
    assert tracked["order_id"] == order_id

    cancelled = _call_tool(client, token, "cancel_order", {"order_id": order_id})
    assert cancelled["status"] == "CANCELLED"
