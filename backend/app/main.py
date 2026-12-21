from __future__ import annotations

from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.app.config import settings
from backend.app.database import SessionLocal, init_db
from backend.app.models import Restaurant
from backend.app.routers.auth import auth_router, eval_router
from backend.app.routers.commerce import commerce_router
from backend.app.seed import seed_database


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    with SessionLocal() as db:
        if db.query(Restaurant).count() == 0:
            seed_database(db)
    yield


def create_app() -> FastAPI:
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

    @app.get("/health", tags=["health"])
    def health():
        return {"status": "ok", "service": "twiggy-genie"}

    app.include_router(auth_router)
    app.include_router(eval_router)
    app.include_router(commerce_router)
    return app


app = create_app()
