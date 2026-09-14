"""Create and query in-app notifications."""

from __future__ import annotations

import logging
from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.notification import Notification
from app.models.user import User
from app.schemas.notifications import NotificationOut

logger = logging.getLogger(__name__)


def create_notification(
    db: Session,
    *,
    user_id: int,
    kind: str,
    title: str,
    body: str,
    commit: bool = True,
) -> Notification:
    row = Notification(
        user_id=user_id,
        kind=kind,
        title=title[:255],
        body=body,
    )
    db.add(row)
    if commit:
        db.commit()
        db.refresh(row)
    else:
        db.flush()
    return row


def list_notifications(
    db: Session,
    user: User,
    *,
    limit: int = 50,
    unread_only: bool = False,
) -> list[Notification]:
    q = select(Notification).where(Notification.user_id == user.id)
    if unread_only:
        q = q.where(Notification.read_at.is_(None))
    return list(
        db.scalars(q.order_by(Notification.id.desc()).limit(limit)).all()
    )


def notifications_to_out(db: Session, rows: list[Notification]) -> list[NotificationOut]:
    out: list[NotificationOut] = []
    for row in rows:
        item = NotificationOut.model_validate(row)
        out.append(item)
    return out


def notification_to_out(db: Session, row: Notification) -> NotificationOut:
    return notifications_to_out(db, [row])[0]


def unread_count(db: Session, user: User) -> int:
    return int(
        db.scalar(
            select(func.count())
            .select_from(Notification)
            .where(
                Notification.user_id == user.id,
                Notification.read_at.is_(None),
            )
        )
        or 0
    )


def mark_read(db: Session, user: User, notification_id: int) -> Notification | None:
    row = db.scalar(
        select(Notification).where(
            Notification.id == notification_id,
            Notification.user_id == user.id,
        )
    )
    if row is None:
        return None
    if row.read_at is None:
        row.read_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(row)
    return row


def mark_all_read(db: Session, user: User) -> int:
    rows = list(
        db.scalars(
            select(Notification).where(
                Notification.user_id == user.id,
                Notification.read_at.is_(None),
            )
        ).all()
    )
    now = datetime.now(timezone.utc)
    for row in rows:
        row.read_at = now
    db.commit()
    return len(rows)


def notify_system(
    db: Session,
    user_id: int,
    *,
    title: str,
    body: str,
    commit: bool = True,
) -> Notification:
    return create_notification(
        db,
        user_id=user_id,
        kind="system",
        title=title,
        body=body,
        commit=commit,
    )


def notify_welcome(db: Session, user: User) -> Notification:
    return notify_system(
        db,
        user.id,
        title="Добро пожаловать в Miogames",
        body=(
            f"Привет, {user.display_name}! Играй в турниры с лягушатами и зарабатывай награды."
        ),
    )


async def deliver_prediction_channels(db: Session, payloads: list[dict]) -> None:
    """Send Telegram (and optional email) for contest / system alert payloads."""
    from app.notifications.telegram import send_telegram_to_chat

    for payload in payloads:
        user = db.get(User, int(payload["user_id"]))
        if user is None or getattr(user, "deleted_at", None) is not None:
            continue
        text = str(payload.get("text") or "")
        email_text = str(payload.get("email_text") or text)
        subject = str(payload.get("subject") or "Miogames")
        reply_markup = payload.get("reply_markup")
        if not isinstance(reply_markup, dict):
            reply_markup = None
        chat_id = (user.telegram_chat_id or "").strip()
        photo_bytes = payload.get("photo_bytes")
        photo_raw = photo_bytes if isinstance(photo_bytes, (bytes, bytearray)) else None
        photo_filename = str(payload.get("photo_filename") or "card.png")
        with_brand = bool(payload.get("with_brand_image", True)) and not photo_raw
        if chat_id and user.telegram_notify_enabled:
            ok = await send_telegram_to_chat(
                chat_id,
                text,
                with_brand_image=with_brand,
                photo_bytes=photo_raw,
                photo_filename=photo_filename,
                reply_markup=reply_markup,
            )
            if not ok:
                logger.warning(
                    "Telegram channel delivery failed user_id=%s chat_id=%s",
                    user.id,
                    chat_id,
                )
        elif user.telegram_notify_enabled and not chat_id:
            logger.info("Telegram skipped user_id=%s (no chat_id)", user.id)

        if bool(getattr(user, "email_notify_enabled", False)):
            recipient = (user.email or "").strip()
            # Skip placeholder TG emails — nothing real to deliver to.
            if (
                not recipient
                or recipient.endswith("@telegram.local")
                or recipient.endswith("@miogames.local")
            ):
                continue
            try:
                from app.notifications.email import send_email

                await send_email(
                    to=recipient,
                    subject=subject,
                    body=email_text,
                    include_brand_image=with_brand,
                    photo_bytes=bytes(photo_raw) if photo_raw else None,
                    photo_filename=photo_filename,
                )
            except Exception:
                logger.exception("Email channel delivery failed user_id=%s", user.id)
