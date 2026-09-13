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
