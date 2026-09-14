"""Shared brand assets for outbound notifications (Telegram / email)."""

from __future__ import annotations

from app.config import get_settings

# Site hero / background art served from frontend public/
_NOTIFY_IMAGE_PATH = "/frog-bg.jpg"


def public_site_base() -> str:
    return (get_settings().public_base_url or "https://miogames.ru").rstrip("/")


def notify_image_url() -> str:
    """Absolute URL of the brand image attached to notifications."""
    return f"{public_site_base()}{_NOTIFY_IMAGE_PATH}"
