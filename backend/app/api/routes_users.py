from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User
from app.schemas.profile import PublicProfileOut
from app.services import profile_service
from app.services.auth_service import get_optional_user

router = APIRouter(prefix="/api/users", tags=["users"])


@router.get("/{user_id}/public", response_model=PublicProfileOut)
def get_public_user_profile(
    user_id: int,
    db: Session = Depends(get_db),
    viewer: User | None = Depends(get_optional_user),
) -> PublicProfileOut:
    return profile_service.get_public_profile(db, user_id, viewer=viewer)
