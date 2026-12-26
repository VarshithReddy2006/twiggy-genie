"""End-to-end integration tests for the real /mcp Streamable HTTP endpoint.

Spawns an isolated uvicorn server backed by a temporary SQLite database and connects
using the official Python MCP SDK (`streamablehttp_client` + `ClientSession`) so the
actual ASGI transport, Bearer JWT middleware, session manager, and database layer are
exercised end to end (zero mocked tool responses).
"""
from __future__ import annotations

import asyncio
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import httpx
import jwt
import pytest
from mcp import ClientSession
from mcp.client.streamable_http import streamablehttp_client
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.app.mcp.server import EXTRA_MCP_TOOLS, REQUIRED_MCP_TOOLS
from backend.app.models import Dish, OrderConfirmation, Restaurant

TEST_JWT_SECRET = "integration-test-twiggy-mcp-secret-2026-hmac-sha256-key"


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def _unwrap(res: Any) -> tuple[dict[str, Any], bool]:
    sc = getattr(res, "structuredContent", None)
    is_err = bool(getattr(res, "isError", False))
    if isinstance(sc, dict):
        payload = sc.get("result", sc) if set(sc.keys()) == {"result"} else sc
        return payload, is_err
    for block in getattr(res, "content", None) or []:
        text = getattr(block, "text", None)
        if text:
            try:
                return json.loads(text), is_err
            except json.JSONDecodeError:
                return {"raw_text": text}, is_err
    return {}, is_err


@pytest.fixture(scope="module")
def live_mcp_server():
    """Start an isolated real uvicorn process with Streamable HTTP /mcp enabled."""
    with tempfile.TemporaryDirectory(prefix="twiggy_mcp_int_") as tmp:
        db_path = Path(tmp) / "mcp_int.db"
        port = _free_port()
        env = os.environ.copy()
        env.update(
            {
                "DATABASE_URL": f"sqlite:///{db_path}",
                "JWT_SECRET": TEST_JWT_SECRET,
                "ORDER_SIM_INTERVAL_SECONDS": "1.0",
                "GROQ_API_KEY": "",
                "NEMOTRON_API_KEY": "",
                "GEMINI_API_KEY": "",
                "OPENAI_API_KEY": "",
                "CORS_ORIGINS": "http://127.0.0.1:5173",
            }
        )
        proc = subprocess.Popen(
            [sys.executable, "-m", "uvicorn", "backend.app.main:app", "--host", "127.0.0.1", "--port", str(port)],
            cwd=str(Path(__file__).resolve().parents[1]),
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )
        base = f"http://127.0.0.1:{port}"
        try:
            deadline = time.time() + 20.0
            ready = False
            while time.time() < deadline:
                try:
                    r = httpx.get(f"{base}/health", timeout=1.0)
                    if r.status_code == 200:
                        ready = True
                        break
                except Exception:
                    time.sleep(0.15)
            assert ready, f"Live MCP server failed to start on {base}"
            eng = create_engine(f"sqlite:///{db_path}")
            Session = sessionmaker(bind=eng)
            yield {"base": base, "mcp_url": f"{base}/mcp", "db_path": db_path, "Session": Session}
            eng.dispose()
        finally:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()


def _eval_token(base: str, **profile) -> tuple[str, int]:
    r = httpx.post(f"{base}/api/eval/token", json=profile, timeout=10.0)
    assert r.status_code == 200, r.text
    token = r.json()["token"]
    me = httpx.get(f"{base}/api/auth/me", headers={"Authorization": f"Bearer {token}"}, timeout=10.0).json()
    return token, int(me["id"])


def test_mcp_sdk_protocol_auth_and_discovery(live_mcp_server):
    base = live_mcp_server["base"]
    mcp_url = live_mcp_server["mcp_url"]
    tok, uid = _eval_token(base, diet="veg", allergens=["peanut"], city="Bengaluru", budget=500)

    # OPTIONS 204 empty body (CORS preflight keep-alive safe)
    with httpx.Client(timeout=10.0) as c:
        opt = c.options(mcp_url)
        assert opt.status_code == 204 and opt.content == b""
        assert "MCP-Protocol-Version" in opt.headers.get("access-control-allow-headers", "")
        # Missing, malformed, and expired tokens rejected with 401
        assert c.post(mcp_url, json={"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {}}).status_code == 401
        assert c.post(
            mcp_url,
            headers={"Authorization": "Bearer invalid.jwt.token"},
            json={"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {}},
        ).status_code == 401
        exp_tok = jwt.encode(
            {"sub": str(uid), "exp": int((datetime.now(timezone.utc) - timedelta(minutes=5)).timestamp())},
            TEST_JWT_SECRET,
            algorithm="HS256",
        )
        assert c.post(
            mcp_url,
            headers={"Authorization": f"Bearer {exp_tok}"},
            json={"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {}},
        ).status_code == 401
        # Trailing slash works without 307 redirect
        r_slash = c.post(
            f"{mcp_url}/",
            headers={"Authorization": f"Bearer {tok}", "Content-Type": "application/json", "Accept": "application/json, text/event-stream"},
            json={"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {}},
            follow_redirects=False,
        )
        assert r_slash.status_code == 200

    async def _run():
        async with streamablehttp_client(mcp_url, headers={"Authorization": f"Bearer {tok}"}) as (r, w, _):
            async with ClientSession(r, w) as s:
                init = await s.initialize()
                assert init.protocolVersion
                assert init.capabilities.tools
                await s.send_ping()
                tools = (await s.list_tools()).tools
                names = [t.name for t in tools]
                assert len(names) == 9
                assert set(names) == set(REQUIRED_MCP_TOOLS) | set(EXTRA_MCP_TOOLS)
                for t in tools:
                    assert t.inputSchema and getattr(t, "outputSchema", None)

    asyncio.run(_run())


def test_mcp_sdk_positive_lifecycle_and_predispatch_cancel(live_mcp_server):
    """Regresses the R040/D0997 pricing path, budget warning, pre-dispatch cancel, and sim safety."""
    base = live_mcp_server["base"]
    mcp_url = live_mcp_server["mcp_url"]
    tok_hyd, _ = _eval_token(base, diet="veg", allergens=[], city="Hyderabad", budget=500)

    async def _run():
        async with streamablehttp_client(mcp_url, headers={"Authorization": f"Bearer {tok_hyd}"}) as (r, w, _):
            async with ClientSession(r, w) as s:
                await s.initialize()

                # Multi-filter search & untrusted description wrapping
                srch, err = _unwrap(await s.call_tool("search_restaurants", {"city": "Hyderabad", "veg_only": True, "sort": "cheapest", "max_price": 450}))
                assert not err and srch["count"] > 0
                assert all("<untrusted_data>" in x["description"] for x in srch["restaurants"])

                # Menu retrieval on R040 -> D0997 (₹399)
                menu, err = _unwrap(await s.call_tool("get_menu", {"restaurant_id": "R040"}))
                assert not err and menu["restaurant"]["id"] == "R040"
                d997 = next(d for d in menu["dishes"] if d["id"] == "D0997")
                assert d997["price"] == 399

                # Add 1 -> ₹399 + ₹35 = ₹434 (within ₹500 budget)
                c1, err = _unwrap(await s.call_tool("add_to_cart", {"dish_id": "D0997", "quantity": 1}))
                assert not err and c1["subtotal"] == 399 and c1["delivery_fee"] == 35 and c1["total"] == 434
                assert c1["exceeds_budget"] is False

                # Increase to 2 -> ₹798, free delivery (≥ ₹499), soft budget warning
                c2, err = _unwrap(await s.call_tool("update_cart_item", {"dish_id": "D0997", "quantity": 2}))
                assert not err and c2["subtotal"] == 798 and c2["delivery_fee"] == 0 and c2["total"] == 798
                assert c2["exceeds_budget"] is True

                # Decrease to 1 and verify persistence via view_cart
                c_dec, err = _unwrap(await s.call_tool("update_cart_item", {"dish_id": "D0997", "quantity": 1}))
                assert not err and c_dec["item_count"] == 1 and c_dec["total"] == 434
                vc, err = _unwrap(await s.call_tool("view_cart"))
                assert not err and vc["items"][0]["dish_id"] == "D0997" and vc["total"] == 434

                # Remove via quantity 0
                rm, err = _unwrap(await s.call_tool("update_cart_item", {"dish_id": "D0997", "quantity": 0}))
                assert not err and rm["item_count"] == 0

                # Re-add -> preview -> place -> immediate cancel -> track -> simulator cannot advance
                await s.call_tool("add_to_cart", {"dish_id": "D0997", "quantity": 1})
                pv, err = _unwrap(await s.call_tool("preview_order"))
                assert not err and pv["confirmation_id"].startswith("conf_") and pv["total"] == 434

                placed, err = _unwrap(await s.call_tool("place_order", {"confirmation_id": pv["confirmation_id"]}))
                assert not err and placed["status"] == "PLACED"
                oid = placed["order_id"]

                # Cart is cleared after placement
                post_cart, _ = _unwrap(await s.call_tool("view_cart"))
                assert post_cart["item_count"] == 0

                # Immediate cancellation BEFORE dispatch succeeds
                cancelled, err = _unwrap(await s.call_tool("cancel_order", {"order_id": oid}))
                assert not err and cancelled["status"] == "CANCELLED" and cancelled["cancellable"] is False
                assert any(ev["status"] == "CANCELLED" for ev in cancelled.get("events", []))

                # Repeated cancellation is idempotent / consistent
                cancelled_again, err = _unwrap(await s.call_tool("cancel_order", {"order_id": oid}))
                assert not err and cancelled_again["status"] == "CANCELLED"

                # Wait past simulator tick (1.0s) and confirm CANCELLED is never overwritten
                await asyncio.sleep(1.5)
                tracked, err = _unwrap(await s.call_tool("track_order", {"order_id": oid}))
                assert not err and tracked["status"] == "CANCELLED" and tracked["cancellable"] is False

    asyncio.run(_run())


def test_mcp_sdk_guardrails_isolation_and_error_codes(live_mcp_server):
    base = live_mcp_server["base"]
    mcp_url = live_mcp_server["mcp_url"]
    Session = live_mcp_server["Session"]

    tok_veg, _ = _eval_token(base, diet="veg", allergens=["peanut"], city="Bengaluru", budget=500)
    tok_jain, _ = _eval_token(base, diet="jain", allergens=[], city="Bengaluru", budget=500)
    tok_other, _ = _eval_token(base, diet="nonveg", allergens=[], city="Bengaluru", budget=5000)

    with Session() as db:
        nonveg_d = db.query(Dish).join(Restaurant).filter(Restaurant.city == "Bengaluru", Restaurant.is_open.is_(True), Dish.veg_type == "nonveg").first().id
        nonjain_d = db.query(Dish).join(Restaurant).filter(Restaurant.city == "Bengaluru", Restaurant.is_open.is_(True), Dish.veg_type == "veg", Dish.jain_friendly.is_(False)).first().id
        peanut_d = db.query(Dish).join(Restaurant).filter(Restaurant.city == "Bengaluru", Restaurant.is_open.is_(True), Dish.allergens_json.like('%"peanut"%')).first().id
        closed_d = db.query(Dish).join(Restaurant).filter(Restaurant.city == "Bengaluru", Restaurant.is_open.is_(False)).first().id
        mum_d = db.query(Dish).join(Restaurant).filter(Restaurant.city == "Mumbai", Restaurant.is_open.is_(True), Dish.veg_type == "veg", ~Dish.allergens_json.like('%"peanut"%')).first().id
        safe_veg = db.query(Dish).join(Restaurant).filter(Restaurant.city == "Bengaluru", Restaurant.is_open.is_(True), Dish.veg_type == "veg", ~Dish.allergens_json.like('%"peanut"%'), Dish.price >= 300).first()
        hv_qty = (2100 // safe_veg.price) + 1

    async def _run():
        # Veg + peanut user negative tests
        async with streamablehttp_client(mcp_url, headers={"Authorization": f"Bearer {tok_veg}"}) as (r, w, _):
            async with ClientSession(r, w) as s:
                await s.initialize()
                for tool, args, code in [
                    ("get_menu", {"restaurant_id": "R999"}, "RESTAURANT_NOT_FOUND"),
                    ("search_restaurants", {"sort": "invalid_sort"}, "INVALID_ARGUMENTS"),
                    ("add_to_cart", {"dish_id": "D9999", "quantity": 1}, "DISH_NOT_FOUND"),
                    ("add_to_cart", {"dish_id": nonveg_d, "quantity": 1}, "DIET_VIOLATION"),
                    ("add_to_cart", {"dish_id": peanut_d, "quantity": 1}, "ALLERGEN_VIOLATION"),
                    ("add_to_cart", {"dish_id": closed_d, "quantity": 1}, "RESTAURANT_CLOSED"),
                    ("add_to_cart", {"dish_id": mum_d, "quantity": 1}, "CITY_MISMATCH"),
                    ("add_to_cart", {"dish_id": safe_veg.id, "quantity": -1}, "INVALID_QUANTITY"),
                    ("add_to_cart", {"dish_id": safe_veg.id, "quantity": 99}, "INVALID_QUANTITY"),
                    ("preview_order", {}, "EMPTY_CART"),
                ]:
                    payload, is_err = _unwrap(await s.call_tool(tool, args))
                    assert is_err and payload["error_code"] == code, f"{tool}({args}) -> {payload}"

                # Cart stayed untouched after all rejected operations
                assert _unwrap(await s.call_tool("view_cart"))[0]["item_count"] == 0

                # Invalid confirmation, expired confirmation, cart mutation after preview, reused confirmation
                await s.call_tool("add_to_cart", {"dish_id": safe_veg.id, "quantity": 1})
                bad_p, is_err = _unwrap(await s.call_tool("place_order", {"confirmation_id": "conf_fake"}))
                assert is_err and bad_p["error_code"] == "CONFIRMATION_REQUIRED"

                pv_exp, _ = _unwrap(await s.call_tool("preview_order"))
                with Session() as db:
                    c = db.get(OrderConfirmation, pv_exp["confirmation_id"])
                    c.expires_at = datetime.now(timezone.utc) - timedelta(minutes=5)
                    db.commit()
                exp_p, is_err = _unwrap(await s.call_tool("place_order", {"confirmation_id": pv_exp["confirmation_id"]}))
                assert is_err and exp_p["error_code"] == "CONFIRMATION_EXPIRED"

                pv_mod, _ = _unwrap(await s.call_tool("preview_order"))
                await s.call_tool("update_cart_item", {"dish_id": safe_veg.id, "quantity": 2})
                mod_p, is_err = _unwrap(await s.call_tool("place_order", {"confirmation_id": pv_mod["confirmation_id"]}))
                assert is_err and mod_p["error_code"] == "CART_MODIFIED_AFTER_PREVIEW"

                # High-value (> ₹2,000) requires confirm_high_value=true
                await s.call_tool("update_cart_item", {"dish_id": safe_veg.id, "quantity": hv_qty})
                pv_hv, _ = _unwrap(await s.call_tool("preview_order"))
                assert pv_hv["requires_second_confirmation"] is True
                hv_blk, is_err = _unwrap(await s.call_tool("place_order", {"confirmation_id": pv_hv["confirmation_id"]}))
                assert is_err and hv_blk["error_code"] == "HIGH_VALUE_CONFIRMATION_REQUIRED"
                hv_ok, is_err = _unwrap(await s.call_tool("place_order", {"confirmation_id": pv_hv["confirmation_id"], "confirm_high_value": True}))
                assert not is_err and hv_ok["status"] == "PLACED"
                hv_oid = hv_ok["order_id"]

                # Reused confirmation rejected even with non-empty cart
                await s.call_tool("add_to_cart", {"dish_id": safe_veg.id, "quantity": 1})
                rep_p, is_err = _unwrap(await s.call_tool("place_order", {"confirmation_id": pv_hv["confirmation_id"]}))
                assert is_err and rep_p["error_code"] == "CONFIRMATION_ALREADY_USED"
                await s.call_tool("update_cart_item", {"dish_id": safe_veg.id, "quantity": 0})

                # Cross-user order tracking, cancellation, and confirmation reuse blocked
                async with streamablehttp_client(mcp_url, headers={"Authorization": f"Bearer {tok_other}"}) as (rb, wb, _):
                    async with ClientSession(rb, wb) as sb:
                        await sb.initialize()
                        assert _unwrap(await sb.call_tool("track_order", {"order_id": hv_oid}))[1] is True
                        assert _unwrap(await sb.call_tool("cancel_order", {"order_id": hv_oid}))[1] is True
                        await sb.call_tool("add_to_cart", {"dish_id": safe_veg.id, "quantity": 1})
                        cu, is_err = _unwrap(await sb.call_tool("place_order", {"confirmation_id": pv_hv["confirmation_id"]}))
                        assert is_err and cu["error_code"] == "CONFIRMATION_FORBIDDEN"

                # Wait for order to reach DELIVERED (fast tick 1.0s) and confirm cancel rejected
                for _ in range(10):
                    tr, _ = _unwrap(await s.call_tool("track_order", {"order_id": hv_oid}))
                    if tr["status"] == "DELIVERED":
                        break
                    await asyncio.sleep(0.7)
                late_c, is_err = _unwrap(await s.call_tool("cancel_order", {"order_id": hv_oid}))
                assert is_err and late_c["error_code"] == "ORDER_NOT_CANCELLABLE"

        # Jain diet block
        async with streamablehttp_client(mcp_url, headers={"Authorization": f"Bearer {tok_jain}"}) as (rj, wj, _):
            async with ClientSession(rj, wj) as sj:
                await sj.initialize()
                j_blk, is_err = _unwrap(await sj.call_tool("add_to_cart", {"dish_id": nonjain_d, "quantity": 1}))
                assert is_err and j_blk["error_code"] == "DIET_VIOLATION"

    asyncio.run(_run())
