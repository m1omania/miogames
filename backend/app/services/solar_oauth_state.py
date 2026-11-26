"""In-memory OAuth PKCE state for Solar SSO (pilot)."""

from __future__ import annotations

import time
from dataclasses import dataclass
from threading import Lock


@dataclass
class OAuthPending:
    code_verifier: str
    created_at: float
    user_id: int | None = None


_LOCK = Lock()
_PENDING: dict[str, OAuthPending] = {}
_TTL_SEC = 600


def put_state(state: str, *, code_verifier: str, user_id: int | None = None) -> None:
    with _LOCK:
        _purge_locked()
        _PENDING[state] = OAuthPending(
            code_verifier=code_verifier,
            created_at=time.time(),
            user_id=user_id,
        )


def pop_state(state: str) -> OAuthPending | None:
    with _LOCK:
        _purge_locked()
        return _PENDING.pop(state, None)


def _purge_locked() -> None:
    now = time.time()
    dead = [k for k, v in _PENDING.items() if now - v.created_at > _TTL_SEC]
    for k in dead:
        _PENDING.pop(k, None)
