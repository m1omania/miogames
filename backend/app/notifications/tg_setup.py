"""One-shot helper: list chat_ids from getUpdates and optionally send a test.

Usage (from backend/, venv active):

  1. Put TG_BOT_TOKEN in .env
  2. Open the bot in Telegram and press /start
  3. python -m app.notifications.tg_setup
  4. Copy printed chat_id into TG_CHAT_IDS in .env, restart API
  5. python -m app.notifications.tg_setup --test
"""

from __future__ import annotations

import argparse
import asyncio
import sys

from app.config import get_settings
from app.notifications.telegram import fetch_telegram_chat_ids, send_telegram_message


async def _main() -> int:
    parser = argparse.ArgumentParser(description="PriceWatch Telegram setup helper")
    parser.add_argument(
        "--test",
        action="store_true",
        help="Send a test message using TG_BOT_TOKEN + TG_CHAT_IDS from .env",
    )
    args = parser.parse_args()

    settings = get_settings()
    if not settings.tg_bot_token.strip():
        print("TG_BOT_TOKEN пуст — впиши токен бота в backend/.env")
        return 1

    if args.test:
        try:
            ok = await send_telegram_message(
                "PriceWatch: тест уведомлений ✅\nЕсли видишь это — Telegram настроен."
            )
        except Exception as exc:
            print(f"FAIL — сеть/прокси до api.telegram.org: {exc}")
            return 2
        print("OK — сообщение отправлено" if ok else "FAIL — проверь TG_CHAT_IDS и /start боту")
        return 0 if ok else 2

    try:
        ids = await fetch_telegram_chat_ids()
    except Exception as exc:
        print(
            "Не удалось связаться с api.telegram.org.\n"
            f"Ошибка: {exc}\n\n"
            "Часто в РФ API заблокирован. Варианты:\n"
            "  • укажи TG_PROXY в .env (отдельный прокси до api.telegram.org)\n"
            "  • или включи VPN на Mac и повтори команду\n"
            "  • или узнай chat_id через @userinfobot и пропиши TG_CHAT_IDS в .env"
        )
        return 1

    if not ids:
        print(
            "chat_id не найден.\n"
            "Открой бота в Telegram, нажми Start / напиши /start,\n"
            "потом снова запусти: python -m app.notifications.tg_setup"
        )
        return 1

    print("Найденные chat_id:")
    for chat_id in ids:
        print(f"  {chat_id}")
    print("\nДобавь в backend/.env например:")
    print(f"TG_CHAT_IDS={ids[0]}")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(_main()))
