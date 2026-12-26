from __future__ import annotations

from collections.abc import Generator
from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from backend.app.config import settings


def _make_engine(url: str):
    is_sqlite = url.startswith("sqlite")
    connect_args = {"check_same_thread": False} if is_sqlite else {}
    eng = create_engine(url, connect_args=connect_args, pool_pre_ping=not is_sqlite)
    if is_sqlite:
        @event.listens_for(eng, "connect")
        def _enable_fk(dbapi_conn, _conn_record):
            cursor = dbapi_conn.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()
    return eng


engine = _make_engine(settings.DATABASE_URL)
SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def _ensure_migrations() -> None:
    from sqlalchemy import inspect, text

    inspector = inspect(engine)
    tables = set(inspector.get_table_names())
    if "group_order_items" in tables:
        cols = {c["name"] for c in inspector.get_columns("group_order_items")}
        if "edit_token" not in cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE group_order_items ADD COLUMN edit_token VARCHAR(64) NOT NULL DEFAULT ''"))
    if "chat_messages" in tables:
        cols = {c["name"] for c in inspector.get_columns("chat_messages")}
        if "presentation_json" not in cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE chat_messages ADD COLUMN presentation_json TEXT"))


def init_db() -> None:
    from backend.app import models  # noqa: F401
    Base.metadata.create_all(bind=engine)
    _ensure_migrations()


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
