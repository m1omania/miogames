"""Per-user Telegram linking and webhook."""

from __future__ import annotations

import logging
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models.user import User
from app.notifications.telegram import fetch_bot_username
from app.services.auth_service import get_current_user
from app.services.telegram_link_service import process_telegram_update

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/telegram", tags=["telegram"])

LINK_TTL_MINUTES = 15


class TelegramStatusOut(BaseModel):
    linked: bool
    notify_enabled: bool
    username: str | None = None
    chat_id: str | None = None
    bot_username: str | None = None
    deep_link: str | None = None
    link_pending: bool = False


class TelegramLinkOut(BaseModel):
    deep_link: str
    bot_username: str
    expires_at: str


class TelegramSettingsIn(BaseModel):
    notify_enabled: bool


def _aware(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def _status_for(user: User, bot_username: str | None = None) -> TelegramStatusOut:
    linked = bool((user.telegram_chat_id or "").strip())
    pending = False
    deep_link = None
    code = (user.telegram_link_code or "").strip()
    exp = _aware(user.telegram_link_expires_at)
    now = datetime.now(timezone.utc)
    if not linked and code and exp and exp > now and bot_username:
        pending = True
        deep_link = f"https://t.me/{bot_username}?start={code}"
    return TelegramStatusOut(
        linked=linked,
        notify_enabled=bool(user.telegram_notify_enabled),
        username=user.telegram_username,
        chat_id=user.telegram_chat_id if linked else None,
        bot_username=bot_username,
        deep_link=deep_link,
        link_pending=pending,
    )


@router.get("/status", response_model=TelegramStatusOut)
async def telegram_status(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> TelegramStatusOut:
    db.refresh(user)
    bot = await fetch_bot_username()
    return _status_for(user, bot)


@router.post("/link", response_model=TelegramLinkOut)
async def create_link(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> TelegramLinkOut:
    settings = get_settings()
    if not settings.tg_bot_token.strip():
        raise HTTPException(status_code=503, detail="Telegram-бот не настроен на сервере")

    bot = await fetch_bot_username()
    if not bot:
        raise HTTPException(status_code=503, detail="Не удалось получить имя бота")

    code = secrets.token_urlsafe(9).replace("-", "").replace("_", "")[:12]
    expires = datetime.now(timezone.utc) + timedelta(minutes=LINK_TTL_MINUTES)
    user.telegram_link_code = code
    user.telegram_link_expires_at = expires
    db.commit()
    db.refresh(user)

    return TelegramLinkOut(
        deep_link=f"https://t.me/{bot}?start={code}",
        bot_username=bot,
        expires_at=expires.isoformat(),
    )


@router.delete("/link", response_model=TelegramStatusOut)
async def unlink_telegram(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> TelegramStatusOut:
    from app.services.auth_service import has_password_login

    if not has_password_login(user):
        raise HTTPException(
            status_code=400,
            detail="Сначала привяжите почту — иначе потеряете вход в аккаунт",
        )
    user.telegram_chat_id = None
    user.telegram_username = None
    user.telegram_link_code = None
    user.telegram_link_expires_at = None
    db.commit()
    db.refresh(user)
    bot = await fetch_bot_username()
    return _status_for(user, bot)


@router.patch("/settings", response_model=TelegramStatusOut)
async def update_settings(
    payload: TelegramSettingsIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> TelegramStatusOut:
    user.telegram_notify_enabled = bool(payload.notify_enabled)
    db.commit()
    db.refresh(user)
    bot = await fetch_bot_username()
    return _status_for(user, bot)


@router.post("/webhook")
async def telegram_webhook(
    request: Request,
    db: Session = Depends(get_db),
    x_telegram_bot_api_secret_token: str | None = Header(default=None),
) -> dict:
    """Optional: kept for hosts Telegram can reach. Prod VPS uses long-polling."""
    settings = get_settings()
    secret = (settings.tg_webhook_secret or "").strip()
    if secret and x_telegram_bot_api_secret_token != secret:
        raise HTTPException(status_code=403, detail="Invalid webhook secret")

    try:
        update = await request.json()
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Invalid JSON") from exc

    await process_telegram_update(db, update)
    return {"ok": True}
