"""Public user profiles."""

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.miogames import MiogamesScore
from app.models.user import User
from app.schemas.profile import PublicProfileOut
from app.services import auth_service, miogames_service
from app.services.telegram_avatar_service import public_avatar_url


def get_public_profile(
    db: Session,
    user_id: int,
    viewer: User | None = None,
) -> PublicProfileOut:
    user = db.get(User, user_id)
    if user is None or auth_service.is_deleted(user):
        raise HTTPException(status_code=404, detail="Пользователь не найден")

    is_owner = viewer is not None and viewer.id == user.id
    is_admin_viewer = viewer is not None and bool(viewer.is_admin) and not is_owner
    is_public = bool(getattr(user, "public_profile_enabled", True))
    is_bot = bool(getattr(user, "is_bot", False))
    can_view = is_public or is_owner or is_admin_viewer
    photo = public_avatar_url(user)

    score = db.scalar(select(MiogamesScore).where(MiogamesScore.user_id == user.id))
    press_count = int(score.press_count or 0) if score else 0
    hold_ms = int(score.hold_ms or 0) if score else 0
    miogames_credits = int(score.miogames_credits_earned or 0) if score else 0
    points = miogames_service.compute_score(press_count, hold_ms)
    status = miogames_service.resolve_status(points)
    status_title = status.title if status is not None else None

    if not can_view:
        return PublicProfileOut(
            id=user.id,
            display_name=user.display_name or "Пользователь",
            telegram_photo_url=photo,
            is_public=False,
            is_owner=False,
            is_admin_viewer=False,
            is_bot=is_bot,
            miogames_press_count=0,
            miogames_hold_ms=0,
            miogames_credits_earned=0,
            miogames_status_title=None,
        )

    return PublicProfileOut(
        id=user.id,
        display_name=user.display_name or "Пользователь",
        telegram_photo_url=photo,
        is_public=is_public,
        is_owner=is_owner,
        is_admin_viewer=is_admin_viewer,
        is_bot=is_bot,
        miogames_press_count=press_count,
        miogames_hold_ms=hold_ms,
        miogames_credits_earned=miogames_credits,
        miogames_status_title=status_title,
    )
