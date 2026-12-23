"""Module 01: food metadata, image resolution safety, and enrichment script behaviour."""
from __future__ import annotations

import hashlib
import importlib.util
import json
from pathlib import Path

import pytest

from backend.app.discovery import images as img
from backend.app.discovery.images import ImageCandidate, ProviderError, judge_candidate, resolve_image
from backend.app.discovery.metadata import METADATA_PATH, build_all, load_metadata
from backend.app.discovery.taxonomy import CATEGORIES

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("enrich_food_images", ROOT / "scripts" / "enrich_food_images.py")
enrich_mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(enrich_mod)

GOOD = "https://images.pexels.com/photos/1/p.jpeg?auto=compress&cs=tinysrgb&w=940"


def entry(veg_type: str, url: str = GOOD, status: str = "ready") -> dict:
    return {"veg_type": veg_type, "status": status, "image_url": url, "srcset": [{"url": url, "width": 940}],
            "image_alt": "x", "provider": "pexels", "photographer": "P", "photographer_url": "https://www.pexels.com/@p",
            "source_url": "https://www.pexels.com/photo/1/", "avg_color": "#AABBCC"}


@pytest.fixture()
def manifests(tmp_path, monkeypatch):
    m, o = tmp_path / "manifest.json", tmp_path / "overrides.json"
    monkeypatch.setattr(img, "MANIFEST_PATH", m)
    monkeypatch.setattr(img, "OVERRIDES_PATH", o)
    img.reset_image_cache()

    def write(manifest=None, overrides=None):
        m.write_text(json.dumps(manifest or {"provider": "pexels", "categories": {}}), encoding="utf-8")
        o.write_text(json.dumps(overrides or {"categories": {}, "dishes": {}}), encoding="utf-8")
        img.reset_image_cache()

    yield write
    img.reset_image_cache()


def meta_for(dish_id: str) -> dict:
    return load_metadata()[dish_id]


# ---------------- dataset + metadata ----------------

def test_official_dataset_files_unchanged():
    want = {"dishes.json": "c83e1dea36bc", "restaurants.json": "4b5456c2fc5d", "intents.json": "9135aee90a94"}
    for name, prefix in want.items():
        assert hashlib.sha256((ROOT / "data" / name).read_bytes()).hexdigest().startswith(prefix), name


def test_metadata_artifact_is_current_and_complete():
    fresh = build_all()
    assert json.loads(METADATA_PATH.read_text(encoding="utf-8")) == fresh  # run scripts/build_food_metadata.py if this fails
    assert fresh["dish_count"] == 3000
    cats = {m["food_category"] for m in fresh["dishes"].values()}
    assert "other" not in cats and cats <= set(CATEGORIES)


def test_image_category_never_mixes_diets():
    by_img: dict[str, set] = {}
    for m in load_metadata().values():
        by_img.setdefault(m["image_category"], set()).add(m["veg_type"])
    assert all(len(v) == 1 for v in by_img.values())
    # paneer vs chicken, egg vs eggless stay separate image categories
    names = {m["display_name"]: m["image_category"] for m in load_metadata().values()}
    assert names["Paneer Biryani"] != names["Hyderabadi Chicken Biryani"] != names["Egg Biryani"]
    assert names["Egg Fried Rice"] != names["Schezwan Fried Rice"]


def test_size_variants_share_image_category():
    rows = [m for m in load_metadata().values() if m["display_name"] == "Masala Dosa"]
    assert len({m["image_category"] for m in rows}) == 1 and len(rows) > 1


def test_metadata_has_no_nutrition_claims():
    banned = {"healthy", "high-protein", "low-calorie", "diabetic-friendly", "low-fat"}
    for m in load_metadata().values():
        # cuisine_tags copy the dataset's own restaurant cuisine (e.g. "healthy"), which is a fact, not a claim
        assert not banned & set(m["taste_tags"] + m["weather_tags"] + [m["meal_size"]])


# ---------------- resolution hierarchy ----------------

def test_placeholder_when_nothing_enriched(manifests):
    manifests()
    r = resolve_image(meta_for("D0001"), "veg")
    assert r["image_type"] == "placeholder" and r["image_url"] is None and r["icon"]


def test_representative_variant_and_category_levels(manifests):
    mysore = next(m for m in load_metadata().values() if m["image_category"] == "mysore-masala-dosa")
    manifests({"provider": "pexels", "categories": {"mysore-masala-dosa": entry("veg")}})
    assert resolve_image(mysore, "veg")["image_type"] == "representative"
    manifests({"provider": "pexels", "categories": {"masala-dosa": entry("veg")}})
    assert resolve_image(mysore, "veg")["image_type"] == "variant"
    manifests({"provider": "pexels", "categories": {"category:dosa": entry("veg")}})
    assert resolve_image(mysore, "veg")["image_type"] == "category"


def test_exact_dish_override_wins(manifests):
    manifests({"provider": "pexels", "categories": {"mysore-masala-dosa": entry("veg")}},
              {"categories": {}, "dishes": {"D0001": entry("veg", status="verified")}})
    r = resolve_image(meta_for("D0001"), "veg")
    assert r["image_type"] == "exact" and r["illustrative"] is False


def test_invalid_or_non_allowlisted_urls_fall_back(manifests):
    m = meta_for("D0001")
    for bad in ("http://images.pexels.com/x.jpg", "https://evil.example.com/x.jpg", "javascript:alert(1)", None, 42):
        manifests({"provider": "pexels", "categories": {m["image_category"]: entry("veg", url=bad)}})
        assert resolve_image(m, "veg")["image_type"] == "placeholder", bad


def test_diet_mismatch_is_never_shown(manifests):
    veg = meta_for("D0001")  # Mysore Masala Dosa, veg
    for wrong in ("nonveg", "egg"):
        manifests({"provider": "pexels", "categories": {veg["image_category"]: entry(wrong), "masala-dosa": entry(wrong), "category:dosa": entry(wrong)}})
        assert resolve_image(veg, "veg")["image_type"] == "placeholder"
    # metadata lies about the dish (says veg) but the DB row is nonveg: the DB value decides
    manifests({"provider": "pexels", "categories": {veg["image_category"]: entry("veg")}})
    assert resolve_image(veg, "nonveg")["image_type"] == "placeholder"


def test_blocked_override_and_unreviewed_entries_are_hidden(manifests):
    m = meta_for("D0001")
    manifests({"provider": "pexels", "categories": {m["image_category"]: entry("veg")}}, {"categories": {m["image_category"]: {"status": "blocked"}}, "dishes": {}})
    assert resolve_image(m, "veg")["image_type"] == "placeholder"
    manifests({"provider": "pexels", "categories": {m["image_category"]: entry("veg", status="needs_review")}})
    assert resolve_image(m, "veg")["image_type"] == "placeholder"


def test_corrupt_manifest_does_not_break(manifests, tmp_path):
    manifests()
    img.MANIFEST_PATH.write_text("{not json", encoding="utf-8")
    img.reset_image_cache()
    assert resolve_image(meta_for("D0001"), "veg")["image_type"] == "placeholder"


def test_attribution_links_restricted(manifests):
    m = meta_for("D0001")
    e = entry("veg")
    e["photographer_url"] = "javascript:alert(1)"
    e["avg_color"] = "red;background:url(x)"
    manifests({"provider": "pexels", "categories": {m["image_category"]: e}})
    r = resolve_image(m, "veg")
    assert r["photographer_url"] is None and r["avg_color"] is None


# ---------------- candidate judging ----------------

def cand(alt: str, url: str = GOOD, w: int = 1200, h: int = 800) -> ImageCandidate:
    return ImageCandidate("pexels", "1", url, [(url, 940)], w, h, alt, "https://www.pexels.com/photo/1/", "P", "https://www.pexels.com/@p")


def test_judge_candidate_rules():
    assert judge_candidate(cand("Masala dosa with chutney"), veg_type="veg", keywords=["dosa"])[0] == "ready"
    assert judge_candidate(cand("Dosa with chicken curry"), veg_type="veg", keywords=["dosa"])[0] == "rejected"
    assert judge_candidate(cand("Fried rice with egg"), veg_type="veg", keywords=["rice"])[0] == "rejected"
    assert judge_candidate(cand("Egg fried rice"), veg_type="egg", keywords=["rice"])[0] == "ready"
    assert judge_candidate(cand("Woman eating in a restaurant"), veg_type="nonveg", keywords=["biryani"])[0] == "rejected"
    assert judge_candidate(cand("Plate of food"), veg_type="veg", keywords=["dosa"])[0] == "needs_review"
    assert judge_candidate(cand("Dosa", w=600, h=900), veg_type="veg", keywords=["dosa"])[0] == "needs_review"
    assert judge_candidate(cand("Dosa", url="https://example.com/a.jpg"), veg_type="veg", keywords=["dosa"])[0] == "rejected"


# ---------------- enrichment script ----------------

class FakeProvider:
    name = "pexels"
    attribution_text = "Photos provided by Pexels"
    attribution_url = "https://www.pexels.com"

    def __init__(self, fail_times: int = 0, status: int = 503):
        self.calls: list[str] = []
        self.fail_times = fail_times
        self.status = status
        self.last_rate_remaining = 150

    def search(self, query, *, per_page=15):
        self.calls.append(query)
        if self.fail_times > 0:
            self.fail_times -= 1
            raise ProviderError("boom", retryable=self.status >= 500 or self.status == 429, status=self.status)
        c = cand(f"Delicious {query} on a plate")
        c.provider_id = str(len(self.calls))
        return [c]


CATS = {
    "masala-dosa": {"veg_types": ["veg"], "display_name": "Masala Dosa", "food_category": "dosa", "dish_count": 66},
    "butter-chicken": {"veg_types": ["nonveg"], "display_name": "Butter Chicken", "food_category": "chicken-curry", "dish_count": 44},
    "egg-biryani": {"veg_types": ["egg"], "display_name": "Egg Biryani", "food_category": "biryani", "dish_count": 69},
}


def test_enrichment_is_idempotent_and_resumable(tmp_path):
    path = tmp_path / "m.json"
    p = FakeProvider()
    s1 = enrich_mod.enrich(p, manifest_path=path, categories=CATS, sleep=lambda _s: None, log=lambda *_: None)
    first = path.read_text(encoding="utf-8")
    assert s1["requested"] == 3 and s1["ready"] == 3
    s2 = enrich_mod.enrich(p, manifest_path=path, categories=CATS, sleep=lambda _s: None, log=lambda *_: None)
    assert s2["requested"] == 0 and s2["skipped"] == 3 and path.read_text(encoding="utf-8") == first
    data = json.loads(first)
    assert data["categories"]["butter-chicken"]["veg_type"] == "nonveg"
    assert all(e["provider"] == "pexels" and e["source_url"] and e["photographer"] for e in data["categories"].values())


def test_enrichment_limit_then_resume(tmp_path):
    path = tmp_path / "m.json"
    p = FakeProvider()
    enrich_mod.enrich(p, manifest_path=path, categories=CATS, limit=1, sleep=lambda _s: None, log=lambda *_: None)
    assert len(json.loads(path.read_text())["categories"]) == 1
    s = enrich_mod.enrich(p, manifest_path=path, categories=CATS, sleep=lambda _s: None, log=lambda *_: None)
    assert s["requested"] == 2 and len(json.loads(path.read_text())["categories"]) == 3


def test_enrichment_retries_with_bounded_backoff(tmp_path):
    sleeps: list[float] = []
    p = FakeProvider(fail_times=2, status=503)
    s = enrich_mod.enrich(p, manifest_path=tmp_path / "m.json", categories={"masala-dosa": CATS["masala-dosa"]}, sleep=sleeps.append, log=lambda *_: None)
    assert s["ready"] == 1 and len(p.calls) == 3
    assert [x for x in sleeps if x != 0.8] == [2.0, 4.0]


def test_enrichment_stops_on_bad_key_and_records_failure(tmp_path):
    path = tmp_path / "m.json"
    p = FakeProvider(fail_times=10, status=401)
    s = enrich_mod.enrich(p, manifest_path=path, categories=CATS, sleep=lambda _s: None, log=lambda *_: None)
    assert s["failed"] == 1 and len(p.calls) == 1
    assert "masala-dosa" in json.loads(path.read_text())["failures"] or "butter-chicken" in json.loads(path.read_text())["failures"]


def test_enrichment_dry_run_makes_no_requests_or_writes(tmp_path):
    path = tmp_path / "m.json"
    p = FakeProvider()
    s = enrich_mod.enrich(p, manifest_path=path, categories=CATS, dry_run=True, sleep=lambda _s: None, log=lambda *_: None)
    assert p.calls == [] and not path.exists() and len(s["queries"]) == 3


def test_enrichment_dedupes_identical_queries(tmp_path):
    cats = {"a": {**CATS["masala-dosa"]}, "b": {**CATS["masala-dosa"]}}
    p = FakeProvider()
    enrich_mod.enrich(p, manifest_path=tmp_path / "m.json", categories=cats, sleep=lambda _s: None, log=lambda *_: None)
    assert len(p.calls) == 1


def test_enrichment_without_key_exits_cleanly(monkeypatch, capsys):
    monkeypatch.delenv("PEXELS_API_KEY", raising=False)
    monkeypatch.setattr(enrich_mod, "load_dotenv", lambda *_a, **_k: None)
    monkeypatch.setattr("sys.argv", ["enrich_food_images.py", "--provider", "pexels"])
    assert enrich_mod.main() == 2
    assert "PEXELS_API_KEY is not set" in capsys.readouterr().out


def test_wikimedia_license_validation_and_local_food_urls(manifests):
    assert img.is_license_allowed("CC BY-SA 4.0") is True
    assert img.is_license_allowed("CC BY 3.0") is True
    assert img.is_license_allowed("CC0 1.0") is True
    assert img.is_license_allowed("Public domain") is True
    assert img.is_license_allowed("CC BY-NC 4.0") is False
    assert img.is_license_allowed("CC BY-ND 4.0") is False
    assert img.is_license_allowed("Fair use") is False
    assert img.is_license_allowed("") is False

    assert img.is_allowed_url("/food/masala-dosa.webp") is True
    assert img.is_allowed_url("/food/../secret.txt") is False
    assert img.is_allowed_url("/other/masala-dosa.webp") is False
    assert img.is_allowed_url("javascript:alert(1)") is False

    m = meta_for("D0001")
    local_entry = {
        "veg_type": "veg",
        "status": "ready",
        "image_url": "/food/mysore-masala-dosa.webp",
        "srcset": [],
        "image_alt": "Mysore Masala Dosa (illustrative photo)",
        "provider": "wikimedia",
        "photographer": "Test Creator",
        "photographer_url": "https://commons.wikimedia.org/wiki/User:Test",
        "source_url": "https://commons.wikimedia.org/wiki/File:Mysore_Masala_Dosa.jpg",
        "license": "CC BY-SA 4.0",
        "license_url": "https://creativecommons.org/licenses/by-sa/4.0/",
        "attribution_text": "Photo by Test Creator via Wikimedia Commons (CC BY-SA 4.0)",
        "modifications": "Center-cropped to 4:3, resized to 760x570px, converted to WebP",
        "avg_color": "#aabbcc",
    }
    manifests({"provider": "wikimedia", "categories": {m["image_category"]: local_entry}})
    r = resolve_image(m, "veg")
    assert r["image_type"] == "representative" and r["image_url"] == "/food/mysore-masala-dosa.webp"
    assert r["license"] == "CC BY-SA 4.0" and r["source_url"].startswith("https://commons.wikimedia.org/")
    assert resolve_image(m, "nonveg")["image_type"] == "placeholder"
    credits = img.all_image_credits()
    assert len(credits) == 1 and credits[0]["license"] == "CC BY-SA 4.0"


def test_optimize_to_webp_preserves_ratio_and_size(tmp_path):
    import io
    from PIL import Image

    buf = io.BytesIO()
    Image.new("RGB", (1600, 900), (220, 120, 60)).save(buf, format="JPEG", quality=90)
    out = tmp_path / "test_dish.webp"
    fw, fh, fsize, q, avg, mods = enrich_mod.optimize_to_webp(buf.getvalue(), out)
    assert out.exists() and (fw, fh) == (760, 570) and fsize < 150 * 1024
    assert 75 <= q <= 85 and avg.startswith("#") and "4:3" in mods
