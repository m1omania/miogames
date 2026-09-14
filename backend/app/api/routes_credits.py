from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models.user import User
from app.schemas.credits import (
    CreditsBalanceOut,
    CreditsHistoryOut,
    CreditTransactionOut,
    DonateCreditsIn,
    DonateCreditsOut,
    PurchaseCreditsIn,
    PurchaseCreditsOut,
    WithdrawCreditsIn,
    WithdrawCreditsOut,
)
from app.services import credits_service
from app.services.auth_service import get_current_user


def _utc_isoformat(value: datetime | None) -> str:
    if value is None:
        return ""
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    else:
        value = value.astimezone(timezone.utc)
    return value.isoformat().replace("+00:00", "Z")

router = APIRouter(prefix="/api/credits", tags=["credits"])


@router.get("", response_model=CreditsBalanceOut)
def get_credits(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> CreditsBalanceOut:
    settings = get_settings()
    balance = credits_service.get_balance(db, user)
    return CreditsBalanceOut(
        balance=balance,
        lifetime_credited=credits_service.lifetime_credited(db, user),
        credits_per_check=max(1, int(settings.credits_per_check)),
        credits_per_alternatives_shop=max(
            0, int(getattr(settings, "credits_per_alternatives_shop", 0) or 0)
        ),
        alternatives_discovery_cache_hours=float(
            getattr(settings, "alternatives_discovery_cache_hours", 24.0) or 24.0
        ),
        packs=credits_service.CREDIT_PACKS,
    )


@router.get("/history", response_model=CreditsHistoryOut)
def get_history(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> CreditsHistoryOut:
    txs = credits_service.list_transactions(db, user)
    return CreditsHistoryOut(
        balance=credits_service.get_balance(db, user),
        transactions=[
            CreditTransactionOut(
                id=t.id,
                amount=t.amount,
                balance_after=t.balance_after,
                reason=t.reason,
                reason_label=credits_service.reason_label(t.reason),
                note=t.note,
                watch_id=t.watch_id,
                created_at=_utc_isoformat(t.created_at),
            )
            for t in txs
        ],
    )


@router.post("/purchase", response_model=PurchaseCreditsOut)
def purchase(
    payload: PurchaseCreditsIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> PurchaseCreditsOut:
    wallet, pack = credits_service.purchase_pack(db, user, payload.pack_id)
    return PurchaseCreditsOut(
        balance=wallet.balance,
        credited=pack.credits,
        pack_id=pack.id,
        price_rub=pack.price_rub,
    )


@router.post("/donate", response_model=DonateCreditsOut)
def donate(
    payload: DonateCreditsIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> DonateCreditsOut:
    wallet = credits_service.donate_to_service(db, user, payload.amount)
    return DonateCreditsOut(balance=wallet.balance, donated=int(payload.amount))


@router.post("/withdraw", response_model=WithdrawCreditsOut)
def withdraw(
    payload: WithdrawCreditsIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> WithdrawCreditsOut:
    wallet = credits_service.request_withdraw(db, user, payload.amount)
    return WithdrawCreditsOut(
        balance=wallet.balance,
        requested=int(payload.amount),
        message=(
            f"Заявка на вывод {int(payload.amount)} кр. принята. "
            "Кредиты остаются на балансе до обработки."
        ),
    )
