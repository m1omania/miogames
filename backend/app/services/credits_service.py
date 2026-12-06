"""Credits wallet — Telegram users use Skachuha as shared ledger."""

from __future__ import annotations

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.models.credits import CreditTransaction, CreditWallet
from app.models.user import User
from app.schemas.credits import CreditPack
from app.services import skachuha_credits_bridge as bridge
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
    "miogames_squeeze": "Участие в игре",
    "miogames_referral": "Реферал",
    "miogames_partner_referral": "Реферал партнёра",
    "miogames_week_pool": "Общий счёт недели",
    "miogames_partner_pool": "Награда состязания",
    "miogames_partner_squeeze": "Состязание",
    "miogames_contest_create": "Создание состязания",
    "miogames_contest_refund": "Возврат за состязание",
    "miogames_contest_entry": "Вход в состязание",
    "service_support": "На развитие сервиса",
    "withdraw_request": "Заявка на вывод",
    "account_merge": "Объединение аккаунтов",
    "solar_bonus_withdraw": "Вывод на бонусный счёт",
    "solar_promo_grant": "Промокод Solar",
    "solar_coupon_buy": "Покупка купона",
    "quiz_correct": "Квиз: верный ответ",
}

# Game credits → Solar bonus USD. 100 credits = $1.00
SOLAR_CREDITS_PER_DOLLAR = 100


def get_solar_bonus_cents(db: Session, user: User) -> int:
    wallet = ensure_wallet(db, user)
    return max(0, int(getattr(wallet, "solar_bonus_cents", 0) or 0))


def withdraw_credits_to_solar_bonus(db: Session, user: User, amount: int) -> CreditWallet:
    """Move game credits onto Solar bonus account (USD cents)."""
    cost = abs(int(amount))
    if cost <= 0:
        raise HTTPException(status_code=400, detail="Укажите сумму больше нуля")
    cents = cost  # 1 credit = 1 cent
    wallet = charge_credits(
        db,
        user,
        amount=cost,
        reason="solar_bonus_withdraw",
        note=f"Вывод {cost} б. → бонусный счёт (+{cents / 100:.2f} $)",
    )
    wallet.solar_bonus_cents = max(0, int(getattr(wallet, "solar_bonus_cents", 0) or 0)) + cents
    db.add(wallet)
    db.commit()
    db.refresh(wallet)
    return wallet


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


def _telegram_id(user: User) -> str | None:
    cid = (getattr(user, "telegram_chat_id", None) or "").strip()
    return cid or None


def _use_bridge(user: User, settings: Settings | None = None) -> bool:
    return bool(_telegram_id(user) and bridge.bridge_enabled(settings))


def _mirror_balance(
    db: Session,
    user: User,
    *,
    remote_balance: int,
    amount: int | None = None,
    reason: str | None = None,
    note: str | None = None,
    watch_id: int | None = None,
    write_tx: bool = False,
) -> CreditWallet:
    wallet = ensure_wallet(db, user)
    wallet.balance = int(remote_balance)
    if write_tx and amount is not None and reason:
        db.add(
            CreditTransaction(
                wallet_id=wallet.id,
                amount=int(amount),
                balance_after=int(remote_balance),
                reason=reason,
                note=note,
                watch_id=watch_id,
            )
        )
    db.commit()
    db.refresh(wallet)
    return wallet


def sync_from_skachuha(db: Session, user: User, settings: Settings | None = None) -> CreditWallet:
    """Pull shared balance into local mirror (best-effort)."""
    cfg = settings or get_settings()
    tid = _telegram_id(user)
    if not tid or not bridge.bridge_enabled(cfg):
        return ensure_wallet(db, user, cfg)
    remote = bridge.get_balance(telegram_chat_id=tid, settings=cfg)
    if remote is None:
        return ensure_wallet(db, user, cfg)
    return _mirror_balance(db, user, remote_balance=remote.balance)


def ensure_skachuha_ledger(db: Session, user: User, settings: Settings | None = None) -> None:
    """Create/find Skachuha wallet for this Telegram user."""
    cfg = settings or get_settings()
    tid = _telegram_id(user)
    if not tid or not bridge.bridge_enabled(cfg):
        return
    remote = bridge.ensure(
        telegram_chat_id=tid,
        display_name=user.display_name,
        telegram_username=user.telegram_username,
        telegram_photo_url=user.telegram_photo_url,
        settings=cfg,
    )
    if remote is not None:
        _mirror_balance(db, user, remote_balance=remote.balance)


def get_balance(db: Session, user: User) -> int:
    cfg = get_settings()
    if _use_bridge(user, cfg):
        try:
            remote = bridge.get_balance(telegram_chat_id=_telegram_id(user) or "", settings=cfg)
            if remote is not None:
                _mirror_balance(db, user, remote_balance=remote.balance)
                return remote.balance
        except HTTPException:
            raise
        except Exception:
            pass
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
    idempotency_key: str | None = None,
) -> CreditWallet:
    cfg = get_settings()
    if _use_bridge(user, cfg):
        remote = bridge.adjust(
            telegram_chat_id=_telegram_id(user) or "",
            amount=int(amount),
            reason=reason,
            note=note,
            idempotency_key=idempotency_key,
            display_name=user.display_name,
            telegram_username=user.telegram_username,
            telegram_photo_url=user.telegram_photo_url,
            settings=cfg,
        )
        return _mirror_balance(
            db,
            user,
            remote_balance=remote.balance,
            amount=int(amount) if remote.applied else 0,
            reason=reason,
            note=note,
            watch_id=watch_id,
            write_tx=bool(remote.applied and amount != 0),
        )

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
        idempotency_key=f"purchase:{user.id}:{pack.id}:{pack.credits}",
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
    return _apply(
        db,
        user,
        amount=-cost,
        reason="check",
        note=note,
        watch_id=watch_id,
    )


def charge_credits(
    db: Session,
    user: User,
    *,
    amount: int,
    reason: str,
    note: str | None = None,
    watch_id: int | None = None,
    idempotency_key: str | None = None,
) -> CreditWallet:
    """Spend a positive number of credits (amount is how many to deduct)."""
    cost = abs(int(amount))
    if cost <= 0:
        return ensure_wallet(db, user)
    return _apply(
        db,
        user,
        amount=-cost,
        reason=reason,
        note=note or f"Списание (−{cost})",
        watch_id=watch_id,
        idempotency_key=idempotency_key,
    )


def grant_credits(
    db: Session,
    user: User | None,
    *,
    amount: int,
    reason: str,
    note: str | None = None,
    idempotency_key: str | None = None,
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
        idempotency_key=idempotency_key,
    )


def can_afford_check(db: Session, user: User, *, settings: Settings | None = None) -> bool:
    cfg = settings or get_settings()
    cost = max(1, int(cfg.credits_per_check))
    return get_balance(db, user) >= cost


def lifetime_credited(db: Session, user: User) -> int:
    """Sum of all positive credit movements (earned / purchased)."""
    from sqlalchemy import func

    cfg = get_settings()
    if _use_bridge(user, cfg):
        try:
            remote = bridge.get_balance(telegram_chat_id=_telegram_id(user) or "", settings=cfg)
            if remote is not None:
                return int(remote.lifetime_credited)
        except Exception:
            pass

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
        note=f"Поддержка развития (−{cost})",
    )


def request_withdraw(db: Session, user: User, amount: int) -> CreditWallet:
    """Record a withdraw request without paying out (payouts not wired yet)."""
    cost = abs(int(amount))
    if cost <= 0:
        raise HTTPException(status_code=400, detail="Укажите сумму больше нуля")
    wallet_balance = get_balance(db, user)
    if wallet_balance < cost:
        raise HTTPException(
            status_code=402,
            detail={
                "message": f"Недостаточно кредитов: нужно {cost}, на балансе {wallet_balance}.",
                "balance": wallet_balance,
                "required": cost,
            },
        )
    wallet = ensure_wallet(db, user)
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
