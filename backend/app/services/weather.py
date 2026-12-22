from __future__ import annotations

import time
from typing import Any
import httpx

OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"
CACHE_TTL_SECONDS = 600  # 10 minutes

_weather_cache: dict[tuple[float, float], tuple[float, dict[str, Any]]] = {}


def clear_weather_cache() -> None:
    _weather_cache.clear()


def _map_wmo_code(code: int, temp_c: float) -> tuple[str, str, str]:
    """Return (label, icon, bucket) from WMO weather code + temperature."""
    if code in (95, 96, 99):
        return "Thunderstorm", "⛈️", "rainy"
    if code in (61, 63, 65, 66, 67, 80, 81, 82):
        return "Rainy", "🌧️", "rainy"
    if code in (51, 53, 55, 56, 57):
        return "Light Rain", "🌦️", "rainy"
    if code in (45, 48):
        return "Foggy", "🌫️", "cool"
    if code in (71, 73, 75, 77, 85, 86):
        return "Cold", "❄️", "cool"
    if code == 3:
        label, icon = "Cloudy", "☁️"
    elif code in (1, 2):
        label, icon = "Partly Cloudy", "⛅"
    else:
        label, icon = "Clear", "☀️"

    if temp_c >= 32:
        return label, icon, "hot"
    if temp_c <= 20:
        return label, icon, "cool"
    return label, icon, "mild"


def get_city_weather(lat: float, lng: float, *, city: str = "", timeout_seconds: float = 6.0) -> dict[str, Any] | None:
    """Fetch current weather from Open-Meteo (free, no API key) with 10-min TTL cache."""
    key = (round(float(lat), 2), round(float(lng), 2))
    now = time.time()
    cached = _weather_cache.get(key)
    if cached and (now - cached[0]) < CACHE_TTL_SECONDS:
        return cached[1]

    try:
        resp = httpx.get(
            OPEN_METEO_URL,
            params={
                "latitude": lat,
                "longitude": lng,
                "current": "temperature_2m,weather_code,is_day",
            },
            timeout=timeout_seconds,
        )
        resp.raise_for_status()
        data = resp.json()
        cur = data.get("current") or {}
        temp_c = round(float(cur["temperature_2m"]), 1)
        code = int(cur.get("weather_code", 0))
        is_day = bool(cur.get("is_day", 1))
        label, icon, bucket = _map_wmo_code(code, temp_c)
        payload = {
            "city": city,
            "temp_c": int(round(temp_c)),
            "condition": label,
            "icon": icon,
            "bucket": bucket,
            "is_day": is_day,
            "weather_code": code,
            "source": "open-meteo",
        }
        _weather_cache[key] = (now, payload)
        return payload
    except Exception:
        return None
