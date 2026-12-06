"""Solar Group white-label wallet + Game Platform API adapter."""

from __future__ import annotations

import secrets
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from datetime import datetime

from app.config import get_settings
from app.database import get_db
from app.models.user import User
from app.services import credits_service, solar_coupon_service
from app.services.auth_service import get_current_user, get_optional_user
from app.services.solar_api_client import SolarApiClient, generate_pkce_pair
from app.services.solar_oauth_state import pop_state, put_state

router = APIRouter(prefix="/api/solar", tags=["solar"])


class SolarWalletOut(BaseModel):
    """Bonus account mirrors game credits live (no separate withdraw step)."""

    credits_balance: int
    bonus_cents: int
    bonus_usd: float
    credits_per_dollar: int
    promo_codes_count: int = 0
    solar_player_uid: str | None = None


class SolarIntegrationStatusOut(BaseModel):
    mode: str
    configured: bool
    base_url: str | None = None
    app_id_set: bool = False
    redirect_uri: str | None = None
    linked: bool = False
    solar_player_uid: str | None = None


class SolarOAuthStartOut(BaseModel):
    authorize_url: str
    state: str
    mode: str


class SolarOAuthCallbackIn(BaseModel):
    code: str = Field(min_length=1, max_length=512)
    state: str = Field(min_length=1, max_length=128)


class SolarOAuthCallbackOut(BaseModel):
    player_uid: str
    display_name: str | None = None
    linked_user_id: int | None = None
    mode: str


class SolarRuleOut(BaseModel):
    rule_code: str
    title: str
    remaining_quota: int | None = None


class SolarGrantIn(BaseModel):
    rule_code: str = Field(min_length=1, max_length=64)
    idempotency_key: str | None = Field(default=None, max_length=64)


class SolarGrantOut(BaseModel):
    grant_id: str
    status: str
    promo_code: str | None = None
    rule_code: str | None = None
    credits_charged: int = 0
    credits_balance: int | None = None


class SolarCouponOfferOut(BaseModel):
    sku: str
    title: str
    face_value_usd: int
    cost_credits: int
    blurb: str


class SolarCouponOut(BaseModel):
    id: int
    sku: str
    title: str
    face_value_usd: float
    cost_credits: int
    promo_code: str
    status: str
    created_at: datetime | None = None


class SolarCouponBuyIn(BaseModel):
    sku: str = Field(min_length=1, max_length=64)


def _client() -> SolarApiClient:
    return SolarApiClient(get_settings())


def _coupon_out(row) -> SolarCouponOut:
    return SolarCouponOut(
        id=int(row.id),
        sku=str(row.sku),
        title=str(row.title or ""),
        face_value_usd=round(max(0, int(row.face_value_cents or 0)) / 100.0, 2),
        cost_credits=int(row.cost_credits or 0),
        promo_code=str(row.promo_code or ""),
        status=str(row.status or "owned"),
        created_at=row.created_at,
    )


@router.get("/integration", response_model=SolarIntegrationStatusOut)
def solar_integration_status(
    user: User | None = Depends(get_optional_user),
) -> SolarIntegrationStatusOut:
    st = _client().status()
    return SolarIntegrationStatusOut(
        mode=str(st["mode"]),
        configured=bool(st["configured"]),
        base_url=st.get("base_url"),
        app_id_set=bool(st.get("app_id_set")),
        redirect_uri=st.get("redirect_uri"),
        linked=bool(user and getattr(user, "solar_player_uid", None)),
        solar_player_uid=(getattr(user, "solar_player_uid", None) if user else None),
    )


@router.get("/wallet", response_model=SolarWalletOut)
def get_solar_wallet(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> SolarWalletOut:
    credits = max(0, int(credits_service.get_balance(db, user)))
    rate = max(1, int(credits_service.SOLAR_CREDITS_PER_DOLLAR))
    bonus_cents = credits
    return SolarWalletOut(
        credits_balance=credits,
        bonus_cents=bonus_cents,
        bonus_usd=round(bonus_cents / float(rate), 2),
        credits_per_dollar=rate,
        promo_codes_count=solar_coupon_service.count_user_coupons(db, user),
        solar_player_uid=getattr(user, "solar_player_uid", None),
    )


@router.get("/coupons/catalog", response_model=list[SolarCouponOfferOut])
def solar_coupon_catalog(_user: User = Depends(get_current_user)) -> list[SolarCouponOfferOut]:
    return [
        SolarCouponOfferOut(
            sku=o.sku,
            title=o.title,
            face_value_usd=o.face_value_usd,
            cost_credits=o.cost_credits,
            blurb=o.blurb,
        )
        for o in solar_coupon_service.catalog()
    ]


@router.get("/coupons", response_model=list[SolarCouponOut])
def solar_my_coupons(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[SolarCouponOut]:
    return [_coupon_out(row) for row in solar_coupon_service.list_user_coupons(db, user)]


@router.post("/coupons/buy", response_model=SolarCouponOut)
def solar_buy_coupon(
    payload: SolarCouponBuyIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> SolarCouponOut:
    row = solar_coupon_service.buy_coupon(db, user, sku=payload.sku)
    return _coupon_out(row)


@router.get("/oauth/start", response_model=SolarOAuthStartOut)
def solar_oauth_start(
    user: User | None = Depends(get_optional_user),
) -> SolarOAuthStartOut:
    client = _client()
    state = secrets.token_urlsafe(24)
    verifier, challenge = generate_pkce_pair()
    put_state(state, code_verifier=verifier, user_id=(user.id if user else None))
    url = client.build_authorize_url(state=state, code_challenge=challenge)
    return SolarOAuthStartOut(authorize_url=url, state=state, mode="mock" if client.is_mock else "live")


@router.get("/oauth/mock-authorize")
def solar_oauth_mock_authorize(
    code: str = Query(...),
    state: str = Query(...),
) -> RedirectResponse:
    """Mock Solar authorize → bounce to our frontend callback on the same host."""
    return RedirectResponse(
        url=f"/auth/solar/callback?code={code}&state={state}",
        status_code=302,
    )


@router.post("/oauth/callback", response_model=SolarOAuthCallbackOut)
def solar_oauth_callback(
    payload: SolarOAuthCallbackIn,
    db: Session = Depends(get_db),
    user: User | None = Depends(get_optional_user),
) -> SolarOAuthCallbackOut:
    pending = pop_state(payload.state)
    if pending is None:
        raise HTTPException(status_code=400, detail="Invalid or expired OAuth state")

    client = _client()
    tokens = client.exchange_code(code=payload.code, code_verifier=pending.code_verifier)
    player = client.fetch_me(tokens.access_token)

    linked_user_id: int | None = None
    target = user
    if target is None and pending.user_id:
        target = db.get(User, pending.user_id)

    if target is not None:
        # Enforce unique player_uid
        other = (
            db.query(User)
            .filter(User.solar_player_uid == player.player_uid, User.id != target.id)
            .first()
        )
        if other:
            raise HTTPException(status_code=409, detail="Этот Solar-аккаунт уже привязан к другому пользователю")
        target.solar_player_uid = player.player_uid
        db.add(target)
        db.commit()
        linked_user_id = target.id

    return SolarOAuthCallbackOut(
        player_uid=player.player_uid,
        display_name=player.display_name,
        linked_user_id=linked_user_id,
        mode="mock" if client.is_mock else "live",
    )


@router.get("/rules", response_model=list[SolarRuleOut])
def solar_rules(_user: User = Depends(get_current_user)) -> list[SolarRuleOut]:
    rules = _client().list_rules()
    return [
        SolarRuleOut(rule_code=r.rule_code, title=r.title, remaining_quota=r.remaining_quota)
        for r in rules
    ]


@router.post("/rewards/grant", response_model=SolarGrantOut)
def solar_grant_reward(
    payload: SolarGrantIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> SolarGrantOut:
    player_uid = (getattr(user, "solar_player_uid", None) or "").strip()
    if not player_uid:
        raise HTTPException(
            status_code=400,
            detail="Сначала привяжите аккаунт Solar (OAuth)",
        )

    settings = get_settings()
    cost = max(0, int(settings.solar_promo_credits_cost))
    if cost > 0:
        bal = credits_service.get_balance(db, user)
        if bal < cost:
            raise HTTPException(
                status_code=402,
                detail={
                    "message": f"Недостаточно баллов: нужно {cost}, есть {bal}",
                    "balance": bal,
                    "required": cost,
                },
            )
        credits_service.charge_credits(
            db,
            user,
            amount=cost,
            reason="solar_promo_grant",
            note=f"Промокод Solar ({payload.rule_code})",
        )

    result = _client().grant_reward(
        player_uid=player_uid,
        rule_code=payload.rule_code.strip(),
        idempotency_key=payload.idempotency_key,
    )
    if result.status == "rejected":
        # Best-effort: do not auto-refund in pilot; surface status.
        pass

    return SolarGrantOut(
        grant_id=result.grant_id,
        status=result.status,
        promo_code=result.promo_code,
        rule_code=result.rule_code,
        credits_charged=cost,
        credits_balance=credits_service.get_balance(db, user),
    )


@router.get("/rewards/{grant_id}", response_model=SolarGrantOut)
def solar_get_grant(
    grant_id: str,
    _user: User = Depends(get_current_user),
) -> SolarGrantOut:
    result = _client().get_grant(grant_id)
    return SolarGrantOut(
        grant_id=result.grant_id,
        status=result.status,
        promo_code=result.promo_code,
        rule_code=result.rule_code,
    )
