"""Miogames test bots — seeded profiles that react to SOS."""

from __future__ import annotations

import logging
import math
import random
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.models.miogames import MiogamesBotMission, MiogamesPartner, MiogamesPartnerStat, MiogamesScore
from app.models.user import User
from app.schemas.miogames import MiogamesChatPostIn, MiogamesPulseIn
from app.services import credits_service, miogames_partner_service
from app.services.user_service import create_user_with_wallet

logger = logging.getLogger(__name__)

BOT_EMAIL_DOMAIN = "bots.skachuha.local"
# After SOS, bots leave one-by-one: 1st at 3m, 2nd at 4m, …
BOT_LEAVE_STAGGER_SEC = 60
BOT_LEAVE_BASE_SEC = 180
BOT_TICK_SEC = 0.35
BOT_CHAT_EVERY_SEC = (18.0, 42.0)

BOT_SPECS: list[dict] = [
    {
        "key": "kvaka",
        "email": f"kvaka@{BOT_EMAIL_DOMAIN}",
        "display_name": "Квака",
        "photo_url": "/bots/kvaka.svg",
        "press_count": 42,
        "hold_ms": 18 * 60_000,
        "miogames_credits_earned": 120,
    },
    {
        "key": "prygun",
        "email": f"prygun@{BOT_EMAIL_DOMAIN}",
        "display_name": "Прыгун",
        "photo_url": "/bots/prygun.svg",
        "press_count": 67,
        "hold_ms": 31 * 60_000,
        "miogames_credits_earned": 210,
    },
    {
        "key": "bolotnik",
        "email": f"bolotnik@{BOT_EMAIL_DOMAIN}",
        "display_name": "Болотник",
        "photo_url": "/bots/bolotnik.svg",
        "press_count": 28,
        "hold_ms": 12 * 60_000,
        "miogames_credits_earned": 80,
    },
    {
        "key": "muhalov",
        "email": f"muhalov@{BOT_EMAIL_DOMAIN}",
        "display_name": "Мухалов",
        "photo_url": "/bots/muhalov.svg",
        "press_count": 91,
        "hold_ms": 44 * 60_000,
        "miogames_credits_earned": 340,
    },
    {
        "key": "toptyzhka",
        "email": f"toptyzhka@{BOT_EMAIL_DOMAIN}",
        "display_name": "Топтыжка",
        "photo_url": "/bots/toptyzhka.svg",
        "press_count": 55,
        "hold_ms": 25 * 60_000,
        "miogames_credits_earned": 160,
    },
]

BOT_CHAT_LINES = [
    "Я тут, играю!",
    "Квак-квак, налетай",
    "Держим вместе 🐸",
    "Банк растёт!",
    "Ещё чуть-чуть…",
    "SOS принят",
    "Не отпускаю",
]


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def ensure_miogames_bots(db: Session) -> list[User]:
    """Idempotently create the 5 bot profiles with scores + credits."""
    users: list[User] = []
    for spec in BOT_SPECS:
        user = db.scalar(select(User).where(User.email == spec["email"]))
        if user is None:
            user = create_user_with_wallet(
                db,
                email=spec["email"],
                display_name=spec["display_name"],
                password_hash=None,
                telegram_photo_url=spec["photo_url"],
            )
            user.is_bot = True
            user.public_profile_enabled = True
            db.add(user)
            db.commit()
            db.refresh(user)
        else:
            changed = False
            if (user.display_name or "") != spec["display_name"]:
                user.display_name = spec["display_name"]
                changed = True
            if (user.telegram_photo_url or "") != spec["photo_url"]:
                user.telegram_photo_url = spec["photo_url"]
                changed = True
            if not bool(getattr(user, "public_profile_enabled", True)):
                user.public_profile_enabled = True
                changed = True
            if not bool(getattr(user, "is_bot", False)):
                user.is_bot = True
                changed = True
            if changed:
                db.add(user)
                db.commit()
                db.refresh(user)

        if not bool(getattr(user, "is_bot", False)):
            user.is_bot = True
            db.add(user)
            db.commit()
            db.refresh(user)

        score = db.scalar(select(MiogamesScore).where(MiogamesScore.user_id == user.id))
        if score is None:
            score = MiogamesScore(
                user_id=user.id,
                press_count=int(spec["press_count"]),
                hold_ms=int(spec["hold_ms"]),
                miogames_credits_earned=int(spec["miogames_credits_earned"]),
            )
            db.add(score)
            db.commit()
        else:
            dirty = False
            if int(score.press_count or 0) < int(spec["press_count"]):
                score.press_count = int(spec["press_count"])
                dirty = True
            if int(score.hold_ms or 0) < int(spec["hold_ms"]):
                score.hold_ms = int(spec["hold_ms"])
                dirty = True
            if int(score.miogames_credits_earned or 0) < int(spec["miogames_credits_earned"]):
                score.miogames_credits_earned = int(spec["miogames_credits_earned"])
                dirty = True
            if dirty:
                db.add(score)
                db.commit()

        bal = credits_service.get_balance(db, user)
        if bal < 500:
            credits_service.grant_credits(
                db,
                user,
                amount=1000,
                reason="miogames_bot_seed",
                note="Стартовый баланс тестового бота",
            )

        users.append(user)
    return users


def list_bot_users(db: Session) -> list[User]:
    ensure_miogames_bots(db)
    emails = [s["email"] for s in BOT_SPECS]
    return list(
        db.scalars(select(User).where(User.email.in_(emails), User.deleted_at.is_(None))).all()
    )


def invite_bots_on_sos(db: Session, partner: MiogamesPartner) -> int:
    """Enter bots into the contest; they leave one-by-one every BOT_LEAVE_STAGGER_SEC."""
    if partner.status != "active":
        return 0
    bots = list_bot_users(db)
    if not bots:
        return 0

    now = _utcnow()
    order = list(bots)
    random.shuffle(order)
    invited = 0
    for leave_idx, bot in enumerate(order):
        try:
            _ensure_entered_free(db, partner, bot)
        except Exception:
            logger.exception("Bot enter failed user=%s partner=%s", bot.id, partner.id)
            continue

        # 1st leaves at ~3m, 2nd at ~4m, … so they drain long enough to show rate.
        ends = now + timedelta(seconds=BOT_LEAVE_BASE_SEC + BOT_LEAVE_STAGGER_SEC * leave_idx)
        session_key = f"bot-{bot.id}-{partner.id}"
        angle = random.random() * math.tau
        row = db.scalar(
            select(MiogamesBotMission).where(
                MiogamesBotMission.partner_id == partner.id,
                MiogamesBotMission.bot_user_id == bot.id,
            )
        )
        if row is None:
            row = MiogamesBotMission(
                partner_id=int(partner.id),
                bot_user_id=int(bot.id),
                session_key=session_key,
                ends_at=ends,
                pointer_x=0.35 + random.random() * 0.3,
                pointer_y=0.42 + random.random() * 0.25,
                vel_x=math.cos(angle) * 0.032,
                vel_y=math.sin(angle) * 0.028,
                next_chat_at=now + timedelta(seconds=random.uniform(*BOT_CHAT_EVERY_SEC)),
            )
            db.add(row)
        else:
            row.session_key = session_key
            row.ends_at = ends
            row.next_chat_at = now + timedelta(seconds=random.uniform(4.0, 12.0))
            db.add(row)
        invited += 1

    db.commit()
    logger.info("SOS invited %s bots to partner=%s", invited, partner.slug)
    return invited


def _ensure_entered_free(db: Session, partner: MiogamesPartner, user: User) -> None:
    st = db.scalar(
        select(MiogamesPartnerStat).where(
            MiogamesPartnerStat.partner_id == partner.id,
            MiogamesPartnerStat.user_id == user.id,
        )
    )
    if st is None:
        st = MiogamesPartnerStat(partner_id=partner.id, user_id=user.id, hold_ms=0, entered=1)
        db.add(st)
        db.commit()
        return
    if not bool(getattr(st, "entered", 0)):
        st.entered = 1
        db.add(st)
        db.commit()


def _aware_mission_dt(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def active_mission_count() -> int:
    db = SessionLocal()
    try:
        now = _utcnow()
        rows = list(db.scalars(select(MiogamesBotMission)).all())
        return 1 if any((_aware_mission_dt(r.ends_at) or now) > now for r in rows) else 0
    finally:
        db.close()


def tick_bot_missions() -> None:
    """One activity tick for all active bot missions."""
    db = SessionLocal()
    try:
        now = _utcnow()
        all_rows = list(db.scalars(select(MiogamesBotMission)).all())
        missions: list[MiogamesBotMission] = []
        stale: list[MiogamesBotMission] = []
        for row in all_rows:
            ends = _aware_mission_dt(row.ends_at)
            if ends is None or ends <= now:
                stale.append(row)
            else:
                missions.append(row)
        for row in stale:
            _release_presence(db, row)
            db.delete(row)
        if stale:
            db.commit()

        for row in missions:
            try:
                _tick_one(db, row, now)
            except Exception:
                logger.exception(
                    "Bot tick failed partner=%s bot=%s",
                    row.partner_id,
                    row.bot_user_id,
                )
                db.rollback()
    finally:
        db.close()


def _release_presence(db: Session, row: MiogamesBotMission) -> None:
    partner = db.get(MiogamesPartner, row.partner_id)
    bot = db.get(User, row.bot_user_id)
    if partner is None or bot is None:
        return
    miogames_partner_service.pulse(
        db,
        partner,
        MiogamesPulseIn(
            session_key=row.session_key,
            pressing=False,
            hold_delta_ms=0,
            display_name=(bot.display_name or "Бот")[:80],
            pointer_x=None,
            pointer_y=None,
        ),
        user=bot,
    )


def _tick_one(db: Session, row: MiogamesBotMission, now: datetime) -> None:
    # Light jitter so paths stay continuous (heavy noise reads as stutter on client).
    vx = float(row.vel_x or 0.0) + random.uniform(-0.004, 0.004)
    vy = float(row.vel_y or 0.0) + random.uniform(-0.0035, 0.0035)
    speed = math.hypot(vx, vy)
    if speed > 0.055:
        vx *= 0.055 / speed
        vy *= 0.055 / speed
    x = min(0.88, max(0.12, float(row.pointer_x) + vx * BOT_TICK_SEC))
    y = min(0.82, max(0.28, float(row.pointer_y) + vy * BOT_TICK_SEC))
    if x in (0.12, 0.88):
        vx *= -0.8
    if y in (0.28, 0.82):
        vy *= -0.8
    row.pointer_x = x
    row.pointer_y = y
    row.vel_x = vx
    row.vel_y = vy

    partner = db.get(MiogamesPartner, row.partner_id)
    bot = db.get(User, row.bot_user_id)
    if partner is None or partner.status != "active" or bot is None:
        row.ends_at = now
        db.add(row)
        db.commit()
        return

    _ensure_entered_free(db, partner, bot)
    name = (bot.display_name or "Бот")[:80]
    miogames_partner_service.pulse(
        db,
        partner,
        MiogamesPulseIn(
            session_key=row.session_key,
            pressing=True,
            hold_delta_ms=int(BOT_TICK_SEC * 1000),
            display_name=name,
            pointer_x=round(x, 4),
            pointer_y=round(y, 4),
        ),
        user=bot,
    )

    next_chat = row.next_chat_at
    if next_chat.tzinfo is None:
        next_chat = next_chat.replace(tzinfo=timezone.utc)
    if now >= next_chat:
        line = random.choice(BOT_CHAT_LINES)
        try:
            miogames_partner_service.post_chat(
                db,
                partner,
                MiogamesChatPostIn(
                    text=line,
                    session_key=row.session_key,
                    display_name=name,
                ),
                user=bot,
            )
        except Exception:
            logger.exception("Bot chat failed")
        row.next_chat_at = now + timedelta(seconds=random.uniform(*BOT_CHAT_EVERY_SEC))

    db.add(row)
    db.commit()
