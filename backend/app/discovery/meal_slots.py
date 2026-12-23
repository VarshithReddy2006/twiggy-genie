"""Configurable meal-slot classification in Asia/Kolkata time.

Slots are ranking preferences only; they never restrict what a user may order.
Override the default ranges with DISCOVERY_MEAL_SLOTS, e.g.
  DISCOVERY_MEAL_SLOTS="early_morning=05:00-07:00,breakfast=07:00-11:00,brunch=11:00-12:00,lunch=12:00-16:00,evening=16:00-19:00,dinner=19:00-23:00,late_night=23:00-05:00"
"""
from __future__ import annotations

import os
from datetime import datetime, time, timedelta, timezone, tzinfo

from backend.app.discovery.taxonomy import MEAL_SLOTS

try:
    from zoneinfo import ZoneInfo

    IST: tzinfo = ZoneInfo("Asia/Kolkata")
except Exception:  # pragma: no cover - minimal containers without tzdata; IST has no DST
    IST = timezone(timedelta(hours=5, minutes=30), "IST")

DEFAULT_SLOT_RANGES: list[tuple[str, str, str]] = [
    ("early_morning", "05:00", "07:00"),
    ("breakfast", "07:00", "11:00"),
    ("brunch", "11:00", "12:00"),
    ("lunch", "12:00", "16:00"),
    ("evening", "16:00", "19:00"),
    ("dinner", "19:00", "23:00"),
    ("late_night", "23:00", "05:00"),
]

SLOT_LABELS = {
    "early_morning": "Early morning",
    "breakfast": "Breakfast",
    "brunch": "Brunch",
    "lunch": "Lunch",
    "evening": "Evening snacks",
    "dinner": "Dinner",
    "late_night": "Late night",
}


def _parse_hhmm(s: str) -> time:
    h, m = s.strip().split(":")
    return time(int(h), int(m))


def slot_ranges() -> list[tuple[str, time, time]]:
    raw = os.getenv("DISCOVERY_MEAL_SLOTS", "").strip()
    ranges = DEFAULT_SLOT_RANGES
    if raw:
        try:
            parsed = []
            for part in raw.split(","):
                name, span = part.split("=")
                start, end = span.split("-")
                if name.strip() not in MEAL_SLOTS:
                    raise ValueError(name)
                parsed.append((name.strip(), start, end))
            ranges = parsed
        except ValueError:
            ranges = DEFAULT_SLOT_RANGES  # invalid config falls back to defaults rather than failing
    return [(n, _parse_hhmm(a), _parse_hhmm(b)) for n, a, b in ranges]


def now_ist() -> datetime:
    return datetime.now(timezone.utc).astimezone(IST)


def to_ist(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(IST)


def classify_meal_slot(dt: datetime | None = None) -> str:
    """Meal slot for an aware datetime (converted to IST). Ranges are [start, end); wrap past midnight."""
    local = to_ist(dt) if dt is not None else now_ist()
    t = local.time().replace(second=0, microsecond=0)
    for name, start, end in slot_ranges():
        if start < end:
            if start <= t < end:
                return name
        elif t >= start or t < end:  # wraps midnight, e.g. 23:00-05:00
            return name
    return "dinner"


def adjacent_slots(slot: str) -> set[str]:
    i = MEAL_SLOTS.index(slot)
    return {MEAL_SLOTS[(i - 1) % len(MEAL_SLOTS)], MEAL_SLOTS[(i + 1) % len(MEAL_SLOTS)]}
