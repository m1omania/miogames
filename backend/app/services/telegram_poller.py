"""Long-poll Telegram getUpdates — works when Telegram cannot reach our webhook."""

from __future__ import annotations

import asyncio
import logging

from app.config import get_settings
from app.database import SessionLocal
from app.notifications.telegram import delete_webhook, get_updates
from app.services.telegram_link_service import process_telegram_update

logger = logging.getLogger(__name__)

_task: asyncio.Task[None] | None = None
_stop: asyncio.Event | None = None
_inflight: set[asyncio.Task[None]] = set()
# Scrapes hold a DB session for a long time — never run many in parallel or the
# SQLAlchemy pool (5+10) dies and the whole API/Telegram freezes.
_process_slots = asyncio.Semaphore(1)


async def _process_one(update: dict, update_id: int) -> None:
    """Handle one update in its own DB session (does not block getUpdates)."""
    async with _process_slots:
        db = SessionLocal()
        try:
            await process_telegram_update(db, update)
        except Exception:
            logger.exception("Telegram poller: failed update_id=%s", update_id)
        finally:
            db.close()


async def _loop() -> None:
    assert _stop is not None
    settings = get_settings()
    if not settings.tg_bot_token.strip():
        logger.info("Telegram poller: skipped (no TG_BOT_TOKEN)")
        return

    # Drop unreachable webhook so getUpdates works and drains pending /start.
    await delete_webhook(drop_pending_updates=False)
    offset = 0
    logger.info("Telegram poller: started (long polling)")

    while not _stop.is_set():
        try:
            updates = await get_updates(offset=offset, timeout=25)
            for update in updates:
                update_id = int(update.get("update_id") or 0)
                if update_id:
                    offset = max(offset, update_id + 1)
                # Keep getUpdates free during long Ozon scrapes, but serialize
                # handlers so DB connections are not exhausted.
                task = asyncio.create_task(
                    _process_one(update, update_id),
                    name=f"tg-update-{update_id or 'x'}",
                )
                _inflight.add(task)
                task.add_done_callback(_inflight.discard)
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("Telegram poller: getUpdates error")
            try:
                await asyncio.wait_for(_stop.wait(), timeout=5.0)
                return
            except asyncio.TimeoutError:
                pass


def start_telegram_poller() -> None:
    global _task, _stop
    if _task is not None and not _task.done():
        return
    _stop = asyncio.Event()
    _task = asyncio.create_task(_loop(), name="telegram-poller")


async def stop_telegram_poller() -> None:
    global _task, _stop
    if _stop is not None:
        _stop.set()
    if _task is not None:
        _task.cancel()
        try:
            await _task
        except asyncio.CancelledError:
            pass
        _task = None
    if _inflight:
        await asyncio.gather(*list(_inflight), return_exceptions=True)
        _inflight.clear()
    _stop = None
    logger.info("Telegram poller: stopped")
