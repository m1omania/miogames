"""Background service lifecycle — split API and worker by APP_ROLE."""

from __future__ import annotations

import logging

from app.config import Settings, get_settings

logger = logging.getLogger(__name__)


def normalize_app_role(settings: Settings | None = None) -> str:
    role = (settings or get_settings()).app_role.strip().lower()
    if role in {"api", "worker", "all"}:
        return role
    logger.warning("Unknown APP_ROLE=%r — using all", role)
    return "all"


def runs_worker_background(settings: Settings | None = None) -> bool:
    return normalize_app_role(settings) in {"worker", "all"}


async def _start_ozon_prewarm(settings: Settings) -> None:
    global _prewarm_task
    try:
        from app.sources.ozon import warm_shared_ozon_browser

        async def _delayed() -> None:
            await asyncio.sleep(60.0)
            await warm_shared_ozon_browser()

        _prewarm_task = asyncio.create_task(_delayed(), name="ozon-browser-prewarm")
    except Exception as exc:
        logger.warning("Ozon prewarm task not started: %s", exc)
        _prewarm_task = None


async def _stop_ozon_prewarm() -> None:
    global _prewarm_task
    if _prewarm_task is not None and not _prewarm_task.done():
        _prewarm_task.cancel()
        try:
            await _prewarm_task
        except (asyncio.CancelledError, Exception):
            pass
    _prewarm_task = None


async def start_background_services(settings: Settings | None = None) -> None:
    """Start background loops appropriate for APP_ROLE."""
    cfg = settings or get_settings()
    role = normalize_app_role(cfg)
    logger.info("Background services boot (APP_ROLE=%s)", role)

    if not runs_worker_background(cfg):
        logger.info("Background services: worker disabled on this process")
        return

    from app.services.miogames_bot_worker import start_miogames_bot_worker
    from app.services.miogames_campaign_notifier import start_miogames_campaign_notifier
    from app.services.telegram_poller import start_telegram_poller

    start_telegram_poller()
    start_miogames_campaign_notifier()
    await start_miogames_bot_worker()
    try:
        from app.notifications.telegram import ensure_web_app_menu_button

        await ensure_web_app_menu_button()
    except Exception as exc:
        logger.warning("Telegram Menu Button ensure failed: %s", exc)
    logger.info("Background services: worker started")


async def stop_background_services() -> None:
    """Stop background loops started by start_background_services."""
    if not runs_worker_background():
        return

    from app.services.miogames_bot_worker import stop_miogames_bot_worker
    from app.services.miogames_campaign_notifier import stop_miogames_campaign_notifier
    from app.services.telegram_poller import stop_telegram_poller

    await stop_miogames_bot_worker()
    await stop_miogames_campaign_notifier()
    await stop_telegram_poller()
    logger.info("Background services: worker stopped")
