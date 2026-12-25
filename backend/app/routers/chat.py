from __future__ import annotations

import asyncio
import json
from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from backend.app.agent.genie import get_time_of_day_suggestions, run_genie_turn
from backend.app.database import get_db
from backend.app.discovery.restaurants import clear_user_result_sets
from backend.app.models import ChatMessage, User
from backend.app.schemas import ChatRequest
from backend.app.security import get_current_user
from backend.app.services.commerce import get_user_usual_service
from backend.app.services.weather import get_city_weather

chat_router = APIRouter(prefix="/api", tags=["chat"])


@chat_router.get("/suggestions")
def suggestions(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    usual = get_user_usual_service(db, current_user)
    weather = get_city_weather(current_user.lat, current_user.lng, city=current_user.city)
    return get_time_of_day_suggestions(current_user, usual, weather=weather)


@chat_router.get("/chat/history")
def chat_history(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(ChatMessage)
        .filter(ChatMessage.user_id == current_user.id)
        .order_by(ChatMessage.id.asc())
        .limit(100)
        .all()
    )
    return {
        "messages": [
            {
                "id": m.id,
                "role": m.role,
                "content": m.content,
                "tool_calls": json.loads(m.tool_calls_json or "[]"),
                "created_at": m.created_at.isoformat() if m.created_at else None,
            }
            for m in rows
        ]
    }


@chat_router.delete("/chat/history")
def clear_chat_history(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.query(ChatMessage).filter(ChatMessage.user_id == current_user.id).delete()
    clear_user_result_sets(db, current_user)
    db.commit()
    return {"cleared": True}


@chat_router.post("/chat")
async def chat_stream(
    req: ChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Streaming SSE chat endpoint emitting tool-call traces, guardrail badges, preview cards, and text tokens."""
    # Pull persisted history if caller didn't pass one
    history = req.history
    if not history:
        prior = (
            db.query(ChatMessage)
            .filter(ChatMessage.user_id == current_user.id)
            .order_by(ChatMessage.id.desc())
            .limit(12)
            .all()
        )
        history = [
            {"role": m.role, "content": m.content, "tool_calls": json.loads(m.tool_calls_json or "[]")}
            for m in reversed(prior)
        ]

    weather = get_city_weather(current_user.lat, current_user.lng, city=current_user.city)
    result = await asyncio.to_thread(
        run_genie_turn,
        db,
        current_user,
        req.message,
        history=history,
        confirm_high_value=req.confirm_high_value,
        persist_messages=True,
        language=req.language,
        weather=weather,
    )

    async def event_stream():
        for tc in result.tool_calls:
            yield f"event: tool_call\ndata: {json.dumps({'name': tc['name'], 'args': tc['args']})}\n\n"
            yield (
                "event: tool_result\ndata: "
                + json.dumps(
                    {
                        "name": tc["name"],
                        "ok": tc["ok"],
                        "blocked": tc["blocked"],
                        "error_code": tc["error_code"],
                        "duration_ms": tc["duration_ms"],
                        "summary": tc["summary"],
                    }
                )
                + "\n\n"
            )
            await asyncio.sleep(0.01)

        if result.cart is not None:
            yield f"event: cart_update\ndata: {json.dumps(result.cart)}\n\n"
        if result.restaurant_results is not None:
            yield f"event: restaurant_results\ndata: {json.dumps(result.restaurant_results)}\n\n"
        if result.restaurant_results_updated is not None:
            yield f"event: restaurant_results_updated\ndata: {json.dumps(result.restaurant_results_updated)}\n\n"
        if result.restaurant_comparison is not None:
            yield f"event: restaurant_comparison\ndata: {json.dumps(result.restaurant_comparison)}\n\n"
        if result.restaurant_empty_state is not None:
            yield f"event: restaurant_empty_state\ndata: {json.dumps(result.restaurant_empty_state)}\n\n"
        if result.preview is not None:
            yield f"event: preview\ndata: {json.dumps(result.preview)}\n\n"
        if result.order_placed is not None:
            yield f"event: order_placed\ndata: {json.dumps(result.order_placed)}\n\n"

        # Stream reply in smooth small word chunks
        words = result.reply.split(" ")
        chunk_size = 3
        for i in range(0, len(words), chunk_size):
            piece = " ".join(words[i : i + chunk_size])
            if i + chunk_size < len(words):
                piece += " "
            yield f"event: token\ndata: {json.dumps({'text': piece})}\n\n"
            await asyncio.sleep(0.01)

        yield (
            "event: done\ndata: "
            + json.dumps(
                {
                    "mode": result.mode,
                    "latency_ms": result.latency_ms,
                    "tool_call_count": len(result.tool_calls),
                    "estimated_cost_usd": result.estimated_cost_usd,
                    "input_tokens": result.input_tokens,
                    "output_tokens": result.output_tokens,
                    "failover_errors": result.failover_errors,
                    "high_value_warning": result.high_value_warning,
                    "refused_unsafe": result.refused_unsafe,
                }
            )
            + "\n\n"
        )

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
