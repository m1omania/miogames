"""Per-user frog squeeze stats, gifts, and referrals."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import BigInteger, DateTime, Float, ForeignKey, Integer, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class FrogScore(Base):
    __tablename__ = "frog_scores"
    __table_args__ = (UniqueConstraint("user_id", name="uq_frog_scores_user"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    press_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    hold_ms: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    referral_code: Mapped[Optional[str]] = mapped_column(String(32), nullable=True, unique=True, index=True)
    referred_by_user_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    frog_credits_earned: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    user: Mapped["User"] = relationship("User", foreign_keys=[user_id])  # noqa: F821


class FrogGift(Base):
    __tablename__ = "frog_gifts"
    __table_args__ = (
        UniqueConstraint("user_id", "client_id", name="uq_frog_gifts_user_client"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    client_id: Mapped[str] = mapped_column(String(64), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    partner: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    promo_code: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    kind: Mapped[str] = mapped_column(String(32), nullable=False, default="promo")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    user: Mapped["User"] = relationship("User")  # noqa: F821


class FrogGlobalState(Base):
    """Singleton row (id=1): shared pool for the current ISO week."""

    __tablename__ = "frog_global_state"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    week_key: Mapped[str] = mapped_column(String(16), nullable=False, default="")
    pool_value: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    last_tick_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )


class FrogPresence(Base):
    __tablename__ = "frog_presence"
    __table_args__ = (UniqueConstraint("session_key", name="uq_frog_presence_session"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_key: Mapped[str] = mapped_column(String(64), nullable=False)
    user_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    display_name: Mapped[str] = mapped_column(String(80), nullable=False, default="Гость")
    pressing: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    pointer_x: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    pointer_y: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    last_seen_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
        index=True,
    )


class FrogWeekStat(Base):
    __tablename__ = "frog_week_stats"
    __table_args__ = (UniqueConstraint("week_key", "user_id", name="uq_frog_week_user"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    week_key: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    hold_ms: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    payout_credits: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    paid_out: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class FrogChatMessage(Base):
    __tablename__ = "frog_chat_messages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    session_key: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    display_name: Mapped[str] = mapped_column(String(80), nullable=False, default="Гость")
    text: Mapped[str] = mapped_column(String(400), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
        index=True,
    )


class FrogChatLike(Base):
    __tablename__ = "frog_chat_likes"
    __table_args__ = (
        UniqueConstraint("message_id", "liker_key", name="uq_frog_chat_like"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    message_id: Mapped[int] = mapped_column(
        ForeignKey("frog_chat_messages.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    liker_key: Mapped[str] = mapped_column(String(80), nullable=False)
    user_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    session_key: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )


class FrogPartner(Base):
    """Partner campaign: fixed pool, guaranteed floor, activity-weighted payout."""

    __tablename__ = "frog_partners"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    owner_user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    slug: Mapped[str] = mapped_column(String(80), nullable=False, unique=True, index=True)
    description: Mapped[str] = mapped_column(String(1000), nullable=False, default="")
    # Squeeze creature skin: "frog" | "whale"
    theme: Mapped[str] = mapped_column(String(16), nullable=False, default="frog")
    logo_url: Mapped[Optional[str]] = mapped_column(String(1024), nullable=True)
    pool_size: Mapped[int] = mapped_column(Integer, nullable=False)  # wallet-funded, min 100
    guaranteed_amount: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    # 1 after pot first reaches guaranteed_amount; then pool never falls below it
    # (legacy); under fixed-fund model G is always unlocked from create.
    guaranteed_unlocked: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    # 1 after remaining first hits guaranteed floor (Telegram/inbox fan-out once).
    floor_hit_alerted: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    pool_value: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="active")
    last_tick_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    settled_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    # Credits paid to the owner's referrer (5% of settled pool), once
    referral_bonus_credits: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    # Player entry fee in credits (0 = free). Charged once on enter.
    entry_fee: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    # Roster limits (0 max = unlimited)
    min_players: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    max_players: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    # Cooldown for «начали жать» alerts
    last_press_alert_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )


class FrogPartnerNotifySub(Base):
    """Per-user opt-in for partner contest Telegram/inbox alerts."""

    __tablename__ = "frog_partner_notify_subs"
    __table_args__ = (
        UniqueConstraint("partner_id", "user_id", name="uq_frog_partner_notify_user"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    partner_id: Mapped[int] = mapped_column(
        ForeignKey("frog_partners.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    enabled: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    last_sos_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    last_reminder_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    last_progress_day: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )


class FrogPartnerStat(Base):
    __tablename__ = "frog_partner_stats"
    __table_args__ = (
        UniqueConstraint("partner_id", "user_id", name="uq_frog_partner_user"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    partner_id: Mapped[int] = mapped_column(
        ForeignKey("frog_partners.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    hold_ms: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
    payout_credits: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    paid_out: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    # 1 after player confirmed entry (and paid entry_fee if any)
    entered: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class FrogPartnerPresence(Base):
    __tablename__ = "frog_partner_presence"
    __table_args__ = (
        UniqueConstraint("partner_id", "session_key", name="uq_frog_partner_presence"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    partner_id: Mapped[int] = mapped_column(
        ForeignKey("frog_partners.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    session_key: Mapped[str] = mapped_column(String(64), nullable=False)
    user_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    display_name: Mapped[str] = mapped_column(String(80), nullable=False, default="Гость")
    pressing: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    pointer_x: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    pointer_y: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    last_seen_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
        index=True,
    )


class FrogPartnerChatMessage(Base):
    __tablename__ = "frog_partner_chat_messages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    partner_id: Mapped[int] = mapped_column(
        ForeignKey("frog_partners.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    session_key: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    display_name: Mapped[str] = mapped_column(String(80), nullable=False, default="Гость")
    text: Mapped[str] = mapped_column(String(400), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
        index=True,
    )


class FrogPartnerChatLike(Base):
    __tablename__ = "frog_partner_chat_likes"
    __table_args__ = (
        UniqueConstraint("message_id", "liker_key", name="uq_frog_partner_chat_like"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    message_id: Mapped[int] = mapped_column(
        ForeignKey("frog_partner_chat_messages.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    liker_key: Mapped[str] = mapped_column(String(80), nullable=False)
    user_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    session_key: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )


class FrogBotMission(Base):
    """Active test-bot pressing session for a partner contest (SOS-triggered)."""

    __tablename__ = "frog_bot_missions"
    __table_args__ = (
        UniqueConstraint("partner_id", "bot_user_id", name="uq_frog_bot_mission_partner_bot"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    partner_id: Mapped[int] = mapped_column(
        ForeignKey("frog_partners.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    bot_user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    session_key: Mapped[str] = mapped_column(String(64), nullable=False)
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    pointer_x: Mapped[float] = mapped_column(Float, nullable=False, default=0.5)
    pointer_y: Mapped[float] = mapped_column(Float, nullable=False, default=0.55)
    vel_x: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    vel_y: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    next_chat_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
