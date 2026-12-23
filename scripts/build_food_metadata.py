"""Build supplementary food metadata and a dataset analysis report (Module 01).

Reads the official dataset (data/dishes.json, data/restaurants.json) read-only and writes:
  backend/app/discovery/data/food_metadata.json      (runtime artifact, deterministic)
  docs/modules/module-01/evidence/dataset_analysis.json   (analysis + coverage report)

Idempotent: running it twice produces byte-identical files.
Usage: python scripts/build_food_metadata.py [--check]
  --check  exit 1 if the committed artifact differs from a fresh build (CI drift check)
"""
from __future__ import annotations

import argparse
import collections
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from backend.app.discovery.metadata import METADATA_PATH, build_all  # noqa: E402
from backend.app.discovery.taxonomy import CATEGORIES, IMAGE_QUERY_HINTS, MEAL_SLOTS, base_name  # noqa: E402

DATA = ROOT / "data"
REPORT_PATH = ROOT / "docs" / "modules" / "module-01" / "evidence" / "dataset_analysis.json"
IMAGE_FIELD_NAMES = ("image", "image_url", "img", "photo", "thumbnail")
BEVERAGE_WORDS = ("tea", "chai", "coffee", "lassi", "juice", "shake", "soda", "lime", "buttermilk", "water")


def dump(obj) -> str:
    return json.dumps(obj, indent=2, ensure_ascii=False, sort_keys=True) + "\n"


def dump_artifact(meta: dict) -> str:
    """Compact but diff-friendly: one dish per line."""
    head = {k: v for k, v in meta.items() if k != "dishes"}
    lines = [json.dumps(head, ensure_ascii=False, sort_keys=True)[:-1] + ', "dishes": {']
    rows = [
        f"  {json.dumps(k)}: {json.dumps(v, ensure_ascii=False, sort_keys=True, separators=(',', ':'))}"
        for k, v in sorted(meta["dishes"].items())
    ]
    return "\n".join(lines) + "\n" + ",\n".join(rows) + "\n}}\n"


def analyse(meta: dict) -> dict:
    dishes = json.loads((DATA / "dishes.json").read_text(encoding="utf-8"))
    restaurants = {r["id"]: r for r in json.loads((DATA / "restaurants.json").read_text(encoding="utf-8"))}
    names = collections.Counter(d["name"] for d in dishes)
    norm = collections.Counter(meta["dishes"][d["id"]]["normalized_name"] for d in dishes)
    cats = collections.Counter(meta["dishes"][d["id"]]["food_category"] for d in dishes)
    img = collections.Counter(meta["dishes"][d["id"]]["image_category"] for d in dishes)
    slot_counts = {s: sum(1 for d in dishes if s in meta["dishes"][d["id"]]["meal_slots"]) for s in MEAL_SLOTS}
    by_city = collections.Counter(restaurants[d["restaurant_id"]]["city"] for d in dishes)
    open_by_city = collections.Counter(
        restaurants[d["restaurant_id"]]["city"] for d in dishes if restaurants[d["restaurant_id"]]["is_open"]
    )
    cat_by_city = {
        c: dict(sorted(collections.Counter(meta["dishes"][d["id"]]["food_category"] for d in dishes if restaurants[d["restaurant_id"]]["city"] == c).items()))
        for c in sorted(by_city)
    }
    veg_types_per_image = collections.defaultdict(set)
    for d in dishes:
        veg_types_per_image[meta["dishes"][d["id"]]["image_category"]].add(d["veg_type"])
    mixed = {k: sorted(v) for k, v in veg_types_per_image.items() if len(v) > 1}
    unclassified = sorted({d["name"] for d in dishes if meta["dishes"][d["id"]]["food_category"] == "other"})
    beverages = sorted({base_name(d["name"]) for d in dishes if any(w in d["name"].lower().split() for w in BEVERAGE_WORDS)})
    image_fields = sorted({k for d in dishes for k in d if k.lower() in IMAGE_FIELD_NAMES})
    return {
        "metadata_version": meta["metadata_version"],
        "dataset_fingerprint": meta["dataset_fingerprint"],
        "dishes_total": len(dishes),
        "restaurants_total": len(restaurants),
        "unique_dish_names": len(names),
        "duplicate_dish_names": sum(1 for _, n in names.items() if n > 1),
        "dishes_sharing_a_name": sum(n for _, n in names.items() if n > 1),
        "unique_normalized_names": len(norm),
        "food_categories_used": len(cats),
        "food_categories": dict(sorted(cats.items())),
        "image_categories": len(img),
        "image_category_counts": dict(sorted(img.items())),
        "image_categories_without_query_hint": sorted(k for k in img if k not in IMAGE_QUERY_HINTS and k != "generic"),
        "image_categories_with_mixed_veg_type": mixed,
        "dishes_by_city": dict(sorted(by_city.items())),
        "dishes_in_open_restaurants_by_city": dict(sorted(open_by_city.items())),
        "food_categories_by_city": cat_by_city,
        "meal_slot_compatible_dishes": slot_counts,
        "veg_type": dict(sorted(collections.Counter(d["veg_type"] for d in dishes).items())),
        "vegetarian_dishes": sum(1 for d in dishes if d["veg_type"] == "veg"),
        "non_vegetarian_dishes": sum(1 for d in dishes if d["veg_type"] == "nonveg"),
        "egg_dishes": sum(1 for d in dishes if d["veg_type"] == "egg"),
        "jain_friendly_dishes": sum(1 for d in dishes if d.get("jain_friendly")),
        "beverage_dishes": beverages,
        "beverage_note": "The dataset contains no beverages; tea/coffee suggestions are therefore never shown.",
        "existing_image_fields": image_fields,
        "classification_coverage_pct": round(100 * (len(dishes) - cats.get("other", 0)) / len(dishes), 2),
        "unclassified_dish_names": unclassified,
        "taxonomy_categories_defined": len(CATEGORIES),
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args()
    meta = build_all(DATA)
    artifact = dump_artifact(meta)
    assert json.loads(artifact) == meta  # the compact writer must round-trip exactly
    if a.check:
        current = METADATA_PATH.read_text(encoding="utf-8") if METADATA_PATH.exists() else ""
        if current != artifact:
            print("food_metadata.json is out of date: run python scripts/build_food_metadata.py")
            return 1
        print("food_metadata.json is up to date")
        return 0
    METADATA_PATH.parent.mkdir(parents=True, exist_ok=True)
    METADATA_PATH.write_text(artifact, encoding="utf-8")
    report = analyse(meta)
    REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    REPORT_PATH.write_text(dump(report), encoding="utf-8")
    print(json.dumps({k: report[k] for k in (
        "dishes_total", "unique_dish_names", "unique_normalized_names", "food_categories_used", "image_categories",
        "classification_coverage_pct", "vegetarian_dishes", "non_vegetarian_dishes", "egg_dishes", "jain_friendly_dishes",
        "meal_slot_compatible_dishes", "image_categories_with_mixed_veg_type", "unclassified_dish_names", "existing_image_fields",
    )}, indent=2))
    print(f"wrote {METADATA_PATH.relative_to(ROOT)} and {REPORT_PATH.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
