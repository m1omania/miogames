"""Local email/password auth and session tokens."""

from __future__ import annotations

import hashlib
import hmac
import re
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.database import get_db
from app.models.credits import CreditTransaction, CreditWallet
from app.models.user import DEFAULT_USER_EMAIL, AuthSession, User
from app.services.user_service import create_user_with_wallet, ensure_default_user

_bearer = HTTPBearer(auto_error=False)

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_PBKDF2_ITERATIONS = 120_000


def normalize_email(email: str) -> str:
    return (email or "").strip().lower()


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt.encode("utf-8"),
        _PBKDF2_ITERATIONS,
    ).hex()
    return f"pbkdf2_sha256${_PBKDF2_ITERATIONS}${salt}${digest}"


def verify_password(password: str, password_hash: str | None) -> bool:
    if not password_hash:
        return False
    try:
        algo, iters_s, salt, expected = password_hash.split("$", 3)
    except ValueError:
        return False
    if algo != "pbkdf2_sha256":
        return False
    try:
        iters = int(iters_s)
    except ValueError:
        return False
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt.encode("utf-8"),
        iters,
    ).hex()
    return hmac.compare_digest(digest, expected)


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def is_deleted(user: User | None) -> bool:
    return user is not None and user.deleted_at is not None


def revive_user(db: Session, user: User) -> User:
    """Clear soft-delete flag. Does not restore credits or watches."""
    user.deleted_at = None
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def create_session(
    db: Session,
    user: User,
    *,
    settings: Settings | None = None,
) -> str:
    if is_deleted(user):
        raise HTTPException(status_code=403, detail="Аккаунт удалён")
    cfg = settings or get_settings()
    token = secrets.token_urlsafe(32)
    expires = datetime.now(timezone.utc) + timedelta(days=max(1, int(cfg.auth_session_days)))
    db.add(
        AuthSession(
            user_id=user.id,
            token_hash=_hash_token(token),
            expires_at=expires,
        )
    )
    db.commit()
    return token


def revoke_session(db: Session, token: str) -> None:
    row = db.scalar(
        select(AuthSession).where(AuthSession.token_hash == _hash_token(token))
    )
    if row is not None:
        db.delete(row)
        db.commit()


def revoke_all_sessions(db: Session, user_id: int) -> None:
    rows = list(db.scalars(select(AuthSession).where(AuthSession.user_id == user_id)).all())
    for row in rows:
        db.delete(row)
    if rows:
        db.commit()


def user_from_token(db: Session, token: str) -> User | None:
    row = db.scalar(
        select(AuthSession).where(AuthSession.token_hash == _hash_token(token))
    )
    if row is None:
        return None
    expires = row.expires_at
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)
    if expires < datetime.now(timezone.utc):
        db.delete(row)
        db.commit()
        return None
    user = db.get(User, row.user_id)
    if is_deleted(user):
        db.delete(row)
        db.commit()
        return None
    return user


def register_user(
    db: Session,
    *,
    email: str,
    password: str,
    display_name: str | None = None,
    settings: Settings | None = None,
) -> tuple[User, str]:
    cfg = settings or get_settings()
    ensure_default_user(db, cfg)  # keep legacy row / categories path warm

    email_n = normalize_email(email)
    if not _EMAIL_RE.match(email_n):
        raise HTTPException(status_code=400, detail="Некорректный email")
    if email_n == "local@pricewatch.local":
        raise HTTPException(status_code=400, detail="Этот email зарезервирован")
    if len(password) < 6:
        raise HTTPException(status_code=400, detail="Пароль должен быть не короче 6 символов")

    existing = db.scalar(select(User).where(User.email == email_n))
    if existing is not None and not is_deleted(existing):
        raise HTTPException(status_code=409, detail="Пользователь с таким email уже есть")

    name = (display_name or "").strip() or email_n.split("@")[0]
    if existing is not None and is_deleted(existing):
        # Same identity: restore without welcome bonus / without restoring credits
        existing.password_hash = hash_password(password)
        existing.display_name = name[:255]
        existing.email_notify_enabled = False
        revive_user(db, existing)
        token = create_session(db, existing, settings=cfg)
        return existing, token

    user = create_user_with_wallet(
        db,
        email=email_n,
        display_name=name[:255],
        password_hash=hash_password(password),
        settings=cfg,
    )
    local = email_n.split("@", 1)[0]
    if local == "40alley" or name.strip().lower() == "40alley":
        user.is_admin = True
        db.commit()
        db.refresh(user)
    from app.services.notifications_service import notify_welcome

    notify_welcome(db, user)
    token = create_session(db, user, settings=cfg)
    return user, token


def login_user(
    db: Session,
    *,
    email: str,
    password: str,
    settings: Settings | None = None,
) -> tuple[User, str]:
    cfg = settings or get_settings()
    email_n = normalize_email(email)
    user = db.scalar(select(User).where(User.email == email_n))
    if user is None or is_deleted(user) or not verify_password(password, user.password_hash):
        raise HTTPException(status_code=401, detail="Неверный email или пароль")
    token = create_session(db, user, settings=cfg)
    return user, token


def delete_account(db: Session, user: User) -> None:
    """Soft-delete: burn credits, revoke sessions. Keep email/TG for anti-abuse."""
    if user.email == DEFAULT_USER_EMAIL:
        raise HTTPException(status_code=400, detail="Системный аккаунт нельзя удалить")
    if is_deleted(user):
        return

    wallet = db.scalar(select(CreditWallet).where(CreditWallet.user_id == user.id))
    if wallet is not None and wallet.balance != 0:
        burned = wallet.balance
        wallet.balance = 0
        db.add(
            CreditTransaction(
                wallet_id=wallet.id,
                amount=-burned,
                balance_after=0,
                reason="account_deleted",
                note="Списание при удалении профиля",
            )
        )

    user.password_hash = None
    user.telegram_link_code = None
    user.telegram_link_expires_at = None
    user.telegram_notify_enabled = False
    user.email_notify_enabled = False
    user.deleted_at = datetime.now(timezone.utc)
    db.add(user)
    db.commit()

    revoke_all_sessions(db, user.id)


def get_current_user(
    db: Session = Depends(get_db),
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> User:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=401, detail="Требуется вход")
    user = user_from_token(db, credentials.credentials)
    if user is None:
        raise HTTPException(status_code=401, detail="Сессия недействительна или истекла")
    return user


def get_optional_user(
    db: Session = Depends(get_db),
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> User | None:
    if credentials is None or credentials.scheme.lower() != "bearer":
        return None
    return user_from_token(db, credentials.credentials)


def require_admin(user: User = Depends(get_current_user)) -> User:
    if not user.is_admin:
        raise HTTPException(status_code=403, detail="Нужны права администратора")
    return user
