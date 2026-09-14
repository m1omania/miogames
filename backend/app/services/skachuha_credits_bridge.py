"""HTTP client: MioGames → Skachuha shared credits ledger."""

from __future__ import annotations

import logging
from typing import Any

import httpx
from fastapi import HTTPException

from app.config import Settings, get_settings

logger = logging.getLogger(__name__)


class BridgeResult:
    __slots__ = ("balance", "lifetime_credited", "user_id", "created", "applied")

    def __init__(
        self,
        *,
        balance: int,
        lifetime_credited: int = 0,
        user_id: int = 0,
        created: bool = False,
        applied: bool = True,
    ) -> None:
        self.balance = int(balance)
        self.lifetime_credited = int(lifetime_credited)
        self.user_id = int(user_id)
        self.created = bool(created)
        self.applied = bool(applied)


def bridge_enabled(settings: Settings | None = None) -> bool:
    cfg = settings or get_settings()
    return bool((cfg.skachuha_internal_url or "").strip() and (cfg.skachuha_internal_key or "").strip())


def _headers(cfg: Settings) -> dict[str, str]:
    return {
        "X-Internal-Key": (cfg.skachuha_internal_key or "").strip(),
        "Content-Type": "application/json",
        "Accept": "application/json",
    }


def _base(cfg: Settings) -> str:
    return (cfg.skachuha_internal_url or "").strip().rstrip("/")


def _parse(data: dict[str, Any]) -> BridgeResult:
    return BridgeResult(
        balance=int(data.get("balance") or 0),
        lifetime_credited=int(data.get("lifetime_credited") or 0),
        user_id=int(data.get("user_id") or 0),
        created=bool(data.get("created")),
        applied=bool(data.get("applied", True)),
    )


def _raise_from_response(resp: httpx.Response) -> None:
    detail: Any
    try:
        body = resp.json()
        detail = body.get("detail", body)
    except Exception:
        detail = resp.text or f"Skachuha bridge HTTP {resp.status_code}"
    if resp.status_code == 402:
        raise HTTPException(status_code=402, detail=detail)
    raise HTTPException(
        status_code=502,
        detail=f"Skachuha credits bridge error ({resp.status_code}): {detail}",
    )


def ensure(
    *,
    telegram_chat_id: str,
    display_name: str | None = None,
    telegram_username: str | None = None,
    telegram_photo_url: str | None = None,
    settings: Settings | None = None,
) -> BridgeResult | None:
    cfg = settings or get_settings()
    if not bridge_enabled(cfg):
        return None
    payload = {
        "telegram_chat_id": str(telegram_chat_id).strip(),
        "display_name": display_name,
        "telegram_username": telegram_username,
        "telegram_photo_url": telegram_photo_url,
    }
    try:
        with httpx.Client(timeout=8.0) as client:
            resp = client.post(
                f"{_base(cfg)}/api/internal/credits/ensure",
                headers=_headers(cfg),
                json=payload,
            )
        if resp.status_code >= 400:
            logger.warning("bridge ensure failed: %s %s", resp.status_code, resp.text[:200])
            return None
        return _parse(resp.json())
    except HTTPException:
        raise
    except Exception:
        logger.exception("bridge ensure request failed")
        return None


def get_balance(*, telegram_chat_id: str, settings: Settings | None = None) -> BridgeResult | None:
    cfg = settings or get_settings()
    if not bridge_enabled(cfg):
        return None
    try:
        with httpx.Client(timeout=8.0) as client:
            resp = client.get(
                f"{_base(cfg)}/api/internal/credits/balance",
                headers=_headers(cfg),
                params={"telegram_chat_id": str(telegram_chat_id).strip()},
            )
        if resp.status_code >= 400:
            _raise_from_response(resp)
        return _parse(resp.json())
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("bridge balance request failed")
        raise HTTPException(status_code=502, detail=f"Skachuha credits bridge unavailable: {exc}") from exc


def adjust(
    *,
    telegram_chat_id: str,
    amount: int,
    reason: str,
    note: str | None = None,
    idempotency_key: str | None = None,
    display_name: str | None = None,
    telegram_username: str | None = None,
    telegram_photo_url: str | None = None,
    settings: Settings | None = None,
) -> BridgeResult:
    cfg = settings or get_settings()
    if not bridge_enabled(cfg):
        raise HTTPException(status_code=503, detail="Shared credits bridge is not configured")
    payload = {
        "telegram_chat_id": str(telegram_chat_id).strip(),
        "amount": int(amount),
        "reason": reason,
        "note": note,
        "idempotency_key": idempotency_key,
        "display_name": display_name,
        "telegram_username": telegram_username,
        "telegram_photo_url": telegram_photo_url,
    }
    try:
        with httpx.Client(timeout=12.0) as client:
            resp = client.post(
                f"{_base(cfg)}/api/internal/credits/adjust",
                headers=_headers(cfg),
                json=payload,
            )
        if resp.status_code >= 400:
            _raise_from_response(resp)
        return _parse(resp.json())
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("bridge adjust request failed")
        raise HTTPException(status_code=502, detail=f"Skachuha credits bridge unavailable: {exc}") from exc
