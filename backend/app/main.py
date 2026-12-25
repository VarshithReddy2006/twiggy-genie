from __future__ import annotations

import asyncio
import logging
import os
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.app.config import DEV_JWT_SECRET, settings
from backend.app.database import SessionLocal, init_db
from backend.app.mcp.server import MCPBearerAuthMiddleware, create_mcp_server
from backend.app.models import Restaurant
from backend.app.routers.auth import auth_router, eval_router
from backend.app.routers.chat import chat_router
from backend.app.routers.commerce import commerce_router
from backend.app.routers.discovery import discovery_router
from backend.app.routers.groups import groups_router
from backend.app.routers.voice import voice_router
from backend.app.seed import seed_database
from backend.app.services.commerce import bind_app_event_loop, resume_inflight_orders


def create_app() -> FastAPI:
    mcp_server = create_mcp_server()
    mcp_asgi_app = mcp_server.streamable_http_app()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        is_prod = bool(os.getenv("RENDER")) or os.getenv("ENV", "").strip().lower() in ("prod", "production")
        if is_prod and (
            not settings.JWT_SECRET
            or settings.JWT_SECRET == DEV_JWT_SECRET
            or len(settings.JWT_SECRET.strip()) < 16
        ):
            raise RuntimeError(
                "Insecure JWT_SECRET configured in production. Set a strong unique JWT_SECRET environment variable."
            )
        if os.getenv("RENDER") and settings.DATABASE_URL.startswith("sqlite"):
            logging.getLogger("twiggy").warning(
                "Running with ephemeral SQLite on Render! Set DATABASE_URL to a PostgreSQL URL (e.g. Neon) for persistence."
            )
        init_db()
        with SessionLocal() as db:
            if db.query(Restaurant).count() == 0:
                seed_database(db)
        # Bind the serving loop so orders placed from worker threads (REST, chat) start their
        # lifecycle simulator, then resume any orders interrupted by a restart.
        bind_app_event_loop(asyncio.get_running_loop())
        resume_inflight_orders()
        async with mcp_server.session_manager.run():
            yield

    app = FastAPI(
        title="Twiggy Genie API & MCP Server",
        version="1.0.0",
        description="MCP-native food delivery backend with strict code-level guardrails.",
        lifespan=lifespan,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS or ["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    # Handle /mcp and /mcp/ directly with Bearer auth and zero 307 POST redirect
    app.add_middleware(MCPBearerAuthMiddleware, mcp_asgi_app=mcp_asgi_app)

    @app.get("/health", tags=["health"])
    def health():
        return {"status": "ok", "service": "twiggy-genie", "mcp_endpoint": "/mcp"}

    app.include_router(auth_router)
    app.include_router(eval_router)
    app.include_router(commerce_router)
    app.include_router(chat_router)
    app.include_router(voice_router)
    app.include_router(groups_router)
    app.include_router(discovery_router)
    return app


app = create_app()
