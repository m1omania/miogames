"""Miogames squeeze stats, gifts, credits, statuses, and referrals."""

from __future__ import annotations

import logging
import secrets
from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.miogames import MiogamesGift, MiogamesScore
from app.models.user import User
from app.schemas.miogames import (
    MiogamesFriendOut,
    MiogamesFriendsOut,
    MiogamesGiftOut,
    MiogamesLeaderboardEntryOut,
    MiogamesLeaderboardOut,
    MiogamesScoreOut,
    MiogamesStatusOut,
    MiogamesSyncIn,
)
from app.services import credits_service
from app.services.telegram_avatar_service import public_avatar_url

logger = logging.getLogger(__name__)

# Tunables — adjust later without redesign
REFERRAL_PERCENT = 10
PARTNER_REFERRAL_PERCENT = 5
MAX_GIFTS_PER_SYNC = 20


@dataclass(frozen=True)
class MiogamesStatusDef:
    id: str
    title: str
    description: str
    min_score: int


MIOGAMES_STATUSES: tuple[MiogamesStatusDef, ...] = (
    MiogamesStatusDef("tadpole", "Лягушонок", "Только сел на палец", 0),
    MiogamesStatusDef("softie", "Мякушка", "Мягко и робко давишь", 15),
    MiogamesStatusDef("squeezer", "Давилка", "Лягушка уже знакома с тобой", 50),
    MiogamesStatusDef("bugeye", "Пучеглаз", "Глаза уже на максимум", 150),
    MiogamesStatusDef("antistress", "Антистресс", "Официальный терапевт дня", 400),
    MiogamesStatusDef("legend", "Жабья легенда", "О тебе шепчут в пруду", 1_000),
    MiogamesStatusDef("overlord", "Верховный скваш", "Лягушка признала хозяина", 5_000),
)


def compute_score(press_count: int, hold_ms: int) -> int:
    presses = max(0, int(press_count))
    hold_seconds = max(0, int(hold_ms)) // 1000
    return presses + hold_seconds // 2


def resolve_status(score: int) -> MiogamesStatusOut:
    score = max(0, int(score))
    current = MIOGAMES_STATUSES[0]
    nxt: MiogamesStatusDef | None = None
    for i, status in enumerate(MIOGAMES_STATUSES):
        if score >= status.min_score:
            current = status
            nxt = MIOGAMES_STATUSES[i + 1] if i + 1 < len(MIOGAMES_STATUSES) else None
        else:
            break

    if nxt is None:
        progress = 1.0
    else:
        span = max(1, nxt.min_score - current.min_score)
        progress = min(1.0, max(0.0, (score - current.min_score) / span))

    return MiogamesStatusOut(
        id=current.id,
        title=current.title,
        description=current.description,
        min_score=current.min_score,
        next_id=nxt.id if nxt else None,
        next_title=nxt.title if nxt else None,
        next_min_score=nxt.min_score if nxt else None,
        progress=progress,
    )


def _new_referral_code() -> str:
    return secrets.token_urlsafe(6).replace("-", "").replace("_", "")[:10].lower()


def _ensure_referral_code(db: Session, row: MiogamesScore) -> str:
    if row.referral_code:
        return row.referral_code
    for _ in range(8):
        code = _new_referral_code()
        exists = db.scalar(select(MiogamesScore.id).where(MiogamesScore.referral_code == code))
        if exists is None:
            row.referral_code = code
            db.add(row)
            db.commit()
            db.refresh(row)
            return code
    row.referral_code = f"f{row.user_id}{secrets.token_hex(2)}"
    db.add(row)
    db.commit()
    db.refresh(row)
    return row.referral_code or f"f{row.user_id}"


def _get_or_create_score(db: Session, user: User) -> MiogamesScore:
    row = db.scalar(select(MiogamesScore).where(MiogamesScore.user_id == user.id))
    if row is not None:
        _ensure_referral_code(db, row)
        return row
    row = MiogamesScore(
        user_id=user.id,
        press_count=0,
        hold_ms=0,
        referral_code=_new_referral_code(),
        miogames_credits_earned=0,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def _attach_referral(db: Session, row: MiogamesScore, ref_code: str | None) -> None:
    if not ref_code or row.referred_by_user_id is not None:
        return
    code = ref_code.strip().lower()
    if not code or code == (row.referral_code or "").lower():
        return
    referrer = db.scalar(select(MiogamesScore).where(MiogamesScore.referral_code == code))
    if referrer is None or referrer.user_id == row.user_id:
        return
    row.referred_by_user_id = referrer.user_id
    db.add(row)
    db.commit()
    db.refresh(row)


def _rank_for_score(db: Session, score: int) -> int:
    rows = db.execute(select(MiogamesScore.press_count, MiogamesScore.hold_ms)).all()
    higher_n = sum(1 for p, h in rows if compute_score(int(p), int(h)) > score)
    return higher_n + 1


def score_to_out(db: Session, row: MiogamesScore, user: User | None = None, *, include_rank: bool = True) -> MiogamesScoreOut:
    score = compute_score(row.press_count, int(row.hold_ms))
    balance = None
    if user is not None:
        balance = credits_service.get_balance(db, user)
    return MiogamesScoreOut(
        press_count=row.press_count,
        hold_ms=int(row.hold_ms),
        score=score,
        rank=_rank_for_score(db, score) if include_rank else None,
        status=resolve_status(score),
        referral_code=row.referral_code,
        miogames_credits_earned=int(row.miogames_credits_earned or 0),
        credits_balance=balance,
    )


def get_my_score(db: Session, user: User) -> MiogamesScoreOut:
    row = _get_or_create_score(db, user)
    return score_to_out(db, row, user)


def _grant_miogames_credits(
    db: Session,
    user: User,
    row: MiogamesScore,
    amount: int,
    *,
    campaign_name: str | None = None,
) -> int:
    credit = max(0, int(amount))
    if credit <= 0:
        return 0
    name = (campaign_name or "").strip()
    if name:
        reason = "miogames_partner_squeeze"
        note = f"Состязание «{name}»: +{credit} кр."
    else:
        reason = "miogames_squeeze"
        note = f"Лягушка: +{credit} кр."
    credits_service.grant_credits(
        db,
        user,
        amount=credit,
        reason=reason,
        note=note,
    )
    row.miogames_credits_earned = int(row.miogames_credits_earned or 0) + credit
    db.add(row)
    db.commit()
    db.refresh(row)

    # Referral kickback
    if row.referred_by_user_id and REFERRAL_PERCENT > 0:
        kick = (credit * REFERRAL_PERCENT) // 100
        if kick > 0:
            referrer = db.get(User, row.referred_by_user_id)
            if referrer is not None and referrer.deleted_at is None:
                ref_note = (
                    f"Реферал состязания «{name}»: +{kick} кр. ({REFERRAL_PERCENT}%)"
                    if name
                    else f"Реферал лягушки: +{kick} кр. ({REFERRAL_PERCENT}%)"
                )
                credits_service.grant_credits(
                    db,
                    referrer,
                    amount=kick,
                    reason="miogames_referral",
                    note=ref_note,
                )
                try:
                    from app.services import miogames_notify_service
                    from app.models.miogames import MiogamesPartner

                    partner = None
                    if name:
                        partner = db.scalar(
                            select(MiogamesPartner).where(
                                MiogamesPartner.name == name,
                                MiogamesPartner.deleted_at.is_(None),
                            )
                        )
                    friend = (user.display_name or user.email or f"Игрок {user.id}").strip()[:80]
                    miogames_notify_service.alert_referral_bonus(
                        db,
                        referrer_user_id=int(referrer.id),
                        bonus_credits=kick,
                        friend_name=friend,
                        friend_user=user,
                        partner=partner,
                    )
                except Exception:
                    logger.exception("miogames referral notify failed user_id=%s", row.user_id)
    return credit


def _save_gifts(db: Session, user: User, gifts: list) -> list[MiogamesGift]:
    saved: list[MiogamesGift] = []
    for raw in gifts[:MAX_GIFTS_PER_SYNC]:
        client_id = (raw.client_id or "").strip()[:64]
        if not client_id:
            continue
        existing = db.scalar(
            select(MiogamesGift).where(MiogamesGift.user_id == user.id, MiogamesGift.client_id == client_id)
        )
        if existing is not None:
            saved.append(existing)
            continue
        gift = MiogamesGift(
            user_id=user.id,
            client_id=client_id,
            title=(raw.title or "Подарок")[:200],
            partner=(raw.partner or "")[:64],
            promo_code=(raw.promo_code or "")[:64],
            kind=(raw.kind or "promo")[:32],
        )
        db.add(gift)
        db.commit()
        db.refresh(gift)
        saved.append(gift)
    return saved


def sync_score(db: Session, user: User, payload: MiogamesSyncIn) -> MiogamesScoreOut:
    row = _get_or_create_score(db, user)
    _attach_referral(db, row, payload.ref_code)

    presses = int(payload.presses_added or 0)
    hold = int(payload.hold_ms_added or 0)
    if presses or hold:
        row.press_count = int(row.press_count) + presses
        row.hold_ms = int(row.hold_ms) + hold
        db.add(row)
        db.commit()
        db.refresh(row)

    credits_added = int(payload.credits_added or 0)
    if credits_added:
        campaign_name: str | None = None
        slug = (payload.partner_slug or "").strip()
        if slug:
            from app.models.miogames import MiogamesPartner

            partner = db.scalar(
                select(MiogamesPartner).where(MiogamesPartner.slug == slug, MiogamesPartner.deleted_at.is_(None))
            )
            if partner is not None:
                campaign_name = (partner.name or "").strip() or slug
        _grant_miogames_credits(db, user, row, credits_added, campaign_name=campaign_name)

    if payload.gifts:
        _save_gifts(db, user, payload.gifts)

    return score_to_out(db, row, user)


def list_gifts(db: Session, user: User) -> list[MiogamesGiftOut]:
    rows = db.scalars(
        select(MiogamesGift)
        .where(MiogamesGift.user_id == user.id)
        .order_by(MiogamesGift.id.desc())
        .limit(200)
    ).all()
    return [
        MiogamesGiftOut(
            id=g.id,
            client_id=g.client_id,
            title=g.title,
            partner=g.partner,
            promo_code=g.promo_code,
            kind=g.kind,
            created_at=g.created_at,
        )
        for g in rows
    ]


def attach_referral(db: Session, user: User, ref_code: str | None) -> None:
    """Public helper: bind user to referrer once via referral code."""
    row = _get_or_create_score(db, user)
    _attach_referral(db, row, ref_code)


def list_friends(db: Session, user: User) -> MiogamesFriendsOut:
    row = _get_or_create_score(db, user)
    code = _ensure_referral_code(db, row)
    friend_rows = db.execute(
        select(MiogamesScore, User)
        .join(User, User.id == MiogamesScore.user_id)
        .where(MiogamesScore.referred_by_user_id == user.id, User.deleted_at.is_(None))
        .order_by(MiogamesScore.miogames_credits_earned.desc(), MiogamesScore.press_count.desc())
    ).all()
    friends: list[MiogamesFriendOut] = []
    total_ref_credits = 0
    for score_row, friend_user in friend_rows:
        earned = int(score_row.miogames_credits_earned or 0)
        total_ref_credits += (earned * REFERRAL_PERCENT) // 100
        sc = compute_score(score_row.press_count, int(score_row.hold_ms))
        friends.append(
            MiogamesFriendOut(
                user_id=friend_user.id,
                display_name=(friend_user.display_name or f"Игрок {friend_user.id}").strip()
                or f"Игрок {friend_user.id}",
                press_count=score_row.press_count,
                hold_ms=int(score_row.hold_ms),
                miogames_credits_earned=earned,
                score=sc,
                status=resolve_status(sc),
            )
        )
    return MiogamesFriendsOut(
        referral_code=code,
        referral_percent=REFERRAL_PERCENT,
        partner_referral_percent=PARTNER_REFERRAL_PERCENT,
        friends=friends,
        total_referral_credits=total_ref_credits,
    )


def global_totals(db: Session) -> tuple[int, int]:
    presses, hold = db.execute(
        select(
            func.coalesce(func.sum(MiogamesScore.press_count), 0),
            func.coalesce(func.sum(MiogamesScore.hold_ms), 0),
        )
    ).one()
    return int(presses or 0), int(hold or 0)


def leaderboard(
    db: Session,
    *,
    limit: int = 20,
    sort: str = "score",
    viewer: User | None = None,
) -> MiogamesLeaderboardOut:
    limit = max(1, min(50, int(limit)))
    sort_key = sort if sort in {"score", "presses", "hold"} else "score"

    rows = db.execute(
        select(MiogamesScore, User)
        .join(User, User.id == MiogamesScore.user_id)
        .where(User.deleted_at.is_(None))
    ).all()

    entries_data: list[tuple[MiogamesScore, User, int]] = []
    for score_row, u in rows:
        sc = compute_score(score_row.press_count, int(score_row.hold_ms))
        entries_data.append((score_row, u, sc))

    if sort_key == "presses":
        entries_data.sort(key=lambda t: (-t[0].press_count, -t[2], t[1].id))
    elif sort_key == "hold":
        entries_data.sort(key=lambda t: (-int(t[0].hold_ms), -t[2], t[1].id))
    else:
        entries_data.sort(key=lambda t: (-t[2], -t[0].press_count, t[1].id))

    entries: list[MiogamesLeaderboardEntryOut] = []
    for idx, (score_row, u, sc) in enumerate(entries_data[:limit], start=1):
        entries.append(
            MiogamesLeaderboardEntryOut(
                rank=idx,
                user_id=u.id,
                display_name=(u.display_name or f"Игрок {u.id}").strip() or f"Игрок {u.id}",
                photo_url=public_avatar_url(u),
                press_count=score_row.press_count,
                hold_ms=int(score_row.hold_ms),
                score=sc,
                status=resolve_status(sc),
                is_me=bool(viewer and viewer.id == u.id),
            )
        )

    me_out: MiogamesScoreOut | None = None
    if viewer is not None:
        me_out = get_my_score(db, viewer)

    g_press, g_hold = global_totals(db)
    return MiogamesLeaderboardOut(
        sort=sort_key,
        entries=entries,
        me=me_out,
        global_press_count=g_press,
        global_hold_ms=g_hold,
    )


def leaderboard_from_holds(
    db: Session,
    *,
    holds_by_user: list[tuple[int, int]],
    limit: int = 20,
    viewer: User | None = None,
) -> MiogamesLeaderboardOut:
    """Rank users by game/week hold time (seconds as score)."""
    limit = max(1, min(50, int(limit)))
    filtered = [(uid, max(0, int(h))) for uid, h in holds_by_user if int(h) > 0]
    filtered.sort(key=lambda t: (-t[1], t[0]))
    total_hold = sum(h for _, h in filtered)
    participants = len(filtered)

    user_ids = [uid for uid, _ in filtered[:limit]]
    users = {
        u.id: u
        for u in db.scalars(select(User).where(User.id.in_(user_ids), User.deleted_at.is_(None))).all()
    } if user_ids else {}
    score_rows = {
        r.user_id: r
        for r in db.scalars(select(MiogamesScore).where(MiogamesScore.user_id.in_(user_ids))).all()
    } if user_ids else {}

    entries: list[MiogamesLeaderboardEntryOut] = []
    for idx, (uid, hold) in enumerate(filtered[:limit], start=1):
        u = users.get(uid)
        if u is None:
            continue
        lifetime = score_rows.get(uid)
        lifetime_score = (
            compute_score(lifetime.press_count, int(lifetime.hold_ms)) if lifetime else 0
        )
        entries.append(
            MiogamesLeaderboardEntryOut(
                rank=idx,
                user_id=u.id,
                display_name=(u.display_name or f"Игрок {u.id}").strip() or f"Игрок {u.id}",
                photo_url=public_avatar_url(u),
                press_count=0,
                hold_ms=hold,
                score=hold // 1000,
                status=resolve_status(lifetime_score),
                is_me=bool(viewer and viewer.id == u.id),
            )
        )

    me_out: MiogamesScoreOut | None = None
    if viewer is not None:
        me_out = get_my_score(db, viewer)

    return MiogamesLeaderboardOut(
        sort="hold",
        entries=entries,
        me=me_out,
        global_press_count=participants,
        global_hold_ms=total_hold,
    )
