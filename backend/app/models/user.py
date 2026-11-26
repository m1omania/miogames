"""App users with local email/password auth."""

from datetime import datetime
from typing import Optional

from sqlalchemy import DateTime, ForeignKey, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base

DEFAULT_USER_ID = 1
DEFAULT_USER_EMAIL = "local@miogames.local"


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    display_name: Mapped[str] = mapped_column(String(255), nullable=False, default="Local user")
    # PBKDF2 hash; null = legacy/system user without password login
    password_hash: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    is_admin: Mapped[bool] = mapped_column(default=False, nullable=False)
    telegram_chat_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    telegram_username: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    telegram_photo_url: Mapped[Optional[str]] = mapped_column(String(1024), nullable=True)
    telegram_notify_enabled: Mapped[bool] = mapped_column(default=True, nullable=False)
    telegram_link_code: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, unique=True, index=True)
    telegram_link_expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    email_notify_enabled: Mapped[bool] = mapped_column(default=False, nullable=False)
    public_profile_enabled: Mapped[bool] = mapped_column(default=True, nullable=False)
    is_bot: Mapped[bool] = mapped_column(default=False, nullable=False)
    # Solar Game Platform player id (from /api/games/v1/me)
    solar_player_uid: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, unique=True, index=True)
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    wallet: Mapped[Optional["CreditWallet"]] = relationship(  # noqa: F821
        "CreditWallet",
        back_populates="user",
        uselist=False,
    )
    sessions: Mapped[list["AuthSession"]] = relationship(
        "AuthSession",
        back_populates="user",
        cascade="all, delete-orphan",
    )
    notifications: Mapped[list["Notification"]] = relationship(  # noqa: F821
        "Notification",
        back_populates="user",
        cascade="all, delete-orphan",
    )


class AuthSession(Base):
    """Opaque bearer token sessions (local auth)."""

    __tablename__ = "auth_sessions"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    user: Mapped["User"] = relationship("User", back_populates="sessions")


class TelegramLoginSession(Base):
    """Pending Telegram login/register deep-link codes."""

    __tablename__ = "telegram_login_sessions"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    # One-time session token filled after /start; cleared when browser polls it.
    session_token: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    user_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
