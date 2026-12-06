"""Partner campaigns: create, live pool, activity-weighted settlement."""

from __future__ import annotations

import json
import logging
import re
import unicodedata
import uuid
from datetime import datetime, timedelta, timezone
from math import floor

from fastapi import HTTPException, UploadFile
from sqlalchemy import delete, func, or_, select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool
from app.services.media_storage import save_media

logger = logging.getLogger(__name__)

from app.models.miogames import (
    MiogamesPartner,
    MiogamesPartnerChatLike,
    MiogamesPartnerChatMessage,
    MiogamesPartnerPresence,
    MiogamesPartnerStat,
)
from app.models.user import User
from app.schemas.miogames import (
    MIOGAMES_PARTNER_THEMES,
    MiogamesChatLikeIn,
    MiogamesChatMessageOut,
    MiogamesChatPostIn,
    MiogamesLeaderboardOut,
    MiogamesMyGameOut,
    MiogamesMyGamesOut,
    MiogamesPartnerCreateIn,
    MiogamesPartnerEnterOut,
    MiogamesPartnerLiveOut,
    MiogamesPartnerOut,
    MiogamesPartnerPayoutOut,
    MiogamesPartnerPlayerOut,
    MiogamesPartnerPlayersOut,
    MiogamesParticipantOut,
    MiogamesPartnerUpdateIn,
    MiogamesPresserOut,
    MiogamesPulseIn,
)
from app.services import credits_service, miogames_service
from app.services.telegram_avatar_service import (
    needs_avatar_refresh,
    public_avatar_url,
    refresh_telegram_avatar,
)
from app.services.miogames_live_service import (
    MAX_CHAT_LEN,
    PRESENCE_TTL_SEC,
)
from app.services.miogames_service import PARTNER_REFERRAL_PERCENT, attach_referral

MIN_POOL_SIZE = 100
MAX_POOL_SIZE = 10_000_000
DURATION_DAYS = (1, 3, 7, 14, 30)
# No activation gate for partner contests: any positive hold enters the split.
PARTNER_MIN_HOLD_MS = 0
# Fund mechanic: drain_only for now (later: drain_and_refill, …).
FUND_MODE_DRAIN_ONLY = "drain_only"
# H — expected presser-seconds per calendar second of the campaign.
# R = (F−G) / (D_sec × H) кр. per second of one player's hold.
DEFAULT_DRAIN_DENSITY = 0.2

# Guaranteed floor G (несгораемая) — code kept for another game mode.
# Off for the current tug contest: create/drain/API treat G as 0.
# Tests that exercise the floor monkeypatch this to True.
MIOGAMES_GUARANTEED_FLOOR_ENABLED = False


def partner_guaranteed_floor(partner: MiogamesPartner) -> float:
    """Effective G1 floor for drain/tick. Returns 0 while floor mode is off."""
    if not MIOGAMES_GUARANTEED_FLOOR_ENABLED:
        return 0.0
    return float(partner.guaranteed_amount or 0)


def partner_guaranteed_amount_public(partner: MiogamesPartner) -> int:
    """API-facing G — hidden (0) while floor mode is off."""
    return int(partner_guaranteed_floor(partner))


LOGO_MAX_BYTES = 2 * 1024 * 1024
LOGO_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
}
RESERVED_SLUGS = frozenset(
    {
        "frog",
        "catalog",
        "search",
        "login",
        "auth",
        "terms",
        "podborki",
        "brendy",
        "profile",
        "predictions",
        "questions",
        "widgets",
        "collections",
        "balance",
        "notifications",
        "watches",
        "cart",
        "orders",
        "admin",
        "api",
        "assets",
        "w",
        "c",
        "q",
        "u",
        "a",
        "p",
        "partners",
        "partner",
        "bots",
    }
)
_SLUG_RE = re.compile(r"[^a-z0-9]+")
_MULTI_DASH = re.compile(r"-{2,}")

# GOST-like cyrillic → latin for URL slugs
_CYR_TO_LAT = {
    "а": "a",
    "б": "b",
    "в": "v",
    "г": "g",
    "д": "d",
    "е": "e",
    "ё": "e",
    "ж": "zh",
    "з": "z",
    "и": "i",
    "й": "y",
    "к": "k",
    "л": "l",
    "м": "m",
    "н": "n",
    "о": "o",
    "п": "p",
    "р": "r",
    "с": "s",
    "т": "t",
    "у": "u",
    "ф": "f",
    "х": "h",
    "ц": "ts",
    "ч": "ch",
    "ш": "sh",
    "щ": "sch",
    "ъ": "",
    "ы": "y",
    "ь": "",
    "э": "e",
    "ю": "yu",
    "я": "ya",
}


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def partner_slugify(name: str) -> str:
    text = unicodedata.normalize("NFKC", name or "").strip().casefold()
    text = text.replace("ё", "е")
    chars: list[str] = []
    for ch in text:
        if ch in _CYR_TO_LAT:
            chars.append(_CYR_TO_LAT[ch])
        elif "a" <= ch <= "z" or "0" <= ch <= "9":
            chars.append(ch)
        elif ch in {" ", "-", "_", ".", "/"}:
            chars.append("-")
        else:
            # Drop other punctuation; keep ascii letters from NFKD for latin accents
            stripped = unicodedata.normalize("NFKD", ch).encode("ascii", "ignore").decode("ascii")
            if stripped:
                chars.append(stripped.lower())
            else:
                chars.append("-")
    base = "".join(chars)
    base = _SLUG_RE.sub("-", base)
    base = _MULTI_DASH.sub("-", base).strip("-")
    return (base or "contest")[:80]


def slug_is_available(db: Session, slug: str) -> bool:
    value = (slug or "").strip().lower()[:80]
    if not value or value in RESERVED_SLUGS:
        return False
    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", value):
        return False
    return db.scalar(select(MiogamesPartner.id).where(MiogamesPartner.slug == value)) is None


def check_slug_for_name(db: Session, name: str) -> dict[str, object]:
    slug = partner_slugify(name)
    available = slug_is_available(db, slug)
    return {"slug": slug, "available": available}


def _unique_slug(db: Session, name: str) -> str:
    base = partner_slugify(name)
    if base in RESERVED_SLUGS:
        base = f"{base}-game"
    slug = base
    n = 2
    while (
        slug in RESERVED_SLUGS
        or db.scalar(select(MiogamesPartner.id).where(MiogamesPartner.slug == slug)) is not None
    ):
        slug = f"{base[:70]}-{n}"
        n += 1
    return slug


def _normalize_logo_url(raw: str | None) -> str | None:
    value = (raw or "").strip()
    if not value:
        return None
    if value.startswith("/media/partner-logos/"):
        return value[:1024]
    if value.startswith("https://") or value.startswith("http://"):
        return value[:1024]
    raise HTTPException(status_code=400, detail="Логотип: укажите https-ссылку или загрузите файл")


def _hold_counts_for_payout(hold_ms: int) -> bool:
    """Partner contests: any positive hold is enough (no 60s activation gate)."""
    h = max(0, int(hold_ms))
    if PARTNER_MIN_HOLD_MS <= 0:
        return h > 0
    return h >= PARTNER_MIN_HOLD_MS


def _parse_duration_days(raw: int | None, *, default: int = 7) -> int:
    days = int(default if raw is None else raw)
    if days not in DURATION_DAYS:
        raise HTTPException(
            status_code=400,
            detail=f"Срок: {', '.join(str(d) for d in DURATION_DAYS)} дней",
        )
    return days


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def partner_duration_sec(partner: MiogamesPartner) -> float:
    created = _as_utc(partner.created_at)
    ends = _as_utc(partner.ends_at)
    return max(1.0, (ends - created).total_seconds())


def drain_rate_per_presser_sec(
    partner: MiogamesPartner, *, density: float = DEFAULT_DRAIN_DENSITY
) -> float:
    """G1: кр/сек удержания одного игрока. R = (F−G) / (D × H)."""
    fund = float(partner.pool_size or 0)
    floor = partner_guaranteed_floor(partner)
    pumpable = max(0.0, fund - floor)
    dur = partner_duration_sec(partner)
    h = max(0.01, float(density))
    if pumpable <= 0 or dur <= 0:
        return 0.0
    return pumpable / (dur * h)


def contribution_credits(partner: MiogamesPartner) -> float:
    """Общий вклад C = F − R (сколько успели перекачать из фонда)."""
    fund = float(partner.pool_size or 0)
    remaining = float(partner.pool_value or 0)
    return max(0.0, round(fund - remaining, 2))


def drain_metrics(
    *,
    pool_size: int,
    guaranteed_amount: int,
    duration_sec: float,
    density: float = DEFAULT_DRAIN_DENSITY,
) -> dict[str, float | int]:
    """Calculator helper for create UI / docs."""
    fund = max(0, int(pool_size))
    floor = max(0, min(fund, int(guaranteed_amount)))
    pumpable = max(0, fund - floor)
    dur = max(1.0, float(duration_sec))
    h = max(0.01, float(density))
    rate = pumpable / (dur * h) if pumpable > 0 else 0.0
    return {
        "fund_mode": FUND_MODE_DRAIN_ONLY,
        "pool_size": fund,
        "guaranteed_amount": floor,
        "pumpable": pumpable,
        "duration_sec": dur,
        "drain_density": h,
        "drain_per_hold_sec": round(rate, 6),
        "drain_per_hold_hour": round(rate * 3600, 2),
        "hold_hours_to_empty": round((pumpable / rate) / 3600, 2) if rate > 0 else 0.0,
    }


def _drain_for_hold_seconds(db: Session, partner: MiogamesPartner, hold_sec: float) -> float:
    """Move credits from remaining fund into contribution (G1 floor)."""
    if hold_sec <= 0 or partner.status != "active":
        return 0.0
    floor = partner_guaranteed_floor(partner)
    fund = float(partner.pool_size or 0)
    value = min(fund, max(floor, float(partner.pool_value or 0)))
    if value <= floor + 1e-9:
        partner.pool_value = value
        return 0.0
    rate = drain_rate_per_presser_sec(partner)
    drain = min(value - floor, rate * hold_sec)
    if drain <= 1e-9:
        return 0.0
    was_above = value > floor + 0.05
    partner.pool_value = round(value - drain, 4)
    db.add(partner)
    db.commit()
    db.refresh(partner)
    if (
        floor > 0
        and was_above
        and float(partner.pool_value or 0) <= floor + 0.05
        and not bool(getattr(partner, "floor_hit_alerted", 0))
    ):
        partner.floor_hit_alerted = 1
        db.add(partner)
        db.commit()
        try:
            from app.services import miogames_notify_service

            miogames_notify_service.maybe_alert_floor_reached(db, partner)
        except Exception:
            logger.exception("floor-hit notify failed partner_id=%s", partner.id)
    return drain


def create_partner(db: Session, user: User, payload: MiogamesPartnerCreateIn) -> MiogamesPartner:
    name = (payload.name or "").strip()
    if len(name) < 2:
        raise HTTPException(status_code=400, detail="Укажите название")
    pool_size = int(payload.pool_size)
    if pool_size < MIN_POOL_SIZE or pool_size > MAX_POOL_SIZE:
        raise HTTPException(
            status_code=400,
            detail=f"Сумма пула: от {MIN_POOL_SIZE} до {MAX_POOL_SIZE} кредитов",
        )
    guaranteed = int(payload.guaranteed_amount)
    if not MIOGAMES_GUARANTEED_FLOOR_ENABLED:
        guaranteed = 0
    if guaranteed < 0 or guaranteed > pool_size:
        raise HTTPException(status_code=400, detail="Несгораемая сумма должна быть от 0 до размера пула")
    entry_fee = max(0, min(100_000, int(payload.entry_fee or 0)))
    if payload.duration_minutes is not None:
        duration = timedelta(minutes=int(payload.duration_minutes))
    else:
        duration_days = _parse_duration_days(payload.duration_days)
        duration = timedelta(days=duration_days)

    # Bind invitee → referrer once (same code as share link).
    attach_referral(db, user, payload.ref_code)

    # Keep intentional newlines; only trim edges.
    description = (payload.description or "").strip("\r\n \t")[:1000]
    theme = (payload.theme or "frog").strip().lower()
    if theme not in MIOGAMES_PARTNER_THEMES:
        raise HTTPException(
            status_code=400,
            detail=f"Тема: {', '.join(MIOGAMES_PARTNER_THEMES)}",
        )

    from app.services.quiz_service import validate_and_dump_quiz

    quiz_json = validate_and_dump_quiz(getattr(payload, "quiz", None), theme=theme)
    if theme == "quiz":
        # Quiz: no shared bank / entry / floor — fund covers question rewards once.
        entry_fee = 0
        guaranteed = 0
        if quiz_json:
            try:
                cfg = json.loads(quiz_json)
                rewards = sum(max(1, int(q.get("reward_credits") or 1)) for q in (cfg.get("questions") or []))
                if rewards > 0:
                    pool_size = max(MIN_POOL_SIZE, min(MAX_POOL_SIZE, rewards))
            except Exception:
                pass

    # Банк состязания списывается с кошелька создателя.
    credits_service.charge_credits(
        db,
        user,
        amount=pool_size,
        reason="miogames_contest_create",
        note=f"Создание состязания (−{pool_size})",
    )

    partner = MiogamesPartner(
        owner_user_id=user.id,
        name=name[:120],
        slug=_unique_slug(db, name),
        description=description,
        theme=theme,
        logo_url=_normalize_logo_url(payload.logo_url),
        quiz_config=quiz_json,
        pool_size=pool_size,
        guaranteed_amount=guaranteed,
        guaranteed_unlocked=1,
        floor_hit_alerted=0,
        entry_fee=entry_fee,
        pool_value=float(pool_size),
        status="active",
        last_tick_at=_utcnow(),
        ends_at=_utcnow() + duration,
        referral_bonus_credits=0,
        min_players=max(1, int(getattr(payload, "min_players", 1) or 1)),
        max_players=max(0, int(getattr(payload, "max_players", 0) or 0)),
    )
    try:
        db.add(partner)
        db.commit()
        db.refresh(partner)
    except Exception:
        try:
            credits_service.grant_credits(
                db,
                user,
                amount=pool_size,
                reason="miogames_contest_refund",
                note="Возврат: состязание не создано",
            )
        except Exception:
            pass
        raise
    try:
        from app.services import miogames_notify_service

        miogames_notify_service.alert_campaign_start(db, partner, user_id=int(user.id))
    except Exception:
        logger.exception("campaign start notify failed partner_id=%s", partner.id)
    return partner


def update_partner(
    db: Session,
    partner: MiogamesPartner,
    payload: MiogamesPartnerUpdateIn,
    *,
    actor: User,
) -> MiogamesPartner:
    if partner.owner_user_id != actor.id and not actor.is_admin:
        raise HTTPException(status_code=403, detail="Только владелец может изменить страницу")
    if partner.status != "active":
        raise HTTPException(status_code=400, detail="Завершённую кампанию нельзя изменить")

    changed = False
    if payload.name is not None:
        name = payload.name.strip()
        if len(name) < 2:
            raise HTTPException(status_code=400, detail="Укажите название")
        partner.name = name[:120]
        changed = True
    if payload.description is not None:
        partner.description = payload.description.strip("\r\n \t")[:1000]
        changed = True
    if payload.duration_days is not None:
        duration_days = _parse_duration_days(payload.duration_days)
        partner.ends_at = _utcnow() + timedelta(days=duration_days)
        changed = True
    if payload.entry_fee is not None:
        partner.entry_fee = max(0, min(100_000, int(payload.entry_fee)))
        changed = True

    if not changed:
        raise HTTPException(status_code=400, detail="Нечего обновлять")

    db.add(partner)
    db.commit()
    db.refresh(partner)
    return partner


async def save_partner_logo(db: Session, partner: MiogamesPartner, upload: UploadFile) -> MiogamesPartner:
    content_type = (upload.content_type or "").split(";")[0].strip().lower()
    ext = LOGO_TYPES.get(content_type)
    if not ext:
        raise HTTPException(status_code=400, detail="Логотип: JPEG, PNG, WebP или GIF")
    data = await upload.read(LOGO_MAX_BYTES + 1)
    if not data:
        raise HTTPException(status_code=400, detail="Пустой файл")
    if len(data) > LOGO_MAX_BYTES:
        raise HTTPException(status_code=400, detail="Логотип до 2 МБ")

    filename = f"{partner.id}-{uuid.uuid4().hex[:10]}{ext}"
    await run_in_threadpool(save_media, "partner-logos", filename, data)
    partner.logo_url = f"/media/partner-logos/{filename}"
    db.add(partner)
    db.commit()
    db.refresh(partner)
    return partner


def get_partner_by_slug(db: Session, slug: str) -> MiogamesPartner:
    partner = db.scalar(select(MiogamesPartner).where(MiogamesPartner.slug == slug))
    if partner is None:
        raise HTTPException(status_code=404, detail="Партнёр не найден")
    return partner


def list_my_partners(db: Session, user: User) -> list[MiogamesPartner]:
    return list(
        db.scalars(
            select(MiogamesPartner)
            .where(MiogamesPartner.owner_user_id == user.id)
            .order_by(MiogamesPartner.id.desc())
        ).all()
    )


def list_my_games(db: Session, user: User) -> MiogamesMyGamesOut:
    """Contests the user entered / held / was paid in — split active vs past."""
    stats = list(
        db.scalars(
            select(MiogamesPartnerStat).where(
                MiogamesPartnerStat.user_id == user.id,
                or_(
                    MiogamesPartnerStat.entered == 1,
                    MiogamesPartnerStat.hold_ms > 0,
                    MiogamesPartnerStat.payout_credits > 0,
                ),
            )
        ).all()
    )
    if not stats:
        return MiogamesMyGamesOut()

    partner_ids = [int(s.partner_id) for s in stats]
    partners = {
        int(p.id): p
        for p in db.scalars(select(MiogamesPartner).where(MiogamesPartner.id.in_(partner_ids))).all()
    }
    stat_by_partner = {int(s.partner_id): s for s in stats}

    # Precompute estimated shares for active contests (same weight as live).
    active_ids = [
        pid
        for pid, p in partners.items()
        if str(getattr(p, "status", "") or "") == "active"
    ]
    share_by_partner: dict[int, float] = {}
    for pid in active_ids:
        partner = partners[pid]
        my_st = stat_by_partner.get(pid)
        if my_st is None or int(my_st.hold_ms or 0) <= 0:
            continue
        eligible = list(
            db.scalars(
                select(MiogamesPartnerStat).where(
                    MiogamesPartnerStat.partner_id == pid,
                    MiogamesPartnerStat.hold_ms > 0,
                )
            ).all()
        )
        payout = float(contribution_credits(partner))
        if not eligible or payout <= 0:
            continue
        shares = _weighted_shares_money([int(s.hold_ms) for s in eligible], payout)
        for st, share in zip(eligible, shares):
            if int(st.user_id) == int(user.id):
                share_by_partner[pid] = float(share)
                break

    active: list[MiogamesMyGameOut] = []
    past: list[MiogamesMyGameOut] = []
    for pid, st in stat_by_partner.items():
        partner = partners.get(pid)
        if partner is None:
            continue
        theme = (getattr(partner, "theme", None) or "frog").strip().lower()
        if theme not in MIOGAMES_PARTNER_THEMES:
            theme = "frog"
        settled = getattr(partner, "settled_at", None)
        status = str(partner.status or "")
        row = MiogamesMyGameOut(
            id=int(partner.id),
            name=partner.name,
            slug=partner.slug,
            logo_url=getattr(partner, "logo_url", None) or None,
            theme=theme,
            status=status,
            pool_size=int(partner.pool_size or 0),
            pool_value=round(float(partner.pool_value or 0), 1),
            ends_at=_as_utc(partner.ends_at),
            settled_at=_as_utc(settled) if settled is not None else None,
            my_hold_ms=int(st.hold_ms or 0),
            my_payout_credits=int(st.payout_credits or 0),
            my_estimated_share=share_by_partner.get(pid),
            my_entered=bool(getattr(st, "entered", 0)),
        )
        if status == "active":
            active.append(row)
        else:
            past.append(row)

    active.sort(key=lambda g: g.ends_at)
    past.sort(key=lambda g: g.settled_at or g.ends_at, reverse=True)
    return MiogamesMyGamesOut(active=active, past=past)


def list_active_partners(db: Session, *, limit: int = 50) -> list[MiogamesPartner]:
    return list(
        db.scalars(
            select(MiogamesPartner)
            .where(MiogamesPartner.status == "active")
            .order_by(MiogamesPartner.id.desc())
            .limit(max(1, min(100, limit)))
        ).all()
    )


def list_public_partners(db: Session, *, limit: int = 100) -> list[MiogamesPartner]:
    """Active campaigns first, then settled (past)."""
    return list(
        db.scalars(
            select(MiogamesPartner)
            .where(MiogamesPartner.status.in_(("active", "settled")))
            .order_by(
                MiogamesPartner.status.asc(),  # active before settled
                MiogamesPartner.id.desc(),
            )
            .limit(max(1, min(200, limit)))
        ).all()
    )


def partner_to_out(partner: MiogamesPartner, *, public_path: bool = True) -> MiogamesPartnerOut:
    theme = (getattr(partner, "theme", None) or "frog").strip().lower()
    if theme not in MIOGAMES_PARTNER_THEMES:
        theme = "frog"
    settled = getattr(partner, "settled_at", None)
    return MiogamesPartnerOut(
        id=partner.id,
        name=partner.name,
        slug=partner.slug,
        description=partner.description or "",
        theme=theme,
        logo_url=getattr(partner, "logo_url", None) or None,
        pool_size=partner.pool_size,
        guaranteed_amount=partner_guaranteed_amount_public(partner),
        guaranteed_unlocked=bool(getattr(partner, "guaranteed_unlocked", 0)),
        entry_fee=int(getattr(partner, "entry_fee", 0) or 0),
        min_players=max(1, int(getattr(partner, "min_players", 1) or 1)),
        max_players=max(0, int(getattr(partner, "max_players", 0) or 0)),
        pool_value=round(float(partner.pool_value or 0), 1),
        status=partner.status,
        # SQLite often strips tzinfo; force UTC so JSON gets +00:00 (not naive local parse).
        ends_at=_as_utc(partner.ends_at),
        settled_at=_as_utc(settled) if settled is not None else None,
        created_at=_as_utc(partner.created_at),
        url=f"/{partner.slug}",
        owner_user_id=partner.owner_user_id,
        referral_bonus_credits=int(getattr(partner, "referral_bonus_credits", 0) or 0),
    )


def partner_leaderboard(
    db: Session,
    partner: MiogamesPartner,
    *,
    limit: int = 20,
    viewer: User | None = None,
) -> MiogamesLeaderboardOut:
    rows = db.execute(
        select(MiogamesPartnerStat.user_id, MiogamesPartnerStat.hold_ms, MiogamesPartnerStat.payout_credits).where(
            MiogamesPartnerStat.partner_id == partner.id
        )
    ).all()
    holds_by_user = [(int(uid), int(hold)) for uid, hold, _ in rows]
    out = miogames_service.leaderboard_from_holds(
        db,
        holds_by_user=holds_by_user,
        limit=limit,
        viewer=viewer,
    )

    total_hold = sum(max(0, h) for _, h in holds_by_user)
    payout_by_user = {int(uid): int(pay or 0) for uid, _, pay in rows}
    share_by_user: dict[int, float] = {}

    if str(partner.status or "") == "settled":
        share_by_user = {uid: float(pay) for uid, pay in payout_by_user.items() if pay > 0}
    else:
        eligible = [(uid, hold) for uid, hold in holds_by_user if _hold_counts_for_payout(hold)]
        payout = float(contribution_credits(partner))
        if eligible and payout > 0:
            shares = _weighted_shares_money([h for _, h in eligible], payout)
            for (uid, _), share in zip(eligible, shares):
                share_by_user[int(uid)] = float(share)

    enriched = []
    for entry in out.entries:
        pct = (100.0 * max(0, int(entry.hold_ms)) / total_hold) if total_hold > 0 else 0.0
        enriched.append(
            entry.model_copy(
                update={
                    "contribution_pct": round(pct, 1),
                    "estimated_share": float(share_by_user.get(int(entry.user_id), 0)),
                }
            )
        )
    return out.model_copy(update={"entries": enriched})


def partner_players(
    db: Session,
    partner: MiogamesPartner,
    *,
    viewer: User | None = None,
) -> MiogamesPartnerPlayersOut:
    """Public roster of contest participants (entered or with hold)."""
    board = partner_leaderboard(db, partner, limit=50, viewer=viewer)
    share_by_id = {int(e.user_id): e for e in board.entries}

    stats = list(
        db.scalars(
            select(MiogamesPartnerStat)
            .where(
                MiogamesPartnerStat.partner_id == partner.id,
                or_(MiogamesPartnerStat.entered == 1, MiogamesPartnerStat.hold_ms > 0),
            )
            .order_by(MiogamesPartnerStat.hold_ms.desc(), MiogamesPartnerStat.user_id.asc())
        ).all()
    )
    if not stats:
        return MiogamesPartnerPlayersOut(
            partner_slug=str(partner.slug),
            partner_name=str(partner.name),
            status=str(partner.status or "active"),
            players=[],
            players_count=0,
        )

    users = {
        int(u.id): u
        for u in db.scalars(
            select(User).where(
                User.id.in_([int(s.user_id) for s in stats]),
                User.deleted_at.is_(None),
            )
        ).all()
    }
    players: list[MiogamesPartnerPlayerOut] = []
    for st in stats:
        u = users.get(int(st.user_id))
        if u is None:
            continue
        entry = share_by_id.get(int(u.id))
        name = (u.display_name or u.email or f"Игрок {u.id}").strip()[:80] or f"Игрок {u.id}"
        players.append(
            MiogamesPartnerPlayerOut(
                user_id=int(u.id),
                display_name=name,
                photo_url=public_avatar_url(u),
                hold_ms=int(st.hold_ms or 0),
                contribution_pct=entry.contribution_pct if entry else None,
                estimated_share=entry.estimated_share if entry else None,
                is_me=bool(viewer is not None and int(u.id) == int(viewer.id)),
                is_bot=bool(getattr(u, "is_bot", False)),
                profile_path=f"/u/{int(u.id)}",
            )
        )
    return MiogamesPartnerPlayersOut(
        partner_slug=str(partner.slug),
        partner_name=str(partner.name),
        status=str(partner.status or "active"),
        players=players,
        players_count=len(players),
    )


def _active_pressers(db: Session, partner_id: int, now: datetime) -> list[MiogamesPartnerPresence]:
    cutoff = now - timedelta(seconds=PRESENCE_TTL_SEC)
    return list(
        db.scalars(
            select(MiogamesPartnerPresence).where(
                MiogamesPartnerPresence.partner_id == partner_id,
                MiogamesPartnerPresence.pressing == 1,
                MiogamesPartnerPresence.last_seen_at >= cutoff,
            )
        ).all()
    )


def _cleanup_presence(db: Session, partner_id: int, now: datetime) -> None:
    cutoff = now - timedelta(seconds=30)
    db.execute(
        delete(MiogamesPartnerPresence).where(
            MiogamesPartnerPresence.partner_id == partner_id,
            MiogamesPartnerPresence.last_seen_at < cutoff,
        )
    )
    db.commit()


def _weighted_shares(hold_ms_list: list[int], total_payout: int) -> list[int]:
    """Hamilton / largest-remainder: floor then give leftovers to biggest fractional parts."""
    if not hold_ms_list or total_payout <= 0:
        return [0] * len(hold_ms_list)
    weight = sum(max(0, h) for h in hold_ms_list)
    if weight <= 0:
        # Caller should cancel when T_total=0; do not invent equal splits.
        return [0] * len(hold_ms_list)
    raw = [total_payout * max(0, h) / weight for h in hold_ms_list]
    shares = [floor(v) for v in raw]
    remainder = total_payout - sum(shares)
    order = sorted(
        range(len(hold_ms_list)),
        key=lambda i: (raw[i] - shares[i], hold_ms_list[i], -i),
        reverse=True,
    )
    for j in range(remainder):
        shares[order[j % len(order)]] += 1
    return shares


def _weighted_shares_money(hold_ms_list: list[int], total_payout: float) -> list[float]:
    """Live estimate with 2 dp; largest remainder so sum equals fund."""
    if not hold_ms_list or total_payout <= 0:
        return [0.0] * len(hold_ms_list)
    weight = sum(max(0, h) for h in hold_ms_list)
    if weight <= 0:
        return [0.0] * len(hold_ms_list)
    total_cents = int(round(float(total_payout) * 100))
    raw_cents = [total_cents * max(0, h) / weight for h in hold_ms_list]
    cents = [floor(v) for v in raw_cents]
    rem = total_cents - sum(cents)
    order = sorted(
        range(len(hold_ms_list)),
        key=lambda i: (raw_cents[i] - cents[i], hold_ms_list[i], -i),
        reverse=True,
    )
    for j in range(rem):
        cents[order[j % len(order)]] += 1
    return [c / 100.0 for c in cents]


def settle_partner(db: Session, partner: MiogamesPartner, *, force: bool = False) -> MiogamesPartner:
    if partner.status in ("settled", "cancelled"):
        return partner
    now = _utcnow()
    ends = partner.ends_at
    if ends.tzinfo is None:
        ends = ends.replace(tzinfo=timezone.utc)
    time_up = now >= ends
    if not force and not time_up:
        return partner

    # G1 drain_only: pay out contribution C = F − R; leftover R (incl. G) returns to owner.
    payout_total = max(0, int(floor(contribution_credits(partner) + 1e-9)))
    remaining_refund = max(0, int(round(float(partner.pool_value or 0))))
    # Keep credits conserved: C + R ≈ F (rounding may leave 1 cr slack on either side).
    fund_int = max(0, int(partner.pool_size))
    if payout_total + remaining_refund < fund_int:
        remaining_refund = fund_int - payout_total
    elif payout_total + remaining_refund > fund_int and payout_total > 0:
        payout_total = max(0, fund_int - remaining_refund)

    stats = list(
        db.scalars(
            select(MiogamesPartnerStat).where(
                MiogamesPartnerStat.partner_id == partner.id,
                MiogamesPartnerStat.hold_ms > 0,
                MiogamesPartnerStat.paid_out == 0,
            )
        ).all()
    )
    total_hold = sum(max(0, int(s.hold_ms)) for s in stats)

    if payout_total <= 0 or not stats or total_hold <= 0:
        # Spec: T_total=0 / nothing pumped → cancel; refund full fund to owner.
        owner = db.get(User, partner.owner_user_id)
        refund = fund_int
        if owner is not None and owner.deleted_at is None and refund > 0:
            credits_service.grant_credits(
                db,
                owner,
                amount=refund,
                reason="miogames_contest_refund",
                note=f"Отмена «{partner.name}»: нет учтённого вклада (−возврат {refund} кр.)",
                idempotency_key=f"mg:refund:{partner.id}:{refund}",
            )
        partner.status = "cancelled"
        partner.settled_at = now
        partner.pool_value = 0.0
        partner.referral_bonus_credits = 0
        db.add(partner)
        db.commit()
        db.refresh(partner)
        return partner

    shares = _weighted_shares([int(s.hold_ms) for s in stats], payout_total)
    for st, share in zip(stats, shares):
        if share <= 0:
            st.paid_out = 1
            db.add(st)
            continue
        user = db.get(User, st.user_id)
        if user is None or user.deleted_at is not None:
            continue
        credits_service.grant_credits(
            db,
            user,
            amount=share,
            reason="miogames_partner_pool",
            note=f"Состязание «{partner.name}»: начисление +{share} кр.",
            idempotency_key=f"mg:payout:{partner.id}:{st.user_id}:{share}",
        )
        st.payout_credits = share
        st.paid_out = 1
        db.add(st)
    db.commit()

    owner = db.get(User, partner.owner_user_id)
    if owner is not None and owner.deleted_at is None and remaining_refund > 0:
        credits_service.grant_credits(
            db,
            owner,
            amount=remaining_refund,
            reason="miogames_contest_refund",
            note=f"Остаток фонда «{partner.name}» (+{remaining_refund} кр., в т.ч. несгораемая)",
        )

    bonus = _pay_owner_referrer(db, partner, payout_total)

    partner.status = "settled"
    partner.settled_at = now
    partner.pool_value = float(payout_total)
    partner.guaranteed_unlocked = 1
    partner.referral_bonus_credits = bonus
    db.add(partner)
    db.commit()
    db.refresh(partner)
    try:
        from app.services import miogames_notify_service

        miogames_notify_service.alert_settled(db, partner)
    except Exception:
        logger.exception("settle notify failed partner_id=%s", partner.id)
    return partner


def _pay_owner_referrer(db: Session, partner: MiogamesPartner, payout_total: int) -> int:
    """5% of settled pool to whoever invited the partner owner (additive bonus)."""
    if payout_total <= 0 or PARTNER_REFERRAL_PERCENT <= 0:
        return 0
    if int(getattr(partner, "referral_bonus_credits", 0) or 0) > 0:
        return int(partner.referral_bonus_credits)
    from app.models.miogames import MiogamesScore

    owner_score = db.scalar(select(MiogamesScore).where(MiogamesScore.user_id == partner.owner_user_id))
    if owner_score is None or not owner_score.referred_by_user_id:
        return 0
    referrer_id = int(owner_score.referred_by_user_id)
    if referrer_id == int(partner.owner_user_id):
        return 0
    bonus = (int(payout_total) * PARTNER_REFERRAL_PERCENT) // 100
    if bonus <= 0:
        return 0
    referrer = db.get(User, referrer_id)
    if referrer is None or referrer.deleted_at is not None:
        return 0
    credits_service.grant_credits(
        db,
        referrer,
        amount=bonus,
        reason="miogames_partner_referral",
        note=(
            f"Реферал партнёра «{partner.name}»: +{bonus} кр. "
            f"({PARTNER_REFERRAL_PERCENT}% от пула {payout_total})"
        ),
    )
    try:
        from app.services import miogames_notify_service

        owner = db.get(User, partner.owner_user_id)
        friend = (
            (owner.display_name or owner.email or f"Игрок {partner.owner_user_id}").strip()[:80]
            if owner is not None
            else f"Игрок {partner.owner_user_id}"
        )
        miogames_notify_service.alert_referral_bonus(
            db,
            referrer_user_id=referrer_id,
            bonus_credits=bonus,
            friend_name=friend,
            friend_user=owner,
            partner=partner,
        )
    except Exception:
        logger.exception("partner referral notify failed partner_id=%s", partner.id)
    return bonus


def tick_partner(db: Session, partner: MiogamesPartner, now: datetime | None = None) -> MiogamesPartner:
    now = now or _utcnow()
    if partner.status != "active":
        return partner
    partner = settle_partner(db, partner, force=False)
    if partner.status != "active":
        return partner

    # G1 drain_only: remaining R stays in [G, F]. Melting happens on hold pulses.
    floor = partner_guaranteed_floor(partner)
    cap = float(partner.pool_size or 0)
    value = float(partner.pool_value or 0)
    dirty = False
    clamped = min(cap, max(floor, value))
    if abs(clamped - value) > 0.05:
        partner.pool_value = clamped
        dirty = True
    if not bool(getattr(partner, "guaranteed_unlocked", 0)):
        partner.guaranteed_unlocked = 1
        dirty = True
    partner.last_tick_at = now
    db.add(partner)
    if dirty:
        db.commit()
        db.refresh(partner)
    else:
        db.commit()
    return partner


def _upsert_stat(db: Session, partner_id: int, user_id: int, hold_delta_ms: int) -> MiogamesPartnerStat:
    """Accumulate hold only. Does not mark entered (that requires enter_partner)."""
    row = db.scalar(
        select(MiogamesPartnerStat).where(
            MiogamesPartnerStat.partner_id == partner_id,
            MiogamesPartnerStat.user_id == user_id,
        )
    )
    if row is None:
        row = MiogamesPartnerStat(partner_id=partner_id, user_id=user_id, hold_ms=0, entered=0)
        db.add(row)
        db.commit()
        db.refresh(row)
    if hold_delta_ms > 0 and row.paid_out == 0:
        row.hold_ms = int(row.hold_ms) + int(hold_delta_ms)
        db.add(row)
        db.commit()
        db.refresh(row)
    return row


def get_live(db: Session, partner: MiogamesPartner, *, user: User | None, session_key: str | None) -> MiogamesPartnerLiveOut:
    now = _utcnow()
    if user is not None and needs_avatar_refresh(user):
        try:
            user = refresh_telegram_avatar(db, user)
        except Exception:
            logger.exception("avatar refresh failed user_id=%s", getattr(user, "id", None))
    partner = tick_partner(db, partner, now)
    pressers_rows = _active_pressers(db, partner.id, now) if partner.status == "active" else []
    hold_by_user: dict[int, int] = {}
    photo_by_user: dict[int, str | None] = {}
    user_ids = [p.user_id for p in pressers_rows if p.user_id]
    if user_ids:
        for st in db.scalars(
            select(MiogamesPartnerStat).where(
                MiogamesPartnerStat.partner_id == partner.id,
                MiogamesPartnerStat.user_id.in_(user_ids),
            )
        ).all():
            hold_by_user[int(st.user_id)] = int(st.hold_ms)
        for u in db.scalars(select(User).where(User.id.in_(user_ids))).all():
            photo_by_user[int(u.id)] = public_avatar_url(u)

    share_by_user: dict[int, float] = {}
    contrib = contribution_credits(partner)
    if partner.status == "active":
        eligible = list(
            db.scalars(
                select(MiogamesPartnerStat).where(
                    MiogamesPartnerStat.partner_id == partner.id,
                    MiogamesPartnerStat.hold_ms > 0,
                )
            ).all()
        )
        payout = float(contrib)
        if eligible and payout > 0:
            shares = _weighted_shares_money([int(s.hold_ms) for s in eligible], payout)
            for st, share in zip(eligible, shares):
                share_by_user[int(st.user_id)] = float(share)

    pressers = [
        MiogamesPresserOut(
            session_key=p.session_key,
            user_id=p.user_id,
            display_name=p.display_name or "Гость",
            photo_url=photo_by_user.get(int(p.user_id)) if p.user_id else None,
            is_me=bool(
                (user and p.user_id == user.id)
                or (session_key and p.session_key == session_key)
            ),
            hold_ms=hold_by_user.get(int(p.user_id), 0) if p.user_id else 0,
            estimated_share=share_by_user.get(int(p.user_id), 0) if p.user_id else 0,
            pointer_x=getattr(p, "pointer_x", None),
            pointer_y=getattr(p, "pointer_y", None),
        )
        for p in pressers_rows
    ]
    pressers.sort(key=lambda p: (-p.hold_ms, p.display_name.lower()))

    participant_stats = list(
        db.scalars(
            select(MiogamesPartnerStat)
            .where(
                MiogamesPartnerStat.partner_id == partner.id,
                or_(MiogamesPartnerStat.entered == 1, MiogamesPartnerStat.hold_ms > 0),
            )
            .order_by(MiogamesPartnerStat.hold_ms.desc(), MiogamesPartnerStat.user_id.asc())
        ).all()
    )

    my_hold = 0
    my_entered = False
    if user is not None:
        st = db.scalar(
            select(MiogamesPartnerStat).where(
                MiogamesPartnerStat.partner_id == partner.id,
                MiogamesPartnerStat.user_id == user.id,
            )
        )
        if st is not None:
            my_hold = int(st.hold_ms)
            my_entered = bool(getattr(st, "entered", 0))
        if int(partner.owner_user_id) == int(user.id):
            my_entered = True
            # Owner is always a participant for the roster (even before first press).
            if st is None:
                st = MiogamesPartnerStat(
                    partner_id=partner.id, user_id=user.id, hold_ms=0, entered=1
                )
                db.add(st)
                db.commit()
                participant_stats = [st] + [
                    s for s in participant_stats if int(s.user_id) != int(user.id)
                ]
            elif not bool(getattr(st, "entered", 0)):
                st.entered = 1
                db.add(st)
                db.commit()
                if all(int(s.user_id) != int(user.id) for s in participant_stats):
                    participant_stats = [st] + participant_stats

    participants_count = len(participant_stats)
    participants: list[MiogamesParticipantOut] = []
    if participant_stats:
        part_users = {
            int(u.id): u
            for u in db.scalars(
                select(User).where(
                    User.id.in_([int(s.user_id) for s in participant_stats[:8]]),
                    User.deleted_at.is_(None),
                )
            ).all()
        }
        for st in participant_stats[:8]:
            u = part_users.get(int(st.user_id))
            if u is None:
                continue
            name = (u.display_name or u.email or f"Игрок {u.id}").strip()[:80] or f"Игрок {u.id}"
            participants.append(
                MiogamesParticipantOut(
                    user_id=int(u.id),
                    display_name=name,
                    photo_url=public_avatar_url(u),
                    is_me=bool(user is not None and int(u.id) == int(user.id)),
                )
            )

    # Viewer entered but missing from roster (race / legacy row) — always show their face.
    if user is not None and my_entered and not any(p.user_id == int(user.id) for p in participants):
        name = (user.display_name or user.email or f"Игрок {user.id}").strip()[:80] or f"Игрок {user.id}"
        participants = [
            MiogamesParticipantOut(
                user_id=int(user.id),
                display_name=name,
                photo_url=public_avatar_url(user),
                is_me=True,
            ),
            *participants,
        ][:8]
        participants_count = max(participants_count, len(participants))

    estimated_share: float | None = None
    contribution_pct: float | None = None
    total_hold = int(
        db.scalar(
            select(func.coalesce(func.sum(MiogamesPartnerStat.hold_ms), 0)).where(
                MiogamesPartnerStat.partner_id == partner.id
            )
        )
        or 0
    )
    # Общий вклад C = F − R (always); when settled — sum of payouts.
    if partner.status == "settled":
        total_estimated_share = float(
            db.scalar(
                select(func.coalesce(func.sum(MiogamesPartnerStat.payout_credits), 0)).where(
                    MiogamesPartnerStat.partner_id == partner.id
                )
            )
            or 0
        )
    else:
        total_estimated_share = float(contrib)
    if user is not None and _hold_counts_for_payout(my_hold):
        estimated_share = share_by_user.get(int(user.id))
        if estimated_share is not None:
            estimated_share = round(float(estimated_share), 2)
    if user is not None and my_hold > 0 and total_hold > 0:
        contribution_pct = round(100.0 * my_hold / total_hold, 1)

    payouts: list[MiogamesPartnerPayoutOut] = []
    if partner.status == "settled":
        paid_stats = list(
            db.scalars(
                select(MiogamesPartnerStat)
                .where(
                    MiogamesPartnerStat.partner_id == partner.id,
                    MiogamesPartnerStat.payout_credits > 0,
                )
                .order_by(MiogamesPartnerStat.payout_credits.desc(), MiogamesPartnerStat.user_id.asc())
            ).all()
        )
        if paid_stats:
            users_by_id = {
                int(u.id): u
                for u in db.scalars(
                    select(User).where(User.id.in_([int(s.user_id) for s in paid_stats]))
                ).all()
            }
            for st in paid_stats:
                u = users_by_id.get(int(st.user_id))
                name = (
                    (u.display_name or u.email or f"Игрок {st.user_id}").strip()[:80]
                    if u is not None
                    else f"Игрок {st.user_id}"
                )
                payouts.append(
                    MiogamesPartnerPayoutOut(
                        user_id=int(st.user_id),
                        display_name=name or f"Игрок {st.user_id}",
                        payout_credits=int(st.payout_credits),
                        is_me=bool(user is not None and int(st.user_id) == int(user.id)),
                    )
                )

    out = MiogamesPartnerLiveOut(
        partner=partner_to_out(partner),
        pool_value=round(float(partner.pool_value or 0), 1),
        pool_size=partner.pool_size,
        guaranteed_amount=partner_guaranteed_amount_public(partner),
        guaranteed_unlocked=bool(getattr(partner, "guaranteed_unlocked", 0)),
        entry_fee=int(getattr(partner, "entry_fee", 0) or 0),
        pressers_count=len(pressers),
        pressers=pressers,
        participants_count=participants_count,
        participants=participants,
        grow_per_presser_per_sec=round(drain_rate_per_presser_sec(partner), 6),
        deflate_per_sec=0.0,
        ends_at=_as_utc(partner.ends_at),
        min_hold_ms_for_payout=PARTNER_MIN_HOLD_MS,
        my_hold_ms=my_hold,
        total_hold_ms=total_hold,
        total_estimated_share=total_estimated_share,
        fund_mode=FUND_MODE_DRAIN_ONLY,
        drain_per_hold_sec=round(drain_rate_per_presser_sec(partner), 6),
        eligible_for_payout=_hold_counts_for_payout(my_hold),
        estimated_share=estimated_share,
        contribution_pct=contribution_pct,
        my_entered=my_entered,
        notify_enabled=False,
        sos_available_in_sec=0,
        status=partner.status,
        payouts=payouts,
    )

    if user is not None:
        from app.services import miogames_notify_service

        st_notify = miogames_notify_service.notify_status(db, partner, user)
        out.notify_enabled = st_notify.enabled
        out.sos_available_in_sec = st_notify.sos_available_in_sec
    return out


def leave_partner(db: Session, partner: MiogamesPartner, user: User) -> MiogamesPartnerEnterOut:
    """Leave roster: keep hold history for settle, clear entered so pulse stops accruing."""
    if partner.status != "active":
        raise HTTPException(status_code=400, detail="Состязание уже завершено")
    st = db.scalar(
        select(MiogamesPartnerStat).where(
            MiogamesPartnerStat.partner_id == partner.id,
            MiogamesPartnerStat.user_id == user.id,
        )
    )
    if st is not None and bool(getattr(st, "entered", 0)):
        st.entered = 0
        db.add(st)
        db.commit()
    return MiogamesPartnerEnterOut(
        entered=False,
        entry_fee=int(getattr(partner, "entry_fee", 0) or 0),
        charged=0,
        balance=credits_service.get_balance(db, user),
        pool_value=round(float(partner.pool_value or 0), 1),
    )


def enter_partner(db: Session, partner: MiogamesPartner, user: User) -> MiogamesPartnerEnterOut:
    if partner.status != "active":
        raise HTTPException(status_code=400, detail="Состязание уже завершено")

    fee = int(getattr(partner, "entry_fee", 0) or 0)
    is_owner = int(partner.owner_user_id) == int(user.id)

    st = db.scalar(
        select(MiogamesPartnerStat).where(
            MiogamesPartnerStat.partner_id == partner.id,
            MiogamesPartnerStat.user_id == user.id,
        )
    )
    if st is None:
        st = MiogamesPartnerStat(partner_id=partner.id, user_id=user.id, hold_ms=0, entered=0)
        db.add(st)
        db.flush()

    if bool(getattr(st, "entered", 0)) or is_owner:
        st.entered = 1
        db.add(st)
        db.commit()
        return MiogamesPartnerEnterOut(
            entered=True,
            entry_fee=fee,
            charged=0,
            balance=credits_service.get_balance(db, user),
            pool_value=round(float(partner.pool_value or 0), 1),
        )

    max_players = max(0, int(getattr(partner, "max_players", 0) or 0))
    if max_players > 0 and not is_owner:
        entered_n = int(
            db.scalar(
                select(func.count())
                .select_from(MiogamesPartnerStat)
                .where(
                    MiogamesPartnerStat.partner_id == partner.id,
                    MiogamesPartnerStat.entered == 1,
                )
            )
            or 0
        )
        if entered_n >= max_players:
            raise HTTPException(status_code=400, detail="Набор участников закрыт")

    first_enter = True
    charged = 0
    if fee > 0:
        credits_service.charge_credits(
            db,
            user,
            amount=fee,
            reason="miogames_contest_entry",
            note=f"Вход в состязание «{partner.name}» (−{fee})",
        )
        charged = fee
        # Entry fee enlarges the fixed bonus fund.
        partner.pool_size = int(partner.pool_size) + fee
        partner.pool_value = float(partner.pool_size)
        db.add(partner)

    st.entered = 1
    db.add(st)
    db.commit()
    db.refresh(partner)

    if first_enter:
        try:
            from app.services import miogames_notify_service
            from app.models.miogames import MiogamesScore

            miogames_notify_service.alert_campaign_start_for_user(db, partner, user)
            score = db.scalar(select(MiogamesScore).where(MiogamesScore.user_id == user.id))
            if score is not None and score.referred_by_user_id:
                prior = db.scalar(
                    select(func.count())
                    .select_from(MiogamesPartnerStat)
                    .where(
                        MiogamesPartnerStat.user_id == user.id,
                        MiogamesPartnerStat.entered == 1,
                        MiogamesPartnerStat.partner_id != partner.id,
                    )
                )
                if int(prior or 0) == 0:
                    friend = (user.display_name or user.email or f"Игрок {user.id}").strip()[:80]
                    miogames_notify_service.alert_referral_friend_joined(
                        db,
                        referrer_user_id=int(score.referred_by_user_id),
                        friend_name=friend,
                        friend_user=user,
                        partner=partner,
                    )
        except Exception:
            logger.exception("enter notify failed partner_id=%s", partner.id)

    return MiogamesPartnerEnterOut(
        entered=True,
        entry_fee=fee,
        charged=charged,
        balance=credits_service.get_balance(db, user),
        pool_value=round(float(partner.pool_value or 0), 1),
    )


def pulse(
    db: Session,
    partner: MiogamesPartner,
    payload: MiogamesPulseIn,
    *,
    user: User | None,
) -> MiogamesPartnerLiveOut:
    if partner.status != "active":
        return get_live(db, partner, user=user, session_key=payload.session_key)

    now = _utcnow()
    prev_pressers = len(_active_pressers(db, partner.id, now))
    session_key = (payload.session_key or "").strip()[:64]
    display = (payload.display_name or "").strip()[:80]
    if user is not None:
        display = (user.display_name or user.email or f"Игрок {user.id}").strip()[:80]
    if not display:
        display = "Гость"

    row = db.scalar(
        select(MiogamesPartnerPresence).where(
            MiogamesPartnerPresence.partner_id == partner.id,
            MiogamesPartnerPresence.session_key == session_key,
        )
    )
    if row is None:
        row = MiogamesPartnerPresence(
            partner_id=partner.id,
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

    if user is not None and payload.pressing and payload.hold_delta_ms > 0:
        is_owner = int(partner.owner_user_id) == int(user.id)
        st = db.scalar(
            select(MiogamesPartnerStat).where(
                MiogamesPartnerStat.partner_id == partner.id,
                MiogamesPartnerStat.user_id == user.id,
            )
        )
        allowed = is_owner or (st is not None and bool(getattr(st, "entered", 0)))
        if allowed:
            hold_ms = min(int(payload.hold_delta_ms), 5000)
            _upsert_stat(db, partner.id, user.id, hold_ms)
            # Refresh partner row after possible concurrent ticks, then drain.
            db.refresh(partner)
            _drain_for_hold_seconds(db, partner, hold_ms / 1000.0)
            if is_owner and (st is None or not bool(getattr(st, "entered", 0))):
                st2 = db.scalar(
                    select(MiogamesPartnerStat).where(
                        MiogamesPartnerStat.partner_id == partner.id,
                        MiogamesPartnerStat.user_id == user.id,
                    )
                )
                if st2 is not None and not bool(getattr(st2, "entered", 0)):
                    st2.entered = 1
                    db.add(st2)
                    db.commit()

    _cleanup_presence(db, partner.id, now)
    next_pressers = len(_active_pressers(db, partner.id, now))
    if payload.pressing and prev_pressers == 0 and next_pressers > 0:
        from app.services import miogames_notify_service

        try:
            miogames_notify_service.maybe_alert_press_started(
                db,
                partner,
                prev_pressers=prev_pressers,
                next_pressers=next_pressers,
            )
        except Exception:
            pass
    return get_live(db, partner, user=user, session_key=session_key)


def _liker_key(*, user: User | None, session_key: str | None) -> str | None:
    if user is not None:
        return f"u:{int(user.id)}"
    key = (session_key or "").strip()[:64]
    if key:
        return f"s:{key}"
    return None


def _chat_out(
    db: Session,
    rows: list[MiogamesPartnerChatMessage],
    *,
    user: User | None,
    session_key: str | None,
) -> list[MiogamesChatMessageOut]:
    if not rows:
        return []
    ids = [int(m.id) for m in rows]
    counts = {
        int(mid): int(cnt)
        for mid, cnt in db.execute(
            select(MiogamesPartnerChatLike.message_id, func.count())
            .where(MiogamesPartnerChatLike.message_id.in_(ids))
            .group_by(MiogamesPartnerChatLike.message_id)
        ).all()
    }
    liked: set[int] = set()
    me = _liker_key(user=user, session_key=session_key)
    if me:
        liked = {
            int(mid)
            for (mid,) in db.execute(
                select(MiogamesPartnerChatLike.message_id).where(
                    MiogamesPartnerChatLike.message_id.in_(ids),
                    MiogamesPartnerChatLike.liker_key == me,
                )
            ).all()
        }
    user_ids = {int(m.user_id) for m in rows if m.user_id is not None}
    photo_by_user: dict[int, str | None] = {}
    if user_ids:
        for u in db.scalars(select(User).where(User.id.in_(user_ids))).all():
            photo_by_user[int(u.id)] = public_avatar_url(u)
    return [
        MiogamesChatMessageOut(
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
    partner: MiogamesPartner,
    *,
    after_id: int = 0,
    limit: int = 50,
    user: User | None = None,
    session_key: str | None = None,
) -> list[MiogamesChatMessageOut]:
    limit = max(1, min(100, limit))
    if after_id > 0:
        rows = list(
            db.scalars(
                select(MiogamesPartnerChatMessage)
                .where(
                    MiogamesPartnerChatMessage.partner_id == partner.id,
                    MiogamesPartnerChatMessage.id > after_id,
                )
                .order_by(MiogamesPartnerChatMessage.id.asc())
                .limit(limit)
            ).all()
        )
    else:
        rows = list(
            reversed(
                list(
                    db.scalars(
                        select(MiogamesPartnerChatMessage)
                        .where(MiogamesPartnerChatMessage.partner_id == partner.id)
                        .order_by(MiogamesPartnerChatMessage.id.desc())
                        .limit(limit)
                    ).all()
                )
            )
        )
    return _chat_out(db, rows, user=user, session_key=session_key)


def post_chat(
    db: Session,
    partner: MiogamesPartner,
    payload: MiogamesChatPostIn,
    *,
    user: User | None,
) -> MiogamesChatMessageOut:
    text = " ".join((payload.text or "").split()).strip()[:MAX_CHAT_LEN]
    if not text:
        raise HTTPException(status_code=400, detail="Пустое сообщение")
    display = (payload.display_name or "").strip()[:80]
    if user is not None:
        display = (user.display_name or user.email or f"Игрок {user.id}").strip()[:80]
    if not display:
        display = "Гость"
    msg = MiogamesPartnerChatMessage(
        partner_id=partner.id,
        user_id=user.id if user else None,
        session_key=payload.session_key,
        display_name=display,
        text=text,
    )
    db.add(msg)
    db.commit()
    db.refresh(msg)
    return _chat_out(db, [msg], user=user, session_key=payload.session_key)[0]


def toggle_chat_like(
    db: Session,
    partner: MiogamesPartner,
    message_id: int,
    payload: MiogamesChatLikeIn,
    *,
    user: User | None,
) -> MiogamesChatMessageOut:
    msg = db.scalar(
        select(MiogamesPartnerChatMessage).where(
            MiogamesPartnerChatMessage.id == message_id,
            MiogamesPartnerChatMessage.partner_id == partner.id,
        )
    )
    if msg is None:
        raise HTTPException(status_code=404, detail="Сообщение не найдено")
    me = _liker_key(user=user, session_key=payload.session_key)
    if not me:
        raise HTTPException(status_code=400, detail="Нужна сессия или вход")
    existing = db.scalar(
        select(MiogamesPartnerChatLike).where(
            MiogamesPartnerChatLike.message_id == message_id,
            MiogamesPartnerChatLike.liker_key == me,
        )
    )
    if existing is not None:
        db.delete(existing)
        db.commit()
    else:
        db.add(
            MiogamesPartnerChatLike(
                message_id=message_id,
                liker_key=me,
                user_id=user.id if user else None,
                session_key=(payload.session_key or None),
            )
        )
        db.commit()
    db.refresh(msg)
    return _chat_out(db, [msg], user=user, session_key=payload.session_key)[0]
