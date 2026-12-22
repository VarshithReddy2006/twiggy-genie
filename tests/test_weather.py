from __future__ import annotations

from unittest.mock import MagicMock, patch
from backend.app.agent.genie import _build_system_prompt, get_time_of_day_suggestions
from backend.app.models import User
from backend.app.services.weather import _map_wmo_code, clear_weather_cache, get_city_weather


def test_wmo_code_mapping():
    assert _map_wmo_code(61, 24.0) == ("Rainy", "🌧️", "rainy")
    assert _map_wmo_code(53, 25.0) == ("Light Rain", "🌦️", "rainy")
    assert _map_wmo_code(95, 27.0) == ("Thunderstorm", "⛈️", "rainy")
    assert _map_wmo_code(0, 35.0) == ("Clear", "☀️", "hot")
    assert _map_wmo_code(0, 17.0) == ("Clear", "☀️", "cool")
    assert _map_wmo_code(2, 26.0) == ("Partly Cloudy", "⛅", "mild")


def test_weather_cache_and_offline_fallback():
    clear_weather_cache()
    mock_resp = MagicMock()
    mock_resp.raise_for_status.return_value = None
    mock_resp.json.return_value = {"current": {"temperature_2m": 24.2, "weather_code": 53, "is_day": 1}}

    with patch("backend.app.services.weather.httpx.get", return_value=mock_resp) as m_get:
        w1 = get_city_weather(12.9716, 77.5946, city="Bengaluru")
        w2 = get_city_weather(12.9716, 77.5946, city="Bengaluru")
        assert w1 == w2
        assert w1["temp_c"] == 24 and w1["condition"] == "Light Rain" and w1["bucket"] == "rainy"
        assert m_get.call_count == 1  # Served from 10-min TTL cache

    clear_weather_cache()
    with patch("backend.app.services.weather.httpx.get", side_effect=RuntimeError("network down")):
        assert get_city_weather(12.9716, 77.5946, city="Bengaluru") is None


def test_weather_aware_chips_and_prompt():
    u = User(id=1, email="a@b.c", password_hash="x", name="A", city="Mumbai", address="Bandra", lat=19.07, lng=72.87, diet="veg", allergens_json='["peanut"]', budget=500)
    rainy = {"city": "Mumbai", "temp_c": 24, "condition": "Light Rain", "icon": "🌦️", "bucket": "rainy"}
    sug = get_time_of_day_suggestions(u, weather=rainy)
    assert sug["weather"]["bucket"] == "rainy"
    assert any("garama-garam" in c.lower() for c in sug["chips"])

    prompt = _build_system_prompt(u, weather=rainy, language="hinglish")
    assert "24°C, Light Rain" in prompt
    assert "ALWAYS reply in friendly, crisp Hinglish" in prompt


def test_suggestions_endpoint_returns_weather_field(client):
    tok = client.post("/api/eval/token", json={"diet": "veg", "allergens": [], "city": "Bengaluru", "budget": 500}).json()["token"]
    mock_w = {"city": "Bengaluru", "temp_c": 25, "condition": "Light Rain", "icon": "🌦️", "bucket": "rainy", "is_day": 1, "weather_code": 53, "source": "open-meteo"}
    with patch("backend.app.routers.chat.get_city_weather", return_value=mock_w):
        r = client.get("/api/suggestions", headers={"Authorization": f"Bearer {tok}"})
        assert r.status_code == 200
        assert r.json()["weather"]["condition"] == "Light Rain"
