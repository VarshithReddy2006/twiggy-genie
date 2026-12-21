from __future__ import annotations

from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.app.config import settings
from backend.app.database import SessionLocal, init_db
from backend.app.mcp.server import MCPBearerAuthMiddleware, create_mcp_server
from backend.app.models import Restaurant
from backend.app.routers.auth import auth_router, eval_router
from backend.app.routers.chat import chat_router
from backend.app.routers.commerce import commerce_router
from backend.app.seed import seed_database


def create_app() -> FastAPI:
    mcp_server = create_mcp_server()
    mcp_asgi_app = mcp_server.streamable_http_app()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        init_db()
        with SessionLocal() as db:
            if db.query(Restaurant).count() == 0:
                seed_database(db)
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
    return app


app = create_app()
