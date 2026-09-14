"""User helpers (default local user + registration)."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.models.credits import CreditTransaction, CreditWallet
from app.models.user import DEFAULT_USER_EMAIL, DEFAULT_USER_ID, User


def ensure_default_user(db: Session, settings: Settings | None = None) -> User:
    """Legacy system user for backfilled watches (no password login)."""
    cfg = settings or get_settings()
    user = db.get(User, DEFAULT_USER_ID)
    if user is None:
        user = db.scalar(select(User).where(User.email == DEFAULT_USER_EMAIL))
    if user is not None:
        _ensure_user_wallet(db, user, cfg)
        return user

    user = User(
        id=DEFAULT_USER_ID,
        email=DEFAULT_USER_EMAIL,
        display_name="Local user",
        password_hash=None,
    )
    db.add(user)
    db.flush()
    _ensure_user_wallet(db, user, cfg, create_bonus=False)
    db.commit()
    db.refresh(user)
    return user


def create_user_with_wallet(
    db: Session,
    *,
    email: str,
    display_name: str,
    password_hash: str | None,
    settings: Settings | None = None,
    telegram_chat_id: str | None = None,
    telegram_username: str | None = None,
    telegram_photo_url: str | None = None,
) -> User:
    cfg = settings or get_settings()
    user = User(
        email=email,
        display_name=display_name,
        password_hash=password_hash,
        telegram_chat_id=telegram_chat_id,
        telegram_username=telegram_username,
        telegram_photo_url=(telegram_photo_url or "").strip() or None,
        telegram_notify_enabled=True,
    )
    db.add(user)
    db.flush()
    _ensure_user_wallet(db, user, cfg, create_bonus=False)
    db.commit()
    db.refresh(user)
    return user


def _ensure_user_wallet(
    db: Session,
    user: User,
    cfg: Settings,
    *,
    create_bonus: bool = False,
) -> CreditWallet:
    wallet = db.scalar(select(CreditWallet).where(CreditWallet.user_id == user.id))
    if wallet is not None:
        return wallet

    # Reuse legacy singleton wallet id=1 if present without user_id
    legacy = db.get(CreditWallet, 1)
    if legacy is not None and legacy.user_id is None:
        legacy.user_id = user.id
        db.commit()
        db.refresh(legacy)
        return legacy

    initial = max(0, int(cfg.credits_initial_balance)) if create_bonus else 0
    wallet = CreditWallet(user_id=user.id, balance=initial)
    db.add(wallet)
    db.flush()
    if initial > 0:
        db.add(
            CreditTransaction(
                wallet_id=wallet.id,
                amount=initial,
                balance_after=initial,
                reason="bonus",
                note="Стартовый баланс",
            )
        )
    db.commit()
    db.refresh(wallet)
    return wallet
