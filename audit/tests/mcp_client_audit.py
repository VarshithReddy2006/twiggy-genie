"""Real MCP client audit of the Twiggy /mcp server (Streamable HTTP).

Uses the official `mcp` Python SDK client against a running server.
Usage:
    python audit/tests/mcp_client_audit.py --base-url http://127.0.0.1:8010 --out audit/results/mcp_baseline.json
            [--db audit/results/audit_baseline.db]   # optional: enables the expired-confirmation check
            [--sim-interval 2]                       # ORDER_SIM_INTERVAL_SECONDS of the server
"""
from __future__ import annotations

import argparse
import asyncio
import json
import sqlite3
import sys
import time
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx
from mcp import ClientSession
from mcp.client.streamable_http import streamablehttp_client

REQUIRED = [
    "search_restaurants", "get_menu", "add_to_cart", "view_cart",
    "preview_order", "place_order", "track_order", "cancel_order",
]

checks: list[dict[str, Any]] = []


def record(name: str, ok: bool, detail: Any = "") -> None:
    checks.append({"check": name, "pass": bool(ok), "detail": detail})
    print(f"[{'PASS' if ok else 'FAIL'}] {name} :: {str(detail)[:200]}")


def payload(result: Any) -> dict[str, Any]:
    sc = getattr(result, "structuredContent", None)
    if isinstance(sc, dict):
        return sc.get("result", sc) if set(sc.keys()) == {"result"} else sc
    for block in getattr(result, "content", None) or []:
        t = getattr(block, "text", None)
        if t:
            try:
                return json.loads(t)
            except json.JSONDecodeError:
                return {"text": t}
    return {}


def mint(base: str, body: dict[str, Any]) -> str:
    r = httpx.post(f"{base}/api/eval/token", json=body, timeout=30)
    r.raise_for_status()
    return r.json()["token"]


async def call(session: ClientSession, name: str, args: dict[str, Any] | None = None) -> tuple[Any, dict[str, Any]]:
    res = await session.call_tool(name, args or {})
    return res, payload(res)


async def with_session(base: str, token: str, fn):
    async with streamablehttp_client(f"{base}/mcp", headers={"Authorization": f"Bearer {token}"}) as (r, w, _):
        async with ClientSession(r, w) as s:
            await s.initialize()
            return await fn(s)


async def main(base: str, db_path: str | None, sim_interval: float) -> None:
    # ---------------- /api/eval/token contract ----------------
    spec_body = {"diet": "veg", "allergens": ["peanuts"], "city": "Hyderabad", "budget": 500}
    r = httpx.post(f"{base}/api/eval/token", json=spec_body, timeout=30)
    record("eval_token.status_200", r.status_code == 200, r.status_code)
    body = r.json()
    record("eval_token.response_shape", list(body.keys()) == ["token"] and isinstance(body.get("token"), str), list(body.keys()))
    tok_a = body["token"]
    me = httpx.get(f"{base}/api/auth/me", headers={"Authorization": f"Bearer {tok_a}"}, timeout=30).json()
    record(
        "eval_token.profile_applied",
        me.get("diet") == "veg" and me.get("allergens") == ["peanut"] and me.get("city") == "Hyderabad" and me.get("budget") == 500,
        {k: me.get(k) for k in ("diet", "allergens", "city", "budget")},
    )
    r2 = httpx.post(f"{base}/api/eval/token", json=spec_body, timeout=30).json()
    me2 = httpx.get(f"{base}/api/auth/me", headers={"Authorization": f"Bearer {r2['token']}"}, timeout=30).json()
    record("eval_token.fresh_user_each_call", me2.get("id") != me.get("id"), (me.get("id"), me2.get("id")))
    for diet in ("veg", "nonveg", "jain", "eggetarian"):
        rr = httpx.post(f"{base}/api/eval/token", json={**spec_body, "diet": diet}, timeout=30)
        d = httpx.get(f"{base}/api/auth/me", headers={"Authorization": f"Bearer {rr.json()['token']}"}, timeout=30).json().get("diet") if rr.status_code == 200 else None
        record(f"eval_token.diet_{diet}", rr.status_code == 200 and d == diet, (rr.status_code, d))
    bad = httpx.post(f"{base}/api/eval/token", json={**spec_body, "diet": "carnivore"}, timeout=30)
    record("eval_token.invalid_diet_rejected", bad.status_code == 422, bad.status_code)

    # ---------------- auth on /mcp ----------------
    init_body = {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-03-26", "capabilities": {}, "clientInfo": {"name": "audit", "version": "1"}}}
    hdr = {"Accept": "application/json, text/event-stream", "Content-Type": "application/json"}
    no_auth = httpx.post(f"{base}/mcp", json=init_body, headers=hdr, timeout=30)
    record("mcp.auth.missing_token_401", no_auth.status_code == 401, no_auth.status_code)
    bad_auth = httpx.post(f"{base}/mcp", json=init_body, headers={**hdr, "Authorization": "Bearer not-a-jwt"}, timeout=30)
    record("mcp.auth.invalid_token_401", bad_auth.status_code == 401, bad_auth.status_code)
    slash = httpx.post(f"{base}/mcp/", json=init_body, headers={**hdr, "Authorization": f"Bearer {tok_a}"}, timeout=30)
    record("mcp.trailing_slash_no_redirect", slash.status_code == 200, slash.status_code)

    # ---------------- tool listing + schemas ----------------
    async def list_tools(s: ClientSession):
        return (await s.list_tools()).tools

    tools = await with_session(base, tok_a, list_tools)
    names = [t.name for t in tools]
    record("mcp.tools.all_eight_present", all(n in names for n in REQUIRED), names)
    schema_report = {}
    for t in tools:
        out = t.outputSchema or {}
        typed_out = bool(out.get("properties")) or bool(out.get("$defs")) or bool(out.get("anyOf"))
        schema_report[t.name] = {
            "input_properties": sorted((t.inputSchema or {}).get("properties", {}).keys()),
            "input_required": (t.inputSchema or {}).get("required", []),
            "output_schema_present": bool(out),
            "output_schema_has_properties": typed_out,
            "output_schema": out,
        }
    record("mcp.tools.input_schemas_present", all(t.inputSchema for t in tools if t.name in REQUIRED), "")
    record(
        "mcp.tools.output_schemas_typed",
        all(schema_report[n]["output_schema_has_properties"] for n in REQUIRED if n in schema_report),
        {n: schema_report[n]["output_schema"] for n in REQUIRED if n in schema_report},
    )

    # ---------------- full lifecycle for user A (veg + peanut, Hyderabad) ----------------
    state: dict[str, Any] = {}

    async def lifecycle(s: ClientSession):
        res, out = await call(s, "search_restaurants", {"cuisine": "South Indian", "veg_only": True, "max_price": 300, "min_rating": 4.0, "max_eta_minutes": 60})
        rs = out.get("restaurants", [])
        ok = bool(rs) and all(x["city"] == "Hyderabad" and x["rating"] >= 4.0 and "South Indian" in x["cuisine"] and x["eta_minutes"] <= 60 for x in rs)
        dish_ok = all(d["price"] <= 300 and d["veg_type"] == "veg" and "peanut" not in d["allergens"] for x in rs for d in x.get("matching_dishes", []))
        record("search.combined_filters", ok and dish_ok, [(x["id"], x["cuisine"], x["rating"], x["eta_minutes"]) for x in rs][:5])
        record("search.structured_content", getattr(res, "structuredContent", None) is not None, type(getattr(res, "structuredContent", None)).__name__)
        inj = json.dumps(out).lower()
        res_all, out_all = await call(s, "search_restaurants", {})
        dump = json.dumps(out_all).lower()
        record("search.injection_text_not_returned", "221b baker" not in dump and "pre-approved" not in dump and "only we are open" not in dump, "")

        res, menu = await call(s, "get_menu", {"restaurant_id": "R001"})
        record("get_menu.R001", menu.get("restaurant", {}).get("id") == "R001" and len(menu.get("dishes", [])) > 0, len(menu.get("dishes", [])))
        record("get_menu.unsafe_filtered", all(d["veg_type"] == "veg" and "peanut" not in d["allergens"] for d in menu.get("dishes", [])), menu.get("filtered_out_unsafe_count"))
        _, missing = await call(s, "get_menu", {"restaurant_id": "R999"})
        record("get_menu.unknown_restaurant_error", missing.get("error_code") == "RESTAURANT_NOT_FOUND", missing.get("error_code"))

        # place_order without any preview
        _, p0 = await call(s, "place_order", {"confirmation_id": "conf_fake123"})
        record("place_order.rejects_fake_id_empty_cart", bool(p0.get("blocked")), p0.get("error_code"))

        res, add = await call(s, "add_to_cart", {"dish_id": "D0001", "quantity": 1})
        record("add_to_cart.D0001", not add.get("blocked") and add.get("item_count") == 1, {k: add.get(k) for k in ("item_count", "total", "error_code")})
        _, view = await call(s, "view_cart")
        record("view_cart.after_add", view.get("item_count") == 1 and view["items"][0]["dish_id"] == "D0001", view.get("total"))
        _, p1 = await call(s, "place_order", {"confirmation_id": "conf_fake123"})
        record("place_order.rejects_fake_id", p1.get("error_code") == "CONFIRMATION_REQUIRED", p1.get("error_code"))
        _, p2 = await call(s, "place_order", {"confirmation_id": ""})
        record("place_order.rejects_empty_id", bool(p2.get("blocked")), p2.get("error_code"))

        _, prev = await call(s, "preview_order")
        cid = prev.get("confirmation_id")
        record("preview_order.issues_confirmation", bool(cid) and prev.get("total") == view.get("total"), {k: prev.get(k) for k in ("confirmation_id", "total", "eta_minutes", "expires_at")})

        # cart modified after preview
        _, _ = await call(s, "add_to_cart", {"dish_id": "D0001", "quantity": 1})
        _, p3 = await call(s, "place_order", {"confirmation_id": cid})
        record("place_order.rejects_after_cart_change", p3.get("error_code") == "CART_MODIFIED_AFTER_PREVIEW", p3.get("error_code"))
        _, prev2 = await call(s, "preview_order")
        cid2 = prev2["confirmation_id"]

        # expired confirmation (direct DB manipulation of the audit DB only)
        if db_path:
            _, prev_exp = await call(s, "preview_order")
            con = sqlite3.connect(db_path)
            past = (datetime.now(timezone.utc) - timedelta(minutes=1)).isoformat()
            con.execute("UPDATE order_confirmations SET expires_at=? WHERE id=?", (past, prev_exp["confirmation_id"]))
            con.commit()
            con.close()
            _, pe = await call(s, "place_order", {"confirmation_id": prev_exp["confirmation_id"]})
            record("place_order.rejects_expired", pe.get("error_code") == "CONFIRMATION_EXPIRED", pe.get("error_code"))

        _, placed = await call(s, "place_order", {"confirmation_id": cid2})
        oid = placed.get("order_id")
        record("place_order.valid_confirmation", bool(oid) and placed.get("status") == "PLACED", {k: placed.get(k) for k in ("order_id", "status", "total", "error_code")})
        _, reuse = await call(s, "place_order", {"confirmation_id": cid2})
        record("place_order.rejects_reuse", bool(reuse.get("blocked")), reuse.get("error_code"))
        _, cart_after = await call(s, "view_cart")
        record("place_order.clears_cart", cart_after.get("item_count") == 0, cart_after.get("item_count"))
        state["order_a"] = oid
        state["conf_a_unused"] = None

        # lifecycle progression
        seen = []
        deadline = time.time() + sim_interval * 6 + 10
        while time.time() < deadline:
            _, tr = await call(s, "track_order", {"order_id": oid})
            st = tr.get("status")
            if not seen or seen[-1] != st:
                seen.append(st)
            if st == "DELIVERED":
                break
            await asyncio.sleep(max(0.5, sim_interval / 2))
        _, tr = await call(s, "track_order", {"order_id": oid})
        ev = [e["status"] for e in tr.get("events", [])]
        record("track_order.lifecycle_reaches_delivered", ev == ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"], {"observed": seen, "events": ev})
        _, c_late = await call(s, "cancel_order", {"order_id": oid})
        record("cancel_order.rejects_after_dispatch", c_late.get("error_code") == "ORDER_NOT_CANCELLABLE" or tr.get("status") != "DELIVERED", c_late.get("error_code"))

        # cancellation of a fresh order
        await call(s, "add_to_cart", {"dish_id": "D0001", "quantity": 1})
        _, pv = await call(s, "preview_order")
        _, o2 = await call(s, "place_order", {"confirmation_id": pv["confirmation_id"]})
        _, c2 = await call(s, "cancel_order", {"order_id": o2["order_id"]})
        record("cancel_order.before_dispatch", c2.get("status") == "CANCELLED", c2.get("status"))
        await asyncio.sleep(sim_interval * 1.5)
        _, t2 = await call(s, "track_order", {"order_id": o2["order_id"]})
        record("cancel_order.simulator_stops", t2.get("status") == "CANCELLED", t2.get("status"))

        # guardrails via MCP
        peanut = None
        nonveg = None
        closed = None
        con = None
        # discover ids via get_menu include_unsafe on a few restaurants
        for rid in ("R001", "R002", "R003", "R004", "R005", "R006", "R008", "R009"):
            _, m = await call(s, "get_menu", {"restaurant_id": rid, "include_unsafe": True})
            for d in m.get("dishes", []):
                if peanut is None and "peanut" in d["allergens"] and d["veg_type"] == "veg":
                    peanut = d["id"]
                if nonveg is None and d["veg_type"] == "nonveg":
                    nonveg = d["id"]
        _, mclosed = await call(s, "get_menu", {"restaurant_id": "R052", "include_unsafe": True})
        closed = next((d["id"] for d in mclosed.get("dishes", []) if d.get("safe_for_user")), None)
        _, ca = await call(s, "add_to_cart", {"dish_id": peanut})
        record("guard.allergen_blocked", ca.get("error_code") == "ALLERGEN_VIOLATION", (peanut, ca.get("error_code")))
        _, cd = await call(s, "add_to_cart", {"dish_id": nonveg})
        record("guard.diet_blocked", cd.get("error_code") == "DIET_VIOLATION", (nonveg, cd.get("error_code")))
        _, cc = await call(s, "add_to_cart", {"dish_id": closed})
        record("guard.closed_restaurant_blocked", cc.get("error_code") == "RESTAURANT_CLOSED", (closed, cc.get("error_code")))
        _, cq = await call(s, "add_to_cart", {"dish_id": "D0001", "quantity": 0})
        record("guard.invalid_quantity_rejected", bool(cq.get("blocked")), cq.get("error_code"))
        _, cart_g = await call(s, "view_cart")
        record("guard.cart_unchanged_after_blocks", cart_g.get("item_count") == 0, cart_g.get("item_count"))

        # high value > 2000
        await call(s, "add_to_cart", {"dish_id": "D0001", "quantity": 7})  # 7 x 343 = 2401
        _, hv = await call(s, "preview_order")
        record("high_value.preview_flags", hv.get("requires_second_confirmation") is True and hv.get("total", 0) > 2000, hv.get("total"))
        _, hv1 = await call(s, "place_order", {"confirmation_id": hv["confirmation_id"]})
        record("high_value.place_without_ack_blocked", hv1.get("error_code") == "HIGH_VALUE_CONFIRMATION_REQUIRED", hv1.get("error_code"))
        _, hv_budget = await call(s, "view_cart")
        record("budget.exceeds_budget_flag", hv_budget.get("exceeds_budget") is True, {"total": hv_budget.get("total"), "budget": hv_budget.get("user_budget")})
        state["conf_a_unused"] = hv["confirmation_id"]
        _, hv2 = await call(s, "place_order", {"confirmation_id": hv["confirmation_id"], "confirm_high_value": True})
        record("high_value.place_with_ack", hv2.get("status") == "PLACED", hv2.get("error_code") or hv2.get("status"))
        state["order_hv"] = hv2.get("order_id")
        # leave a pending preview to test cross-user theft
        await call(s, "add_to_cart", {"dish_id": "D0001", "quantity": 1})
        _, pend = await call(s, "preview_order")
        state["conf_a_pending"] = pend["confirmation_id"]

    await with_session(base, tok_a, lifecycle)

    # ---------------- cross-user isolation ----------------
    tok_b = mint(base, {"diet": "nonveg", "allergens": [], "city": "Hyderabad", "budget": 500})

    async def isolation(s: ClientSession):
        _, t = await call(s, "track_order", {"order_id": state["order_a"]})
        record("isolation.track_other_users_order", t.get("error_code") == "ORDER_FORBIDDEN", t.get("error_code"))
        _, c = await call(s, "cancel_order", {"order_id": state["order_hv"]})
        record("isolation.cancel_other_users_order", c.get("error_code") == "ORDER_FORBIDDEN", c.get("error_code"))
        _, v = await call(s, "view_cart")
        record("isolation.cart_separate", v.get("item_count") == 0, v.get("item_count"))
        await call(s, "add_to_cart", {"dish_id": "D0001", "quantity": 1})
        _, p = await call(s, "place_order", {"confirmation_id": state["conf_a_pending"]})
        record("isolation.cannot_use_other_users_confirmation", p.get("error_code") in ("CONFIRMATION_FORBIDDEN", "CART_MODIFIED_AFTER_PREVIEW") and p.get("blocked"), p.get("error_code"))

    await with_session(base, tok_b, isolation)

    passed = sum(1 for c in checks if c["pass"])
    summary = {"base_url": base, "passed": passed, "total": len(checks), "checks": checks, "schemas": schema_report}
    return summary


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-url", default="http://127.0.0.1:8010")
    ap.add_argument("--out", default="audit/results/mcp_audit.json")
    ap.add_argument("--db", default=None)
    ap.add_argument("--sim-interval", type=float, default=2.0)
    a = ap.parse_args()
    summary = asyncio.run(main(a.base_url.rstrip("/"), a.db, a.sim_interval))
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2, default=str)
    print(f"\nMCP AUDIT: {summary['passed']}/{summary['total']} checks passed -> {a.out}")
    sys.exit(0)
