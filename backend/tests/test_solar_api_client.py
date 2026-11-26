import hashlib
import hmac

from app.services.solar_api_client import (
    SolarApiClient,
    generate_pkce_pair,
    hmac_signature,
)


def test_hmac_signature_matches_docs_formula():
    secret = "gsec_test_secret"
    ts = 1700000000
    body = '{"player_uid":"plr_x","rule_code":"promo_5pct"}'
    expected = hmac.new(
        secret.encode("utf-8"),
        f"{ts}.{body}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    assert hmac_signature(timestamp=ts, body=body, secret=secret) == expected
    assert hmac_signature(timestamp=str(ts), body=body, secret=secret) == expected


def test_pkce_challenge_is_s256():
    verifier, challenge = generate_pkce_pair()
    assert len(verifier) >= 43
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    import base64

    want = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
    assert challenge == want


def test_mock_grant_is_idempotent_shape():
    client = SolarApiClient()
    # Force mock regardless of env
    client.mode = "mock"
    first = client.grant_reward(player_uid="plr_1", rule_code="promo_5pct", idempotency_key="k1")
    second = client.grant_reward(player_uid="plr_1", rule_code="promo_5pct", idempotency_key="k1")
    assert first.status == "approved"
    assert first.promo_code
    assert second.status == "approved"
    assert second.grant_id.startswith("grt_mock_")


def test_mock_rules_non_empty():
    client = SolarApiClient()
    client.mode = "mock"
    rules = client.list_rules()
    assert any(r.rule_code == "promo_5pct" for r in rules)
