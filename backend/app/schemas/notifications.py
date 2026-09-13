from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field, field_serializer


def _utc_isoformat(value: datetime | None) -> str | None:
    if value is None:
        return None
    from datetime import timezone

    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    else:
        value = value.astimezone(timezone.utc)
    return value.isoformat().replace("+00:00", "Z")


class NotificationOut(BaseModel):
    id: int
    kind: str
    title: str
    body: str
    watch_id: Optional[int] = None
    product_id: Optional[int] = None
    image_url: Optional[str] = None
    read_at: Optional[datetime] = None
    created_at: datetime

    model_config = {"from_attributes": True}

    @field_serializer("read_at", "created_at")
    def serialize_datetimes(self, value: datetime | None) -> str | None:
        return _utc_isoformat(value)


class NotificationsListOut(BaseModel):
    unread_count: int
    items: list[NotificationOut] = Field(default_factory=list)


class UnreadCountOut(BaseModel):
    unread_count: int
