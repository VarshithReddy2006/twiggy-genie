from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import MagicMock, patch
from backend.app.config import settings


def _token(client) -> dict[str, str]:
    tok = client.post("/api/eval/token", json={"diet": "veg", "allergens": [], "city": "Bengaluru", "budget": 500}).json()["token"]
    return {"Authorization": f"Bearer {tok}"}


def test_voice_requires_auth(client):
    r = client.post("/api/voice/transcribe", files={"file": ("clip.webm", b"fake", "audio/webm")})
    assert r.status_code == 401


def test_voice_validation_and_transcription(client, monkeypatch):
    h = _token(client)

    # Unavailable when GROQ_API_KEY is missing
    monkeypatch.setattr(settings, "GROQ_API_KEY", "")
    r503 = client.post("/api/voice/transcribe", headers=h, files={"file": ("clip.webm", b"abc", "audio/webm")})
    assert r503.status_code == 503

    monkeypatch.setattr(settings, "GROQ_API_KEY", "gsk_test_dummy")

    # Empty clip rejected
    r_empty = client.post("/api/voice/transcribe", headers=h, files={"file": ("clip.webm", b"", "audio/webm")})
    assert r_empty.status_code == 400

    # Oversized clip (> 5 MB) rejected
    big = b"0" * (5 * 1024 * 1024 + 10)
    r_big = client.post("/api/voice/transcribe", headers=h, files={"file": ("clip.webm", big, "audio/webm")})
    assert r_big.status_code == 413

    # Happy path with mocked Groq Whisper client
    fake_client = MagicMock()
    fake_client.audio.transcriptions.create.return_value = SimpleNamespace(
        text="Bhaiya thoda spicy veg snack bhejo under 300"
    )
    with patch("backend.app.routers.voice.OpenAI", return_value=fake_client):
        r_ok = client.post("/api/voice/transcribe", headers=h, files={"file": ("clip.webm", b"RIFFfakewav", "audio/wav")})
        assert r_ok.status_code == 200
        assert r_ok.json()["provider"] == "groq:whisper-large-v3-turbo"
        assert "spicy veg snack" in r_ok.json()["text"]


def test_requirements_includes_python_multipart():
    from pathlib import Path
    req_text = (Path(__file__).resolve().parents[1] / "backend" / "requirements.txt").read_text(encoding="utf-8")
    assert "python-multipart" in req_text
