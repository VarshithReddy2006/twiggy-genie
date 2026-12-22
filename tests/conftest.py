from __future__ import annotations

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

# Use isolated temp SQLite DB and fast simulator ticks for tests
TEST_DB_PATH = ROOT / "test_twiggy.db"
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB_PATH}"
os.environ["ORDER_SIM_INTERVAL_SECONDS"] = "0.2"
os.environ["JWT_SECRET"] = "test-secret-twiggy-genie-2026-hmac-sha256-long-key"
os.environ["GROQ_API_KEY"] = ""
os.environ["NEMOTRON_API_KEY"] = ""
os.environ["GEMINI_API_KEY"] = ""
os.environ["OPENAI_API_KEY"] = ""

import pytest
from fastapi.testclient import TestClient

from backend.app.database import Base, SessionLocal, engine
from backend.app.main import create_app
from backend.app.seed import seed_database


@pytest.fixture(scope="session", autouse=True)
def _setup_test_db():
    if TEST_DB_PATH.exists():
        TEST_DB_PATH.unlink()
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        seed_database(db)
    yield
    engine.dispose()
    if TEST_DB_PATH.exists():
        TEST_DB_PATH.unlink()


@pytest.fixture()
def client():
    app = create_app()
    with TestClient(app) as c:
        yield c


@pytest.fixture()
def db_session():
    with SessionLocal() as db:
        yield db
