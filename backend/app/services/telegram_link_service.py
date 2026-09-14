"""Process Telegram Bot API updates (simplified for Miogames - contests only)."""

from __future__ import annotations

import logging

from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)


async def process_telegram_update(db: Session, update: dict) -> None:
    """Process Telegram bot updates. Simplified stub for contests app."""
    # In miogames-only version, telegram updates are handled by miogames_bot_worker
    # This is a placeholder to avoid import errors
    logger.debug("Telegram update received (handled by miogames worker): %s", update)
