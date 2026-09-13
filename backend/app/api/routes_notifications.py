from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User
from app.schemas.notifications import NotificationOut, NotificationsListOut, UnreadCountOut
from app.services import notifications_service
from app.services.auth_service import get_current_user

router = APIRouter(prefix="/api/notifications", tags=["notifications"])


@router.get("", response_model=NotificationsListOut)
def get_notifications(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> NotificationsListOut:
    items = notifications_service.list_notifications(db, user, limit=50)
    return NotificationsListOut(
        unread_count=notifications_service.unread_count(db, user),
        items=notifications_service.notifications_to_out(db, items),
    )


@router.get("/unread-count", response_model=UnreadCountOut)
def get_unread_count(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> UnreadCountOut:
    return UnreadCountOut(unread_count=notifications_service.unread_count(db, user))


@router.post("/{notification_id}/read", response_model=NotificationOut)
def read_one(
    notification_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> NotificationOut:
    row = notifications_service.mark_read(db, user, notification_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Уведомление не найдено")
    return notifications_service.notification_to_out(db, row)


@router.post("/read-all", response_model=UnreadCountOut)
def read_all(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> UnreadCountOut:
    notifications_service.mark_all_read(db, user)
    return UnreadCountOut(unread_count=0)
