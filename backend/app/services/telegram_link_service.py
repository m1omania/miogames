"""Process Telegram Bot API updates (simplified for Miogames - frog only)."""

from __future__ import annotations

import logging

from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)


async def process_telegram_update(db: Session, update: dict) -> None:
    """Process Telegram bot updates. Simplified stub for frog-only app."""
    # In frog-only version, telegram updates are handled by frog_bot_worker
    # This is a placeholder to avoid import errors
    logger.debug("Telegram update received (handled by frog worker): %s", update)
