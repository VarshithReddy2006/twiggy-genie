from __future__ import annotations

import io
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from openai import OpenAI

from backend.app.config import settings
from backend.app.models import User
from backend.app.security import get_current_user

voice_router = APIRouter(prefix="/api/voice", tags=["voice"])

MAX_AUDIO_BYTES = 5 * 1024 * 1024  # 5 MB (~30-60s webm/wav clip)
ALLOWED_EXTENSIONS = (".webm", ".wav", ".mp3", ".m4a", ".ogg", ".flac", ".mp4")
DOMAIN_PROMPT = (
    "Twiggy Genie Indian food ordering request in English or Hinglish. "
    "Common terms: biryani, masala dosa, paneer, idli, pav bhaji, jain, veg, egg, non-veg, "
    "peanut, dairy, gluten, shellfish, soy, spicy, kam spicy, under 300 rupees, do kar do, order kar do, haan."
)


@voice_router.post("/transcribe")
async def transcribe_audio(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
):
    """Bonus B1: transcribe English/Hinglish voice ordering clips via Groq Whisper."""
    if not settings.GROQ_API_KEY:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Voice transcription unavailable: GROQ_API_KEY is not configured. Use browser speech fallback.",
        )

    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Audio clip is empty.")
    if len(raw) > MAX_AUDIO_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="Audio clip exceeds the 5 MB limit. Please record a shorter message.",
        )

    filename = file.filename or "audio.webm"
    if not any(filename.lower().endswith(ext) for ext in ALLOWED_EXTENSIONS):
        filename = "audio.webm"

    audio_buf = io.BytesIO(raw)
    audio_buf.name = filename

    try:
        client = OpenAI(
            api_key=settings.GROQ_API_KEY,
            base_url=settings.GROQ_BASE_URL,
            timeout=25.0,
        )
        result = client.audio.transcriptions.create(
            model="whisper-large-v3-turbo",
            file=audio_buf,
            prompt=DOMAIN_PROMPT,
            response_format="json",
        )
        text = (getattr(result, "text", "") or "").strip()
        return {
            "text": text,
            "provider": "groq:whisper-large-v3-turbo",
            "user_id": current_user.id,
        }
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Voice transcription failed: {type(exc).__name__}",
        ) from exc
