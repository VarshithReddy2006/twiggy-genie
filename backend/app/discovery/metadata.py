"""Supplementary food metadata store (read-only, in-memory, non-personalised).

Source of truth for the metadata is the generated artifact `data/food_metadata.json`
(`python scripts/build_food_metadata.py`). If the artifact is missing or was built from a different
taxonomy version or dataset, metadata is rebuilt in memory from the official dataset files with the
same deterministic rules, so the live app never depends on the script having been run.
"""
from __future__ import annotations

import hashlib
import json
import logging
import threading
from pathlib import Path
from typing import Any

from backend.app.config import settings
from backend.app.discovery.taxonomy import TAXONOMY_VERSION, build_dish_metadata

log = logging.getLogger("twiggy.discovery")

DISCOVERY_DATA_DIR = Path(__file__).resolve().parent / "data"
METADATA_PATH = DISCOVERY_DATA_DIR / "food_metadata.json"

_lock = threading.Lock()
_cache: dict[str, dict[str, Any]] | None = None


def dataset_fingerprint(data_dir: Path | None = None) -> str:
    d = data_dir or settings.DATA_DIR
    h = hashlib.sha256()
    for name in ("dishes.json", "restaurants.json"):
        h.update((d / name).read_bytes())
    return h.hexdigest()[:16]


def build_all(data_dir: Path | None = None) -> dict[str, Any]:
    d = data_dir or settings.DATA_DIR
    dishes = json.loads((d / "dishes.json").read_text(encoding="utf-8"))
    restaurants = {r["id"]: r for r in json.loads((d / "restaurants.json").read_text(encoding="utf-8"))}
    items = {
        x["id"]: build_dish_metadata(x, restaurants.get(x["restaurant_id"], {}).get("cuisine", ""))
        for x in sorted(dishes, key=lambda z: z["id"])
    }
    return {
        "metadata_version": TAXONOMY_VERSION,
        "dataset_fingerprint": dataset_fingerprint(d),
        "dish_count": len(items),
        "dishes": items,
    }


def load_metadata() -> dict[str, dict[str, Any]]:
    """dish_id -> metadata. Loaded once per process."""
    global _cache
    if _cache is not None:
        return _cache
    with _lock:
        if _cache is not None:
            return _cache
        data: dict[str, Any] | None = None
        try:
            if METADATA_PATH.exists():
                data = json.loads(METADATA_PATH.read_text(encoding="utf-8"))
                if data.get("metadata_version") != TAXONOMY_VERSION or data.get("dataset_fingerprint") != dataset_fingerprint():
                    log.warning("food_metadata.json is stale; rebuilding in memory (run scripts/build_food_metadata.py)")
                    data = None
        except Exception as exc:  # corrupt file must not break the app
            log.warning("food_metadata.json unreadable (%s); rebuilding in memory", exc)
            data = None
        if data is None:
            data = build_all()
        _cache = data["dishes"]
        return _cache


def reset_cache() -> None:
    global _cache
    with _lock:
        _cache = None
