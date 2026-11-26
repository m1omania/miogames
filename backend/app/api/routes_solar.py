"""Solar Group white-label wallet / loyalty APIs."""

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User
from app.services import credits_service
from app.services.auth_service import get_current_user

router = APIRouter(prefix="/api/solar", tags=["solar"])


class SolarWalletOut(BaseModel):
    """Bonus account mirrors game credits live (no separate withdraw step)."""

    credits_balance: int
    bonus_cents: int
    bonus_usd: float
    credits_per_dollar: int
    promo_codes_count: int = 0


@router.get("/wallet", response_model=SolarWalletOut)
def get_solar_wallet(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> SolarWalletOut:
    credits = max(0, int(credits_service.get_balance(db, user)))
    rate = max(1, int(credits_service.SOLAR_CREDITS_PER_DOLLAR))
    # 1 game credit = 1 bonus cent → rate credits = $1
    bonus_cents = credits
    return SolarWalletOut(
        credits_balance=credits,
        bonus_cents=bonus_cents,
        bonus_usd=round(bonus_cents / float(rate), 2),
        credits_per_dollar=rate,
        promo_codes_count=0,
    )
