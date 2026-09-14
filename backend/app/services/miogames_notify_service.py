"""Partner contest notify subscriptions, SOS, and Telegram/inbox fan-out."""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models.miogames import MiogamesPartner, MiogamesPartnerNotifySub, MiogamesPartnerStat
from app.models.user import User
from app.notifications.branding import public_site_base
from app.schemas.miogames import (
    MiogamesChatPostIn,
    MiogamesPartnerNotifyOut,
    MiogamesPartnerSosOut,
)
from app.services.notifications_service import create_notification

logger = logging.getLogger(__name__)

SOS_COOLDOWN = timedelta(minutes=5)
PRESS_ALERT_COOLDOWN = timedelta(minutes=10)
DAILY_REMINDER_MIN_GAP = timedelta(hours=20)
PROGRESS_MIN_CAMPAIGN_DAYS = 2

KIND_SOS = "miogames_sos"
KIND_PRESS = "miogames_press"
KIND_GUARANTEED = "miogames_guaranteed"
KIND_SETTLED = "miogames_settled"
KIND_CAMPAIGN_START = "miogames_campaign_start"
KIND_CAMPAIGN_DAILY = "miogames_campaign_daily"
KIND_CAMPAIGN_PROGRESS = "miogames_campaign_progress"
KIND_CAMPAIGN_COMPLETE = "miogames_campaign_complete"
KIND_CAMPAIGN_REFERRAL = "miogames_campaign_referral"

# Main Mini App link (same as bot list «Open») — fullscreen.
# Direct Link t.me/<bot>/<short_name> opens a sheet with «mini app» chrome (feels like a page).
TG_MINIAPP_SHORT_NAME = "MioGames"


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _partner_slug(partner: MiogamesPartner) -> str:
    slug = (partner.slug or "").strip().lower()
    return "".join(ch for ch in slug if ch.isalnum() or ch in "-_")[:64]


def _partner_url(partner: MiogamesPartner) -> str:
    """Main Mini App deep link — opens like «Open» from the bot list (fullscreen)."""
    bot = (get_settings().tg_bot_username or "").strip().lstrip("@") or "miogames_bot"
    safe = _partner_slug(partner)
    if safe:
        return f"https://t.me/{bot}?startapp={safe}"
    return f"https://t.me/{bot}?startapp"


def _partner_https_url(partner: MiogamesPartner) -> str:
    """HTTPS site URL — for email / browser only, not Telegram open buttons."""
    base = public_site_base().rstrip("/")
    safe = _partner_slug(partner)
    return f"{base}/{safe}" if safe else f"{base}/"


def _game_keyboard(partner: MiogamesPartner, label: str = "Открыть игру") -> dict:
    """Inline button → Main Mini App deep link (same as working text link).

    web_app + https://miogames.ru opens a sheet («страница» / mini-app chrome).
    url + https://t.me/<bot>?startapp=<slug> opens fullscreen like list «Open».
    """
    text = (label or "Открыть игру").strip()[:64] or "Открыть игру"
    return {
        "inline_keyboard": [
            [{"text": text, "url": _partner_url(partner)}]
        ]
    }


def _aware(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def _hold_minutes(hold_ms: int) -> int:
    return max(0, int(hold_ms) // 60_000)


def _format_hold_minutes(hold_ms: int) -> str:
    mins = _hold_minutes(hold_ms)
    if mins <= 0:
        sec = max(0, int(hold_ms) // 1000)
        if sec <= 0:
            return "0 мин."
        return f"{sec} сек."
    return f"{mins} мин."


def get_notify_enabled(db: Session, partner: MiogamesPartner, user: User | None) -> bool:
    if user is None:
        return False
    row = db.scalar(
        select(MiogamesPartnerNotifySub).where(
            MiogamesPartnerNotifySub.partner_id == partner.id,
            MiogamesPartnerNotifySub.user_id == user.id,
        )
    )
    return bool(row and int(row.enabled) == 1)


def sos_available_in(row: MiogamesPartnerNotifySub | None) -> int:
    if row is None or row.last_sos_at is None:
        return 0
    last = _aware(row.last_sos_at)
    if last is None:
        return 0
    left = (last + SOS_COOLDOWN) - _utcnow()
    return max(0, int(left.total_seconds()))


def notify_status(db: Session, partner: MiogamesPartner, user: User) -> MiogamesPartnerNotifyOut:
    row = db.scalar(
        select(MiogamesPartnerNotifySub).where(
            MiogamesPartnerNotifySub.partner_id == partner.id,
            MiogamesPartnerNotifySub.user_id == user.id,
        )
    )
    return MiogamesPartnerNotifyOut(
        enabled=bool(row and int(row.enabled) == 1),
        sos_available_in_sec=sos_available_in(row),
    )


def set_notify_enabled(
    db: Session,
    partner: MiogamesPartner,
    user: User,
    *,
    enabled: bool,
) -> MiogamesPartnerNotifyOut:
    if partner.status != "active" and enabled:
        raise HTTPException(status_code=400, detail="Состязание уже завершено")
    row = db.scalar(
        select(MiogamesPartnerNotifySub).where(
            MiogamesPartnerNotifySub.partner_id == partner.id,
            MiogamesPartnerNotifySub.user_id == user.id,
        )
    )
    now = _utcnow()
    was_enabled = bool(row and int(row.enabled) == 1)
    if row is None:
        row = MiogamesPartnerNotifySub(
            partner_id=partner.id,
            user_id=user.id,
            enabled=1 if enabled else 0,
            created_at=now,
            updated_at=now,
        )
        db.add(row)
    else:
        row.enabled = 1 if enabled else 0
        row.updated_at = now
        db.add(row)
    db.commit()
    db.refresh(row)
    if enabled and not was_enabled and partner.status == "active":
        try:
            alert_campaign_start_for_user(db, partner, user)
        except Exception:
            logger.exception("campaign start notify failed partner_id=%s", partner.id)
    return MiogamesPartnerNotifyOut(
        enabled=bool(int(row.enabled)),
        sos_available_in_sec=sos_available_in(row),
    )


def _subscriber_user_ids(
    db: Session,
    partner_id: int,
    *,
    exclude_user_id: int | None = None,
    exclude_user_ids: set[int] | None = None,
) -> list[int]:
    from app.models.user import User

    q = (
        select(MiogamesPartnerNotifySub.user_id)
        .join(User, User.id == MiogamesPartnerNotifySub.user_id)
        .where(
            MiogamesPartnerNotifySub.partner_id == partner_id,
            MiogamesPartnerNotifySub.enabled == 1,
            User.deleted_at.is_(None),
        )
    )
    skip: set[int] = set(exclude_user_ids or ())
    if exclude_user_id is not None:
        skip.add(int(exclude_user_id))
    ids = [int(uid) for uid in db.scalars(q).all()]
    if skip:
        ids = [uid for uid in ids if uid not in skip]
    return ids


def _schedule_channels(payloads: list[dict]) -> None:
    if not payloads:
        return

    async def _run() -> None:
        from app.database import SessionLocal
        from app.services.notifications_service import deliver_prediction_channels

        db = SessionLocal()
        try:
            await deliver_prediction_channels(db, payloads)
        except Exception:
            logger.exception("Miogames notify channel delivery failed")
        finally:
            db.close()

    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        asyncio.run(_run())
        return
    loop.create_task(_run())


def notify_users(
    db: Session,
    *,
    user_ids: list[int],
    kind: str,
    title: str,
    body: str,
    partner: MiogamesPartner | None = None,
    button_label: str = "Открыть игру",
) -> int:
    """Create inbox rows + schedule Telegram DMs for the given users."""
    ids = [int(uid) for uid in user_ids if uid]
    if not ids:
        return 0
    https_url = _partner_https_url(partner) if partner is not None else public_site_base().rstrip("/")
    tg_url = _partner_url(partner) if partner is not None else None
    channel_text = (body or "").strip()
    # Include Direct Link in text (Skachuha pattern) so tapping the URL opens Mini App.
    if tg_url and tg_url not in channel_text:
        channel_text = f"{channel_text}\n{tg_url}"
    email_text = (body or "").strip()
    if https_url and https_url not in email_text:
        email_text = f"{email_text}\n{https_url}"
    reply_markup = _game_keyboard(partner, button_label) if partner is not None else None
    payloads: list[dict] = []
    for uid in ids:
        create_notification(
            db,
            user_id=uid,
            kind=kind,
            title=title,
            body=body,
            commit=False,
        )
        payloads.append(
            {
                "user_id": uid,
                "subject": f"Miogames: {title}",
                "text": channel_text,
                "email_text": email_text,
                "reply_markup": reply_markup,
            }
        )
    db.commit()
    _schedule_channels(payloads)
    return len(ids)


def fanout_partner_alert(
    db: Session,
    partner: MiogamesPartner,
    *,
    kind: str,
    title: str,
    body: str,
    exclude_user_id: int | None = None,
    exclude_user_ids: set[int] | None = None,
) -> int:
    """Create inbox rows + schedule Telegram DMs for opted-in users."""
    user_ids = _subscriber_user_ids(
        db,
        partner.id,
        exclude_user_id=exclude_user_id,
        exclude_user_ids=exclude_user_ids,
    )
    return notify_users(
        db,
        user_ids=user_ids,
        kind=kind,
        title=title,
        body=body,
        partner=partner,
    )


def campaign_day_info(partner: MiogamesPartner, now: datetime | None = None) -> tuple[int, int]:
    """Return (current_day, total_days) for a campaign window."""
    now = now or _utcnow()
    start = _aware(getattr(partner, "created_at", None)) or _aware(partner.last_tick_at) or now
    ends = _aware(partner.ends_at) or now
    total_sec = max(1.0, (ends - start).total_seconds())
    elapsed = max(0.0, (now - start).total_seconds())
    day_sec = 86_400.0
    total_days = max(1, int((total_sec + day_sec - 1) // day_sec))
    current_day = min(total_days, max(1, int(elapsed // day_sec) + 1))
    return current_day, total_days


def _campaign_span_seconds(partner: MiogamesPartner, now: datetime | None = None) -> float:
    now = now or _utcnow()
    start = _aware(getattr(partner, "created_at", None)) or _aware(partner.last_tick_at) or now
    ends = _aware(partner.ends_at) or now
    return max(1.0, (ends - start).total_seconds())


def _duration_phrase(partner: MiogamesPartner) -> str:
    span = _campaign_span_seconds(partner)
    if span < 3600:
        return f"{max(1, int(span // 60))} мин."
    _, total_days = campaign_day_info(partner)
    if total_days <= 1:
        return f"{max(1, int(span // 3600))} ч."
    return f"{total_days} дн."


def _daily_goal_minutes(partner: MiogamesPartner) -> int:
    """Suggested daily hold target for copy (defaults to 2 min/day on multi-day campaigns)."""
    _, total_days = campaign_day_info(partner)
    if total_days >= 2:
        return 2
    span_min = max(1, int(_campaign_span_seconds(partner) // 60))
    return max(1, min(2, span_min))


def _minutes_phrase(minutes: int) -> str:
    m = max(0, int(minutes))
    if m == 1:
        return "1 минуту"
    if 2 <= m <= 4:
        return f"{m} минуты"
    return f"{m} минут"


def _cta(label: str, url: str) -> str:
    # Main Mini App (t.me/bot?startapp=) — same fullscreen as list «Open».
    # Keyboard uses the same url (not web_app HTTPS — that opens a sheet).
    return f"[{label}]\n{url}"


def format_campaign_start_body(partner: MiogamesPartner) -> str:
    url = _partner_url(partner)
    goal_min = _daily_goal_minutes(partner)
    _, total_days = campaign_day_info(partner)
    if total_days >= 2:
        goal_line = f"Твоя цель: удерживать лягушку {_minutes_phrase(goal_min)} в день"
    else:
        goal_line = "Твоя цель: удерживать лягушку — чем дольше жмёшь, тем больше доля"
    reward = max(0, int(partner.pool_size or 0))
    return (
        f"🎈 {partner.name} началась!\n"
        f"\n"
        f"{goal_line}\n"
        f"Срок: {_duration_phrase(partner)}\n"
        f"Награда: до {reward} кр.\n"
        f"\n"
        f"{_cta('Начать жать', url)}"
    )


def format_campaign_progress_body(
    partner: MiogamesPartner,
    *,
    day: int,
    total_days: int,
    hold_ms: int,
) -> str:
    url = _partner_url(partner)
    hold_min = _hold_minutes(hold_ms)
    target = _daily_goal_minutes(partner) * max(1, total_days)
    left = max(0, target - hold_min)
    return (
        f"⏰ День {day}/{total_days}!\n"
        f"\n"
        f"Ты уже удерживал {_minutes_phrase(hold_min) if hold_min > 0 else _format_hold_minutes(hold_ms)}\n"
        f"Осталось: {_minutes_phrase(left)} до максимума\n"
        f"\n"
        f"{_cta('Продолжить жать', url)}"
    )


def format_campaign_daily_body(partner: MiogamesPartner, *, hold_ms: int) -> str:
    day, total_days = campaign_day_info(partner)
    if total_days >= PROGRESS_MIN_CAMPAIGN_DAYS:
        return format_campaign_progress_body(
            partner, day=day, total_days=total_days, hold_ms=hold_ms
        )
    url = _partner_url(partner)
    hold_label = _format_hold_minutes(hold_ms)
    return (
        f"⏰ {partner.name}\n"
        f"\n"
        f"Ты уже удерживал {hold_label}\n"
        f"Состязание ещё идёт — заходи пожать\n"
        f"\n"
        f"{_cta('Продолжить жать', url)}"
    )


def format_campaign_complete_body(
    partner: MiogamesPartner,
    *,
    hold_ms: int,
    reward_credits: int,
) -> str:
    url = _partner_url(partner)
    hold_min = _hold_minutes(hold_ms)
    hold_line = _minutes_phrase(hold_min) if hold_min > 0 else _format_hold_minutes(hold_ms)
    if reward_credits > 0:
        reward_line = f"Награда: {int(reward_credits)} кр."
        footer = "Кредиты уже на твоём балансе в Miogames"
    else:
        reward_line = "Награда: 0 кр."
        footer = "В этот раз без выплаты — загляни в новые состязания"
    return (
        f"🎉 Кампания завершена!\n"
        f"\n"
        f"Твой вклад: {hold_line}\n"
        f"{reward_line}\n"
        f"\n"
        f"{footer}\n"
        f"{_cta('Открыть счёт', url)}"
    )


def format_referral_body(
    *,
    friend_handle: str,
    bonus_credits: int | None,
    total_referral_credits: int,
    partner: MiogamesPartner | None = None,
) -> str:
    url = _partner_url(partner) if partner is not None else public_site_base().rstrip("/")
    who = (friend_handle or "друг").strip() or "друг"
    if not who.startswith("@") and " " not in who and who.lower() != "друг":
        # keep plain names as-is; telegram usernames already have @
        pass
    lines = [f"👥 Твой друг {who} присоединился!", ""]
    if bonus_credits and bonus_credits > 0:
        lines.append(f"Ты получаешь +{int(bonus_credits)} кр. бонус")
    elif partner is not None:
        lines.append(f"Он зашёл в «{partner.name}»")
    lines.append(f"Всего бонусов за рефералов: {max(0, int(total_referral_credits))} кр.")
    lines.append("")
    lines.append(_cta("Пригласить ещё", url))
    return "\n".join(lines)


def _friend_handle(user: User | None, fallback: str) -> str:
    if user is not None:
        uname = (getattr(user, "telegram_username", None) or "").strip().lstrip("@")
        if uname:
            return f"@{uname}"
        name = (user.display_name or "").strip()
        if name:
            return name
    fb = (fallback or "").strip()
    return fb or "друг"


def _total_referral_bonus_credits(db: Session, referrer_user_id: int) -> int:
    from app.models.miogames import MiogamesScore
    from app.services.miogames_service import REFERRAL_PERCENT

    rows = db.execute(
        select(MiogamesScore.miogames_credits_earned).where(
            MiogamesScore.referred_by_user_id == int(referrer_user_id)
        )
    ).all()
    total = 0
    for (earned,) in rows:
        total += (int(earned or 0) * REFERRAL_PERCENT) // 100
    return total


def alert_campaign_start(db: Session, partner: MiogamesPartner, *, user_id: int | None = None) -> int:
    title = f"🎈 {partner.name}"
    body = format_campaign_start_body(partner)
    ids: list[int] = []
    if user_id is not None:
        ids.append(int(user_id))
    else:
        ids.append(int(partner.owner_user_id))
    return notify_users(
        db,
        user_ids=ids,
        kind=KIND_CAMPAIGN_START,
        title=title,
        body=body,
        partner=partner,
    )


def alert_campaign_start_for_user(db: Session, partner: MiogamesPartner, user: User) -> int:
    return alert_campaign_start(db, partner, user_id=int(user.id))


def alert_referral_friend_joined(
    db: Session,
    *,
    referrer_user_id: int,
    friend_name: str,
    partner: MiogamesPartner | None = None,
    bonus_credits: int | None = None,
    friend_user: User | None = None,
) -> int:
    title = "👥 Реферал"
    total = _total_referral_bonus_credits(db, referrer_user_id)
    if bonus_credits:
        total = max(total, int(bonus_credits))
    body = format_referral_body(
        friend_handle=_friend_handle(friend_user, friend_name),
        bonus_credits=bonus_credits,
        total_referral_credits=total,
        partner=partner,
    )
    return notify_users(
        db,
        user_ids=[int(referrer_user_id)],
        kind=KIND_CAMPAIGN_REFERRAL,
        title=title,
        body=body,
        partner=partner,
    )


def alert_referral_bonus(
    db: Session,
    *,
    referrer_user_id: int,
    bonus_credits: int,
    friend_name: str | None = None,
    partner: MiogamesPartner | None = None,
    friend_user: User | None = None,
) -> int:
    if bonus_credits <= 0:
        return 0
    title = "👥 Реферальный бонус"
    total = _total_referral_bonus_credits(db, referrer_user_id)
    body = format_referral_body(
        friend_handle=_friend_handle(friend_user, friend_name or "друг"),
        bonus_credits=int(bonus_credits),
        total_referral_credits=max(total, int(bonus_credits)),
        partner=partner,
    )
    return notify_users(
        db,
        user_ids=[int(referrer_user_id)],
        kind=KIND_CAMPAIGN_REFERRAL,
        title=title,
        body=body,
        partner=partner,
    )


def request_sos(
    db: Session,
    partner: MiogamesPartner,
    user: User,
    *,
    session_key: str | None = None,
) -> MiogamesPartnerSosOut:
    if partner.status != "active":
        raise HTTPException(status_code=400, detail="Состязание уже завершено")

    row = db.scalar(
        select(MiogamesPartnerNotifySub).where(
            MiogamesPartnerNotifySub.partner_id == partner.id,
            MiogamesPartnerNotifySub.user_id == user.id,
        )
    )
    wait = sos_available_in(row)
    if wait > 0:
        raise HTTPException(
            status_code=429,
            detail=f"Подождите ещё {wait} сек. перед следующим сигналом",
        )

    now = _utcnow()
    if row is None:
        row = MiogamesPartnerNotifySub(
            partner_id=partner.id,
            user_id=user.id,
            enabled=1,
            last_sos_at=now,
            created_at=now,
            updated_at=now,
        )
        db.add(row)
    else:
        # Sending SOS also opts the caller into alerts for this contest
        row.enabled = 1
        row.last_sos_at = now
        row.updated_at = now
        db.add(row)
    db.commit()
    db.refresh(row)

    name = (user.display_name or user.email or f"Игрок {user.id}").strip()[:80]
    title = "Нужна помощь"
    body = f"«{name}» зовёт жать лягушку в «{partner.name}»"

    from app.services import miogames_partner_service

    chat = miogames_partner_service.post_chat(
        db,
        partner,
        MiogamesChatPostIn(
            text=f"🆘 {name} зовёт жать лягушку!",
            session_key=(session_key or "").strip()[:64] or f"u{user.id}",
            display_name=name,
        ),
        user=user,
    )

    notified = fanout_partner_alert(
        db,
        partner,
        kind=KIND_SOS,
        title=title,
        body=body,
        exclude_user_id=int(user.id),
    )

    bots_invited = 0
    try:
        from app.services import miogames_bots

        bots_invited = miogames_bots.invite_bots_on_sos(db, partner)
    except Exception:
        import logging

        logging.getLogger(__name__).exception("Miogames bot SOS invite failed")

    return MiogamesPartnerSosOut(
        ok=True,
        notified=notified,
        sos_available_in_sec=sos_available_in(row),
        chat=chat,
        notify_enabled=True,
        bots_invited=bots_invited,
    )


def maybe_alert_press_started(
    db: Session,
    partner: MiogamesPartner,
    *,
    prev_pressers: int,
    next_pressers: int,
) -> None:
    if partner.status != "active":
        return
    if prev_pressers > 0 or next_pressers <= 0:
        return
    last = _aware(getattr(partner, "last_press_alert_at", None))
    now = _utcnow()
    if last is not None and now - last < PRESS_ALERT_COOLDOWN:
        return
    partner.last_press_alert_at = now
    db.add(partner)
    db.commit()
    fanout_partner_alert(
        db,
        partner,
        kind=KIND_PRESS,
        title="Лягушку жмут",
        body=f"В «{partner.name}» снова давят — банк растёт. Заходи!",
    )


def maybe_alert_guaranteed_unlocked(
    db: Session,
    partner: MiogamesPartner,
    *,
    was_unlocked: bool,
    now_unlocked: bool,
) -> None:
    """Legacy grow-pool hook — fixed-fund model uses maybe_alert_floor_reached."""
    if was_unlocked or not now_unlocked:
        return
    maybe_alert_floor_reached(db, partner)


def maybe_alert_floor_reached(db: Session, partner: MiogamesPartner) -> None:
    """Fan-out when remaining fund first touches the guaranteed floor."""
    floor = int(partner.guaranteed_amount or 0)
    if floor <= 0:
        return
    fanout_partner_alert(
        db,
        partner,
        kind=KIND_GUARANTEED,
        title="🛡️ Несгораемая достигнута",
        body=(
            f"В «{partner.name}» фонд дошёл до несгораемых {floor} кр. — "
            f"дальше не тает. Жмите и копите долю в общем вкладе!"
        ),
    )


def alert_settled(db: Session, partner: MiogamesPartner) -> None:
    """Personal result card → then top-10 board to Telegram for each participant."""
    from app.services.miogames_result_cards import render_personal_result_png, render_top10_png

    stats = list(
        db.scalars(
            select(MiogamesPartnerStat).where(MiogamesPartnerStat.partner_id == partner.id)
        ).all()
    )
    # Rank by payout then hold.
    ranked = sorted(
        stats,
        key=lambda s: (-int(s.payout_credits or 0), -int(s.hold_ms or 0), int(s.user_id)),
    )
    total_hold = sum(max(0, int(s.hold_ms or 0)) for s in stats)

    top_rows: list[dict] = []
    for i, st in enumerate(ranked[:10]):
        user = db.get(User, int(st.user_id))
        if user is None or user.deleted_at is not None:
            name = f"Игрок {st.user_id}"
        else:
            name = (user.display_name or user.email or f"Игрок {st.user_id}").strip()
        top_rows.append(
            {
                "rank": i + 1,
                "display_name": name,
                "reward": int(st.payout_credits or 0),
                "hold_label": _format_hold_minutes(int(st.hold_ms or 0)),
            }
        )

    top_png: bytes | None = None
    try:
        top_png = render_top10_png(partner_name=partner.name or "Состязание", rows=top_rows)
    except Exception:
        logger.exception("top10 card render failed partner_id=%s", partner.id)

    url = _partner_url(partner)
    https_url = _partner_https_url(partner)
    open_kb = _game_keyboard(partner, "Открыть")
    top_caption = (
        f"🏆 Топ-10 «{partner.name}»\n"
        f"\n"
        f"Состязание завершено — смотри таблицу\n"
        f"{_cta('Открыть', url)}"
    )

    rewarded_ids: set[int] = set()
    personal_payloads: list[dict] = []
    top_payloads: list[dict] = []

    for st in ranked:
        uid = int(st.user_id)
        reward = int(st.payout_credits or 0)
        hold_ms = int(st.hold_ms or 0)
        if reward <= 0 and not bool(getattr(st, "entered", 0)) and hold_ms <= 0:
            continue
        rewarded_ids.add(uid)
        user = db.get(User, uid)
        display = (
            (user.display_name or user.email or f"Игрок {uid}").strip()
            if user is not None
            else f"Игрок {uid}"
        )
        pct = (100.0 * hold_ms / total_hold) if total_hold > 0 and hold_ms > 0 else None
        body = format_campaign_complete_body(
            partner,
            hold_ms=hold_ms,
            reward_credits=reward,
        )
        create_notification(
            db,
            user_id=uid,
            kind=KIND_CAMPAIGN_COMPLETE,
            title="🎉 Кампания завершена",
            body=body,
            commit=False,
        )
        photo: bytes | None = None
        try:
            photo = render_personal_result_png(
                partner_name=partner.name or "Состязание",
                display_name=display,
                hold_label=_format_hold_minutes(hold_ms),
                reward_credits=reward,
                contribution_pct=pct,
            )
        except Exception:
            logger.exception("personal result card failed user_id=%s", uid)
        personal_payloads.append(
            {
                "user_id": uid,
                "subject": "Miogames: 🎉 Кампания завершена",
                "text": body,
                "email_text": f"{body}\n{https_url}",
                "reply_markup": open_kb,
                "photo_bytes": photo,
                "photo_filename": "miogames-result.png",
                "with_brand_image": False,
            }
        )
        if top_png:
            top_payloads.append(
                {
                    "user_id": uid,
                    "subject": "Miogames: 🏆 Топ-10",
                    "text": top_caption,
                    "email_text": f"{top_caption}\n{https_url}",
                    "reply_markup": open_kb,
                    "photo_bytes": top_png,
                    "photo_filename": "miogames-top10.png",
                    "with_brand_image": False,
                }
            )

    # Subscribers without a personal card still get a settle ping (+ top-10 if rendered).
    sub_ids = _subscriber_user_ids(db, partner.id, exclude_user_ids=rewarded_ids)
    for uid in sub_ids:
        body = format_campaign_complete_body(partner, hold_ms=0, reward_credits=0)
        create_notification(
            db,
            user_id=uid,
            kind=KIND_SETTLED,
            title="🎉 Состязание завершено",
            body=body,
            commit=False,
        )
        personal_payloads.append(
            {
                "user_id": uid,
                "subject": "Miogames: 🎉 Состязание завершено",
                "text": body,
                "email_text": f"{body}\n{https_url}",
                "reply_markup": open_kb,
                "with_brand_image": True,
            }
        )
        if top_png:
            top_payloads.append(
                {
                    "user_id": uid,
                    "subject": "Miogames: 🏆 Топ-10",
                    "text": top_caption,
                    "email_text": f"{top_caption}\n{https_url}",
                    "reply_markup": open_kb,
                    "photo_bytes": top_png,
                    "photo_filename": "miogames-top10.png",
                    "with_brand_image": False,
                }
            )

    db.commit()
    # Personal screenshots first, then ranking board.
    _schedule_channels(personal_payloads)
    _schedule_channels(top_payloads)


def send_due_campaign_reminders(db: Session) -> dict[str, int]:
    """Daily reminder + multi-day progress for active campaigns / notify subscribers."""
    from app.services.miogames_partner_service import list_active_partners

    now = _utcnow()
    daily_n = 0
    progress_n = 0
    partners = list_active_partners(db, limit=100)
    for partner in partners:
        subs = list(
            db.scalars(
                select(MiogamesPartnerNotifySub).where(
                    MiogamesPartnerNotifySub.partner_id == partner.id,
                    MiogamesPartnerNotifySub.enabled == 1,
                )
            ).all()
        )
        if not subs:
            continue
        day, total_days = campaign_day_info(partner, now)
        hold_by_user = {
            int(st.user_id): int(st.hold_ms)
            for st in db.scalars(
                select(MiogamesPartnerStat).where(MiogamesPartnerStat.partner_id == partner.id)
            ).all()
        }
        for sub in subs:
            uid = int(sub.user_id)
            hold_ms = hold_by_user.get(uid, 0)

            last_rem = _aware(getattr(sub, "last_reminder_at", None))
            if last_rem is None or now - last_rem >= DAILY_REMINDER_MIN_GAP:
                body = format_campaign_daily_body(partner, hold_ms=hold_ms)
                if notify_users(
                    db,
                    user_ids=[uid],
                    kind=KIND_CAMPAIGN_DAILY,
                    title=f"⏰ {partner.name}",
                    body=body,
                    partner=partner,
                ):
                    daily_n += 1
                    sub.last_reminder_at = now
                    db.add(sub)

            if total_days >= PROGRESS_MIN_CAMPAIGN_DAYS:
                prev_day = int(getattr(sub, "last_progress_day", 0) or 0)
                if day > prev_day:
                    body = format_campaign_progress_body(
                        partner,
                        day=day,
                        total_days=total_days,
                        hold_ms=hold_ms,
                    )
                    if notify_users(
                        db,
                        user_ids=[uid],
                        kind=KIND_CAMPAIGN_PROGRESS,
                        title=f"⏰ День {day}/{total_days}",
                        body=body,
                        partner=partner,
                    ):
                        progress_n += 1
                        sub.last_progress_day = day
                        db.add(sub)
        db.commit()
    return {"daily": daily_n, "progress": progress_n}
