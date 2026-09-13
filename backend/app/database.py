from collections.abc import Generator
import os
from pathlib import Path

from sqlalchemy import create_engine, select, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import get_settings


class Base(DeclarativeBase):
    pass


def _resolve_database_url() -> str:
    settings = get_settings()
    url = settings.database_url
    # Amvera persistent volume
    if os.getenv("AMVERA") and url.startswith("sqlite:") and "/data/" not in url:
        return "sqlite:////data/pricewatch.db"
    # Serverless: only /tmp is writable
    if os.getenv("VERCEL") and url.startswith("sqlite:") and "/tmp/" not in url:
        return "sqlite:////tmp/pricewatch.db"
    return url


settings = get_settings()
database_url = _resolve_database_url()
connect_args = {"check_same_thread": False} if database_url.startswith("sqlite") else {}
engine = create_engine(
    database_url,
    connect_args=connect_args,
    pool_size=10 if database_url.startswith("sqlite") else 5,
    max_overflow=20 if database_url.startswith("sqlite") else 10,
    pool_timeout=60,
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

_WATCH_EXTRA_COLUMNS = {
    "image_url": "VARCHAR(1024)",
    "rating": "FLOAT",
    "reviews_count": "INTEGER",
    "region": "VARCHAR(128)",
    "sku": "VARCHAR(64)",
    "return_period": "VARCHAR(64)",
    "card_price": "FLOAT",
    "regular_price": "FLOAT",
    "prev_card_price": "FLOAT",
    "prev_regular_price": "FLOAT",
    "stock_qty": "INTEGER",
    "in_stock": "BOOLEAN DEFAULT 1",
    "min_card_price": "FLOAT",
    "max_card_price": "FLOAT",
    "min_regular_price": "FLOAT",
    "max_regular_price": "FLOAT",
    "user_id": "INTEGER",
    "product_id": "INTEGER",
    "checks_per_day": "INTEGER DEFAULT 1",
}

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
    "deleted_at": "DATETIME",
}

_WALLET_EXTRA_COLUMNS = {
    "user_id": "INTEGER",
}


_PRODUCT_EXTRA_COLUMNS = {
    "prev_card_price": "FLOAT",
    "prev_regular_price": "FLOAT",
    "short_description": "TEXT",
    "description": "TEXT",
    "pros_json": "JSON",
    "limitations_json": "JSON",
    "seo_title": "VARCHAR(120)",
    "seo_description": "VARCHAR(320)",
    "tags_json": "JSON",
    "ai_model": "VARCHAR(128)",
    "ai_prompt_version": "VARCHAR(32)",
    "ai_generated_at": "DATETIME",
    "ai_input_hash": "VARCHAR(64)",
    "ai_status": "VARCHAR(32)",
    "ai_raw_response": "TEXT",
    "price_insight_lines_json": "JSON",
    "price_insight_summary": "TEXT",
    "price_insight_metrics_json": "JSON",
    "price_insight_input_hash": "VARCHAR(64)",
    "price_insight_prompt_version": "VARCHAR(32)",
    "price_insight_generated_at": "DATETIME",
    "deleted_at": "DATETIME",
    "alternatives_discovered_at": "DATETIME",
    "alternatives_discovered_by_user_id": "INTEGER",
    "alternatives_shops_discovered_at_json": "JSON",
}

_COLLECTION_EXTRA_COLUMNS = {
    "ai_model": "VARCHAR(128)",
    "ai_prompt_version": "VARCHAR(32)",
    "ai_generated_at": "DATETIME",
    "ai_input_hash": "VARCHAR(64)",
    "ai_status": "VARCHAR(32)",
    "ai_raw_response": "TEXT",
}

_WIDGET_EXTRA_COLUMNS = {
    "logo_url": "VARCHAR(1024)",
    "accent_color": "VARCHAR(16) DEFAULT '#0f766e'",
    "background_color": "VARCHAR(16) DEFAULT '#ffffff'",
    "text_color": "VARCHAR(16) DEFAULT '#111827'",
    "button_text_color": "VARCHAR(16) DEFAULT '#ffffff'",
}

_PRODUCT_ALTERNATIVE_EXTRA_COLUMNS = {
    "cheaper_notified_at": "DATETIME",
    "cheaper_notified_alt_price": "FLOAT",
}

_ANALYZE_JOB_EXTRA_COLUMNS = {
    "fields_json": "JSON",
}

_PRICE_PREDICTION_EXTRA_COLUMNS = {
    "void_reason": "VARCHAR(32)",
}

_FROG_SCORE_EXTRA_COLUMNS = {
    "referral_code": "VARCHAR(32)",
    "referred_by_user_id": "INTEGER",
    "frog_credits_earned": "INTEGER DEFAULT 0",
}

_FROG_PARTNER_EXTRA_COLUMNS = {
    "logo_url": "VARCHAR(1024)",
    "theme": "VARCHAR(16) DEFAULT 'frog'",
    "guaranteed_unlocked": "INTEGER DEFAULT 0",
    "floor_hit_alerted": "INTEGER DEFAULT 0",
    "referral_bonus_credits": "INTEGER DEFAULT 0",
    "entry_fee": "INTEGER DEFAULT 0",
    "last_press_alert_at": "DATETIME",
    "min_players": "INTEGER DEFAULT 1",
    "max_players": "INTEGER DEFAULT 0",
}

_FROG_PARTNER_STAT_EXTRA_COLUMNS = {
    "entered": "INTEGER DEFAULT 0",
}

_FROG_PARTNER_NOTIFY_EXTRA_COLUMNS = {
    "last_reminder_at": "DATETIME",
    "last_progress_day": "INTEGER DEFAULT 0",
}

_FROG_PRESENCE_EXTRA_COLUMNS = {
    "pointer_x": "FLOAT",
    "pointer_y": "FLOAT",
}


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _table_exists(conn, name: str) -> bool:
    row = conn.execute(
        text("SELECT name FROM sqlite_master WHERE type='table' AND name=:n"),
        {"n": name},
    ).fetchone()
    return row is not None


def _ensure_sqlite_columns() -> None:
    if not database_url.startswith("sqlite"):
        return
    with engine.begin() as conn:
        if _table_exists(conn, "watches"):
            rows = conn.execute(text("PRAGMA table_info(watches)")).fetchall()
            existing = {row[1] for row in rows}
            for name, col_type in _WATCH_EXTRA_COLUMNS.items():
                if name not in existing:
                    conn.execute(text(f"ALTER TABLE watches ADD COLUMN {name} {col_type}"))

        if _table_exists(conn, "credit_wallets"):
            rows = conn.execute(text("PRAGMA table_info(credit_wallets)")).fetchall()
            existing = {row[1] for row in rows}
            for name, col_type in _WALLET_EXTRA_COLUMNS.items():
                if name not in existing:
                    conn.execute(text(f"ALTER TABLE credit_wallets ADD COLUMN {name} {col_type}"))

        if _table_exists(conn, "users"):
            rows = conn.execute(text("PRAGMA table_info(users)")).fetchall()
            existing = {row[1] for row in rows}
            for name, col_type in _USER_EXTRA_COLUMNS.items():
                if name not in existing:
                    conn.execute(text(f"ALTER TABLE users ADD COLUMN {name} {col_type}"))

        if _table_exists(conn, "products"):
            rows = conn.execute(text("PRAGMA table_info(products)")).fetchall()
            existing = {row[1] for row in rows}
            for name, col_type in _PRODUCT_EXTRA_COLUMNS.items():
                if name not in existing:
                    conn.execute(text(f"ALTER TABLE products ADD COLUMN {name} {col_type}"))

        if _table_exists(conn, "widgets"):
            rows = conn.execute(text("PRAGMA table_info(widgets)")).fetchall()
            existing = {row[1] for row in rows}
            for name, col_type in _WIDGET_EXTRA_COLUMNS.items():
                if name not in existing:
                    conn.execute(text(f"ALTER TABLE widgets ADD COLUMN {name} {col_type}"))

        if _table_exists(conn, "collections"):
            rows = conn.execute(text("PRAGMA table_info(collections)")).fetchall()
            existing = {row[1] for row in rows}
            for name, col_type in _COLLECTION_EXTRA_COLUMNS.items():
                if name not in existing:
                    conn.execute(text(f"ALTER TABLE collections ADD COLUMN {name} {col_type}"))

        if _table_exists(conn, "product_alternatives"):
            rows = conn.execute(text("PRAGMA table_info(product_alternatives)")).fetchall()
            existing = {row[1] for row in rows}
            for name, col_type in _PRODUCT_ALTERNATIVE_EXTRA_COLUMNS.items():
                if name not in existing:
                    conn.execute(
                        text(f"ALTER TABLE product_alternatives ADD COLUMN {name} {col_type}")
                    )

        if _table_exists(conn, "product_analyze_jobs"):
            rows = conn.execute(text("PRAGMA table_info(product_analyze_jobs)")).fetchall()
            existing = {row[1] for row in rows}
            for name, col_type in _ANALYZE_JOB_EXTRA_COLUMNS.items():
                if name not in existing:
                    conn.execute(
                        text(f"ALTER TABLE product_analyze_jobs ADD COLUMN {name} {col_type}")
                    )

        if _table_exists(conn, "price_predictions"):
            rows = conn.execute(text("PRAGMA table_info(price_predictions)")).fetchall()
            existing = {row[1] for row in rows}
            for name, col_type in _PRICE_PREDICTION_EXTRA_COLUMNS.items():
                if name not in existing:
                    conn.execute(
                        text(f"ALTER TABLE price_predictions ADD COLUMN {name} {col_type}")
                    )

        if _table_exists(conn, "frog_scores"):
            rows = conn.execute(text("PRAGMA table_info(frog_scores)")).fetchall()
            existing = {row[1] for row in rows}
            for name, col_type in _FROG_SCORE_EXTRA_COLUMNS.items():
                if name not in existing:
                    conn.execute(text(f"ALTER TABLE frog_scores ADD COLUMN {name} {col_type}"))

        if _table_exists(conn, "frog_partners"):
            rows = conn.execute(text("PRAGMA table_info(frog_partners)")).fetchall()
            existing = {row[1] for row in rows}
            for name, col_type in _FROG_PARTNER_EXTRA_COLUMNS.items():
                if name not in existing:
                    conn.execute(text(f"ALTER TABLE frog_partners ADD COLUMN {name} {col_type}"))

        if _table_exists(conn, "frog_partner_stats"):
            rows = conn.execute(text("PRAGMA table_info(frog_partner_stats)")).fetchall()
            existing = {row[1] for row in rows}
            for name, col_type in _FROG_PARTNER_STAT_EXTRA_COLUMNS.items():
                if name not in existing:
                    conn.execute(text(f"ALTER TABLE frog_partner_stats ADD COLUMN {name} {col_type}"))

        if _table_exists(conn, "frog_partner_notify_subs"):
            rows = conn.execute(text("PRAGMA table_info(frog_partner_notify_subs)")).fetchall()
            existing = {row[1] for row in rows}
            for name, col_type in _FROG_PARTNER_NOTIFY_EXTRA_COLUMNS.items():
                if name not in existing:
                    conn.execute(
                        text(f"ALTER TABLE frog_partner_notify_subs ADD COLUMN {name} {col_type}")
                    )

        for table in ("frog_presence", "frog_partner_presence"):
            if _table_exists(conn, table):
                rows = conn.execute(text(f"PRAGMA table_info({table})")).fetchall()
                existing = {row[1] for row in rows}
                for name, col_type in _FROG_PRESENCE_EXTRA_COLUMNS.items():
                    if name not in existing:
                        conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {col_type}"))


def _backfill_catalog(db: Session) -> None:
    """Link legacy watches to User + Product; copy snapshots into product_checks."""
    from app.models.catalog import ProductCheck
    from app.models.watch import PriceSnapshot, Watch
    from app.services.catalog_service import get_or_create_product
    from app.services.category_service import seed_categories
    from app.services.user_service import ensure_default_user

    seed_categories(db)
    user = ensure_default_user(db)

    watches = list(db.scalars(select(Watch)).all())
    for watch in watches:
        changed = False
        if watch.user_id is None:
            watch.user_id = user.id
            changed = True
        if watch.product_id is None:
            product = get_or_create_product(
                db, watch.product_url, marketplace=watch.marketplace
            )
            conflict = db.scalar(
                select(Watch).where(
                    Watch.user_id == watch.user_id,
                    Watch.product_id == product.id,
                    Watch.id != watch.id,
                )
            )
            if conflict is not None:
                # Same catalog product already linked for this user — drop duplicate row
                db.delete(watch)
                continue
            # Copy denormalized card fields onto empty product
            if watch.title and (not product.title or product.title == "Товар"):
                product.title = watch.title[:255]
            if watch.image_url and not product.image_url:
                product.image_url = watch.image_url
            if watch.last_price is not None and product.last_price is None:
                product.last_price = watch.last_price
                product.last_checked_at = watch.last_checked_at
            watch.product_id = product.id
            changed = True
        if changed:
            db.add(watch)
    db.commit()

    # Migrate per-watch snapshots → shared product check history (once)
    for watch in watches:
        if not watch.product_id:
            continue
        existing = db.scalar(
            select(ProductCheck.id).where(ProductCheck.product_id == watch.product_id).limit(1)
        )
        if existing is not None:
            continue
        snaps = list(
            db.scalars(
                select(PriceSnapshot)
                .where(PriceSnapshot.watch_id == watch.id)
                .order_by(PriceSnapshot.collected_at.asc())
            ).all()
        )
        for snap in snaps:
            db.add(
                ProductCheck(
                    product_id=watch.product_id,
                    price=snap.price,
                    currency=snap.currency,
                    in_stock=snap.in_stock,
                    success=True,
                    raw_title=snap.raw_title,
                    triggered_by_user_id=watch.user_id,
                    watch_id=watch.id,
                    collected_at=snap.collected_at,
                )
            )
    db.commit()


def _backfill_product_prev_prices(db: Session) -> None:
    """Derive shared prices on products from check history and sync to all watches."""
    from app.models.catalog import Product
    from app.models.watch import Watch
    from app.services.catalog_service import (
        get_recent_checks_by_product,
        hydrate_product_from_checks,
        list_product_checks,
        sync_watches_from_product,
    )

    products = list(db.scalars(select(Product)).all())
    by_checks = get_recent_checks_by_product(db, [p.id for p in products], per_product=2)
    for product in products:
        changed = False
        checks = by_checks.get(product.id) or list_product_checks(db, product.id, limit=2)
        if hydrate_product_from_checks(product, checks):
            changed = True
        if product.prev_card_price is None or product.prev_regular_price is None:
            if len(checks) >= 2 and checks[0].success and checks[1].success:
                if product.prev_card_price is None and checks[1].card_price is not None:
                    product.prev_card_price = checks[1].card_price
                    changed = True
                if product.prev_regular_price is None and checks[1].regular_price is not None:
                    product.prev_regular_price = checks[1].regular_price
                    changed = True
        if product.prev_card_price is None or product.prev_regular_price is None:
            donor = db.scalar(
                select(Watch)
                .where(Watch.product_id == product.id)
                .where(
                    (Watch.prev_card_price.is_not(None)) | (Watch.prev_regular_price.is_not(None))
                )
                .order_by(Watch.last_checked_at.desc().nullslast(), Watch.id.desc())
            )
            if donor is not None:
                if product.prev_card_price is None and donor.prev_card_price is not None:
                    product.prev_card_price = donor.prev_card_price
                    changed = True
                if product.prev_regular_price is None and donor.prev_regular_price is not None:
                    product.prev_regular_price = donor.prev_regular_price
                    changed = True
        if changed:
            db.add(product)
            sync_watches_from_product(db, product)
    db.commit()


def _ensure_admins(db: Session) -> None:
    """Grant admin to known accounts (local part or display name '40alley')."""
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
    _ensure_sqlite_columns()

    if database_url.startswith("sqlite"):
        with engine.begin() as conn:
            conn.execute(text("PRAGMA journal_mode=WAL"))
            conn.execute(text("PRAGMA busy_timeout=30000"))

    db = SessionLocal()
    try:
        _backfill_catalog(db)
        _backfill_product_prev_prices(db)
        _ensure_admins(db)
        try:
            from app.services.frog_bots import ensure_frog_bots

            ensure_frog_bots(db)
        except Exception:
            # Bots are best-effort; don't block boot
            import logging

            logging.getLogger(__name__).exception("Frog bot seed failed during init_db")
    finally:
        db.close()
