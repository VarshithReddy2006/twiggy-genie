from __future__ import annotations

import asyncio
import json
import hashlib
import logging
from dataclasses import asdict
from sqlalchemy.exc import IntegrityError
from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from backend.app.agent.genie import AgentTurnResult, get_time_of_day_suggestions, run_genie_turn
from backend.app.database import SessionLocal, get_db
from backend.app.discovery.restaurants import clear_user_result_sets
from backend.app.models import ChatMessage, ChatTurnReceipt, Order, User
from backend.app.schemas import ChatRequest
from backend.app.security import get_current_user
from backend.app.services.commerce import get_user_usual_service, serialize_cart
from backend.app.services.weather import get_city_weather

chat_router = APIRouter(prefix="/api", tags=["chat"])


@chat_router.get("/suggestions")
def suggestions(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    usual = get_user_usual_service(db, current_user)
    weather = get_city_weather(current_user.lat, current_user.lng, city=current_user.city)
    return get_time_of_day_suggestions(current_user, usual, weather=weather)


def _safe_json_obj(raw: str | None) -> dict | None:
    if not raw:
        return None
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        return None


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
                "presentation": _safe_json_obj(getattr(m, "presentation_json", None)),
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

    user_id = current_user.id

    def _state_signature(sess):
        cart = serialize_cart(sess, sess.get(User, user_id))
        order_ids = sorted(o.id for o in sess.query(Order).filter(Order.user_id == user_id).all())
        return (
            [(i["dish_id"], i["quantity"]) for i in cart["items"]],
            order_ids,
        )

    def execute_turn():
        # Worker owns its session even if the browser disconnects while a tool is executing.
        with SessionLocal() as worker_db:
            user = worker_db.get(User, user_id)
            receipt = None
            before_sig = _state_signature(worker_db) if req.request_id else None
            if req.request_id:
                fingerprint = hashlib.sha256(json.dumps(
                    [req.message, req.language, req.confirm_high_value], ensure_ascii=False
                ).encode()).hexdigest()
                key = (user_id, req.request_id)
                receipt = worker_db.get(ChatTurnReceipt, key)
                if receipt is None:
                    receipt = ChatTurnReceipt(user_id=user_id, request_id=req.request_id, fingerprint=fingerprint)
                    worker_db.add(receipt)
                    try:
                        worker_db.commit()
                    except IntegrityError:
                        worker_db.rollback()
                        receipt = worker_db.get(ChatTurnReceipt, key)
                    else:
                        # Only the worker that won the reservation may execute the request.
                        try:
                            return run_reserved(worker_db, user, receipt)
                        except Exception:
                            worker_db.rollback()
                            # Clear the pending receipt ONLY if no cart/order mutation occurred so safe retries work.
                            try:
                                if _state_signature(worker_db) == before_sig:
                                    stale = worker_db.get(ChatTurnReceipt, key)
                                    if stale is not None and stale.result_json is None:
                                        worker_db.delete(stale)
                                        worker_db.commit()
                            except Exception:
                                worker_db.rollback()
                            raise
                if receipt.fingerprint != fingerprint:
                    raise ValueError("Request identifier was already used for another message.")
                if receipt.result_json is None:
                    raise ValueError("This submission is still processing or its outcome is uncertain. Check your cart and orders before submitting a new request.")
                replay = AgentTurnResult(**json.loads(receipt.result_json))
                replay.cart = serialize_cart(worker_db, user)
                return replay
            return run_reserved(worker_db, user, None)

    def run_reserved(worker_db, user, receipt):
        weather = get_city_weather(user.lat, user.lng, city=user.city, timeout_seconds=2.0)
        result = run_genie_turn(
            worker_db, user, req.message, history=history,
            confirm_high_value=req.confirm_high_value, persist_messages=True,
            language=req.language, weather=weather,
        )
        if receipt is not None:
            payload = asdict(result)
            payload.pop("turn_started_at", None)
            payload.pop("deadline", None)
            receipt.result_json = json.dumps(payload)
            worker_db.commit()
        if result.failover_errors:
            logging.getLogger("twiggy.chat").warning("Chat provider failover: %s", result.failover_errors)
        return result

    async def event_stream():
        # Send headers and an SSE comment immediately; keep intermediaries alive while
        # the bounded provider chain works. Never cancel a potentially committed mutation.
        yield ": connected\n\n"
        task = asyncio.create_task(asyncio.to_thread(execute_turn))
        try:
            while not task.done():
                try:
                    await asyncio.wait_for(asyncio.shield(task), timeout=5)
                except asyncio.TimeoutError:
                    yield ": working\n\n"
            result = task.result()
        except asyncio.CancelledError:
            # The independent worker completes and writes the receipt for a retry.
            task.add_done_callback(lambda t: t.exception() if not t.cancelled() else None)
            raise
        except Exception as exc:
            logging.getLogger("twiggy.chat").exception("Chat turn failed")
            message = str(exc) if isinstance(exc, ValueError) else "Chat processing failed. Check your cart and orders before retrying."
            yield f"event: error\ndata: {json.dumps({'message': message})}\n\n"
            return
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
        if result.meal_combo is not None:
            yield f"event: meal_combo\ndata: {json.dumps(result.meal_combo)}\n\n"
        if result.cart_summary is not None:
            yield f"event: cart_summary\ndata: {json.dumps(result.cart_summary)}\n\n"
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
