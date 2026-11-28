"""Download Telegram profile photos into durable local or S3 media storage."""

from __future__ import annotations

import logging

from botocore.exceptions import BotoCoreError, ClientError

from sqlalchemy.orm import Session

from app.models.user import User
from app.notifications.telegram import download_user_profile_photo
from app.services.media_storage import media_exists, save_media, uses_s3

logger = logging.getLogger(__name__)

_AVATAR_MAX_BYTES = 2 * 1024 * 1024


def local_avatar_url(user_id: int) -> str:
    return f"/media/avatars/{int(user_id)}.jpg"


def avatar_exists(user_id: int) -> bool:
    try:
        return media_exists("avatars", f"{int(user_id)}.jpg")
    except (BotoCoreError, ClientError):
        logger.warning("Avatar storage unavailable user_id=%s", user_id)
        return False


def is_ephemeral_telegram_cdn(url: str | None) -> bool:
    value = (url or "").strip().lower()
    if not value:
        return False
    return "t.me/" in value or "telegram.org" in value or "telegram-cdn" in value


def public_avatar_url(user: User) -> str | None:
    """URL safe for <img> in our web app. Skip broken Telegram CDN hotlinks."""
    url = (user.telegram_photo_url or "").strip() or None
    if uses_s3():
        # A stored URL is written only after a successful upload. Avoid a remote
        # HEAD per player when rendering leaderboards and live game responses.
        if not url or is_ephemeral_telegram_cdn(url):
            return None
        return url
    if not url:
        if avatar_exists(int(user.id)):
            return local_avatar_url(int(user.id))
        return None
    if url.startswith("/media/avatars/") or url.startswith("/bots/"):
        if url.startswith("/media/avatars/") and not avatar_exists(int(user.id)):
            return None
        return url
    if is_ephemeral_telegram_cdn(url):
        if avatar_exists(int(user.id)):
            return local_avatar_url(int(user.id))
        return None
    return url


def heal_cached_avatar_url(db: Session, user: User) -> User:
    """Point DB at local cache when the file exists but telegram_photo_url is still CDN."""
    wanted = local_avatar_url(int(user.id))
    if (user.telegram_photo_url or "").strip() == wanted:
        return user
    if not avatar_exists(int(user.id)):
        return user
    user.telegram_photo_url = wanted
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def user_out(user: User):
    """UserOut with a durable avatar URL (never ephemeral Telegram CDN)."""
    from app.schemas.auth import UserOut
    from app.services.auth_service import has_password_login, is_placeholder_email

    base = UserOut.model_validate(user)
    return base.model_copy(
        update={
            "telegram_photo_url": public_avatar_url(user),
            "has_password": has_password_login(user),
            "has_real_email": not is_placeholder_email(user.email),
            "telegram_linked": bool((user.telegram_chat_id or "").strip()),
            "telegram_username": (user.telegram_username or "").strip() or None,
        }
    )


def is_cached_avatar(url: str | None, user_id: int) -> bool:
    value = (url or "").strip()
    if value != local_avatar_url(user_id):
        return False
    return uses_s3() or avatar_exists(user_id)


def needs_avatar_refresh(user: User) -> bool:
    chat_id = (user.telegram_chat_id or "").strip()
    if not chat_id:
        return False
    return not is_cached_avatar(user.telegram_photo_url, int(user.id))


def refresh_telegram_avatar(db: Session, user: User, *, force: bool = False) -> User:
    """Fetch Telegram profile photo and store under /media/avatars/{id}.jpg."""
    chat_id = (user.telegram_chat_id or "").strip()
    if not chat_id:
        return user
    if not force and is_cached_avatar(user.telegram_photo_url, int(user.id)):
        return user

    try:
        data = download_user_profile_photo(chat_id)
    except Exception as exc:
        logger.warning("Telegram avatar download failed user_id=%s: %r", user.id, exc)
        return user
    if not data:
        return user
    if len(data) > _AVATAR_MAX_BYTES:
        logger.warning("Telegram avatar too large user_id=%s size=%s", user.id, len(data))
        return user

    try:
        save_media("avatars", f"{int(user.id)}.jpg", data)
    except (BotoCoreError, ClientError):
        logger.warning("Avatar upload unavailable user_id=%s", user.id)
        return user
    user.telegram_photo_url = local_avatar_url(int(user.id))
    db.add(user)
    db.commit()
    db.refresh(user)
    logger.info("Telegram avatar cached user_id=%s", user.id)
    return user


def ensure_telegram_avatar(db: Session, user: User) -> User:
    """Refresh from Telegram if needed, then heal DB URL to the local file."""
    if needs_avatar_refresh(user):
        user = refresh_telegram_avatar(db, user)
    return heal_cached_avatar_url(db, user)
