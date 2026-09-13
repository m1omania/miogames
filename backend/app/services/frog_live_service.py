"""Shared frog pool, presence, weekly payout, and chat."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from math import floor

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.models.frog import FrogChatLike, FrogChatMessage, FrogGlobalState, FrogPresence, FrogWeekStat
from app.models.user import User
from app.schemas.frog import (
    FrogChatLikeIn,
    FrogChatMessageOut,
    FrogLeaderboardOut,
    FrogLiveOut,
    FrogPresserOut,
    FrogPulseIn,
    FrogChatPostIn,
)
from app.services import credits_service, frog_service
from app.services.telegram_avatar_service import public_avatar_url

# Tunables
GROW_PER_PRESSER_PER_SEC = 1.0
DEFLATE_PER_SEC = 0.4
PRESENCE_TTL_SEC = 3.0
MIN_WEEK_HOLD_MS = 60_000
MAX_CHAT_LEN = 400
# Growth only applies while someone is actively pulsing (short cap).
MAX_GROW_DT_SEC = 10.0
# Idle deflation must catch up after long absences (otherwise pot looks frozen).
MAX_IDLE_DT_SEC = 7 * 24 * 3600


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def tick_dt_seconds(last: datetime, now: datetime, *, pressing: bool) -> float:
    """Elapsed seconds for a pool tick.

    While pressing, cap dt so a stale session cannot dump huge growth.
    While idle, apply real elapsed time so the pot deflates across hours/days.
    """
    if last.tzinfo is None:
        last = last.replace(tzinfo=timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    raw = max(0.0, (now - last).total_seconds())
    if pressing:
        return min(MAX_GROW_DT_SEC, raw)
    return min(MAX_IDLE_DT_SEC, raw)


def current_week_key(now: datetime | None = None) -> str:
    dt = now or _utcnow()
    iso = dt.isocalendar()
    return f"{iso.year}-W{iso.week:02d}"


def week_ends_at(now: datetime | None = None) -> datetime:
    dt = now or _utcnow()
    iso = dt.isocalendar()
    # Next Monday 00:00 UTC after current week's Monday
    monday = datetime.fromisocalendar(iso.year, iso.week, 1).replace(tzinfo=timezone.utc)
    return monday + timedelta(days=7)


def _ensure_global(db: Session) -> FrogGlobalState:
    row = db.get(FrogGlobalState, 1)
    if row is not None:
        return row
    row = FrogGlobalState(
        id=1,
        week_key=current_week_key(),
        pool_value=0.0,
        last_tick_at=_utcnow(),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def _active_pressers(db: Session, now: datetime) -> list[FrogPresence]:
    cutoff = now - timedelta(seconds=PRESENCE_TTL_SEC)
    rows = db.scalars(
        select(FrogPresence).where(
            FrogPresence.pressing == 1,
            FrogPresence.last_seen_at >= cutoff,
        )
    ).all()
    return list(rows)


def _cleanup_presence(db: Session, now: datetime) -> None:
    cutoff = now - timedelta(seconds=30)
    db.execute(delete(FrogPresence).where(FrogPresence.last_seen_at < cutoff))
    db.commit()


def _settle_week_if_needed(db: Session, state: FrogGlobalState, now: datetime) -> FrogGlobalState:
    week = current_week_key(now)
    if state.week_key == week:
        return state
    old_week = state.week_key or week
    pool_credits = max(0, floor(float(state.pool_value or 0)))
    stats = db.scalars(
        select(FrogWeekStat).where(
            FrogWeekStat.week_key == old_week,
            FrogWeekStat.hold_ms >= MIN_WEEK_HOLD_MS,
            FrogWeekStat.paid_out == 0,
        )
    ).all()
    eligible = list(stats)
    if pool_credits > 0 and eligible:
        share = pool_credits // len(eligible)
        if share > 0:
            for st in eligible:
                user = db.get(User, st.user_id)
                if user is None or user.deleted_at is not None:
                    continue
                credits_service.grant_credits(
                    db,
                    user,
                    amount=share,
                    reason="frog_week_pool",
                    note=f"Общий счёт лягушки {old_week}: +{share} кр.",
                )
                st.payout_credits = share
                st.paid_out = 1
                db.add(st)
            db.commit()

    state.week_key = week
    state.pool_value = 0.0
    state.last_tick_at = now
    db.add(state)
    db.commit()
    db.refresh(state)
    return state


def tick_pool(db: Session, now: datetime | None = None) -> FrogGlobalState:
    now = now or _utcnow()
    state = _ensure_global(db)
    state = _settle_week_if_needed(db, state, now)
    last = state.last_tick_at
    if last.tzinfo is None:
        last = last.replace(tzinfo=timezone.utc)
    pressers = _active_pressers(db, now)
    n = len(pressers)
    dt = tick_dt_seconds(last, now, pressing=n > 0)
    value = float(state.pool_value or 0)
    if n > 0:
        value += GROW_PER_PRESSER_PER_SEC * n * dt
    else:
        value = max(0.0, value - DEFLATE_PER_SEC * dt)
    state.pool_value = value
    state.last_tick_at = now
    db.add(state)
    db.commit()
    db.refresh(state)
    return state


def _upsert_week_hold(db: Session, user_id: int, week_key: str, hold_delta_ms: int) -> FrogWeekStat:
    row = db.scalar(
        select(FrogWeekStat).where(
            FrogWeekStat.week_key == week_key,
            FrogWeekStat.user_id == user_id,
        )
    )
    if row is None:
        row = FrogWeekStat(week_key=week_key, user_id=user_id, hold_ms=0, payout_credits=0, paid_out=0)
        db.add(row)
        db.commit()
        db.refresh(row)
    if hold_delta_ms > 0:
        row.hold_ms = int(row.hold_ms) + int(hold_delta_ms)
        db.add(row)
        db.commit()
        db.refresh(row)
    return row


def pulse(
    db: Session,
    payload: FrogPulseIn,
    *,
    user: User | None,
) -> FrogLiveOut:
    now = _utcnow()
    session_key = (payload.session_key or "").strip()[:64]
    if not session_key:
        session_key = f"anon-{int(now.timestamp() * 1000)}"

    display = (payload.display_name or "").strip()[:80]
    if user is not None:
        display = (user.display_name or user.email or f"Игрок {user.id}").strip()[:80]
    if not display:
        display = "Гость"

    row = db.scalar(select(FrogPresence).where(FrogPresence.session_key == session_key))
    if row is None:
        row = FrogPresence(
            session_key=session_key,
            user_id=user.id if user else None,
            display_name=display,
            pressing=1 if payload.pressing else 0,
            pointer_x=payload.pointer_x,
            pointer_y=payload.pointer_y,
            last_seen_at=now,
        )
        db.add(row)
    else:
        row.user_id = user.id if user else row.user_id
        row.display_name = display
        row.pressing = 1 if payload.pressing else 0
        if payload.pointer_x is not None and payload.pointer_y is not None:
            row.pointer_x = payload.pointer_x
            row.pointer_y = payload.pointer_y
        elif not payload.pressing:
            row.pointer_x = None
            row.pointer_y = None
        row.last_seen_at = now
        db.add(row)
    db.commit()

    week = current_week_key(now)
    if user is not None and payload.pressing and payload.hold_delta_ms > 0:
        _upsert_week_hold(db, user.id, week, min(int(payload.hold_delta_ms), 5000))

    _cleanup_presence(db, now)
    return get_live(db, user=user, session_key=session_key)


def get_live(
    db: Session,
    *,
    user: User | None = None,
    session_key: str | None = None,
) -> FrogLiveOut:
    now = _utcnow()
    state = tick_pool(db, now)
    pressers_rows = _active_pressers(db, now)
    week = state.week_key or current_week_key(now)
    hold_by_user: dict[int, int] = {}
    photo_by_user: dict[int, str | None] = {}
    user_ids = [p.user_id for p in pressers_rows if p.user_id]
    if user_ids:
        for st in db.scalars(
            select(FrogWeekStat).where(
                FrogWeekStat.week_key == week,
                FrogWeekStat.user_id.in_(user_ids),
            )
        ).all():
            hold_by_user[int(st.user_id)] = int(st.hold_ms)
        for u in db.scalars(select(User).where(User.id.in_(user_ids))).all():
            photo_by_user[int(u.id)] = public_avatar_url(u)
    pressers = [
        FrogPresserOut(
            session_key=p.session_key,
            user_id=p.user_id,
            display_name=p.display_name or "Гость",
            photo_url=photo_by_user.get(int(p.user_id)) if p.user_id else None,
            is_me=bool(
                (user and p.user_id == user.id)
                or (session_key and p.session_key == session_key)
            ),
            hold_ms=hold_by_user.get(int(p.user_id), 0) if p.user_id else 0,
            pointer_x=getattr(p, "pointer_x", None),
            pointer_y=getattr(p, "pointer_y", None),
        )
        for p in pressers_rows
    ]
    pressers.sort(key=lambda p: (-p.hold_ms, p.display_name.lower()))
    my_hold = 0
    if user is not None:
        st = db.scalar(
            select(FrogWeekStat).where(
                FrogWeekStat.week_key == week,
                FrogWeekStat.user_id == user.id,
            )
        )
        if st is not None:
            my_hold = int(st.hold_ms)

    return FrogLiveOut(
        week_key=week,
        pool_value=round(float(state.pool_value or 0), 1),
        pressers_count=len(pressers),
        pressers=pressers,
        grow_per_presser_per_sec=GROW_PER_PRESSER_PER_SEC,
        deflate_per_sec=DEFLATE_PER_SEC,
        week_ends_at=week_ends_at(now),
        min_hold_ms_for_payout=MIN_WEEK_HOLD_MS,
        my_week_hold_ms=my_hold,
        eligible_for_payout=my_hold >= MIN_WEEK_HOLD_MS,
    )


def week_leaderboard(
    db: Session,
    *,
    limit: int = 20,
    viewer: User | None = None,
) -> FrogLeaderboardOut:
    week = current_week_key()
    rows = db.execute(
        select(FrogWeekStat.user_id, FrogWeekStat.hold_ms).where(FrogWeekStat.week_key == week)
    ).all()
    return frog_service.leaderboard_from_holds(
        db,
        holds_by_user=[(int(uid), int(hold)) for uid, hold in rows],
        limit=limit,
        viewer=viewer,
    )


def _liker_key(*, user: User | None, session_key: str | None) -> str | None:
    if user is not None:
        return f"u:{int(user.id)}"
    key = (session_key or "").strip()[:64]
    if key:
        return f"s:{key}"
    return None


def _chat_out(
    db: Session,
    rows: list[FrogChatMessage],
    *,
    user: User | None,
    session_key: str | None,
) -> list[FrogChatMessageOut]:
    if not rows:
        return []
    ids = [int(m.id) for m in rows]
    counts = {
        int(mid): int(cnt)
        for mid, cnt in db.execute(
            select(FrogChatLike.message_id, func.count())
            .where(FrogChatLike.message_id.in_(ids))
            .group_by(FrogChatLike.message_id)
        ).all()
    }
    liked: set[int] = set()
    me = _liker_key(user=user, session_key=session_key)
    if me:
        liked = {
            int(mid)
            for (mid,) in db.execute(
                select(FrogChatLike.message_id).where(
                    FrogChatLike.message_id.in_(ids),
                    FrogChatLike.liker_key == me,
                )
            ).all()
        }
    user_ids = {int(m.user_id) for m in rows if m.user_id is not None}
    photo_by_user: dict[int, str | None] = {}
    if user_ids:
        for u in db.scalars(select(User).where(User.id.in_(user_ids))).all():
            photo_by_user[int(u.id)] = public_avatar_url(u)
    return [
        FrogChatMessageOut(
            id=m.id,
            user_id=m.user_id,
            display_name=m.display_name,
            text=m.text,
            created_at=m.created_at,
            likes_count=counts.get(int(m.id), 0),
            liked_by_me=int(m.id) in liked,
            photo_url=photo_by_user.get(int(m.user_id)) if m.user_id is not None else None,
        )
        for m in rows
    ]


def list_chat(
    db: Session,
    *,
    after_id: int = 0,
    limit: int = 50,
    user: User | None = None,
    session_key: str | None = None,
) -> list[FrogChatMessageOut]:
    limit = max(1, min(100, limit))
    q = select(FrogChatMessage).order_by(FrogChatMessage.id.desc()).limit(limit)
    if after_id > 0:
        q = (
            select(FrogChatMessage)
            .where(FrogChatMessage.id > after_id)
            .order_by(FrogChatMessage.id.asc())
            .limit(limit)
        )
        rows = list(db.scalars(q).all())
    else:
        rows = list(reversed(list(db.scalars(q).all())))
    return _chat_out(db, rows, user=user, session_key=session_key)


def post_chat(
    db: Session,
    payload: FrogChatPostIn,
    *,
    user: User | None,
) -> FrogChatMessageOut:
    text = " ".join((payload.text or "").split()).strip()[:MAX_CHAT_LEN]
    if not text:
        from fastapi import HTTPException

        raise HTTPException(status_code=400, detail="Пустое сообщение")

    display = (payload.display_name or "").strip()[:80]
    if user is not None:
        display = (user.display_name or user.email or f"Игрок {user.id}").strip()[:80]
    if not display:
        display = "Гость"

    msg = FrogChatMessage(
        user_id=user.id if user else None,
        session_key=(payload.session_key or None),
        display_name=display,
        text=text,
    )
    db.add(msg)
    db.commit()
    db.refresh(msg)
    return _chat_out(db, [msg], user=user, session_key=payload.session_key)[0]


def toggle_chat_like(
    db: Session,
    message_id: int,
    payload: FrogChatLikeIn,
    *,
    user: User | None,
) -> FrogChatMessageOut:
    from fastapi import HTTPException

    msg = db.get(FrogChatMessage, message_id)
    if msg is None:
        raise HTTPException(status_code=404, detail="Сообщение не найдено")
    me = _liker_key(user=user, session_key=payload.session_key)
    if not me:
        raise HTTPException(status_code=400, detail="Нужна сессия или вход")
    existing = db.scalar(
        select(FrogChatLike).where(
            FrogChatLike.message_id == message_id,
            FrogChatLike.liker_key == me,
        )
    )
    if existing is not None:
        db.delete(existing)
        db.commit()
    else:
        db.add(
            FrogChatLike(
                message_id=message_id,
                liker_key=me,
                user_id=user.id if user else None,
                session_key=(payload.session_key or None),
            )
        )
        db.commit()
    db.refresh(msg)
    return _chat_out(db, [msg], user=user, session_key=payload.session_key)[0]
