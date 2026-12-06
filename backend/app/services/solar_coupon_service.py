"""Coupon shop: spend game credits → own a promo coupon on the bonus account."""

from __future__ import annotations

import secrets
from dataclasses import dataclass

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.solar_coupon import SolarCoupon
from app.models.user import User
from app.services import credits_service
from app.services.solar_api_client import SolarApiClient


@dataclass(frozen=True)
class CouponOffer:
    sku: str
    title: str
    face_value_usd: int
    cost_credits: int
    blurb: str
    rule_code: str | None = None


# 100 credits = $1.00 — face value matches spend.
COUPON_CATALOG: tuple[CouponOffer, ...] = (
    CouponOffer(
        sku="coupon_5",
        title="Купон 5 $",
        face_value_usd=5,
        cost_credits=500,
        blurb="На скидку или бонус при инвестировании",
        rule_code="promo_bonus_50",
    ),
    CouponOffer(
        sku="coupon_10",
        title="Купон 10 $",
        face_value_usd=10,
        cost_credits=1000,
        blurb="Небольшой бонус на следующий взнос",
        rule_code="promo_bonus_50",
    ),
    CouponOffer(
        sku="coupon_25",
        title="Купон 25 $",
        face_value_usd=25,
        cost_credits=2500,
        blurb="Средний номинал для промо-акций",
        rule_code="promo_5pct",
    ),
    CouponOffer(
        sku="coupon_50",
        title="Купон 50 $",
        face_value_usd=50,
        cost_credits=5000,
        blurb="Крупный купон на бонусный счёт",
        rule_code="promo_bonus_50",
    ),
    CouponOffer(
        sku="coupon_100",
        title="Купон 100 $",
        face_value_usd=100,
        cost_credits=10_000,
        blurb="Максимальный номинал в магазине",
        rule_code="promo_bonus_50",
    ),
)


def catalog() -> list[CouponOffer]:
    return list(COUPON_CATALOG)


def get_offer(sku: str) -> CouponOffer:
    key = (sku or "").strip().lower()
    for offer in COUPON_CATALOG:
        if offer.sku == key:
            return offer
    raise HTTPException(status_code=404, detail="Купон не найден в магазине")


def list_user_coupons(db: Session, user: User) -> list[SolarCoupon]:
    return list(
        db.scalars(
            select(SolarCoupon)
            .where(SolarCoupon.user_id == user.id)
            .order_by(SolarCoupon.created_at.desc(), SolarCoupon.id.desc())
        ).all()
    )


def count_user_coupons(db: Session, user: User) -> int:
    return int(
        db.scalar(select(func.count()).select_from(SolarCoupon).where(SolarCoupon.user_id == user.id))
        or 0
    )


def buy_coupon(db: Session, user: User, *, sku: str) -> SolarCoupon:
    offer = get_offer(sku)
    bal = credits_service.get_balance(db, user)
    if bal < offer.cost_credits:
        raise HTTPException(
            status_code=402,
            detail={
                "message": f"Недостаточно бонусных $: нужно {offer.cost_credits / 100:.2f}, есть {bal / 100:.2f}",
                "balance": bal,
                "required": offer.cost_credits,
            },
        )

    credits_service.charge_credits(
        db,
        user,
        amount=offer.cost_credits,
        reason="solar_coupon_buy",
        note=f"Купон {offer.title}",
    )

    promo_code = f"SG-{offer.face_value_usd}-{secrets.token_hex(3).upper()}"
    grant_id: str | None = None
    player_uid = (getattr(user, "solar_player_uid", None) or "").strip()
    if player_uid and offer.rule_code:
        try:
            result = SolarApiClient().grant_reward(
                player_uid=player_uid,
                rule_code=offer.rule_code,
                idempotency_key=f"coupon:{user.id}:{offer.sku}:{secrets.token_hex(4)}",
            )
            grant_id = result.grant_id or None
            if result.promo_code:
                promo_code = str(result.promo_code)[:64]
        except Exception:
            # Local coupon still issued; Solar grant is best-effort.
            pass

    row = SolarCoupon(
        user_id=user.id,
        sku=offer.sku,
        title=offer.title,
        face_value_cents=offer.face_value_usd * 100,
        cost_credits=offer.cost_credits,
        promo_code=promo_code[:64],
        grant_id=grant_id,
        status="owned",
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row
