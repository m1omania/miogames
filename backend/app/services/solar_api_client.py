"""Solar Game Platform API client (OAuth PKCE + HMAC rewards).

Docs: https://solar-api.devastation.ru/ru/games/ai-prompt.md
When `solar_api_mode=mock`, no external calls are made (local pilot).
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import time
import uuid
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlencode

import httpx
from fastapi import HTTPException

from app.config import Settings, get_settings


def generate_pkce_pair() -> tuple[str, str]:
    """Return (code_verifier, code_challenge S256)."""
    verifier = secrets.token_urlsafe(64)[:128]
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    challenge = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
    return verifier, challenge


def hmac_signature(*, timestamp: int | str, body: str, secret: str) -> str:
    """HMAC-SHA256(timestamp + '.' + raw_body, secret) hex lowercase."""
    msg = f"{timestamp}.{body}".encode("utf-8")
    return hmac.new(secret.encode("utf-8"), msg, hashlib.sha256).hexdigest()


@dataclass
class SolarTokens:
    access_token: str
    refresh_token: str | None = None
    token_type: str = "Bearer"
    expires_in: int | None = None


@dataclass
class SolarPlayer:
    player_uid: str
    display_name: str | None = None
    raw: dict[str, Any] | None = None


@dataclass
class SolarPromoRule:
    rule_code: str
    title: str
    remaining_quota: int | None = None
    raw: dict[str, Any] | None = None


@dataclass
class SolarGrantResult:
    grant_id: str
    status: str
    promo_code: str | None = None
    rule_code: str | None = None
    raw: dict[str, Any] | None = None


class SolarApiClient:
    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()
        self.base_url = (self.settings.solar_api_base_url or "").rstrip("/")
        self.app_id = (self.settings.solar_app_id or "").strip()
        self.client_secret = (self.settings.solar_client_secret or "").strip()
        self.redirect_uri = (self.settings.solar_redirect_uri or "").strip()
        self.mode = (self.settings.solar_api_mode or "mock").strip().lower()

    @property
    def is_mock(self) -> bool:
        return self.mode != "live"

    @property
    def configured_for_live(self) -> bool:
        return bool(self.base_url and self.app_id and self.client_secret and self.redirect_uri)

    def status(self) -> dict[str, Any]:
        return {
            "mode": "mock" if self.is_mock else "live",
            "configured": self.configured_for_live if not self.is_mock else True,
            "base_url": self.base_url or None,
            "app_id_set": bool(self.app_id),
            "redirect_uri": self.redirect_uri or None,
        }

    def build_authorize_url(self, *, state: str, code_challenge: str) -> str:
        if self.is_mock:
            # Local mock "authorize" page is our own API bounce.
            q = urlencode(
                {
                    "code": f"mock_code_{state[:12]}",
                    "state": state,
                }
            )
            # Front will hit our callback; authorize_url points at a relative mock helper.
            return f"/api/solar/oauth/mock-authorize?{q}"

        if not self.configured_for_live:
            raise HTTPException(status_code=503, detail="Solar API credentials are not configured")

        q = urlencode(
            {
                "client_id": self.app_id,
                "redirect_uri": self.redirect_uri,
                "response_type": "code",
                "scope": "profile:read rewards:grant",
                "code_challenge": code_challenge,
                "code_challenge_method": "S256",
                "state": state,
            }
        )
        return f"{self.base_url}/oauth/authorize?{q}"

    def exchange_code(
        self,
        *,
        code: str,
        code_verifier: str,
    ) -> SolarTokens:
        if self.is_mock:
            return SolarTokens(
                access_token=f"mock_access_{secrets.token_hex(8)}",
                refresh_token=f"mock_refresh_{secrets.token_hex(8)}",
                expires_in=3600,
            )

        payload = {
            "grant_type": "authorization_code",
            "client_id": self.app_id,
            "client_secret": self.client_secret,
            "code": code,
            "code_verifier": code_verifier,
            "redirect_uri": self.redirect_uri,
        }
        data = self._post_json("/api/games/v1/oauth/token", payload, signed=False)
        return SolarTokens(
            access_token=str(data.get("access_token") or ""),
            refresh_token=(str(data["refresh_token"]) if data.get("refresh_token") else None),
            token_type=str(data.get("token_type") or "Bearer"),
            expires_in=int(data["expires_in"]) if data.get("expires_in") is not None else None,
        )

    def fetch_me(self, access_token: str) -> SolarPlayer:
        if self.is_mock:
            uid = f"plr_mock_{hashlib.sha256(access_token.encode()).hexdigest()[:16]}"
            return SolarPlayer(player_uid=uid, display_name="Solar Mock Player", raw={"mock": True})

        data = self._get_json("/api/games/v1/me", bearer=access_token)
        uid = str(data.get("player_uid") or data.get("id") or "")
        if not uid:
            raise HTTPException(status_code=502, detail="Solar /me did not return player_uid")
        return SolarPlayer(
            player_uid=uid,
            display_name=(str(data["display_name"]) if data.get("display_name") else None),
            raw=data,
        )

    def list_rules(self) -> list[SolarPromoRule]:
        if self.is_mock:
            return [
                SolarPromoRule(
                    rule_code="promo_5pct",
                    title="Скидка 5% (mock)",
                    remaining_quota=100,
                    raw={"mock": True},
                ),
                SolarPromoRule(
                    rule_code="promo_bonus_50",
                    title="Бонус 50$ (mock)",
                    remaining_quota=20,
                    raw={"mock": True},
                ),
            ]

        data = self._request_signed("GET", "/api/games/v1/rules", body="")
        items = data if isinstance(data, list) else data.get("rules") or data.get("items") or []
        out: list[SolarPromoRule] = []
        for item in items:
            if not isinstance(item, dict):
                continue
            code = str(item.get("rule_code") or item.get("code") or "")
            if not code:
                continue
            out.append(
                SolarPromoRule(
                    rule_code=code,
                    title=str(item.get("title") or item.get("name") or code),
                    remaining_quota=(
                        int(item["remaining_quota"])
                        if item.get("remaining_quota") is not None
                        else None
                    ),
                    raw=item,
                )
            )
        return out

    def grant_reward(
        self,
        *,
        player_uid: str,
        rule_code: str,
        idempotency_key: str | None = None,
    ) -> SolarGrantResult:
        key = idempotency_key or str(uuid.uuid4())
        if self.is_mock:
            grant_id = f"grt_mock_{secrets.token_hex(6)}"
            promo = f"MOCK-{rule_code.upper()}-{secrets.token_hex(3).upper()}"
            return SolarGrantResult(
                grant_id=grant_id,
                status="approved",
                promo_code=promo,
                rule_code=rule_code,
                raw={"mock": True, "idempotency_key": key, "player_uid": player_uid},
            )

        body_obj = {"player_uid": player_uid, "rule_code": rule_code}
        body = json.dumps(body_obj, ensure_ascii=False, separators=(",", ":"))
        data = self._request_signed(
            "POST",
            "/api/games/v1/rewards/grant",
            body=body,
            idempotency_key=key,
        )
        return SolarGrantResult(
            grant_id=str(data.get("grant_id") or data.get("id") or ""),
            status=str(data.get("status") or "pending"),
            promo_code=(str(data["promo_code"]) if data.get("promo_code") else None),
            rule_code=rule_code,
            raw=data,
        )

    def get_grant(self, grant_id: str) -> SolarGrantResult:
        if self.is_mock:
            return SolarGrantResult(
                grant_id=grant_id,
                status="approved",
                promo_code=None,
                raw={"mock": True},
            )
        data = self._request_signed("GET", f"/api/games/v1/rewards/{grant_id}", body="")
        return SolarGrantResult(
            grant_id=str(data.get("grant_id") or data.get("id") or grant_id),
            status=str(data.get("status") or "pending"),
            promo_code=(str(data["promo_code"]) if data.get("promo_code") else None),
            rule_code=(str(data["rule_code"]) if data.get("rule_code") else None),
            raw=data,
        )

    def _signed_headers(self, *, body: str, idempotency_key: str | None = None) -> dict[str, str]:
        ts = int(time.time())
        headers = {
            "X-Game-App-Id": self.app_id,
            "X-Game-Timestamp": str(ts),
            "X-Game-Signature": hmac_signature(
                timestamp=ts, body=body, secret=self.client_secret
            ),
            "Content-Type": "application/json",
            "Accept": "application/json",
        }
        if idempotency_key:
            headers["Idempotency-Key"] = idempotency_key
        return headers

    def _get_json(self, path: str, *, bearer: str) -> dict[str, Any]:
        url = f"{self.base_url}{path}"
        try:
            with httpx.Client(timeout=20.0) as client:
                resp = client.get(
                    url,
                    headers={
                        "Authorization": f"Bearer {bearer}",
                        "Accept": "application/json",
                    },
                )
        except httpx.HTTPError as exc:
            raise HTTPException(status_code=502, detail=f"Solar API unreachable: {exc}") from exc
        return self._parse_response(resp)

    def _post_json(self, path: str, payload: dict[str, Any], *, signed: bool) -> dict[str, Any]:
        body = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
        url = f"{self.base_url}{path}"
        headers = (
            self._signed_headers(body=body)
            if signed
            else {"Content-Type": "application/json", "Accept": "application/json"}
        )
        try:
            with httpx.Client(timeout=20.0) as client:
                resp = client.post(url, content=body.encode("utf-8"), headers=headers)
        except httpx.HTTPError as exc:
            raise HTTPException(status_code=502, detail=f"Solar API unreachable: {exc}") from exc
        return self._parse_response(resp)

    def _request_signed(
        self,
        method: str,
        path: str,
        *,
        body: str,
        idempotency_key: str | None = None,
    ) -> dict[str, Any]:
        if not self.configured_for_live:
            raise HTTPException(status_code=503, detail="Solar API credentials are not configured")
        url = f"{self.base_url}{path}"
        headers = self._signed_headers(body=body, idempotency_key=idempotency_key)
        try:
            with httpx.Client(timeout=20.0) as client:
                resp = client.request(
                    method,
                    url,
                    content=body.encode("utf-8") if method.upper() != "GET" else None,
                    headers=headers,
                )
        except httpx.HTTPError as exc:
            raise HTTPException(status_code=502, detail=f"Solar API unreachable: {exc}") from exc
        return self._parse_response(resp)

    def _parse_response(self, resp: httpx.Response) -> dict[str, Any]:
        if resp.status_code in (401, 403):
            raise HTTPException(
                status_code=resp.status_code,
                detail="Solar API auth failed (signature or app suspended)",
            )
        if resp.status_code == 429:
            raise HTTPException(status_code=429, detail="Solar API quota/rate limit exceeded")
        if resp.status_code >= 400:
            detail: Any
            try:
                detail = resp.json()
            except Exception:
                detail = resp.text[:500]
            raise HTTPException(status_code=502, detail={"solar_status": resp.status_code, "body": detail})
        if not resp.content:
            return {}
        data = resp.json()
        if isinstance(data, dict):
            return data
        return {"items": data}
