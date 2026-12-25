"""Module 02 performance benchmark: DB/backend/HTTP median and P95 with sample counts."""
from __future__ import annotations

import json
import os
import statistics
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(ROOT))

tmp_db = Path(tempfile.gettempdir()) / "twiggy_m02_bench.db"
if tmp_db.exists():
    tmp_db.unlink()
os.environ["DATABASE_URL"] = f"sqlite:///{tmp_db}"
os.environ["DATA_DIR"] = str(ROOT / "data")
os.environ["GROQ_API_KEY"] = ""
os.environ["NEMOTRON_API_KEY"] = ""
os.environ["GEMINI_API_KEY"] = ""
os.environ["OPENAI_API_KEY"] = ""
os.environ["JWT_SECRET"] = "bench-secret-twiggy-genie-2026-hmac-sha256-long-key"

from fastapi.testclient import TestClient  # noqa: E402
from backend.app.database import Base, SessionLocal, engine  # noqa: E402
from backend.app.discovery.restaurants import compare_restaurants, discover_restaurants  # noqa: E402
from backend.app.main import create_app  # noqa: E402
from backend.app.models import User  # noqa: E402
from backend.app.seed import seed_database  # noqa: E402


def pct(vals: list[float], p: float) -> float:
    s = sorted(vals)
    k = max(0, min(len(s) - 1, int(round((p / 100.0) * (len(s) - 1)))))
    return round(s[k], 2)


def summarize(vals: list[float]) -> dict:
    return {
        "n": len(vals),
        "median_ms": round(statistics.median(vals), 2),
        "p95_ms": pct(vals, 95),
        "min_ms": round(min(vals), 2),
        "max_ms": round(max(vals), 2),
    }


Base.metadata.create_all(bind=engine)
with SessionLocal() as db:
    seed_database(db)

app = create_app()
N = 25
report = {}

with TestClient(app) as client:
    tok = client.post(
        "/api/eval/token",
        json={"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500, "name": "Bench"},
    ).json()["token"]
    headers = {"Authorization": f"Bearer {tok}"}
    me = client.get("/api/auth/me", headers=headers).json()

    # Warmup
    client.post("/api/discovery/restaurants", headers=headers, json={"query": "Masala Dosa"})

    with SessionLocal() as db:
        user = db.get(User, me["id"])
        svc_times = []
        for _ in range(N):
            t0 = time.perf_counter()
            out = discover_restaurants(db, user, query="Masala Dosa", mode="food", persist=False)
            svc_times.append((time.perf_counter() - t0) * 1000)
        report["discover_service_no_persist"] = summarize(svc_times)
        report["db_queries_per_search"] = out["stats"]["db_queries"]
        report["results_count"] = out["total_matches"]

    http_search = []
    http_sort = []
    http_compare = []
    rs_id = None
    for i in range(N):
        t0 = time.perf_counter()
        r = client.post("/api/discovery/restaurants", headers=headers, json={"query": "Masala Dosa", "sort": "recommended"})
        assert r.status_code == 200
        http_search.append((time.perf_counter() - t0) * 1000)
        rs_id = r.json()["result_set_id"]

    for mode in ("cheapest", "fastest", "highest_rated", "nearest", "recommended") * 5:
        t0 = time.perf_counter()
        r = client.patch(f"/api/discovery/results/{rs_id}", headers=headers, json={"sort": mode})
        assert r.status_code == 200
        http_sort.append((time.perf_counter() - t0) * 1000)

    for _ in range(N):
        t0 = time.perf_counter()
        r = client.post("/api/discovery/compare", headers=headers, json={"result_set_id": rs_id, "indices": [1, 2]})
        assert r.status_code == 200
        http_compare.append((time.perf_counter() - t0) * 1000)

    report["http_post_restaurants"] = summarize(http_search)
    report["http_patch_sort"] = summarize(http_sort)
    report["http_post_compare"] = summarize(http_compare)

engine.dispose()
if tmp_db.exists():
    tmp_db.unlink()

print(json.dumps(report, indent=2))
