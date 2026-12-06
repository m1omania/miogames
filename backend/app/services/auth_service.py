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


def email_is_configured_admin(email: str | None, settings: Settings | None = None) -> bool:
    cfg = settings or get_settings()
    email_n = normalize_email(email or "")
    return bool(email_n) and email_n in cfg.admin_email_set


def apply_admin_flags(db: Session, user: User, settings: Settings | None = None) -> bool:
    """Sync is_admin from ADMIN_EMAILS / ADMIN_TELEGRAM_USERNAMES. Returns True if changed."""
    cfg = settings or get_settings()
    want = email_is_configured_admin(user.email, cfg)
    if not want:
        uname = (getattr(user, "telegram_username", None) or "").strip().lstrip("@").lower()
        want = bool(uname) and uname in cfg.admin_telegram_username_set
    if bool(user.is_admin) == want:
        return False
    user.is_admin = want
    db.add(user)
    db.commit()
    db.refresh(user)
    if want:
        _maybe_bootstrap_admin_credits(db, user, cfg)
    return True


def _maybe_bootstrap_admin_credits(db: Session, user: User, settings: Settings) -> None:
    grant = max(0, int(settings.admin_bootstrap_credits or 0))
    if grant <= 0:
        return
    from app.services import credits_service

    bal = credits_service.get_balance(db, user)
    if bal > 0:
        return
    credits_service.grant_credits(
        db,
        user,
        amount=grant,
        reason="admin_grant",
        note="Bootstrap credits for admin",
    )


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
    apply_admin_flags(db, user, cfg)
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
    apply_admin_flags(db, user, cfg)
    token = create_session(db, user, settings=cfg)
    return user, token


def is_placeholder_email(email: str | None) -> bool:
    value = (email or "").strip().lower()
    return value.endswith("@telegram.local") or value.endswith("@miogames.local")


def has_password_login(user: User) -> bool:
    return bool(user.password_hash) and not is_placeholder_email(user.email)


def _transfer_credits(db: Session, *, source: User, target: User) -> int:
    """Move wallet balance from source to target. Returns transferred amount."""
    from app.services.credits_service import ensure_wallet

    src_wallet = ensure_wallet(db, source)
    amount = int(src_wallet.balance or 0)
    if amount <= 0:
        return 0
    tgt_wallet = ensure_wallet(db, target)
    src_wallet.balance = 0
    db.add(
        CreditTransaction(
            wallet_id=src_wallet.id,
            amount=-amount,
            balance_after=0,
            reason="account_merge",
            note=f"Перенос на аккаунт #{target.id}",
        )
    )
    tgt_wallet.balance = int(tgt_wallet.balance or 0) + amount
    db.add(
        CreditTransaction(
            wallet_id=tgt_wallet.id,
            amount=amount,
            balance_after=tgt_wallet.balance,
            reason="account_merge",
            note=f"Перенос с аккаунта #{source.id}",
        )
    )
    return amount


def _aware_dt(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def _transfer_notify_subs(db: Session, *, source: User, target: User) -> int:
    """Move contest notify opt-ins from source → target (merge OR of enabled)."""
    from app.models.miogames import MiogamesPartnerNotifySub

    rows = list(
        db.scalars(
            select(MiogamesPartnerNotifySub).where(MiogamesPartnerNotifySub.user_id == source.id)
        ).all()
    )
    moved = 0
    for row in rows:
        existing = db.scalar(
            select(MiogamesPartnerNotifySub).where(
                MiogamesPartnerNotifySub.partner_id == row.partner_id,
                MiogamesPartnerNotifySub.user_id == target.id,
            )
        )
        if existing is None:
            row.user_id = target.id
            db.add(row)
            moved += 1
            continue
        if int(row.enabled or 0) == 1:
            existing.enabled = 1
        src_sos = _aware_dt(row.last_sos_at)
        tgt_sos = _aware_dt(existing.last_sos_at)
        if src_sos and (tgt_sos is None or src_sos > tgt_sos):
            existing.last_sos_at = row.last_sos_at
        src_rem = _aware_dt(row.last_reminder_at)
        tgt_rem = _aware_dt(existing.last_reminder_at)
        if src_rem and (tgt_rem is None or src_rem > tgt_rem):
            existing.last_reminder_at = row.last_reminder_at
        existing.last_progress_day = max(
            int(existing.last_progress_day or 0),
            int(row.last_progress_day or 0),
        )
        existing.updated_at = datetime.now(timezone.utc)
        db.add(existing)
        db.delete(row)
        moved += 1
    return moved


def link_email_account(
    db: Session,
    user: User,
    *,
    email: str,
    password: str,
    settings: Settings | None = None,
) -> tuple[User, str | None, bool]:
    """Attach email/password to current user, or merge into existing email account.

    Returns (user, new_session_token_or_none, merged).
    """
    cfg = settings or get_settings()
    email_n = normalize_email(email)
    if not _EMAIL_RE.match(email_n):
        raise HTTPException(status_code=400, detail="Некорректный email")
    if email_n.endswith("@telegram.local") or email_n.endswith("@miogames.local"):
        raise HTTPException(status_code=400, detail="Этот email зарезервирован")
    if len(password) < 6:
        raise HTTPException(status_code=400, detail="Пароль должен быть не короче 6 символов")

    if has_password_login(user) and normalize_email(user.email) == email_n:
        user.password_hash = hash_password(password)
        db.add(user)
        db.commit()
        db.refresh(user)
        return user, None, False

    if has_password_login(user) and normalize_email(user.email) != email_n:
        raise HTTPException(
            status_code=400,
            detail="Почта уже привязана. Войдите через неё, чтобы сменить пароль.",
        )

    existing = db.scalar(select(User).where(User.email == email_n))
    if existing is not None and existing.id != user.id and not is_deleted(existing):
        if not verify_password(password, existing.password_hash):
            raise HTTPException(
                status_code=409,
                detail="Этот email уже занят. Введите пароль от того аккаунта, чтобы объединить.",
            )
        # Merge Telegram identity + credits + notify subs into the email account.
        chat_id = (user.telegram_chat_id or "").strip() or None
        tg_username = (user.telegram_username or "").strip() or None
        photo = (user.telegram_photo_url or "").strip() or None

        others = list(
            db.scalars(
                select(User).where(
                    User.telegram_chat_id == chat_id,
                    User.id != existing.id,
                )
            ).all()
        ) if chat_id else []
        for other in others:
            other.telegram_chat_id = None
            other.telegram_username = None

        if chat_id:
            existing.telegram_chat_id = chat_id
            existing.telegram_username = tg_username
            existing.telegram_notify_enabled = True
            if photo and not (existing.telegram_photo_url or "").strip():
                existing.telegram_photo_url = photo

        # Linked a real mailbox — deliver contest alerts there too.
        existing.email_notify_enabled = True
        _transfer_notify_subs(db, source=user, target=existing)
        _transfer_credits(db, source=user, target=existing)

        user.telegram_chat_id = None
        user.telegram_username = None
        user.telegram_link_code = None
        user.telegram_link_expires_at = None
        user.deleted_at = datetime.now(timezone.utc)
        db.add(user)
        db.add(existing)
        db.commit()
        db.refresh(existing)
        revoke_all_sessions(db, user.id)
        token = create_session(db, existing, settings=cfg)
        return existing, token, True

    if existing is not None and is_deleted(existing):
        # Reclaim soft-deleted email identity onto current Telegram account.
        existing.email = f"deleted_{existing.id}_{secrets.token_hex(3)}@miogames.local"
        db.add(existing)
        db.flush()

    user.email = email_n
    user.password_hash = hash_password(password)
    user.email_notify_enabled = True
    if (user.telegram_chat_id or "").strip():
        user.telegram_notify_enabled = True
    db.add(user)
    db.commit()
    db.refresh(user)
    return user, None, False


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
    apply_admin_flags(db, user)
    return user


def get_optional_user(
    db: Session = Depends(get_db),
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> User | None:
    if credentials is None or credentials.scheme.lower() != "bearer":
        return None
    user = user_from_token(db, credentials.credentials)
    if user is not None:
        apply_admin_flags(db, user)
    return user


def require_admin(user: User = Depends(get_current_user)) -> User:
    if not user.is_admin:
        raise HTTPException(status_code=403, detail="Нужны права администратора")
    return user
