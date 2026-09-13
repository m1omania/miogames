"""Background loop driving frog test-bot missions."""

from __future__ import annotations

import asyncio
import logging

from app.database import SessionLocal
from app.services import frog_bots

logger = logging.getLogger(__name__)

_task: asyncio.Task | None = None
_seeded = False


async def start_frog_bot_worker() -> None:
    global _task
    if _task is not None and not _task.done():
        return
    _task = asyncio.create_task(_loop(), name="frog-bot-worker")
    logger.info("Frog bot worker started")


async def stop_frog_bot_worker() -> None:
    global _task
    if _task is None:
        return
    _task.cancel()
    try:
        await _task
    except asyncio.CancelledError:
        pass
    _task = None
    logger.info("Frog bot worker stopped")


async def _loop() -> None:
    global _seeded
    await asyncio.sleep(2.0)
    while True:
        try:
            if not _seeded:
                db = SessionLocal()
                try:
                    frog_bots.ensure_frog_bots(db)
                    _seeded = True
                    logger.info("Frog bots seeded")
                except Exception:
                    logger.exception("Frog bot seed failed")
                finally:
                    db.close()
            if frog_bots.active_mission_count() > 0:
                await asyncio.to_thread(frog_bots.tick_bot_missions)
            else:
                # Cheap poll so SOS-created missions are picked up quickly
                await asyncio.sleep(0.8)
                continue
            await asyncio.sleep(frog_bots.BOT_TICK_SEC)
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("Frog bot worker tick failed")
            await asyncio.sleep(1.0)
