"""Quick manual smoke check of the discovery API against a running server.

Usage: python docs/modules/module-01/tools/smoke_discovery.py http://127.0.0.1:8011 [diet] [city] [allergen ...]
"""
from __future__ import annotations

import json
import sys

import httpx

base = sys.argv[1].rstrip("/")
diet = sys.argv[2] if len(sys.argv) > 2 else "veg"
city = sys.argv[3] if len(sys.argv) > 3 else "Hyderabad"
allergens = sys.argv[4:]
tok = httpx.post(f"{base}/api/eval/token", json={"diet": diet, "allergens": allergens, "city": city, "budget": 400, "name": "Varshith Reddy"}).json()["token"]
h = {"Authorization": f"Bearer {tok}"}
for action in (None, "spicy", "budget", "quick", "surprise"):
    r = httpx.get(f"{base}/api/discovery/home", params={"action": action} if action else {}, headers=h, timeout=30)
    d = r.json()
    print(f"== action={action} status={r.status_code} ms={d.get('generated_ms')} greeting={d.get('greeting')!r} subtitle={d.get('subtitle')!r}")
    print("   context:", json.dumps(d.get("context"), ensure_ascii=False))
    for s in d.get("suggestions", []):
        print(f"   {s['category']:15s} {s['dish_name']:32s} {s['restaurant_name']:22s} ₹{s['item_price']}+{s['delivery_fee']}=₹{s['estimated_total']} {s['eta_minutes']}m n={s['restaurant_count']} from₹{s['starting_price']} {s['diet']} img={s['image']['image_type']} | {s['reasons']}")
    if d.get("empty_reason"):
        print("   EMPTY:", d["empty_reason"])
first = httpx.get(f"{base}/api/discovery/home", headers=h).json()["suggestions"][0]
e = httpx.post(f"{base}/api/discovery/explore", json={"category": first["category"], "dish_id": first["dish_id"]}, headers=h, timeout=30).json()
print("== explore", first["category"])
print(e["reply"])
print("cart after explore:", httpx.get(f"{base}/api/cart", headers=h).json()["item_count"])
