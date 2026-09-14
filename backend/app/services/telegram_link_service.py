"""Process Telegram Bot API updates (login + profile link for Miogames)."""

from __future__ import annotations

import logging
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.user import User
from app.notifications.telegram import send_telegram_to_chat
from app.services.telegram_auth_service import LOGIN_PREFIX, complete_telegram_login

logger = logging.getLogger(__name__)

_HELP = (
    "Miogames — состязания и кредиты.\n"
    "Откройте приложение через кнопку бота или сайт miogames.ru."
)


def _aware(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def _command_name(text: str) -> str | None:
    if not text.startswith("/"):
        return None
    first = text.split(maxsplit=1)[0]
    return first[1:].split("@", 1)[0].lower()


async def process_telegram_update(db: Session, update: dict) -> None:
    """Handle one Bot API update. Safe to call from webhook or long-polling."""
    message = update.get("message") or update.get("edited_message") or {}
    text = (message.get("text") or message.get("caption") or "").strip()
    chat = message.get("chat") or {}
    chat_id = chat.get("id")
    from_user = message.get("from") or {}
    username = from_user.get("username")
    first_name = from_user.get("first_name")

    if chat_id is None or from_user.get("is_bot"):
        return

    command = _command_name(text)
    if command == "start":
        await _handle_start(
            db,
            chat_id=str(chat_id),
            text=text,
            username=str(username) if username else None,
            first_name=str(first_name) if first_name else None,
        )
        return
    if command in {"help"}:
        await send_telegram_to_chat(str(chat_id), _HELP)
        return
    if command:
        await send_telegram_to_chat(str(chat_id), _HELP)
        return

    if text:
        await send_telegram_to_chat(str(chat_id), _HELP)


async def _handle_start(
    db: Session,
    *,
    chat_id: str,
    text: str,
    username: str | None,
    first_name: str | None,
) -> None:
    parts = text.split(maxsplit=1)
    code = parts[1].strip() if len(parts) > 1 else ""
    if not code:
        await send_telegram_to_chat(chat_id, _HELP)
        return

    if code.startswith(LOGIN_PREFIX):
        user = complete_telegram_login(
            db,
            code=code,
            chat_id=chat_id,
            username=username,
            first_name=first_name,
        )
        if user is None:
            await send_telegram_to_chat(
                chat_id,
                "Код входа устарел или неверный. Нажмите «Войти через Telegram» на сайте ещё раз.",
            )
            return
        from app.config import get_settings

        base = (get_settings().public_base_url or "").strip().rstrip("/") or "https://miogames.ru"
        code_n = code[len(LOGIN_PREFIX) :] if code.startswith(LOGIN_PREFIX) else code
        markup = {
            "inline_keyboard": [
                [
                    {
                        "text": "Открыть Miogames",
                        "web_app": {"url": f"{base}/?tg_login={code_n}"},
                    }
                ]
            ]
        }
        await send_telegram_to_chat(
            chat_id,
            f"Готово, {user.display_name}! Нажмите кнопку ниже — вход в приложение выполнится сам.\n"
            "Если открывали сайт в браузере — вернитесь во вкладку и нажмите «Я вошёл — продолжить».",
            reply_markup=markup,
        )
        logger.info("Telegram login user_id=%s chat_id=%s", user.id, chat_id)
        return

    now = datetime.now(timezone.utc)
    user = db.scalar(select(User).where(User.telegram_link_code == code))
    if user is None:
        await send_telegram_to_chat(
            chat_id,
            "Код устарел или неверный. Запросите новую ссылку в профиле Miogames.",
        )
        return

    exp = _aware(user.telegram_link_expires_at)
    if exp is None or exp < now:
        await send_telegram_to_chat(
            chat_id,
            "Срок действия ссылки истёк. Создайте новую в профиле Miogames.",
        )
        return

    others = list(
        db.scalars(
            select(User).where(
                User.telegram_chat_id == chat_id,
                User.id != user.id,
            )
        ).all()
    )
    for other in others:
        other.telegram_chat_id = None
        other.telegram_username = None

    user.telegram_chat_id = chat_id
    user.telegram_username = username
    user.telegram_notify_enabled = True
    user.telegram_link_code = None
    user.telegram_link_expires_at = None
    db.commit()

    from app.services.telegram_avatar_service import refresh_telegram_avatar

    refresh_telegram_avatar(db, user)

    await send_telegram_to_chat(
        chat_id,
        "Готово! Telegram привязан к аккаунту Miogames.",
    )
    logger.info("Telegram linked user_id=%s chat_id=%s", user.id, chat_id)
