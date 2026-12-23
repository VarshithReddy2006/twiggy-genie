"""Module 01: meal-slot classification and greeting (Asia/Kolkata)."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest

from backend.app.discovery.context import DiscoveryContext, first_name_of
from backend.app.discovery.greeting import build_greeting
from backend.app.discovery.meal_slots import IST, classify_meal_slot

UTC = timezone.utc


def ist(h: int, m: int = 0) -> datetime:
    return datetime(2026, 12, 23, h, m, tzinfo=IST)


@pytest.mark.parametrize(
    "h,m,slot",
    [
        (5, 0, "early_morning"), (6, 59, "early_morning"),
        (7, 0, "breakfast"), (10, 59, "breakfast"),
        (11, 0, "brunch"), (11, 59, "brunch"),
        (12, 0, "lunch"), (15, 59, "lunch"),
        (16, 0, "evening"), (18, 59, "evening"),
        (19, 0, "dinner"), (22, 59, "dinner"),
        (23, 0, "late_night"), (23, 59, "late_night"), (0, 0, "late_night"), (4, 59, "late_night"),
    ],
)
def test_slot_boundaries(h, m, slot):
    assert classify_meal_slot(ist(h, m)) == slot


def test_midnight_transition():
    before = ist(23, 59)
    after = before + timedelta(minutes=2)  # 00:01 next day
    assert classify_meal_slot(before) == classify_meal_slot(after) == "late_night"
    assert classify_meal_slot(ist(4, 59) + timedelta(minutes=1)) == "early_morning"


def test_uses_ist_not_server_utc():
    # 02:00 UTC is 07:30 IST (breakfast); naive datetimes are treated as UTC
    assert classify_meal_slot(datetime(2026, 12, 23, 2, 0, tzinfo=UTC)) == "breakfast"
    assert classify_meal_slot(datetime(2026, 12, 23, 2, 0)) == "breakfast"
    # 18:00 UTC is 23:30 IST
    assert classify_meal_slot(datetime(2026, 12, 23, 18, 0, tzinfo=UTC)) == "late_night"
    assert IST.utcoffset(datetime(2026, 6, 1)) == timedelta(hours=5, minutes=30)


def test_slot_config_override_and_invalid_fallback(monkeypatch):
    monkeypatch.setenv("DISCOVERY_MEAL_SLOTS", "breakfast=06:00-12:00,lunch=12:00-17:00,dinner=17:00-06:00")
    assert classify_meal_slot(ist(6, 30)) == "breakfast"
    assert classify_meal_slot(ist(16, 30)) == "lunch"
    assert classify_meal_slot(ist(2, 0)) == "dinner"
    monkeypatch.setenv("DISCOVERY_MEAL_SLOTS", "nonsense")
    assert classify_meal_slot(ist(7, 30)) == "breakfast"


def _ctx(hour: int, *, name="Varshith Reddy", weather=None, city="Hyderabad") -> DiscoveryContext:
    local = ist(hour)
    return DiscoveryContext(
        user_id=7, first_name=first_name_of(name), city=city, address="x", lat=0, lng=0, location_precision="city",
        diet="veg", allergens=[], budget=500, local_time=local, meal_slot=classify_meal_slot(local), weather=weather,
        cart_item_count=0, cart_restaurant_id=None,
    )


def test_greeting_by_time_and_name():
    assert build_greeting(_ctx(8))["greeting"] == "Good morning, Varshith!"
    assert build_greeting(_ctx(13))["greeting"] == "Good afternoon, Varshith!"
    assert build_greeting(_ctx(17))["greeting"] == "Good evening, Varshith!"
    assert build_greeting(_ctx(20))["greeting"] == "Looking for dinner, Varshith?"
    assert build_greeting(_ctx(8, name="Twiggy User"))["greeting"] == "Good morning!"
    assert build_greeting(_ctx(8, name="Eval User (veg, Pune)"))["greeting"] == "Good morning!"


def test_greeting_weather_only_when_known():
    rainy = {"temp_c": 22, "condition": "Rainy", "bucket": "rainy", "icon": "x"}
    assert build_greeting(_ctx(8, weather=rainy))["subtitle"] == "It's raining in Hyderabad. How about something warm?"
    for h in range(24):
        sub = build_greeting(_ctx(h, weather=None))["subtitle"].lower()
        assert "rain" not in sub and "°c" not in sub


def test_greeting_hinglish():
    g = build_greeting(_ctx(8), "hinglish")
    assert g["greeting"] == "Good morning, Varshith!"
    assert any(w in g["subtitle"].lower() for w in ("nashte", "din", "shuruaat"))
