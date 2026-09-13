"""Standalone scrape worker process (docker compose service `worker`).

Runs analyze jobs, scheduled check-all, delivery/predictions, Telegram bot poll,
and Ozon browser prewarm — without blocking the HTTP API.
"""

from __future__ import annotations

import asyncio
import logging
import signal

from app.config import get_settings
from app.database import init_db
from app.runtime import normalize_app_role, start_background_services, stop_background_services

logger = logging.getLogger(__name__)


async def _run() -> None:
    settings = get_settings()
    role = normalize_app_role(settings)
    if role == "api":
        logger.error("APP_ROLE=api — this process must use APP_ROLE=worker or all")
        raise SystemExit(1)

    init_db()
    await start_background_services(settings)

    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGTERM, signal.SIGINT):
        try:
            loop.add_signal_handler(sig, stop.set)
        except NotImplementedError:
            # Windows / limited environments
            signal.signal(sig, lambda *_: stop.set())

    logger.info("Scrape worker ready (APP_ROLE=%s)", role)
    await stop.wait()
    await stop_background_services()


def main() -> None:
    logging.basicConfig(level=logging.INFO)
    asyncio.run(_run())


if __name__ == "__main__":
    main()
