from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field, field_validator


class RegisterIn(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=6, max_length=128)
    display_name: Optional[str] = Field(default=None, max_length=255)

    @field_validator("email")
    @classmethod
    def strip_email(cls, value: str) -> str:
        return value.strip()

    @field_validator("display_name")
    @classmethod
    def strip_name(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class LoginIn(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def strip_email(cls, value: str) -> str:
        return value.strip()


class UserOut(BaseModel):
    id: int
    email: str
    display_name: str
    is_admin: bool = False
    email_notify_enabled: bool = False
    public_profile_enabled: bool = True
    telegram_photo_url: str | None = None
    has_password: bool = False
    has_real_email: bool = False
    telegram_linked: bool = False
    telegram_username: str | None = None
    created_at: datetime

    model_config = {"from_attributes": True}


class NotificationSettingsIn(BaseModel):
    email_notify_enabled: bool


class ProfileSettingsIn(BaseModel):
    public_profile_enabled: bool


class LinkEmailIn(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=6, max_length=128)

    @field_validator("email")
    @classmethod
    def strip_email(cls, value: str) -> str:
        return value.strip()


class LinkEmailOut(BaseModel):
    user: UserOut
    token: str | None = None
    merged: bool = False


class AuthOut(BaseModel):
    token: str
    user: UserOut
