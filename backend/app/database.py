"""SQLite/Postgres bootstrap for Miogames (contests only)."""

from __future__ import annotations

import logging
import os
from collections.abc import Generator
from pathlib import Path

from sqlalchemy import create_engine, select, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import get_settings

logger = logging.getLogger(__name__)


class Base(DeclarativeBase):
    pass


def _resolve_database_url() -> str:
    settings = get_settings()
    url = settings.database_url
    if os.getenv("AMVERA") and url.startswith("sqlite:") and "/data/" not in url:
        return "sqlite:////data/miogames.db"
    if os.getenv("VERCEL") and url.startswith("sqlite:") and "/tmp/" not in url:
        return "sqlite:////tmp/miogames.db"
    return url


settings = get_settings()
database_url = _resolve_database_url()
_is_sqlite = database_url.startswith("sqlite")
connect_args = {"check_same_thread": False} if _is_sqlite else {}
engine = create_engine(
    database_url,
    connect_args=connect_args,
    pool_pre_ping=not _is_sqlite,
    pool_size=10 if _is_sqlite else 5,
    max_overflow=20 if _is_sqlite else 10,
    pool_timeout=60,
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

_USER_EXTRA_COLUMNS = {
    "password_hash": "VARCHAR(255)",
    "is_admin": "BOOLEAN DEFAULT 0",
    "telegram_chat_id": "VARCHAR(64)",
    "telegram_username": "VARCHAR(128)",
    "telegram_photo_url": "VARCHAR(1024)",
    "telegram_notify_enabled": "BOOLEAN DEFAULT 1",
    "telegram_link_code": "VARCHAR(32)",
    "telegram_link_expires_at": "DATETIME",
    "email_notify_enabled": "BOOLEAN DEFAULT 0",
    "public_profile_enabled": "BOOLEAN DEFAULT 1",
    "is_bot": "BOOLEAN DEFAULT 0",
    "solar_player_uid": "VARCHAR(64)",
    "deleted_at": "DATETIME",
}

_MIOGAMES_PARTNER_EXTRA_COLUMNS = {
    "theme": "VARCHAR(16) DEFAULT 'frog'",
    "logo_url": "VARCHAR(1024)",
    "guaranteed_amount": "INTEGER DEFAULT 0",
    "guaranteed_unlocked": "INTEGER DEFAULT 1",
    "floor_hit_alerted": "INTEGER DEFAULT 0",
    "entry_fee": "INTEGER DEFAULT 0",
    "min_players": "INTEGER DEFAULT 1",
    "max_players": "INTEGER DEFAULT 0",
    "referral_bonus_credits": "INTEGER DEFAULT 0",
    "last_press_alert_at": "DATETIME",
    "settled_at": "DATETIME",
}

_MIOGAMES_PARTNER_STAT_EXTRA = {
    "entered": "INTEGER DEFAULT 0",
    "payout_credits": "INTEGER DEFAULT 0",
    "paid_out": "INTEGER DEFAULT 0",
}

_MIOGAMES_NOTIFY_EXTRA = {
    "last_sos_at": "DATETIME",
    "last_reminder_at": "DATETIME",
    "last_progress_day": "INTEGER DEFAULT 0",
}

_CREDIT_WALLET_EXTRA_COLUMNS = {
    "solar_bonus_cents": "INTEGER DEFAULT 0",
}


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _pg_column_type(sqlite_type: str) -> str:
    """Map lightweight SQLite DDL fragments to Postgres."""
    t = sqlite_type
    t = t.replace("DATETIME", "TIMESTAMPTZ")
    t = t.replace("BOOLEAN DEFAULT 0", "BOOLEAN DEFAULT FALSE")
    t = t.replace("BOOLEAN DEFAULT 1", "BOOLEAN DEFAULT TRUE")
    return t


def _table_exists(conn, name: str) -> bool:
    if _is_sqlite:
        row = conn.execute(
            text("SELECT name FROM sqlite_master WHERE type='table' AND name=:n"),
            {"n": name},
        ).fetchone()
        return row is not None
    row = conn.execute(
        text(
            "SELECT 1 FROM information_schema.tables "
            "WHERE table_schema='public' AND table_name=:n"
        ),
        {"n": name},
    ).fetchone()
    return row is not None


def _ensure_columns(conn, table: str, columns: dict[str, str]) -> None:
    if not _table_exists(conn, table):
        return
    if _is_sqlite:
        rows = conn.execute(text(f"PRAGMA table_info({table})")).fetchall()
        existing = {r[1] for r in rows}
    else:
        rows = conn.execute(
            text(
                "SELECT column_name FROM information_schema.columns "
                "WHERE table_schema='public' AND table_name=:t"
            ),
            {"t": table},
        ).fetchall()
        existing = {r[0] for r in rows}
    for name, col_type in columns.items():
        if name not in existing:
            ddl_type = col_type if _is_sqlite else _pg_column_type(col_type)
            conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {ddl_type}"))


def _ensure_extra_columns() -> None:
    with engine.begin() as conn:
        _ensure_columns(conn, "users", _USER_EXTRA_COLUMNS)
        _ensure_columns(conn, "miogames_partners", _MIOGAMES_PARTNER_EXTRA_COLUMNS)
        _ensure_columns(conn, "miogames_partner_stats", _MIOGAMES_PARTNER_STAT_EXTRA)
        _ensure_columns(conn, "miogames_partner_notify_subs", _MIOGAMES_NOTIFY_EXTRA)
        _ensure_columns(conn, "credit_wallets", _CREDIT_WALLET_EXTRA_COLUMNS)


def _ensure_admins(db: Session) -> None:
    from app.models.user import User

    changed = False
    for user in db.scalars(select(User)).all():
        local = (user.email or "").split("@", 1)[0].strip().lower()
        name = (user.display_name or "").strip().lower()
        if local == "40alley" or name == "40alley":
            if not user.is_admin:
                user.is_admin = True
                changed = True
    if changed:
        db.commit()


def init_db() -> None:
    import app.models  # noqa: F401 — register metadata

    if database_url.startswith("sqlite:////data/"):
        Path("/data").mkdir(parents=True, exist_ok=True)

    Base.metadata.create_all(bind=engine)
    _ensure_extra_columns()

    if _is_sqlite:
        with engine.begin() as conn:
            conn.execute(text("PRAGMA journal_mode=WAL"))
            conn.execute(text("PRAGMA busy_timeout=30000"))

    db = SessionLocal()
    try:
        _ensure_admins(db)
        try:
            from app.services.miogames_bots import ensure_miogames_bots

            ensure_miogames_bots(db)
        except Exception:
            logger.exception("Miogames bot seed failed during init_db")
    finally:
        db.close()
