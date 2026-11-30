"""Telegram deep-link login / registration + Mini App initData auth."""

from __future__ import annotations

import hashlib
import hmac
import json
import secrets
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qsl

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.models.user import TelegramLoginSession, User
from app.notifications.telegram import fetch_bot_username
from app.services.auth_service import create_session
from app.services.user_service import create_user_with_wallet

LOGIN_PREFIX = "login_"
LOGIN_TTL_MINUTES = 10
WEBAPP_MAX_AGE_SEC = 86400


def _aware(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def _new_code() -> str:
    return secrets.token_urlsafe(9).replace("-", "").replace("_", "")[:12]


def upsert_telegram_user(
    db: Session,
    *,
    chat_id: str,
    username: str | None,
    first_name: str | None = None,
    photo_url: str | None = None,
    settings: Settings | None = None,
) -> tuple[User, bool]:
    """Find or create user by telegram chat id. Returns (user, created)."""
    from app.services.auth_service import is_deleted, revive_user

    cfg = settings or get_settings()
    cid = str(chat_id).strip()
    photo = (photo_url or "").strip() or None
    user = db.scalar(select(User).where(User.telegram_chat_id == cid))
    if user is not None:
        if username:
            user.telegram_username = str(username).lstrip("@")
        from app.services.telegram_avatar_service import (
            is_ephemeral_telegram_cdn,
            avatar_exists,
            local_avatar_url,
        )

        # Never clobber a durable local cache with ephemeral t.me CDN links.
        if ((user.telegram_photo_url or "").strip() == local_avatar_url(int(user.id))
                or avatar_exists(int(user.id))):
            user.telegram_photo_url = local_avatar_url(int(user.id))
        elif photo and not is_ephemeral_telegram_cdn(photo):
            user.telegram_photo_url = photo
        elif photo and not (user.telegram_photo_url or "").strip():
            user.telegram_photo_url = photo
        user.telegram_notify_enabled = True
        if is_deleted(user):
            # Same Telegram identity: restore without welcome bonus / credits
            revive_user(db, user)
        else:
            db.commit()
            db.refresh(user)
        from app.services.auth_service import apply_admin_flags

        apply_admin_flags(db, user, cfg)
        return user, False

    uname = (username or "").strip().lstrip("@")
    name = (first_name or "").strip() or uname or f"tg{cid}"
    email = f"tg{cid}@telegram.local"
    if db.scalar(select(User).where(User.email == email)) is not None:
        email = f"tg{cid}_{secrets.token_hex(3)}@telegram.local"
    user = create_user_with_wallet(
        db,
        email=email,
        display_name=name[:255],
        password_hash=None,
        settings=cfg,
        telegram_chat_id=cid,
        telegram_username=uname or None,
        telegram_photo_url=photo,
    )
    from app.services.auth_service import apply_admin_flags

    apply_admin_flags(db, user, cfg)
    from app.services.notifications_service import notify_welcome

    notify_welcome(db, user)

    others = list(
        db.scalars(
            select(User).where(User.telegram_chat_id == cid, User.id != user.id)
        ).all()
    )
    for other in others:
        other.telegram_chat_id = None
        other.telegram_username = None
    if others:
        db.commit()
    return user, True


def validate_webapp_init_data(
    init_data: str,
    bot_token: str,
    *,
    max_age_sec: int = WEBAPP_MAX_AGE_SEC,
) -> dict:
    """Validate Telegram.WebApp.initData. Returns parsed fields (user is a dict)."""
    raw = (init_data or "").strip()
    if not raw or not bot_token.strip():
        raise HTTPException(status_code=400, detail="Нет initData")

    pairs = dict(parse_qsl(raw, keep_blank_values=True))
    received_hash = pairs.pop("hash", None)
    if not received_hash:
        raise HTTPException(status_code=400, detail="Нет hash в initData")
    # Keep `signature` in the HMAC data-check-string (exclude only for Ed25519 third-party checks).

    data_check_string = "\n".join(f"{k}={v}" for k, v in sorted(pairs.items()))
    secret_key = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    calculated = hmac.new(secret_key, data_check_string.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(calculated, received_hash):
        raise HTTPException(status_code=401, detail="Неверная подпись Telegram")

    try:
        auth_date = int(pairs.get("auth_date") or "0")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Некорректный auth_date") from exc
    now = int(datetime.now(timezone.utc).timestamp())
    if auth_date <= 0 or now - auth_date > max_age_sec:
        raise HTTPException(status_code=401, detail="initData устарел")

    user_raw = pairs.get("user")
    if not user_raw:
        raise HTTPException(status_code=400, detail="В initData нет user")
    try:
        user_obj = json.loads(user_raw)
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=400, detail="Некорректный user в initData") from exc
    if not isinstance(user_obj, dict) or user_obj.get("id") is None:
        raise HTTPException(status_code=400, detail="Некорректный user в initData")

    return {"user": user_obj, "auth_date": auth_date, "raw": pairs}


def login_with_webapp_init_data(
    db: Session,
    *,
    init_data: str,
    settings: Settings | None = None,
) -> tuple[User, str]:
    cfg = settings or get_settings()
    if not cfg.tg_bot_token.strip():
        raise HTTPException(status_code=503, detail="Telegram-бот не настроен")

    parsed = validate_webapp_init_data(init_data, cfg.tg_bot_token)
    tg_user = parsed["user"]
    user, _created = upsert_telegram_user(
        db,
        chat_id=str(tg_user["id"]),
        username=tg_user.get("username"),
        first_name=tg_user.get("first_name"),
        photo_url=tg_user.get("photo_url"),
        settings=cfg,
    )
    from app.services.telegram_avatar_service import refresh_telegram_avatar

    user = refresh_telegram_avatar(db, user)
    from app.services.credits_service import ensure_skachuha_ledger

    ensure_skachuha_ledger(db, user, settings=cfg)
    token = create_session(db, user, settings=cfg)
    return user, token


def validate_login_widget(
    payload: dict,
    bot_token: str,
    *,
    max_age_sec: int = WEBAPP_MAX_AGE_SEC,
) -> dict:
    """
    Validate Telegram Login Widget callback payload.
    secret_key = SHA256(bot_token); hash = HMAC(secret_key, data_check_string).
    """
    data = {str(k): str(v) for k, v in payload.items() if v is not None and str(k) != "hash"}
    received_hash = str(payload.get("hash") or "")
    if not received_hash:
        raise HTTPException(status_code=400, detail="Нет hash")

    data_check_string = "\n".join(f"{k}={v}" for k, v in sorted(data.items()))
    secret_key = hashlib.sha256(bot_token.encode()).digest()
    calculated = hmac.new(secret_key, data_check_string.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(calculated, received_hash):
        raise HTTPException(status_code=401, detail="Неверная подпись Telegram")

    try:
        auth_date = int(data.get("auth_date") or "0")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Некорректный auth_date") from exc
    now = int(datetime.now(timezone.utc).timestamp())
    if auth_date <= 0 or now - auth_date > max_age_sec:
        raise HTTPException(status_code=401, detail="Данные входа устарели")

    if not data.get("id"):
        raise HTTPException(status_code=400, detail="Нет id пользователя")
    return data


def login_with_widget(
    db: Session,
    *,
    payload: dict,
    settings: Settings | None = None,
) -> tuple[User, str]:
    cfg = settings or get_settings()
    if not cfg.tg_bot_token.strip():
        raise HTTPException(status_code=503, detail="Telegram-бот не настроен")
    data = validate_login_widget(payload, cfg.tg_bot_token)
    user, _created = upsert_telegram_user(
        db,
        chat_id=str(data["id"]),
        username=data.get("username"),
        first_name=data.get("first_name"),
        photo_url=data.get("photo_url"),
        settings=cfg,
    )
    from app.services.telegram_avatar_service import refresh_telegram_avatar

    user = refresh_telegram_avatar(db, user)
    from app.services.credits_service import ensure_skachuha_ledger

    ensure_skachuha_ledger(db, user, settings=cfg)
    token = create_session(db, user, settings=cfg)
    return user, token


def public_bot_username(settings: Settings | None = None) -> str:
    cfg = settings or get_settings()
    return (cfg.tg_bot_username or "").strip().lstrip("@") or "miogames_bot"


async def start_telegram_login(db: Session, *, settings: Settings | None = None) -> dict:
    cfg = settings or get_settings()
    if not cfg.tg_bot_token.strip():
        raise HTTPException(status_code=503, detail="Telegram-бот не настроен")

    bot = await fetch_bot_username()
    if not bot:
        raise HTTPException(status_code=503, detail="Не удалось получить имя бота")

    code = _new_code()
    expires = datetime.now(timezone.utc) + timedelta(minutes=LOGIN_TTL_MINUTES)
    db.add(TelegramLoginSession(code=code, expires_at=expires))
    db.commit()

    return {
        "code": code,
        "deep_link": f"https://t.me/{bot}?start={LOGIN_PREFIX}{code}",
        "bot_username": bot,
        "expires_at": expires.isoformat(),
    }


def poll_telegram_login(db: Session, *, code: str) -> dict | None:
    """Return AuthOut payload when login completed, or None if still pending.

    If the browser missed the first ready response (mobile tab freeze), mint a
    fresh session while the login code is still within TTL.
    """
    code_n = (code or "").strip()
    if code_n.startswith(LOGIN_PREFIX):
        code_n = code_n[len(LOGIN_PREFIX) :]
    if not code_n:
        raise HTTPException(status_code=400, detail="Нет кода")

    row = db.scalar(select(TelegramLoginSession).where(TelegramLoginSession.code == code_n))
    if row is None:
        raise HTTPException(status_code=404, detail="Код не найден")

    exp = _aware(row.expires_at)
    now = datetime.now(timezone.utc)
    if exp is None or exp < now:
        raise HTTPException(status_code=410, detail="Срок действия ссылки истёк")

    if row.user_id is None:
        return None

    user = db.get(User, row.user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="Пользователь не найден")

    token = (row.session_token or "").strip()
    if not token:
        # First poll already consumed the token while the tab was backgrounded.
        token = create_session(db, user)
        row.session_token = token
        db.commit()
    else:
        row.session_token = None
        db.commit()
    return {"token": token, "user": user}


def complete_telegram_login(
    db: Session,
    *,
    code: str,
    chat_id: str,
    username: str | None,
    first_name: str | None = None,
    settings: Settings | None = None,
) -> User | None:
    """Called from bot /start login_<code>."""
    cfg = settings or get_settings()
    code_n = (code or "").strip()
    if code_n.startswith(LOGIN_PREFIX):
        code_n = code_n[len(LOGIN_PREFIX) :]
    if not code_n:
        return None

    row = db.scalar(select(TelegramLoginSession).where(TelegramLoginSession.code == code_n))
    if row is None:
        return None
    exp = _aware(row.expires_at)
    now = datetime.now(timezone.utc)
    if exp is None or exp < now:
        return None
    if row.session_token:
        return db.get(User, row.user_id) if row.user_id else None

    user, _created = upsert_telegram_user(
        db,
        chat_id=chat_id,
        username=username,
        first_name=first_name,
        settings=cfg,
    )
    from app.services.telegram_avatar_service import refresh_telegram_avatar

    user = refresh_telegram_avatar(db, user)
    from app.services.credits_service import ensure_skachuha_ledger

    ensure_skachuha_ledger(db, user, settings=cfg)
    token = create_session(db, user, settings=cfg)
    row.session_token = token
    row.user_id = user.id
    db.commit()
    return user
