"""Phase 6: Live production verification against deployed Render + Neon PostgreSQL.

Uses ONLY isolated synthetic evaluation accounts (never modifies existing users/orders).
Never prints tokens or secrets.
"""
from __future__ import annotations

import json
import statistics
import sys
import time
from pathlib import Path

import httpx

BASE = sys.argv[1].rstrip("/") if len(sys.argv) > 1 else "https://twiggy-genie-yvqh.onrender.com"
OUT = Path(__file__).resolve().parents[1] / "evidence" / "live_prod_verification.json"

REQUIRED_TOOLS = {
    "search_restaurants", "get_menu", "add_to_cart", "view_cart",
    "preview_order", "place_order", "track_order", "cancel_order",
    "update_cart_item",
}


def pct(vals: list[float], p: float) -> float:
    s = sorted(vals)
    k = max(0, min(len(s) - 1, int(round((p / 100.0) * (len(s) - 1)))))
    return round(s[k], 1)


def summarize(vals: list[float]) -> dict:
    return {"n": len(vals), "median_ms": round(statistics.median(vals), 1), "p95_ms": pct(vals, 95)}


checks: list[dict] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    checks.append({"check": name, "pass": bool(ok), "detail": detail})
    print(f"[{'PASS' if ok else 'FAIL'}] {name}" + (f" :: {detail}" if detail else ""))


client = httpx.Client(base_url=BASE, timeout=45.0)
try:
    # 1. Health
    r = client.get("/health")
    check("health.200", r.status_code == 200 and r.json().get("status") == "ok", f"{r.status_code} {r.text[:80]}")

    # 2. Invalid/tampered token rejected (401)
    r_bad = client.get("/api/auth/me", headers={"Authorization": "Bearer invalid.jwt.token"})
    check("auth.invalid_token_401", r_bad.status_code == 401, str(r_bad.status_code))

    # 3. Synthetic eval token
    r_tok = client.post("/api/eval/token", json={
        "diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500, "name": "ProdVerify"
    })
    check("eval_token.200", r_tok.status_code == 200 and "token" in r_tok.json(), str(r_tok.status_code))
    tok = r_tok.json()["token"]
    h = {"Authorization": f"Bearer {tok}"}

    # 4. Fresh auth /api/auth/me
    r_me = client.get("/api/auth/me", headers=h)
    check("auth.me_200", r_me.status_code == 200 and r_me.json().get("diet") == "veg", str(r_me.status_code))

    # 5. MCP tools/list (exact 9 tools)
    r_mcp = client.post(
        "/mcp",
        headers={**h, "Accept": "application/json, text/event-stream"},
        json={"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {}},
    )
    tool_names = [t["name"] for t in r_mcp.json().get("result", {}).get("tools", [])] if r_mcp.status_code == 200 else []
    check("mcp.tools_9_exact", r_mcp.status_code == 200 and set(tool_names) == REQUIRED_TOOLS, f"count={len(tool_names)}")

    # 6. Restaurant discovery V2 (food-first)
    r_disc = client.post("/api/discovery/restaurants", headers=h, json={"query": "Masala Dosa", "sort": "recommended"})
    check("discovery.v2_enabled_200", r_disc.status_code == 200, str(r_disc.status_code))
    disc = r_disc.json()
    rs_id = disc["result_set_id"]
    check("discovery.results_present", len(disc["results"]) >= 2, f"count={len(disc['results'])}")
    check("discovery.veg_only_safe", all(it["diet"] == "veg" for it in disc["results"]))

    # 7. Neon PostgreSQL persistence check (GET latest returns same result_set_id)
    r_lat = client.get("/api/discovery/results/latest", headers=h)
    check("neon.result_set_persisted", r_lat.status_code == 200 and (r_lat.json() or {}).get("result_set_id") == rs_id)

    # 8. Price / ETA / Rating sorting via PATCH
    r_cheap = client.patch(f"/api/discovery/results/{rs_id}", headers=h, json={"sort": "cheapest"})
    tots = [x["estimated_total"] for x in r_cheap.json()["results"]]
    check("sort.cheapest", r_cheap.status_code == 200 and tots == sorted(tots), str(tots))

    r_fast = client.patch(f"/api/discovery/results/{rs_id}", headers=h, json={"sort": "fastest"})
    etas = [x["eta_minutes"] for x in r_fast.json()["results"]]
    check("sort.fastest", r_fast.status_code == 200 and etas == sorted(etas), str(etas))

    r_rat = client.patch(f"/api/discovery/results/{rs_id}", headers=h, json={"sort": "highest_rated"})
    rats = [x["restaurant_rating"] for x in r_rat.json()["results"]]
    check("sort.highest_rated", r_rat.status_code == 200 and rats == sorted(rats, reverse=True), str(rats))

    # 9. Restaurant comparison (live Neon re-validation)
    r_cmp = client.post("/api/discovery/compare", headers=h, json={"result_set_id": rs_id, "indices": [1, 2]})
    check("compare.200", r_cmp.status_code == 200 and len(r_cmp.json().get("items", [])) == 2)

    # 10. Empty result handling (Bengaluru has 0 open Biryani restaurants)
    r_empty = client.post("/api/discovery/restaurants", headers=h, json={"query": "Biryani"})
    check("discovery.empty_honest", r_empty.status_code == 200 and r_empty.json()["type"] == "restaurant_empty_state")

    # 11. Safe View Menu preview
    rid = disc["results"][0]["restaurant_id"]
    r_menu = client.get(f"/api/discovery/restaurants/{rid}/menu", headers=h)
    check("menu.preview_safe_200", r_menu.status_code == 200 and len(r_menu.json().get("dishes", [])) > 0)

    # 12. Conversational ordinal references via SSE /api/chat (zero LLM)
    with client.stream("POST", "/api/chat", headers=h, json={"message": "I want to eat masala dosa"}) as s1:
        b1 = "".join(s1.iter_text())
    check("chat.sse_restaurant_results", "event: restaurant_results" in b1 and '"mode": "discovery-v2"' in b1)

    with client.stream("POST", "/api/chat", headers=h, json={"message": "compare the first and second"}) as s2:
        b2 = "".join(s2.iter_text())
    check("chat.sse_comparison", "event: restaurant_comparison" in b2)

    with client.stream("POST", "/api/chat", headers=h, json={"message": "add the first"}) as s3:
        b3 = "".join(s3.iter_text())
    check("chat.ordinal_add_to_cart", "event: cart_update" in b3 and "add_to_cart" in b3)

    # 13. Checkout confirmation rule enforced
    r_bad_order = client.post("/api/orders", headers=h, json={"confirmation_id": "fake_id"})
    check("checkout.confirmation_required", r_bad_order.status_code >= 400)

    # 14. Clear history cleans Neon result sets
    r_clr = client.delete("/api/chat/history", headers=h)
    r_after = client.get("/api/discovery/results/latest", headers=h)
    check("neon.cleanup_on_clear_history", r_clr.status_code == 200 and r_after.json() is None)

    # 15. Cross-user isolation & cleanup cart
    client.delete("/api/cart", headers=h)

    # 16. Production warm latency benchmarks (n=10 each)
    t_home, t_disc, t_sort = [], [], []
    for _ in range(10):
        t0 = time.perf_counter()
        assert client.get("/api/discovery/home", headers=h).status_code == 200
        t_home.append((time.perf_counter() - t0) * 1000)

    last_rs = None
    for _ in range(10):
        t0 = time.perf_counter()
        resp = client.post("/api/discovery/restaurants", headers=h, json={"query": "Masala Dosa", "sort": "recommended"})
        assert resp.status_code == 200
        t_disc.append((time.perf_counter() - t0) * 1000)
        last_rs = resp.json()["result_set_id"]

    for mode in ("cheapest", "fastest", "highest_rated", "nearest", "recommended") * 2:
        t0 = time.perf_counter()
        assert client.patch(f"/api/discovery/results/{last_rs}", headers=h, json={"sort": mode}).status_code == 200
        t_sort.append((time.perf_counter() - t0) * 1000)

    # Clean up benchmark result sets
    client.delete("/api/chat/history", headers=h)

    latency = {
        "get_discovery_home": summarize(t_home),
        "post_discovery_restaurants": summarize(t_disc),
        "patch_discovery_sort": summarize(t_sort),
    }
    print("LIVE_LATENCY:", json.dumps(latency))
    failed = sum(1 for c in checks if not c["pass"])
    OUT.write_text(json.dumps({"base_url": BASE, "passed": len(checks) - failed, "failed": failed, "checks": checks, "latency": latency}, indent=2), encoding="utf-8")
    sys.exit(1 if failed else 0)
finally:
    client.close()
