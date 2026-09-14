from fastapi import APIRouter, Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.database import get_db
from pydantic import BaseModel, Field

from app.schemas.auth import (
    AuthOut,
    LinkEmailIn,
    LinkEmailOut,
    LoginIn,
    NotificationSettingsIn,
    ProfileSettingsIn,
    RegisterIn,
    UserOut,
)
from app.services import auth_service, telegram_auth_service
from app.services.auth_service import get_current_user
from app.models.user import User
from app.services.telegram_avatar_service import ensure_telegram_avatar, user_out

router = APIRouter(prefix="/api/auth", tags=["auth"])
_bearer = HTTPBearer(auto_error=False)


class TelegramLoginStartOut(BaseModel):
    code: str
    deep_link: str
    bot_username: str
    expires_at: str


class TelegramLoginPollOut(BaseModel):
    status: str  # pending | ready
    token: str | None = None
    user: UserOut | None = None


class TelegramWebAppIn(BaseModel):
    init_data: str = Field(min_length=10)


class TelegramWidgetIn(BaseModel):
    id: int
    first_name: str | None = None
    last_name: str | None = None
    username: str | None = None
    photo_url: str | None = None
    auth_date: int
    hash: str


class TelegramBotOut(BaseModel):
    bot_username: str


@router.post("/register", response_model=AuthOut, status_code=201)
def register(payload: RegisterIn, db: Session = Depends(get_db)) -> AuthOut:
    user, token = auth_service.register_user(
        db,
        email=payload.email,
        password=payload.password,
        display_name=payload.display_name,
    )
    return AuthOut(token=token, user=user_out(user))


@router.post("/login", response_model=AuthOut)
def login(payload: LoginIn, db: Session = Depends(get_db)) -> AuthOut:
    user, token = auth_service.login_user(
        db,
        email=payload.email,
        password=payload.password,
    )
    return AuthOut(token=token, user=user_out(user))


@router.post("/logout", status_code=204)
def logout(
    db: Session = Depends(get_db),
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> None:
    if credentials and credentials.scheme.lower() == "bearer":
        auth_service.revoke_session(db, credentials.credentials)


@router.delete("/me", status_code=204)
def delete_me(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> None:
    auth_service.delete_account(db, user)


@router.get("/me", response_model=UserOut)
def me(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> UserOut:
    user = ensure_telegram_avatar(db, user)
    return user_out(user)


@router.patch("/me/notifications", response_model=UserOut)
def update_notification_settings(
    payload: NotificationSettingsIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> UserOut:
    user.email_notify_enabled = bool(payload.email_notify_enabled)
    db.add(user)
    db.commit()
    db.refresh(user)
    return user_out(user)


@router.patch("/me/settings", response_model=UserOut)
def update_profile_settings(
    payload: ProfileSettingsIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> UserOut:
    user.public_profile_enabled = bool(payload.public_profile_enabled)
    db.add(user)
    db.commit()
    db.refresh(user)
    return user_out(user)


@router.post("/me/email", response_model=LinkEmailOut)
def link_email(
    payload: LinkEmailIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> LinkEmailOut:
    """Attach a real email/password, or merge into an existing email account."""
    linked, token, merged = auth_service.link_email_account(
        db,
        user,
        email=payload.email,
        password=payload.password,
    )
    return LinkEmailOut(user=user_out(linked), token=token, merged=merged)


@router.post("/telegram/start", response_model=TelegramLoginStartOut)
async def telegram_login_start(db: Session = Depends(get_db)) -> TelegramLoginStartOut:
    data = await telegram_auth_service.start_telegram_login(db)
    return TelegramLoginStartOut(**data)


@router.get("/telegram/poll", response_model=TelegramLoginPollOut)
def telegram_login_poll(code: str, db: Session = Depends(get_db)) -> TelegramLoginPollOut:
    result = telegram_auth_service.poll_telegram_login(db, code=code)
    if result is None:
        return TelegramLoginPollOut(status="pending")
    return TelegramLoginPollOut(
        status="ready",
        token=result["token"],
        user=user_out(result["user"]),
    )


@router.post("/telegram/webapp", response_model=AuthOut)
def telegram_webapp_login(
    payload: TelegramWebAppIn,
    db: Session = Depends(get_db),
) -> AuthOut:
    user, token = telegram_auth_service.login_with_webapp_init_data(
        db, init_data=payload.init_data
    )
    return AuthOut(token=token, user=user_out(user))


@router.get("/telegram/bot")
def telegram_bot_public() -> dict:
    return {"bot_username": telegram_auth_service.public_bot_username()}


@router.post("/telegram/widget", response_model=AuthOut)
def telegram_widget_login(
    payload: TelegramWidgetIn,
    db: Session = Depends(get_db),
) -> AuthOut:
    user, token = telegram_auth_service.login_with_widget(
        db, payload=payload.model_dump(exclude_none=True)
    )
    return AuthOut(token=token, user=user_out(user))
