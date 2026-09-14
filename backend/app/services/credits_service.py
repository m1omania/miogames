"""Credits wallet: buy packs, spend on price checks (per user)."""

from __future__ import annotations

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.models.credits import CreditTransaction, CreditWallet
from app.models.user import User
from app.schemas.credits import CreditPack
from app.services.user_service import _ensure_user_wallet

# Demo packs — payment is stubbed (instant credit).
CREDIT_PACKS: list[CreditPack] = [
    CreditPack(id="starter", credits=10, price_rub=99, label="10 проверок"),
    CreditPack(id="standard", credits=50, price_rub=399, label="50 проверок"),
    CreditPack(id="pro", credits=150, price_rub=999, label="150 проверок"),
]


def get_pack(pack_id: str) -> CreditPack | None:
    for pack in CREDIT_PACKS:
        if pack.id == pack_id:
            return pack
    return None


REASON_LABELS_RU: dict[str, str] = {
    "check": "Проверка цены",
    "purchase": "Пополнение",
    "bonus": "Бонус",
    "admin_grant": "Начисление админом",
    "predict_stake": "Прогноз: ставка",
    "predict_win": "Прогноз: выигрыш",
    "predict_refund": "Прогноз: возврат",
    "widget_compare": "Виджет сравнения",
    "alternatives_discover": "Поиск аналогов",
    "miogames_squeeze": "Лягушка-антистресс",
    "miogames_referral": "Реферал лягушки",
    "miogames_partner_referral": "Реферал партнёра",
    "miogames_week_pool": "Общий счёт лягушки",
    "miogames_partner_pool": "Награда состязания",
    "miogames_partner_squeeze": "Состязание",
    "miogames_contest_create": "Создание состязания",
    "miogames_contest_refund": "Возврат за состязание",
    "miogames_contest_entry": "Вход в состязание",
    "service_support": "На развитие сервиса",
    "withdraw_request": "Заявка на вывод",
    "account_merge": "Объединение аккаунтов",
}


def reason_label(reason: str) -> str:
    key = (reason or "").strip()
    return REASON_LABELS_RU.get(key, key or "Операция")


def ensure_wallet(
    db: Session,
    user: User,
    settings: Settings | None = None,
) -> CreditWallet:
    cfg = settings or get_settings()
    return _ensure_user_wallet(db, user, cfg, create_bonus=False)


def get_balance(db: Session, user: User) -> int:
    return ensure_wallet(db, user).balance


def list_transactions(db: Session, user: User, *, limit: int = 100) -> list[CreditTransaction]:
    wallet = ensure_wallet(db, user)
    return list(
        db.scalars(
            select(CreditTransaction)
            .where(CreditTransaction.wallet_id == wallet.id)
            .order_by(CreditTransaction.id.desc())
            .limit(limit)
        ).all()
    )


def _apply(
    db: Session,
    user: User,
    *,
    amount: int,
    reason: str,
    note: str | None = None,
    watch_id: int | None = None,
) -> CreditWallet:
    wallet = ensure_wallet(db, user)
    new_balance = wallet.balance + amount
    if new_balance < 0:
        raise HTTPException(
            status_code=402,
            detail={
                "message": (
                    f"Недостаточно кредитов: нужно {abs(amount)}, "
                    f"на балансе {wallet.balance}."
                ),
                "balance": wallet.balance,
                "required": abs(amount),
            },
        )
    wallet.balance = new_balance
    db.add(
        CreditTransaction(
            wallet_id=wallet.id,
            amount=amount,
            balance_after=new_balance,
            reason=reason,
            note=note,
            watch_id=watch_id,
        )
    )
    db.commit()
    db.refresh(wallet)
    return wallet


def purchase_pack(db: Session, user: User, pack_id: str) -> tuple[CreditWallet, CreditPack]:
    pack = get_pack(pack_id)
    if pack is None:
        raise HTTPException(status_code=400, detail="Неизвестный пакет кредитов")
    wallet = _apply(
        db,
        user,
        amount=pack.credits,
        reason="purchase",
        note=f"Пакет {pack.id} · {pack.price_rub} ₽",
    )
    return wallet, pack


def charge_for_check(
    db: Session,
    user: User,
    *,
    watch_id: int | None = None,
    product_title: str | None = None,
    settings: Settings | None = None,
) -> CreditWallet:
    cfg = settings or get_settings()
    cost = max(1, int(cfg.credits_per_check))
    title = (product_title or "").strip()
    if title:
        short = title if len(title) <= 80 else f"{title[:77]}…"
        note = f"Проверка: {short}"
    else:
        note = f"Проверка цены (−{cost})"
    wallet = _apply(
        db,
        user,
        amount=-cost,
        reason="check",
        note=note,
        watch_id=watch_id,
    )
    if wallet.balance == 0:
        from app.services.notifications_service import notify_credits_empty

        notify_credits_empty(db, user)
    return wallet


def charge_credits(
    db: Session,
    user: User,
    *,
    amount: int,
    reason: str,
    note: str | None = None,
    watch_id: int | None = None,
) -> CreditWallet:
    """Spend a positive number of credits (amount is how many to deduct)."""
    cost = abs(int(amount))
    if cost <= 0:
        return ensure_wallet(db, user)
    wallet = _apply(
        db,
        user,
        amount=-cost,
        reason=reason,
        note=note or f"Списание (−{cost})",
        watch_id=watch_id,
    )
    if wallet.balance == 0:
        from app.services.notifications_service import notify_credits_empty

        notify_credits_empty(db, user)
    return wallet


def grant_credits(
    db: Session,
    user: User | None,
    *,
    amount: int,
    reason: str,
    note: str | None = None,
) -> CreditWallet | None:
    """Add credits (wins, refunds, bonuses)."""
    if user is None:
        return None
    credit = abs(int(amount))
    if credit <= 0:
        return ensure_wallet(db, user)
    return _apply(
        db,
        user,
        amount=credit,
        reason=reason,
        note=note or f"Начисление (+{credit})",
    )


def can_afford_check(db: Session, user: User, *, settings: Settings | None = None) -> bool:
    cfg = settings or get_settings()
    cost = max(1, int(cfg.credits_per_check))
    return ensure_wallet(db, user).balance >= cost


def lifetime_credited(db: Session, user: User) -> int:
    """Sum of all positive credit movements (earned / purchased)."""
    from sqlalchemy import func

    wallet = ensure_wallet(db, user)
    total = db.scalar(
        select(func.coalesce(func.sum(CreditTransaction.amount), 0)).where(
            CreditTransaction.wallet_id == wallet.id,
            CreditTransaction.amount > 0,
        )
    )
    return int(total or 0)


def donate_to_service(db: Session, user: User, amount: int) -> CreditWallet:
    cost = abs(int(amount))
    if cost <= 0:
        raise HTTPException(status_code=400, detail="Укажите сумму больше нуля")
    return charge_credits(
        db,
        user,
        amount=cost,
        reason="service_support",
        note=f"Поддержка развития Скачухи (−{cost})",
    )


def request_withdraw(db: Session, user: User, amount: int) -> CreditWallet:
    """Record a withdraw request without paying out (payouts not wired yet).

    Credits stay on the balance; we only log the intent for support.
    """
    cost = abs(int(amount))
    if cost <= 0:
        raise HTTPException(status_code=400, detail="Укажите сумму больше нуля")
    wallet = ensure_wallet(db, user)
    if wallet.balance < cost:
        raise HTTPException(
            status_code=402,
            detail={
                "message": f"Недостаточно кредитов: нужно {cost}, на балансе {wallet.balance}.",
                "balance": wallet.balance,
                "required": cost,
            },
        )
    # Soft request: zero-amount note row via grant 0 is awkward — store as note-only
    # by charging 0... Better add a 0-amount transaction? Schema allows any amount.
    # Use amount=0 with reason withdraw_request so balance unchanged.
    db.add(
        CreditTransaction(
            wallet_id=wallet.id,
            amount=0,
            balance_after=wallet.balance,
            reason="withdraw_request",
            note=f"Заявка на вывод {cost} кр. (ожидает обработки)",
        )
    )
    db.commit()
    db.refresh(wallet)
    return wallet
