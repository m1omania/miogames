"""Periodic campaign reminder / progress notifications."""

from __future__ import annotations

import asyncio
import logging

from app.database import SessionLocal

logger = logging.getLogger(__name__)

_INTERVAL_SEC = 30 * 60  # every 30 minutes
_task: asyncio.Task[None] | None = None


async def _loop() -> None:
    # Small delay so deploys don't stampede on boot.
    await asyncio.sleep(90.0)
    while True:
        try:
            db = SessionLocal()
            try:
                from app.services import miogames_notify_service

                stats = miogames_notify_service.send_due_campaign_reminders(db)
                if stats.get("daily") or stats.get("progress"):
                    logger.info(
                        "Miogames campaign reminders: daily=%s progress=%s",
                        stats.get("daily"),
                        stats.get("progress"),
                    )
            finally:
                db.close()
        except Exception:
            logger.exception("Miogames campaign reminder loop failed")
        await asyncio.sleep(_INTERVAL_SEC)


def start_miogames_campaign_notifier() -> None:
    global _task
    if _task is not None and not _task.done():
        return
    _task = asyncio.create_task(_loop(), name="miogames-campaign-notifier")
    logger.info("Miogames campaign notifier started (every %ss)", _INTERVAL_SEC)


async def stop_miogames_campaign_notifier() -> None:
    global _task
    if _task is None:
        return
    _task.cancel()
    try:
        await _task
    except asyncio.CancelledError:
        pass
    _task = None
