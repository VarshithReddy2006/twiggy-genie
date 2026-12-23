"""Food image references: provider abstraction, manifest, manual overrides and safe resolution.

Runtime never calls an image provider. It only reads two JSON files:
  backend/app/discovery/data/image_manifest.json   written by scripts/enrich_food_images.py
  backend/app/discovery/data/image_overrides.json  edited by hand (no code change needed)

Resolution hierarchy (first valid wins):
  1. verified exact dish photo        overrides["dishes"][dish_id]
  2. dish photo for its image category  overrides/manifest["categories"][image_category]
  3. matching variant photo            image_category's IMAGE_VARIANT_OF target
  4. food-category photo               overrides/manifest["categories"]["category:<food_category>"]
  5. neutral local placeholder         (no URL; the frontend draws an icon tile)

An entry is used only if: status is "ready"/"verified", the URL is either a safe local /food/*.webp
asset or https on an allowlisted host, and the entry's veg_type equals the dish's veg_type from the
commerce DB. A veg dish can therefore never show a photo fetched for a non-veg or egg dish.
"""
from __future__ import annotations

import html
import json
import logging
import os
import re
import threading
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Protocol
from urllib.parse import urlparse

from backend.app.discovery.metadata import DISCOVERY_DATA_DIR
from backend.app.discovery.taxonomy import EGG_WORDS, NONVEG_WORDS

log = logging.getLogger("twiggy.discovery")

MANIFEST_PATH = DISCOVERY_DATA_DIR / "image_manifest.json"
OVERRIDES_PATH = DISCOVERY_DATA_DIR / "image_overrides.json"
DISPLAYABLE_STATUSES = {"ready", "verified"}

LOCAL_FOOD_URL_RE = re.compile(r"^/food/[a-z0-9][a-z0-9_-]*\.(?:webp|jpg|jpeg|png)$")
WIKIMEDIA_UA = "TwiggyGenie/1.0 (https://github.com/VarshithReddy2006/twiggy-genie; India AI Open educational project)"

# Allowed Creative Commons / public domain licenses for Wikimedia Commons reuse.
_ALLOWED_LICENSE_RE = re.compile(
    r"^(?:cc0(?:\s*1\.0)?|public\s+domain|pd(?:-[a-z0-9.\-]+)?|cc[\s\-]by(?:[\s\-]sa)?\s*[1-4]\.0(?:\s+international|\s+unported|\s+generic)?)$",
    re.I,
)
_DISALLOWED_LICENSE_TERMS = re.compile(r"\b(nc|nd|non[\s\-]?commercial|no[\s\-]?deriv|fair\s+use|copyrighted|all\s+rights)\b", re.I)

_ALLOWED_LINK_HOSTS = {
    "www.pexels.com",
    "pexels.com",
    "commons.wikimedia.org",
    "creativecommons.org",
    "upload.wikimedia.org",
}


def allowed_hosts() -> set[str]:
    raw = os.getenv("DISCOVERY_IMAGE_HOSTS", "images.pexels.com,upload.wikimedia.org,thumb.wikimedia.org")
    return {h.strip().lower() for h in raw.split(",") if h.strip()}


def is_local_food_url(url: Any) -> bool:
    return isinstance(url, str) and bool(LOCAL_FOOD_URL_RE.fullmatch(url))


def is_allowed_url(url: Any) -> bool:
    if not isinstance(url, str) or len(url) > 1000:
        return False
    if is_local_food_url(url):
        return True
    try:
        p = urlparse(url)
    except ValueError:
        return False
    return p.scheme == "https" and (p.hostname or "").lower() in allowed_hosts()


def is_allowed_link(url: Any) -> bool:
    """Attribution/license links: https only, approved provider/license domains only."""
    if not isinstance(url, str):
        return False
    try:
        p = urlparse(url)
    except ValueError:
        return False
    return p.scheme == "https" and (p.hostname or "").lower() in _ALLOWED_LINK_HOSTS


def strip_html(raw: Any) -> str:
    if not raw:
        return ""
    text = re.sub(r"<[^>]+>", " ", str(raw))
    text = html.unescape(text)
    return re.sub(r"\s+", " ", text).strip()


def is_license_allowed(license_name: str, license_url: str = "") -> bool:
    name = (license_name or "").strip()
    if not name:
        return False
    if _DISALLOWED_LICENSE_TERMS.search(name) or _DISALLOWED_LICENSE_TERMS.search(license_url or ""):
        return False
    return bool(_ALLOWED_LICENSE_RE.match(name))


def canonical_license_url(license_name: str, provided_url: str = "") -> str:
    if is_allowed_link(provided_url):
        return provided_url
    n = (license_name or "").lower()
    if "cc0" in n:
        return "https://creativecommons.org/publicdomain/zero/1.0/"
    if "public domain" in n or n.startswith("pd"):
        return "https://commons.wikimedia.org/wiki/Commons:Licensing#Public_domain"
    m = re.search(r"cc[\s\-]by(?:([\s\-]sa))?\s*([1-4]\.0)", n)
    if m:
        kind = "by-sa" if m.group(1) else "by"
        ver = m.group(2)
        return f"https://creativecommons.org/licenses/{kind}/{ver}/"
    return ""


# ---------------- provider abstraction (used by the enrichment script only) ----------------

@dataclass
class ImageCandidate:
    provider: str
    provider_id: str
    image_url: str
    srcset: list[tuple[str, int]]  # (url, width)
    width: int
    height: int
    alt: str
    source_url: str
    photographer: str
    photographer_url: str
    avg_color: str | None = None
    license: str = ""
    license_url: str = ""
    attribution_required: bool = True
    title: str = ""
    description: str = ""
    mime: str = ""
    extra: dict[str, Any] = field(default_factory=dict)


class ImageProvider(Protocol):
    name: str
    attribution_text: str
    attribution_url: str

    def search(self, query: str, *, per_page: int = 15) -> list[ImageCandidate]: ...


class ProviderError(Exception):
    def __init__(self, message: str, *, retryable: bool = False, status: int | None = None, retry_after: float | None = None):
        super().__init__(message)
        self.retryable = retryable
        self.status = status
        self.retry_after = retry_after


class WikimediaCommonsProvider:
    """Wikimedia Commons MediaWiki Action API provider (no API key required).

    Uses a descriptive User-Agent per Wikimedia policy, verifies CC/Public Domain reuse licenses
    from `extmetadata`, and returns structured creator/license/source metadata for attribution.
    """

    name = "wikimedia"
    attribution_text = "Food photos from Wikimedia Commons (CC / Public Domain)"
    attribution_url = "https://commons.wikimedia.org"
    endpoint = "https://commons.wikimedia.org/w/api.php"
    _ALLOWED_MIMES = {"image/jpeg", "image/png", "image/webp"}

    def __init__(self, http_client: Any | None = None, timeout: float = 20.0, user_agent: str = WIKIMEDIA_UA):
        import httpx

        self._http = http_client or httpx.Client(timeout=timeout, headers={"User-Agent": user_agent}, follow_redirects=True)
        self.last_rate_remaining: int | None = None
        self.user_agent = user_agent

    def _parse_pages(self, pages: dict[str, Any]) -> list[ImageCandidate]:
        out: list[ImageCandidate] = []
        for p in sorted(pages.values(), key=lambda x: int(x.get("index", 9999))):
            title = str(p.get("title") or "")
            infos = p.get("imageinfo") or []
            if not infos:
                continue
            ii = infos[0]
            mime = str(ii.get("mime") or "").lower()
            if mime not in self._ALLOWED_MIMES:
                continue
            width = int(ii.get("width") or 0)
            height = int(ii.get("height") or 0)
            if width < 500 or height < 350:
                continue
            em = ii.get("extmetadata") or {}
            lic_name = strip_html((em.get("LicenseShortName") or {}).get("value"))
            lic_url = str((em.get("LicenseUrl") or {}).get("value") or "").strip()
            if not is_license_allowed(lic_name, lic_url):
                continue
            raw_artist = (em.get("Artist") or {}).get("value") or ""
            artist = strip_html(raw_artist) or "Wikimedia Commons contributor"
            artist = re.sub(r"\s*\([^)]*talk[^)]*\)\s*", "", artist, flags=re.I).strip() or artist
            artist_href = ""
            m_href = re.search(r'href="(?:https?:)?(//commons\.wikimedia\.org/[^"]+|https://commons\.wikimedia\.org/[^"]+)"', str(raw_artist))
            if m_href:
                href = m_href.group(1)
                artist_href = f"https:{href}" if href.startswith("//") else href
            desc = strip_html((em.get("ImageDescription") or {}).get("value"))
            cats = strip_html((em.get("Categories") or {}).get("value"))
            attrib_req = str((em.get("AttributionRequired") or {}).get("value") or "true").lower() not in ("false", "0", "no")
            dl_url = str(ii.get("thumburl") or ii.get("url") or "")
            if not dl_url.startswith("https://"):
                continue
            clean_title = re.sub(r"^File:", "", title, flags=re.I)
            clean_title = re.sub(r"\.[a-zA-Z0-9]+$", "", clean_title).replace("_", " ")
            out.append(ImageCandidate(
                provider=self.name,
                provider_id=str(p.get("pageid", "")),
                image_url=dl_url,
                srcset=[],
                width=width,
                height=height,
                alt=f"{clean_title}. {desc[:160]}".strip(),
                source_url=str(ii.get("descriptionurl") or ""),
                photographer=artist[:120],
                photographer_url=artist_href if is_allowed_link(artist_href) else "",
                license=lic_name,
                license_url=canonical_license_url(lic_name, lic_url),
                attribution_required=attrib_req,
                title=title,
                description=f"{desc} {cats}".strip()[:500],
                mime=mime,
                extra={"thumbwidth": ii.get("thumbwidth"), "thumbheight": ii.get("thumbheight"), "orig_url": ii.get("url")},
            ))
        return out

    def search(self, query: str, *, per_page: int = 20) -> list[ImageCandidate]:
        resp = self._http.get(
            self.endpoint,
            params={
                "action": "query",
                "generator": "search",
                "gsrnamespace": 6,
                "gsrlimit": min(max(per_page, 1), 30),
                "gsrsearch": query,
                "prop": "imageinfo",
                "iiprop": "url|size|mime|extmetadata",
                "iiurlwidth": 960,
                "format": "json",
            },
        )
        if resp.status_code == 429 or resp.status_code >= 500:
            ra = resp.headers.get("Retry-After")
            raise ProviderError(
                f"wikimedia HTTP {resp.status_code}",
                retryable=True,
                status=resp.status_code,
                retry_after=float(ra) if ra and ra.replace(".", "", 1).isdigit() else None,
            )
        if resp.status_code >= 400:
            raise ProviderError(f"wikimedia HTTP {resp.status_code}", retryable=False, status=resp.status_code)
        data = resp.json()
        if "error" in data:
            code = str((data.get("error") or {}).get("code") or "")
            raise ProviderError(
                f"wikimedia API error: {code}",
                retryable=code in ("maxlag", "ratelimited") or "busy" in code or "timeout" in code,
            )
        pages = (data.get("query") or {}).get("pages") or {}
        return self._parse_pages(pages)

    def fetch_file(self, file_title: str) -> ImageCandidate | None:
        """Fetch metadata for one exact Commons title, e.g. 'File:Masala Dosa.jpg'."""
        title = file_title if file_title.startswith("File:") else f"File:{file_title}"
        resp = self._http.get(
            self.endpoint,
            params={
                "action": "query",
                "titles": title,
                "prop": "imageinfo",
                "iiprop": "url|size|mime|extmetadata",
                "iiurlwidth": 960,
                "format": "json",
            },
        )
        if resp.status_code == 429 or resp.status_code >= 500:
            raise ProviderError(f"wikimedia HTTP {resp.status_code}", retryable=True, status=resp.status_code)
        if resp.status_code >= 400:
            raise ProviderError(f"wikimedia HTTP {resp.status_code}", retryable=False, status=resp.status_code)
        pages = (resp.json().get("query") or {}).get("pages") or {}
        items = self._parse_pages(pages)
        return items[0] if items else None

    def download_bytes(self, url: str) -> bytes:
        p = urlparse(url)
        if p.scheme != "https" or (p.hostname or "").lower() not in {"upload.wikimedia.org", "thumb.wikimedia.org"}:
            raise ProviderError(f"refusing non-wikimedia download host: {url}", retryable=False)
        resp = self._http.get(url)
        if resp.status_code == 429 or resp.status_code >= 500:
            ra = resp.headers.get("Retry-After")
            raise ProviderError(
                f"wikimedia download HTTP {resp.status_code}",
                retryable=True,
                status=resp.status_code,
                retry_after=float(ra) if ra and ra.replace(".", "", 1).isdigit() else None,
            )
        if resp.status_code >= 400:
            raise ProviderError(f"wikimedia download HTTP {resp.status_code}", retryable=False, status=resp.status_code)
        return resp.content


class PexelsProvider:
    """Pexels API v1 search (kept for optional use if API key issuance reopens)."""

    name = "pexels"
    attribution_text = "Photos provided by Pexels"
    attribution_url = "https://www.pexels.com"
    endpoint = "https://api.pexels.com/v1/search"

    def __init__(self, api_key: str, http_client: Any | None = None, timeout: float = 15.0):
        if not api_key:
            raise ValueError("PEXELS_API_KEY is required")
        import httpx

        self._key = api_key
        self._http = http_client or httpx.Client(timeout=timeout)
        self.last_rate_remaining: int | None = None

    def search(self, query: str, *, per_page: int = 15) -> list[ImageCandidate]:
        resp = self._http.get(
            self.endpoint,
            params={"query": query, "per_page": per_page, "orientation": "landscape"},
            headers={"Authorization": self._key},
        )
        rem = resp.headers.get("X-Ratelimit-Remaining")
        self.last_rate_remaining = int(rem) if rem and rem.isdigit() else None
        if resp.status_code == 429 or resp.status_code >= 500:
            ra = resp.headers.get("Retry-After")
            raise ProviderError(
                f"pexels HTTP {resp.status_code}",
                retryable=True,
                status=resp.status_code,
                retry_after=float(ra) if ra and ra.replace(".", "", 1).isdigit() else None,
            )
        if resp.status_code >= 400:
            raise ProviderError(f"pexels HTTP {resp.status_code}", retryable=False, status=resp.status_code)
        out: list[ImageCandidate] = []
        for p in resp.json().get("photos", []):
            src = p.get("src") or {}
            srcset = [(src[k], w) for k, w in (("tiny", 280), ("large", 940), ("large2x", 1880)) if src.get(k)]
            main = src.get("large") or src.get("landscape") or src.get("medium")
            if not main:
                continue
            out.append(ImageCandidate(
                provider=self.name,
                provider_id=str(p.get("id", "")),
                image_url=main,
                srcset=srcset,
                width=int(p.get("width") or 0),
                height=int(p.get("height") or 0),
                alt=str(p.get("alt") or ""),
                source_url=str(p.get("url") or ""),
                photographer=str(p.get("photographer") or ""),
                photographer_url=str(p.get("photographer_url") or ""),
                avg_color=p.get("avg_color"),
                license="Pexels License",
                license_url="https://www.pexels.com/license/",
                attribution_required=False,
            ))
        return out


_REJECT_SCENE = re.compile(
    r"\b(restaurant|interior|menu|people|person|woman|man|men|women|girl|boy|chef|kitchen|logo|text|sign|shop|"
    r"market|street view|stall|vendor|cart|collage|montage|poster|flyer|banner|map|diagram|stamp|book|packet|"
    r"packaging|package|box|label|supermarket|grocery|advertisement|screenshot|raw|uncooked|making of|recipe|"
    r"vendor|customer|eating|buffet|fair|festival crowd)\b",
    re.I,
)


def _has_diet_word(text: str, words: tuple[str, ...]) -> bool:
    t = text.lower()
    return any(re.search(rf"\b{w}s?\b", t) for w in words)


def judge_candidate(
    c: ImageCandidate,
    *,
    veg_type: str,
    keywords: list[str],
    exclude_words: tuple[str, ...] = (),
) -> tuple[str, str]:
    """Return (status, reason). 'ready' only when the description positively matches the dish and
    contains nothing that conflicts with its diet; otherwise 'needs_review' or 'rejected'."""
    alt = c.alt.lower()
    title = (c.title or "").lower()
    combined = f"{title} {alt}".strip()
    if not is_allowed_url(c.image_url):
        return "rejected", "host not allowlisted"
    if c.provider == "wikimedia" and not is_license_allowed(c.license, c.license_url):
        return "rejected", "license not verified for reuse"
    if veg_type in ("veg", "egg") and _has_diet_word(combined, NONVEG_WORDS):
        return "rejected", "description mentions meat/fish for a vegetarian dish"
    if veg_type == "veg" and _has_diet_word(combined, EGG_WORDS):
        return "rejected", "description mentions egg for an eggless dish"
    if exclude_words and _has_diet_word(combined, exclude_words):
        return "rejected", "description mentions conflicting dish variant"
    if _REJECT_SCENE.search(combined):
        return "rejected", "scene/people/text rather than food"
    if c.width and c.height:
        ratio = c.width / c.height
        if ratio < 0.65:
            return "needs_review", "portrait orientation"
        if ratio > 2.3:
            return "needs_review", "ultra-wide panoramic orientation"
    if not combined:
        return "needs_review", "no description to verify"
    if keywords and not any(k in combined for k in keywords):
        return "needs_review", "description does not name the dish"
    if c.width and c.height and c.width < c.height:
        return "needs_review", "portrait orientation"
    return "ready", "description matches dish and diet"


def build_attribution_text(photographer: str, license_name: str, provider: str, modifications: str = "") -> str:
    prov = "Wikimedia Commons" if provider == "wikimedia" else ("Pexels" if provider == "pexels" else provider.title())
    parts = [f"Photo by {photographer or 'contributor'} via {prov}"]
    if license_name:
        parts.append(f"({license_name})")
    if modifications:
        parts.append(f"— {modifications}")
    return " ".join(parts)


def candidate_to_entry(
    c: ImageCandidate,
    *,
    image_category: str,
    veg_type: str,
    alt_text: str,
    status: str,
    reason: str,
    query: str,
    local_url: str | None = None,
    local_path: str | None = None,
    final_width: int | None = None,
    final_height: int | None = None,
    file_size_bytes: int | None = None,
    modifications: str = "",
) -> dict[str, Any]:
    url = local_url or c.image_url
    srcset = [] if local_url else [{"url": u, "width": w} for u, w in c.srcset]
    attrib = build_attribution_text(c.photographer, c.license, c.provider, modifications)
    entry: dict[str, Any] = {
        "image_category": image_category,
        "veg_type": veg_type,
        "status": status,
        "review_reason": reason,
        "image_type": "representative",
        "image_url": url,
        "local_path": local_path,
        "srcset": srcset,
        "image_alt": alt_text,
        "provider": c.provider,
        "provider_photo_id": c.provider_id,
        "provider_title": c.title,
        "provider_description": (c.description or c.alt)[:240],
        "source_url": c.source_url,
        "photographer": c.photographer,
        "photographer_url": c.photographer_url if is_allowed_link(c.photographer_url) else None,
        "license": c.license,
        "license_url": c.license_url if is_allowed_link(c.license_url) else None,
        "attribution_required": c.attribution_required,
        "attribution_text": attrib,
        "attribution_url": c.source_url if is_allowed_link(c.source_url) else None,
        "modifications": modifications,
        "avg_color": c.avg_color,
        "query": query,
    }
    if final_width and final_height:
        entry["width"] = final_width
        entry["height"] = final_height
    if file_size_bytes is not None:
        entry["file_size_bytes"] = file_size_bytes
    return entry


# ---------------- runtime resolution ----------------

_lock = threading.Lock()
_loaded: tuple[dict[str, Any], dict[str, Any]] | None = None


def _read_json(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception as exc:  # a broken manifest must never break discovery
        log.warning("could not read %s: %s", path.name, exc)
        return {}


def _load() -> tuple[dict[str, Any], dict[str, Any]]:
    global _loaded
    if _loaded is None:
        with _lock:
            if _loaded is None:
                _loaded = (_read_json(MANIFEST_PATH), _read_json(OVERRIDES_PATH))
    return _loaded


def reset_image_cache() -> None:
    global _loaded
    with _lock:
        _loaded = None


def _usable(entry: Any, veg_type: str) -> bool:
    return (
        isinstance(entry, dict)
        and entry.get("status") in DISPLAYABLE_STATUSES
        and entry.get("veg_type") == veg_type
        and is_allowed_url(entry.get("image_url"))
    )


def _public(entry: dict[str, Any], image_type: str, fallback_alt: str) -> dict[str, Any]:
    srcset = [
        s
        for s in entry.get("srcset") or []
        if isinstance(s, dict) and is_allowed_url(s.get("url")) and isinstance(s.get("width"), int)
    ]
    avg = entry.get("avg_color")
    return {
        "image_type": image_type,
        "image_url": entry["image_url"],
        "srcset": srcset,
        "image_alt": entry.get("image_alt") or fallback_alt,
        "provider": entry.get("provider"),
        "photographer": entry.get("photographer"),
        "photographer_url": entry.get("photographer_url") if is_allowed_link(entry.get("photographer_url")) else None,
        "source_url": entry.get("source_url") if is_allowed_link(entry.get("source_url")) else None,
        "license": entry.get("license"),
        "license_url": entry.get("license_url") if is_allowed_link(entry.get("license_url")) else None,
        "attribution_text": entry.get("attribution_text"),
        "modifications": entry.get("modifications"),
        "avg_color": avg if isinstance(avg, str) and re.fullmatch(r"#[0-9A-Fa-f]{6}", avg) else None,
        "illustrative": image_type != "exact",
    }


def resolve_image(meta: dict[str, Any], veg_type: str) -> dict[str, Any]:
    """Image for one dish. `veg_type` must come from the commerce DB row, not from metadata."""
    manifest, overrides = _load()
    m_cats = manifest.get("categories") or {}
    o_cats = overrides.get("categories") or {}
    o_dishes = overrides.get("dishes") or {}
    alt = f"{meta.get('display_name', 'Food')} (illustrative photo)"

    def lookup(key: str | None) -> dict[str, Any] | None:
        if not key:
            return None
        if key in o_cats:  # an override always wins, including status "blocked"
            return o_cats[key]
        return m_cats.get(key)

    exact = o_dishes.get(meta.get("dish_id", ""))
    if _usable(exact, veg_type):
        return _public(exact, "exact", alt)
    for key, kind in (
        (meta.get("image_category"), "representative"),
        (meta.get("image_variant_of"), "variant"),
        (f"category:{meta.get('food_category')}", "category"),
    ):
        entry = lookup(key)
        if _usable(entry, veg_type):
            return _public(entry, kind, alt)
    return {
        "image_type": "placeholder",
        "image_url": None,
        "srcset": [],
        "image_alt": meta.get("display_name", "Food"),
        "icon": meta.get("icon", "utensils"),
        "illustrative": False,
    }


def provider_attribution() -> dict[str, str] | None:
    manifest, _ = _load()
    prov = manifest.get("provider")
    if prov == "wikimedia":
        return {"text": WikimediaCommonsProvider.attribution_text, "url": WikimediaCommonsProvider.attribution_url}
    if prov == "pexels":
        return {"text": PexelsProvider.attribution_text, "url": PexelsProvider.attribution_url}
    return None


def all_image_credits() -> list[dict[str, Any]]:
    """All displayable category/dish image credits for the accessible Image Credits view."""
    manifest, overrides = _load()
    merged: dict[str, dict[str, Any]] = {}
    for k, v in (manifest.get("categories") or {}).items():
        if isinstance(v, dict):
            merged[k] = v
    for k, v in (overrides.get("categories") or {}).items():
        if isinstance(v, dict):
            merged[k] = v
    out: list[dict[str, Any]] = []
    for key in sorted(merged):
        e = merged[key]
        if e.get("status") not in DISPLAYABLE_STATUSES or not is_allowed_url(e.get("image_url")):
            continue
        out.append({
            "image_category": key,
            "display_name": (e.get("image_alt") or key).replace(" (illustrative photo)", ""),
            "image_url": e["image_url"],
            "veg_type": e.get("veg_type"),
            "provider": e.get("provider"),
            "photographer": e.get("photographer") or "Contributor",
            "photographer_url": e.get("photographer_url") if is_allowed_link(e.get("photographer_url")) else None,
            "source_url": e.get("source_url") if is_allowed_link(e.get("source_url")) else None,
            "license": e.get("license") or "",
            "license_url": e.get("license_url") if is_allowed_link(e.get("license_url")) else None,
            "attribution_text": e.get("attribution_text") or "",
            "modifications": e.get("modifications") or "",
            "status": e.get("status") or "ready",
        })
    return out
