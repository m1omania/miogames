from app.config import Settings
from app.services.auth_service import email_is_configured_admin


def test_admin_email_set_parsing():
    s = Settings(admin_emails=" One@Co.com , two@co.com ")
    assert s.admin_email_set == {"one@co.com", "two@co.com"}
    assert email_is_configured_admin("one@co.com", s)
    assert not email_is_configured_admin("other@co.com", s)


def test_admin_telegram_usernames():
    s = Settings(admin_telegram_usernames="@Alice, Bob")
    assert s.admin_telegram_username_set == {"alice", "bob"}
