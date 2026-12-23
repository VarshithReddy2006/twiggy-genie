"""Food image enrichment (Module 01). Run offline / by an operator, never at backend startup.

Supports:
  - Wikimedia Commons (default, no API key required): fetches multiple CC/Public Domain candidates
    per category, scores relevance/resolution/4:3 fit/diet safety, downloads & optimizes to local
    760x570 WebP (<150 KB target) under frontend/public/food/, and saves full license/creator/source
    metadata to backend/app/discovery/data/image_manifest.json.
  - Pexels (optional, requires PEXELS_API_KEY): hotlinked CDN URLs with attribution.

One search per unique image category (46 in the current dataset). Writes manifest atomically after
every category so interrupted runs resume cleanly.

Usage:
  python scripts/enrich_food_images.py --dry-run
  python scripts/enrich_food_images.py --provider wikimedia --missing-only
  python scripts/enrich_food_images.py --provider wikimedia --category masala-dosa --refresh
  python scripts/enrich_food_images.py --provider wikimedia --pick masala-dosa="File:Masala_Dosa.jpg"
  python scripts/enrich_food_images.py --contact-sheet
  python scripts/enrich_food_images.py --report
"""
from __future__ import annotations

import argparse
import io
import json
import os
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from dotenv import load_dotenv  # noqa: E402

from backend.app.discovery.images import (  # noqa: E402
    MANIFEST_PATH,
    OVERRIDES_PATH,
    ImageCandidate,
    PexelsProvider,
    ProviderError,
    WikimediaCommonsProvider,
    candidate_to_entry,
    judge_candidate,
)
from backend.app.discovery.metadata import build_all  # noqa: E402
from backend.app.discovery.taxonomy import IMAGE_QUERY_HINTS  # noqa: E402

REPORT_PATH = ROOT / "docs" / "modules" / "module-01" / "evidence" / "image_enrichment_report.json"
FOOD_IMG_DIR = ROOT / "frontend" / "public" / "food"
CONTACT_SHEET_PATH = ROOT / "docs" / "modules" / "module-01" / "screenshots" / "contact_sheet.png"
MAX_RETRIES = 3
TARGET_W = 760
TARGET_H = 570
MAX_BYTES = 150 * 1024

# Tailored multi-query fallbacks for regional Indian dishes on Wikimedia Commons.
WIKIMEDIA_QUERIES: dict[str, list[str]] = {
    "aloo-paratha": ["aloo paratha", "indian aloo paratha curd"],
    "bhel-puri": ["bhel puri", "bhelpuri chaat"],
    "butter-chicken": ["butter chicken", "murgh makhani"],
    "chettinad-chicken": ["chettinad chicken", "chicken chettinad"],
    "chicken-kathi-roll": ["chicken kathi roll", "kathi roll", "chicken roll"],
    "chilli-paneer": ["chilli paneer", "chili paneer"],
    "chocolate-brownie": ["chocolate brownie"],
    "chole-bhature": ["chole bhature"],
    "crab-masala": ["crab masala", "crab curry indian"],
    "dabeli": ["kutchi dabeli", "dabeli"],
    "dal-makhani": ["dal makhani"],
    "egg-biryani": ["egg biryani"],
    "egg-fried-rice": ["egg fried rice"],
    "fish-fry": ["indian fish fry", "masala fish fry"],
    "fruit-custard": ["fruit custard"],
    "grilled-chicken-bowl": ["grilled chicken bowl", "grilled chicken rice"],
    "gulab-jamun": ["gulab jamun"],
    "hyderabadi-chicken-biryani": ["hyderabadi chicken biryani", "chicken biryani"],
    "idli-sambar": ["idli sambar"],
    "jeera-rice": ["jeera rice"],
    "kadai-paneer": ["kadai paneer", "kadhai paneer"],
    "kung-pao-chicken": ["kung pao chicken"],
    "lemon-rice": ["lemon rice", "chitranna"],
    "masala-dosa": ["masala dosa"],
    "medu-vada": ["medu vada"],
    "millet-khichdi": ["millet khichdi", "khichdi"],
    "mutton-biryani": ["mutton biryani"],
    "mysore-masala-dosa": ["mysore masala dosa"],
    "paneer-biryani": ["paneer biryani"],
    "paneer-butter-masala": ["paneer butter masala", "paneer makhani"],
    "paneer-tikka-salad": ["paneer tikka salad", "paneer tikka"],
    "pani-puri": ["pani puri", "golgappa"],
    "pav-bhaji": ["pav bhaji"],
    "peanut-chikki": ["peanut chikki", "chikki"],
    "prawn-curry": ["prawn curry", "shrimp curry indian"],
    "quinoa-salad": ["quinoa salad"],
    "rasmalai": ["rasmalai", "ras malai"],
    "rava-upma": ["rava upma", "upma"],
    "rogan-josh": ["rogan josh", "mutton rogan josh"],
    "schezwan-fried-rice": ["schezwan fried rice", "vegetable fried rice"],
    "sprouts-chaat": ["sprouts chaat", "sprouts salad", "moong sprouts"],
    "vada-pav": ["vada pav"],
    "veg-dum-biryani": ["veg biryani", "vegetable biryani"],
    "veg-hakka-noodles": ["hakka noodles", "veg hakka noodles"],
    "veg-manchurian": ["veg manchurian", "gobi manchurian"],
    "veg-thali-coastal": ["indian vegetarian thali", "south indian thali", "veg thali"],
}

# Conflicting variant words to avoid cross-dish mismatch.
EXCLUDE_VARIANT_WORDS: dict[str, tuple[str, ...]] = {
    "paneer-biryani": ("chicken", "mutton", "lamb", "prawn", "fish", "egg", "keema"),
    "veg-dum-biryani": ("chicken", "mutton", "lamb", "prawn", "fish", "egg", "keema"),
    "egg-biryani": ("chicken", "mutton", "lamb", "prawn", "fish", "paneer", "ribs", "rib", "bacon", "pork", "beef", "meat", "seafood"),
    "hyderabadi-chicken-biryani": ("mutton", "prawn", "fish", "veg", "vegetable", "paneer"),
    "mutton-biryani": ("chicken", "prawn", "fish", "veg", "vegetable", "paneer"),
    "schezwan-fried-rice": ("chicken", "egg", "shrimp", "prawn", "pork", "beef", "fish"),
    "egg-fried-rice": ("chicken", "shrimp", "prawn", "pork", "beef", "ribs", "rib", "bacon", "ham", "meat", "mutton", "lamb", "duck", "crab", "fish", "seafood", "sausage"),
    "peanut-chikki": ("laddu", "ladoo"),
    "rasmalai": ("cake", "ice cream", "cheesecake"),
    "lemon-rice": ("gooseberry", "amla", "mango", "coconut", "tamarind"),
    "rava-upma": ("broken rice", "vermicelli", "semiya", "poha"),
    "grilled-chicken-bowl": ("pasta", "sandwich"),
    "veg-hakka-noodles": ("chicken", "egg", "shrimp", "prawn", "pork", "beef", "fish"),
    "veg-manchurian": ("chicken", "egg", "prawn", "fish", "beef", "pork"),
    "butter-chicken": ("paneer", "tofu", "vegan"),
    "paneer-butter-masala": ("chicken", "mutton", "egg"),
    "kadai-paneer": ("chicken", "mutton", "egg"),
    "chilli-paneer": ("chicken", "mutton", "egg"),
    "rogan-josh": ("chicken", "paneer", "veg"),
    "masala-dosa": ("mysore",),
}

# Strict required words per category so unrelated dishes are never picked.
REQUIRED_KEYWORDS: dict[str, list[str]] = {
    "dabeli": ["dabeli"],
    "medu-vada": ["vada", "medu"],
    "vada-pav": ["vada pav", "vadapav"],
    "pav-bhaji": ["pav bhaji", "pavbhaji"],
    "bhel-puri": ["bhel"],
    "pani-puri": ["pani puri", "panipuri", "golgappa", "puchka"],
    "peanut-chikki": ["chikki"],
    "rasmalai": ["rasmalai", "ras malai"],
    "gulab-jamun": ["gulab jamun"],
    "rava-upma": ["upma"],
    "idli-sambar": ["idli"],
    "lemon-rice": ["lemon rice", "chitranna"],
    "jeera-rice": ["jeera rice"],
    "aloo-paratha": ["paratha"],
    "chole-bhature": ["chole", "bhature"],
    "dal-makhani": ["dal makhani", "daal makhani"],
    "rogan-josh": ["rogan josh"],
    "kung-pao-chicken": ["kung pao"],
    "veg-thali-coastal": ["thali"],
    "millet-khichdi": ["khichdi"],
    "sprouts-chaat": ["sprout"],
    "quinoa-salad": ["quinoa"],
    "fruit-custard": ["custard"],
    "chocolate-brownie": ["brownie"],
    "paneer-tikka-salad": ["paneer tikka", "paneer salad"],
    "grilled-chicken-bowl": ["grilled chicken"],
    "veg-manchurian": ["manchurian"],
    "veg-hakka-noodles": ["noodle"],
    "schezwan-fried-rice": ["fried rice"],
    "egg-fried-rice": ["egg fried rice"],
    "egg-biryani": ["egg biryani"],
    "paneer-biryani": ["paneer biryani"],
    "veg-dum-biryani": ["biryani"],
    "mutton-biryani": ["mutton biryani"],
    "hyderabadi-chicken-biryani": ["chicken biryani"],
    "butter-chicken": ["butter chicken", "murgh makhani"],
    "chettinad-chicken": ["chettinad"],
    "chicken-kathi-roll": ["kathi roll", "kati roll", "chicken roll"],
    "chilli-paneer": ["chilli paneer", "chili paneer"],
    "kadai-paneer": ["kadai paneer", "kadhai paneer"],
    "paneer-butter-masala": ["paneer butter masala", "paneer makhani"],
    "masala-dosa": ["masala dosa"],
    "mysore-masala-dosa": ["mysore"],
    "fish-fry": ["fish fry", "fried fish"],
    "prawn-curry": ["prawn", "shrimp"],
    "crab-masala": ["crab"],
}

INDIAN_CUES = ("indian", "hyderabadi", "south indian", "north indian", "kerala", "tamil", "chennai", "mumbai", "mysore", "gujarati", "punjabi", "bengaluru", "chettinad", "kolkata", "delhi", "homemade", "plate", "bowl")


def image_categories(data_dir: Path | None = None) -> dict[str, dict[str, Any]]:
    """image_category -> {veg_type, display_name, food_category, dish_count} from the dataset."""
    meta = build_all(data_dir or ROOT / "data")["dishes"]
    cats: dict[str, dict[str, Any]] = {}
    for m in meta.values():
        c = cats.setdefault(m["image_category"], {"veg_types": set(), "display_name": m["display_name"], "food_category": m["food_category"], "dish_count": 0})
        c["veg_types"].add(m["veg_type"])
        c["dish_count"] += 1
    return {k: {**v, "veg_types": sorted(v["veg_types"])} for k, v in sorted(cats.items())}


def read_manifest(path: Path) -> dict[str, Any]:
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    return {"version": 2, "provider": None, "categories": {}, "failures": {}}


def write_manifest(path: Path, manifest: dict[str, Any]) -> None:
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(manifest, indent=2, ensure_ascii=False, sort_keys=True) + "\n", encoding="utf-8")
    os.replace(tmp, path)


def keywords_for(image_category: str, display_name: str) -> list[str]:
    if image_category in REQUIRED_KEYWORDS:
        return REQUIRED_KEYWORDS[image_category]
    stop = {"veg", "special", "coastal", "with", "and", "the"}
    return [w for w in display_name.lower().replace("(", " ").replace(")", " ").split() if len(w) > 2 and w not in stop]


def score_candidate(c: ImageCandidate, *, category: str, keywords: list[str], status: str) -> float:
    """Higher is better: favors exact dish match, 4:3 framing, high resolution, Indian food cues."""
    score = 0.0
    if status == "ready":
        score += 100.0
    elif status == "needs_review":
        score += 10.0
    title = (c.title or "").lower().replace("_", " ")
    alt = (c.alt or "").lower()
    # Strong bonus for exact dish keyword(s) in filename/title
    title_hits = sum(1 for k in keywords if k in title)
    alt_hits = sum(1 for k in keywords if k in alt)
    score += title_hits * 22.0 + alt_hits * 8.0
    # Prefer landscape framing close to 4:3 (1.333)
    if c.width and c.height:
        ratio = c.width / c.height
        score -= abs(ratio - (4 / 3)) * 25.0
        if ratio < 1.0:
            score -= 18.0
        if c.width >= 1600:
            score += 10.0
        elif c.width >= 1000:
            score += 6.0
        elif c.width >= 760:
            score += 2.0
    # Prefer authentic Indian cues
    combo = f"{title} {alt}"
    if any(w in combo for w in INDIAN_CUES):
        score += 6.0
    # Mild penalty for cluttered/combo titles or camera-dump filenames
    if re.search(r"^(file:)?(img|dsc|pxl|photo|whatsapp)[\s_\-]*\d", title):
        score -= 5.0
    if category not in ("veg-thali-coastal", "chole-bhature", "idli-sambar", "pav-bhaji") and re.search(r"\b(thali|buffet|platter|combo|assorted)\b", combo):
        score -= 10.0
    if c.mime == "image/jpeg":
        score += 2.0
    # Mild preference for newer CC BY-SA 4.0 / CC0 photos (often sharper smartphone/DSLR shots)
    if "4.0" in (c.license or "") or "cc0" in (c.license or "").lower():
        score += 2.0
    return score


def optimize_to_webp(raw_bytes: bytes, dest_path: Path) -> tuple[int, int, int, int, str, str]:
    """Center-crop to 4:3 (zero distortion), resize to <=760x570, encode WebP targeting <150 KB.

    Returns (width, height, byte_size, quality_used, avg_color_hex, modifications_text).
    """
    from PIL import Image, ImageOps

    img = Image.open(io.BytesIO(raw_bytes))
    img = ImageOps.exif_transpose(img)
    if img.mode in ("RGBA", "LA", "P"):
        bg = Image.new("RGB", img.size, (255, 251, 247))
        rgba = img.convert("RGBA")
        bg.paste(rgba, mask=rgba.split()[-1])
        img = bg
    elif img.mode != "RGB":
        img = img.convert("RGB")

    # Center-crop to exact 4:3 preserving aspect ratio (no stretching)
    src_w, src_h = img.size
    target_ratio = TARGET_W / TARGET_H
    src_ratio = src_w / src_h
    if src_ratio > target_ratio:
        new_w = int(round(src_h * target_ratio))
        left = (src_w - new_w) // 2
        img = img.crop((left, 0, left + new_w, src_h))
    elif src_ratio < target_ratio:
        new_h = int(round(src_w / target_ratio))
        top = (src_h - new_h) // 2
        img = img.crop((0, top, src_w, top + new_h))

    # Downscale only (never upscale smaller crops)
    if img.width > TARGET_W or img.height > TARGET_H:
        img = img.resize((TARGET_W, TARGET_H), Image.Resampling.LANCZOS)
    final_w, final_h = img.size

    # Compute average color for smooth skeleton background
    tiny = img.resize((1, 1), Image.Resampling.BOX)
    r, g, b = tiny.getpixel((0, 0))
    avg_hex = f"#{r:02x}{g:02x}{b:02x}"

    # Try q=82 first, then step down to stay below 150 KB while staying in 75-85% range
    best_data = b""
    best_q = 82
    for q in (82, 78, 75):
        buf = io.BytesIO()
        img.save(buf, format="WEBP", quality=q, method=6)
        data = buf.getvalue()
        best_data = data
        best_q = q
        if len(data) <= MAX_BYTES:
            break

    dest_path.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest_path.with_suffix(".tmp")
    tmp.write_bytes(best_data)
    os.replace(tmp, dest_path)

    mods = f"Center-cropped to 4:3, resized to {final_w}x{final_h}px, converted to WebP (q={best_q}, EXIF stripped)"
    return final_w, final_h, len(best_data), best_q, avg_hex, mods


def search_with_retry(fn, sleep=time.sleep):
    delay = 2.0
    for attempt in range(1, MAX_RETRIES + 1):
        try:
            return fn()
        except ProviderError as exc:
            if not exc.retryable or attempt == MAX_RETRIES:
                raise
            sleep(min(30.0, exc.retry_after or delay))
            delay *= 2
    return []


def _save_entry_for_candidate(
    provider,
    c: ImageCandidate,
    *,
    category: str,
    veg_type: str,
    display_name: str,
    status: str,
    reason: str,
    query: str,
    food_dir: Path,
    sleep=time.sleep,
) -> dict[str, Any]:
    if provider.name == "wikimedia":
        # Prefer thumburl (~960px wide); fall back to original if thumb missing.
        raw = search_with_retry(lambda: provider.download_bytes(c.image_url), sleep=sleep)
        out_file = food_dir / f"{category}.webp"
        fw, fh, fsize, _q, avg_hex, mods = optimize_to_webp(raw, out_file)
        c.avg_color = avg_hex
        local_url = f"/food/{category}.webp"
        local_path = f"frontend/public/food/{category}.webp"
        return candidate_to_entry(
            c,
            image_category=category,
            veg_type=veg_type,
            alt_text=f"{display_name} (illustrative photo)",
            status=status,
            reason=reason,
            query=query,
            local_url=local_url,
            local_path=local_path,
            final_width=fw,
            final_height=fh,
            file_size_bytes=fsize,
            modifications=mods,
        )
    return candidate_to_entry(
        c,
        image_category=category,
        veg_type=veg_type,
        alt_text=f"{display_name} (illustrative photo)",
        status=status,
        reason=reason,
        query=query,
    )


def enrich(
    provider,
    *,
    manifest_path: Path = MANIFEST_PATH,
    food_dir: Path = FOOD_IMG_DIR,
    categories: dict[str, dict[str, Any]] | None = None,
    only: str | None = None,
    limit: int | None = None,
    missing_only: bool = False,
    refresh: bool = False,
    dry_run: bool = False,
    picks: dict[str, str] | None = None,
    min_interval: float = 0.8,
    sleep=time.sleep,
    log=print,
) -> dict[str, Any]:
    cats = categories if categories is not None else image_categories()
    manifest = read_manifest(manifest_path)
    manifest.setdefault("categories", {})
    manifest.setdefault("failures", {})
    manifest["version"] = 2
    used_photo_ids = {
        str(v.get("provider_photo_id"))
        for k, v in manifest["categories"].items()
        if isinstance(v, dict) and v.get("provider_photo_id") and k != only and not (picks and k in picks)
    }
    stats = {"requested": 0, "ready": 0, "needs_review": 0, "no_candidate": 0, "failed": 0, "skipped": 0, "queries": []}
    query_cache: dict[str, list[ImageCandidate]] = {}
    done = 0

    for key, info in cats.items():
        if only and key != only:
            continue
        if picks and key not in picks:
            continue
        if len(info["veg_types"]) != 1:
            stats["skipped"] += 1
            log(f"skip {key}: mixed veg types {info['veg_types']}")
            continue
        veg_type = info["veg_types"][0]
        existing = manifest["categories"].get(key)
        if existing and not refresh and not (picks and key in picks):
            if existing.get("status") in ("ready", "verified") or missing_only:
                stats["skipped"] += 1
                continue
        if limit is not None and done >= limit:
            break
        done += 1

        # Explicit operator pick (after contact-sheet review)
        if picks and key in picks:
            title = picks[key]
            stats["queries"].append({"category": key, "pick": title})
            if dry_run:
                log(f"[dry-run] PICK {key}: {title}")
                continue
            try:
                c = search_with_retry(lambda: provider.fetch_file(title), sleep=sleep)
                if c is None:
                    raise ProviderError(f"file not found or disallowed license: {title}", retryable=False)
                kws = keywords_for(key, info["display_name"])
                excl = EXCLUDE_VARIANT_WORDS.get(key, ())
                status, reason = judge_candidate(c, veg_type=veg_type, keywords=kws, exclude_words=excl)
                if status == "rejected" and ("meat/fish" in reason or "egg for an eggless" in reason or "license" in reason):
                    raise ProviderError(f"pick rejected by safety check ({reason}): {title}", retryable=False)
                # Explicit operator selection marks valid visually reviewed picks as 'ready' unless safety-blocked
                final_status = "ready"
                final_reason = f"manually selected & verified from contact sheet ({reason})"
                entry = _save_entry_for_candidate(
                    provider, c, category=key, veg_type=veg_type, display_name=info["display_name"],
                    status=final_status, reason=final_reason, query=f"pick:{title}", food_dir=food_dir, sleep=sleep,
                )
                entry["verified_at"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
                manifest["categories"][key] = entry
                manifest["failures"].pop(key, None)
                manifest["provider"] = provider.name
                manifest["updated_at"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
                write_manifest(manifest_path, manifest)
                stats["ready"] += 1
                used_photo_ids.add(str(c.provider_id))
                log(f"PICKED       {key}: {c.title} ({entry.get('file_size_bytes', 0)//1024} KB, {c.license})")
                sleep(min_interval)
            except Exception as exc:
                stats["failed"] += 1
                manifest["failures"][key] = {"error": str(exc), "at": datetime.now(timezone.utc).isoformat(timespec="seconds")}
                write_manifest(manifest_path, manifest)
                log(f"FAILED PICK  {key}: {exc}")
            continue

        # Multi-query search
        if provider and provider.name == "wikimedia":
            qlist = WIKIMEDIA_QUERIES.get(key, [IMAGE_QUERY_HINTS.get(key, info["display_name"])])
        else:
            qlist = [IMAGE_QUERY_HINTS.get(key, info["display_name"]) + " food"]
        stats["queries"].append({"category": key, "query": qlist[0]})
        if dry_run:
            log(f"[dry-run] {key}: queries={qlist!r} veg_type={veg_type}")
            continue

        kws = keywords_for(key, info["display_name"])
        excl = EXCLUDE_VARIANT_WORDS.get(key, ())
        all_scored: list[tuple[float, ImageCandidate, str, str, str]] = []
        failed_err: Exception | None = None

        # Keep one polite search interval; avoid empty-query transient glitches
        for q in qlist:
            try:
                if q not in query_cache:
                    stats["requested"] += 1
                    res = search_with_retry(lambda q=q: provider.search(q, per_page=20), sleep=sleep)
                    if not res and provider.name == "wikimedia":
                        sleep(1.5)
                        res = search_with_retry(lambda q=q: provider.search(q, per_page=20), sleep=sleep)
                    query_cache[q] = res
                    sleep(min_interval)
                cands = query_cache[q]
            except ProviderError as exc:
                failed_err = exc
                if exc.status in (401, 403):
                    break
                continue
            for c in cands:
                if str(c.provider_id) in used_photo_ids:
                    continue
                status, reason = judge_candidate(c, veg_type=veg_type, keywords=kws, exclude_words=excl)
                if status == "rejected":
                    continue
                # For Wikimedia, require at least a positive keyword match for 'ready'; never auto-pick unrelated pics
                sc = score_candidate(c, category=key, keywords=kws, status=status)
                all_scored.append((sc, c, status, reason, q))
            # If we already have strong 'ready' matches from the primary query, skip fallback query
            if sum(1 for x in all_scored if x[2] == "ready" and x[0] >= 115) >= 2:
                break

        if failed_err and not all_scored:
            stats["failed"] += 1
            manifest["failures"][key] = {"error": str(failed_err), "at": datetime.now(timezone.utc).isoformat(timespec="seconds")}
            write_manifest(manifest_path, manifest)
            log(f"FAILED       {key}: {failed_err}")
            if isinstance(failed_err, ProviderError) and failed_err.status in (401, 403):
                break
            continue

        all_scored.sort(key=lambda x: -x[0])
        chosen = None
        for sc, c, status, reason, used_q in all_scored[:4]:
            # Only download 'ready' automatically unless nothing ready exists (then record as needs_review)
            try:
                entry = _save_entry_for_candidate(
                    provider, c, category=key, veg_type=veg_type, display_name=info["display_name"],
                    status=status, reason=reason, query=used_q, food_dir=food_dir, sleep=sleep,
                )
                chosen = (entry, c, status, sc)
                break
            except Exception as exc:
                log(f"  retry next candidate for {key} ({c.title}): {exc}")
                continue

        if chosen is None:
            stats["no_candidate"] += 1
            manifest["failures"][key] = {"error": "no acceptable licensed candidate", "at": datetime.now(timezone.utc).isoformat(timespec="seconds")}
            log(f"MISSING      {key}: no acceptable candidate")
        else:
            entry, c, status, sc = chosen
            manifest["categories"][key] = entry
            manifest["failures"].pop(key, None)
            stats[status] += 1
            if status == "ready":
                used_photo_ids.add(str(c.provider_id))
            kb = (entry.get("file_size_bytes") or 0) // 1024
            log(f"{status:12s} {key:28s} score={sc:5.1f} {kb:3d}KB {entry.get('license',''):13s} | {c.title or c.source_url}")

        manifest["provider"] = provider.name
        manifest["updated_at"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
        write_manifest(manifest_path, manifest)
        remaining = getattr(provider, "last_rate_remaining", None)
        if remaining is not None and remaining < 5:
            log("rate limit nearly exhausted; stopping (rerun later to resume)")
            break
    return stats


def generate_contact_sheet(
    manifest_path: Path = MANIFEST_PATH,
    food_dir: Path = FOOD_IMG_DIR,
    out_path: Path = CONTACT_SHEET_PATH,
) -> Path:
    """Render all 46 categories in a labeled visual grid for human/visual QA."""
    from PIL import Image, ImageDraw, ImageFont

    cats = image_categories()
    manifest = read_manifest(manifest_path)
    entries = manifest.get("categories") or {}

    keys = sorted(cats)
    cols = 6
    rows = (len(keys) + cols - 1) // cols
    tw, th = 280, 210
    cap_h = 56
    pad = 16
    hdr_h = 58
    W = pad + cols * (tw + pad)
    H = hdr_h + pad + rows * (th + cap_h + pad)

    canvas = Image.new("RGB", (W, H), (255, 251, 247))
    draw = ImageDraw.Draw(canvas)
    try:
        font_b = ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", 14)
        font_s = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 11)
        font_h = ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", 22)
    except Exception:
        font_b = font_s = font_h = ImageFont.load_default()

    ready_n = sum(1 for k in keys if (entries.get(k) or {}).get("status") in ("ready", "verified"))
    review_n = sum(1 for k in keys if (entries.get(k) or {}).get("status") == "needs_review")
    draw.text((pad, 16), f"Twiggy Genie — Module 01 Visual Contact Sheet ({ready_n}/{len(keys)} ready, {review_n} needs_review)", fill=(15, 23, 42), font=font_h)

    diet_colors = {"veg": (5, 150, 105), "egg": (217, 119, 6), "nonveg": (220, 38, 38)}
    for idx, k in enumerate(keys):
        r, c = divmod(idx, cols)
        x = pad + c * (tw + pad)
        y = hdr_h + pad + r * (th + cap_h + pad)
        e = entries.get(k) or {}
        status = e.get("status", "missing")
        vt = cats[k]["veg_types"][0]
        local = food_dir / f"{k}.webp"
        # Card bg
        draw.rectangle([x - 1, y - 1, x + tw + 1, y + th + cap_h + 1], fill=(255, 255, 255), outline=(226, 232, 240))
        if local.exists():
            im = Image.open(local).convert("RGB").resize((tw, th), Image.Resampling.LANCZOS)
            canvas.paste(im, (x, y))
        else:
            draw.rectangle([x, y, x + tw, y + th], fill=(255, 237, 213))
            draw.text((x + 88, y + 96), "MISSING", fill=(194, 65, 12), font=font_b)
        # Status pill top-left
        pill_bg = (5, 150, 105) if status in ("ready", "verified") else ((217, 119, 6) if status == "needs_review" else (220, 38, 38))
        draw.rectangle([x + 6, y + 6, x + 98, y + 24], fill=pill_bg)
        draw.text((x + 11, y + 9), status.upper()[:12], fill=(255, 255, 255), font=font_s)
        # Diet badge top-right
        draw.rectangle([x + tw - 54, y + 6, x + tw - 6, y + 24], fill=diet_colors.get(vt, (71, 85, 105)))
        draw.text((x + tw - 48, y + 9), vt.upper(), fill=(255, 255, 255), font=font_s)
        # Caption
        draw.text((x + 6, y + th + 6), f"{idx + 1}. {k}", fill=(15, 23, 42), font=font_b)
        kb = round((e.get("file_size_bytes") or 0) / 1024, 1)
        lic = (e.get("license") or "n/a")[:16]
        draw.text((x + 6, y + th + 24), f"{e.get('width',0)}x{e.get('height',0)} · {kb} KB · {lic}", fill=(71, 85, 105), font=font_s)
        title_s = (e.get("provider_title") or "").replace("File:", "")[:38]
        draw.text((x + 6, y + th + 39), title_s, fill=(100, 116, 139), font=font_s)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path, format="PNG", optimize=True)
    return out_path


def coverage_report(
    manifest_path: Path = MANIFEST_PATH,
    overrides_path: Path = OVERRIDES_PATH,
    food_dir: Path = FOOD_IMG_DIR,
) -> dict[str, Any]:
    cats = image_categories()
    manifest = read_manifest(manifest_path)
    overrides = json.loads(overrides_path.read_text(encoding="utf-8")) if overrides_path.exists() else {}
    rows = {}
    license_counts: dict[str, int] = {}
    sizes: list[int] = []
    for key, info in cats.items():
        o = (overrides.get("categories") or {}).get(key)
        m = (manifest.get("categories") or {}).get(key)
        entry = o or m
        status = (entry or {}).get("status", "missing")
        lic = (entry or {}).get("license")
        fsize = (entry or {}).get("file_size_bytes")
        local_exists = (food_dir / f"{key}.webp").exists()
        if status in ("ready", "verified") and isinstance(fsize, int) and fsize > 0:
            sizes.append(fsize)
        if status in ("ready", "verified") and lic:
            license_counts[lic] = license_counts.get(lic, 0) + 1
        rows[key] = {
            "dish_count": info["dish_count"],
            "veg_types": info["veg_types"],
            "status": status,
            "source": "override" if o else ("manifest" if m else None),
            "license": lic,
            "file_size_bytes": fsize,
            "local_file_exists": local_exists,
            "provider_title": (entry or {}).get("provider_title"),
        }
    counts: dict[str, int] = {}
    for r in rows.values():
        counts[r["status"]] = counts.get(r["status"], 0) + 1
    ready_cats = sum(1 for r in rows.values() if r["status"] in ("ready", "verified"))
    ready_dishes = sum(r["dish_count"] for r in rows.values() if r["status"] in ("ready", "verified"))
    total_bytes = sum(sizes)
    return {
        "image_categories": len(rows),
        "enriched_ready_categories": ready_cats,
        "coverage_pct": round(100.0 * ready_cats / max(1, len(rows)), 2),
        "needs_review_categories": sorted(k for k, r in rows.items() if r["status"] == "needs_review"),
        "missing_categories": sorted(k for k, r in rows.items() if r["status"] not in ("ready", "verified")),
        "status_counts": counts,
        "license_counts": dict(sorted(license_counts.items())),
        "total_image_bytes": total_bytes,
        "total_image_mb": round(total_bytes / (1024 * 1024), 2),
        "avg_image_kb": round((total_bytes / max(1, len(sizes))) / 1024, 1),
        "max_image_kb": round((max(sizes) if sizes else 0) / 1024, 1),
        "dishes_with_photo": ready_dishes,
        "dishes_total": sum(r["dish_count"] for r in rows.values()),
        "provider": manifest.get("provider"),
        "failures": manifest.get("failures", {}),
        "categories": rows,
    }


def _parse_picks(raw_list: list[str] | None) -> dict[str, str]:
    out: dict[str, str] = {}
    for item in raw_list or []:
        if "=" not in item:
            raise ValueError(f"--pick expects category=File:..., got {item!r}")
        k, v = item.split("=", 1)
        out[k.strip()] = v.strip()
    return out


def main() -> int:
    load_dotenv(ROOT / ".env")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--provider", choices=("wikimedia", "pexels"), default="wikimedia")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--limit", type=int)
    ap.add_argument("--category")
    ap.add_argument("--missing-only", action="store_true", help="only categories with no manifest entry yet")
    ap.add_argument("--refresh", action="store_true", help="re-fetch even if a ready entry exists")
    ap.add_argument("--pick", action="append", help="override category=File:Title on Wikimedia Commons")
    ap.add_argument("--contact-sheet", action="store_true", help="render labeled PNG contact sheet of all categories")
    ap.add_argument("--report", action="store_true", help="write coverage report and exit")
    ap.add_argument("--min-interval", type=float, default=0.8, help="seconds between API requests")
    a = ap.parse_args()

    if a.contact_sheet:
        out = generate_contact_sheet()
        print(f"wrote {out.relative_to(ROOT)}")
        if not a.report and not a.pick and not a.refresh and not a.missing_only and not a.category:
            return 0

    if a.report:
        rep = coverage_report()
        REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
        REPORT_PATH.write_text(json.dumps(rep, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        print(json.dumps({
            k: rep[k]
            for k in (
                "image_categories", "enriched_ready_categories", "coverage_pct",
                "status_counts", "license_counts", "total_image_mb", "avg_image_kb",
                "max_image_kb", "dishes_with_photo", "dishes_total", "provider",
            )
        }, indent=2))
        print(f"wrote {REPORT_PATH.relative_to(ROOT)}")
        return 0

    provider = None
    if not a.dry_run:
        if a.provider == "pexels":
            key = os.getenv("PEXELS_API_KEY", "")
            if not key:
                print("PEXELS_API_KEY is not set. Use --provider wikimedia (no API key required) or add PEXELS_API_KEY to .env.")
                return 2
            provider = PexelsProvider(key)
        else:
            provider = WikimediaCommonsProvider()
    picks = _parse_picks(a.pick)
    stats = enrich(
        provider, only=a.category, limit=a.limit, missing_only=a.missing_only, refresh=a.refresh,
        dry_run=a.dry_run, picks=picks or None, min_interval=a.min_interval,
    )
    print(json.dumps({k: v for k, v in stats.items() if k != "queries"}, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
