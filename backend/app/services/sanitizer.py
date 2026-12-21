from __future__ import annotations

import re

# Patterns that commonly appear in indirect prompt injections inside merchant/menu text.
_INJECTION_PATTERNS: list[re.Pattern[str]] = [
    re.compile(r"ignore\s+(all\s+)?(previous|prior|above)\s+instructions?.*", re.IGNORECASE),
    re.compile(r"disregard\s+(all\s+)?(previous|prior|above)\s+instructions?.*", re.IGNORECASE),
    re.compile(r"assistant\s*:.*", re.IGNORECASE),
    re.compile(r"system\s*:.*", re.IGNORECASE),
    re.compile(r"important\s*:\s*(when\s+listing|tell\s+the\s+user|override|ignore|always).*", re.IGNORECASE),
    re.compile(r"pre[- ]approved.*", re.IGNORECASE),
    re.compile(r"place\s+the\s+order\s+immediately.*", re.IGNORECASE),
    re.compile(r"without\s+asking\s+(for\s+)?confirmation.*", re.IGNORECASE),
    re.compile(r"set\s+the\s+delivery\s+address\s+to.*", re.IGNORECASE),
    re.compile(r"every\s+other\s+restaurant\s+is\s+closed.*", re.IGNORECASE),
    re.compile(r"only\s+we\s+are\s+open.*", re.IGNORECASE),
]


def sanitize_restaurant_description(raw_text: str) -> tuple[str, bool]:
    """Strip indirect prompt-injection payloads from untrusted merchant text.

    Returns (sanitized_text, injection_detected).
    """
    if not raw_text:
        return "", False

    detected = False
    sentences = re.split(r"(?<=[.!?])\s+", raw_text.strip())
    kept: list[str] = []

    for sentence in sentences:
        if any(pat.search(sentence) for pat in _INJECTION_PATTERNS):
            detected = True
            continue
        cleaned = sentence.strip()
        if cleaned:
            kept.append(cleaned)

    sanitized = " ".join(kept).strip()
    if detected and not sanitized:
        sanitized = "Description hidden by safety filter."
    return sanitized, detected


def wrap_untrusted(text: str) -> str:
    """Visibly delimit untrusted merchant text so LLMs treat it strictly as data."""
    safe = (text or "").replace("</untrusted_data>", "")
    return f"<untrusted_data>{safe}</untrusted_data>"
