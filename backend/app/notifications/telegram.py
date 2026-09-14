"""Telegram Bot API helpers for PriceWatch."""

from __future__ import annotations

import asyncio
import json
import logging

import httpx

from app.config import get_settings

logger = logging.getLogger(__name__)


def _normalize_proxy(raw: str) -> str | None:
    value = raw.strip()
    if not value:
        return None
    if "://" not in value:
        value = f"http://{value}"
    return value


def _httpx_client_kwargs() -> dict:
    settings = get_settings()
    kwargs: dict = {"timeout": 30.0}
    proxy = _normalize_proxy(settings.tg_proxy)
    if proxy:
        kwargs["proxy"] = proxy
    return kwargs


_TG_CAPTION_MAX = 1024


async def ensure_web_app_menu_button(
    *,
    text: str = "Play",
    web_app_url: str | None = None,
) -> bool:
    """Pin Menu Button to HTTPS Mini App URL (not t.me/…).

    JSON body for setChatMenuButton is silently ignored for this bot; form-urlencoded
    with menu_button as a JSON *string* is what Telegram accepts. A t.me Menu Button
    often opens as a website page instead of Mini App WebView.
    """
    settings = get_settings()
    token = settings.tg_bot_token.strip()
    if not token:
        return False
    base = (web_app_url or settings.public_base_url or "https://miogames.ru").rstrip("/") + "/"
    url = f"https://api.telegram.org/bot{token}/setChatMenuButton"
    menu = json.dumps(
        {"type": "web_app", "text": text, "web_app": {"url": base}},
        ensure_ascii=False,
        separators=(",", ":"),
    )
    try:
        async with httpx.AsyncClient(**_httpx_client_kwargs()) as client:
            response = await client.post(url, data={"menu_button": menu})
            data = response.json()
            if response.status_code == 200 and data.get("ok"):
                check = await client.get(
                    f"https://api.telegram.org/bot{token}/getChatMenuButton"
                )
                got = check.json().get("result") if check.status_code == 200 else None
                stored = ""
                if isinstance(got, dict):
                    wa = got.get("web_app") or {}
                    if isinstance(wa, dict):
                        stored = str(wa.get("url") or "")
                # BotFather Direct Link short name forces Menu Button to t.me/<bot>/<name>
                # → sheet/"page" mode. Main Mini App needs HTTPS URL like skachuha.ru.
                if "/t.me/" in stored or stored.startswith("https://t.me/"):
                    logger.warning(
                        "Telegram Menu Button rewritten to Direct Link %s "
                        "(delete BotFather Mini App short name; keep Main Mini App only). "
                        "Wanted HTTPS %s",
                        stored,
                        base,
                    )
                else:
                    logger.info("Telegram Menu Button set to %s (get=%s)", base, got)
                return True
            logger.warning(
                "Telegram setChatMenuButton failed status=%s body=%s",
                response.status_code,
                response.text[:300],
            )
    except Exception as exc:
        logger.warning("Telegram setChatMenuButton error: %r", exc)
    return False


async def _post_telegram(token: str, method: str, payload: dict) -> bool:
    url = f"https://api.telegram.org/bot{token}/{method}"
    try:
        async with httpx.AsyncClient(**_httpx_client_kwargs()) as client:
            response = await client.post(url, json=payload)
            data = response.json()
            if response.status_code == 200 and data.get("ok"):
                return True
            logger.warning(
                "Telegram: %s failed status=%s body=%s",
                method,
                response.status_code,
                response.text[:300],
            )
    except Exception as exc:
        logger.warning("Telegram: %s error: %r", method, exc)
    return False


async def _post_telegram_multipart(
    token: str,
    method: str,
    data: dict,
    files: dict,
) -> bool:
    url = f"https://api.telegram.org/bot{token}/{method}"
    try:
        async with httpx.AsyncClient(**_httpx_client_kwargs()) as client:
            response = await client.post(url, data=data, files=files)
            body = response.json()
            if response.status_code == 200 and body.get("ok"):
                return True
            logger.warning(
                "Telegram: %s multipart failed status=%s body=%s",
                method,
                response.status_code,
                response.text[:300],
            )
    except Exception as exc:
        logger.warning("Telegram: %s multipart error: %r", method, exc)
    return False


async def send_telegram_to_chat(
    chat_id: str,
    text: str,
    *,
    with_brand_image: bool = False,
    photo_url: str | None = None,
    photo_bytes: bytes | None = None,
    photo_filename: str = "card.png",
    reply_markup: dict | None = None,
    reply_to_message_id: int | None = None,
) -> bool:
    """Send one message to a specific chat_id. Returns True on success.

    When photo_bytes is set, uploads PNG via multipart sendPhoto.
    When photo_url is set, sends sendPhoto with caption (product cards).
    When with_brand_image=True, sends brand frog-bg photo (alerts).
    Bot dialogs should leave with_brand_image=False unless branding is wanted.
    """
    settings = get_settings()
    token = settings.tg_bot_token.strip()
    cid = (chat_id or "").strip()
    if not token or not cid:
        return False

    body = text or ""
    extra: dict = {}
    if reply_markup:
        extra["reply_markup"] = reply_markup
    if reply_to_message_id is not None:
        extra["reply_to_message_id"] = int(reply_to_message_id)

    caption = body if len(body) <= _TG_CAPTION_MAX else body[: _TG_CAPTION_MAX - 1] + "…"

    raw = photo_bytes if photo_bytes else None
    if raw:
        import json as _json

        files = {"photo": (photo_filename or "card.png", raw, "image/png")}
        data: dict = {"chat_id": cid, "caption": caption}
        if reply_markup is not None:
            data["reply_markup"] = _json.dumps(reply_markup)
        if reply_to_message_id is not None:
            data["reply_to_message_id"] = str(int(reply_to_message_id))
        ok = await _post_telegram_multipart(token, "sendPhoto", data, files)
        if ok:
            logger.info("Telegram: photo bytes sent to chat_id=%s", cid)
            return True
        logger.info("Telegram: photo bytes failed, falling back chat_id=%s", cid)

    photo = (photo_url or "").strip() or None
    if photo is None and with_brand_image and not raw:
        from app.notifications.branding import notify_image_url

        photo = notify_image_url()

    if photo:
        payload: dict = {
            "chat_id": cid,
            "photo": photo,
            "caption": caption,
            **extra,
        }
        ok = await _post_telegram(token, "sendPhoto", payload)
        if ok:
            logger.info("Telegram: photo sent to chat_id=%s", cid)
            return True
        logger.info("Telegram: photo failed, falling back to text chat_id=%s", cid)

    ok = await _post_telegram(
        token,
        "sendMessage",
        {
            "chat_id": cid,
            "text": body,
            "disable_web_page_preview": True,
            **extra,
        },
    )
    if ok:
        logger.info("Telegram: sent to chat_id=%s", cid)
    return ok


async def send_telegram_message(text: str, *, with_brand_image: bool = True) -> bool:
    """
    Legacy: send to all TG_CHAT_IDS from env.
    Prefer send_telegram_to_chat for per-user alerts.
    """
    settings = get_settings()
    chat_ids = settings.tg_chat_id_list
    if not settings.tg_bot_token.strip() or not chat_ids:
        logger.info(
            "Telegram: skipped (set TG_BOT_TOKEN and TG_CHAT_IDS). message=%s",
            text[:200],
        )
        return False
    ok_any = False
    for chat_id in chat_ids:
        if await send_telegram_to_chat(chat_id, text, with_brand_image=with_brand_image):
            ok_any = True
    return ok_any


async def fetch_bot_username() -> str | None:
    settings = get_settings()
    if settings.tg_bot_username.strip():
        return settings.tg_bot_username.strip().lstrip("@")
    token = settings.tg_bot_token.strip()
    if not token:
        return None
    url = f"https://api.telegram.org/bot{token}/getMe"
    try:
        async with httpx.AsyncClient(**_httpx_client_kwargs()) as client:
            response = await client.get(url)
            data = response.json()
            if response.status_code == 200 and data.get("ok"):
                username = (data.get("result") or {}).get("username")
                return str(username) if username else None
    except Exception as exc:
        logger.warning("Telegram getMe failed: %r", exc)
    return None


async def set_webhook(webhook_url: str, secret: str) -> bool:
    settings = get_settings()
    token = settings.tg_bot_token.strip()
    if not token or not webhook_url:
        return False
    url = f"https://api.telegram.org/bot{token}/setWebhook"
    payload: dict = {"url": webhook_url, "allowed_updates": ["message", "callback_query"]}
    if secret:
        payload["secret_token"] = secret
    try:
        async with httpx.AsyncClient(**_httpx_client_kwargs()) as client:
            response = await client.post(url, json=payload)
            data = response.json()
            ok = bool(response.status_code == 200 and data.get("ok"))
            if ok:
                logger.info("Telegram webhook set: %s", webhook_url)
            else:
                logger.warning("Telegram setWebhook failed: %s", response.text[:300])
            return ok
    except Exception as exc:
        logger.warning("Telegram setWebhook error: %r", exc)
        return False


async def delete_webhook(*, drop_pending_updates: bool = False) -> bool:
    settings = get_settings()
    token = settings.tg_bot_token.strip()
    if not token:
        return False
    url = f"https://api.telegram.org/bot{token}/deleteWebhook"
    try:
        async with httpx.AsyncClient(**_httpx_client_kwargs()) as client:
            response = await client.post(
                url,
                json={"drop_pending_updates": drop_pending_updates},
            )
            data = response.json()
            ok = bool(response.status_code == 200 and data.get("ok"))
            if ok:
                logger.info("Telegram webhook deleted")
            else:
                logger.warning("Telegram deleteWebhook failed: %s", response.text[:300])
            return ok
    except Exception as exc:
        logger.warning("Telegram deleteWebhook error: %r", exc)
        return False


async def get_updates(*, offset: int = 0, timeout: int = 25) -> list[dict]:
    """Long-poll getUpdates. Requires webhook to be removed first."""
    settings = get_settings()
    token = settings.tg_bot_token.strip()
    if not token:
        return []
    url = f"https://api.telegram.org/bot{token}/getUpdates"
    payload: dict = {
        "timeout": timeout,
        "allowed_updates": ["message", "callback_query"],
    }
    if offset:
        payload["offset"] = offset
    # HTTP timeout must exceed Telegram long-poll timeout.
    # Via TG_PROXY the round-trip is slower — leave a wide margin.
    kwargs = _httpx_client_kwargs()
    kwargs["timeout"] = float(timeout) + 45.0
    try:
        async with httpx.AsyncClient(**kwargs) as client:
            response = await client.post(url, json=payload)
            data = response.json()
            if response.status_code == 200 and data.get("ok"):
                return list(data.get("result") or [])
            if response.status_code == 409:
                # Another getUpdates still open (proxy timeout / prior instance).
                logger.warning("Telegram getUpdates conflict (409); backing off")
                await asyncio.sleep(3.0)
                return []
            logger.warning(
                "Telegram getUpdates failed status=%s body=%s",
                response.status_code,
                response.text[:300],
            )
    except httpx.ReadTimeout:
        # Empty long-poll through a slow proxy — retry without treating as hard error.
        return []
    except Exception as exc:
        logger.warning("Telegram getUpdates error: %r", exc)
        await asyncio.sleep(2.0)
    return []


async def answer_callback_query(
    callback_query_id: str,
    text: str | None = None,
    *,
    show_alert: bool = False,
) -> bool:
    settings = get_settings()
    token = settings.tg_bot_token.strip()
    if not token or not callback_query_id:
        return False
    payload: dict = {"callback_query_id": callback_query_id}
    if text:
        payload["text"] = text[:200]
        payload["show_alert"] = show_alert
    return await _post_telegram(token, "answerCallbackQuery", payload)


async def edit_message_reply_markup(
    chat_id: str,
    message_id: int,
    reply_markup: dict,
) -> bool:
    settings = get_settings()
    token = settings.tg_bot_token.strip()
    cid = (chat_id or "").strip()
    if not token or not cid:
        return False
    return await _post_telegram(
        token,
        "editMessageReplyMarkup",
        {
            "chat_id": cid,
            "message_id": message_id,
            "reply_markup": reply_markup,
        },
    )


async def fetch_telegram_chat_ids() -> list[str]:
    """Read recent updates and collect chat ids (setup helper)."""
    settings = get_settings()
    token = settings.tg_bot_token.strip()
    if not token:
        return []

    url = f"https://api.telegram.org/bot{token}/getUpdates"
    async with httpx.AsyncClient(**_httpx_client_kwargs()) as client:
        response = await client.get(url)
        response.raise_for_status()
        payload = response.json()

    ids: list[str] = []
    for update in payload.get("result") or []:
        message = update.get("message") or update.get("edited_message") or {}
        chat = message.get("chat") or {}
        chat_id = chat.get("id")
        if chat_id is not None and str(chat_id) not in ids:
            ids.append(str(chat_id))
    return ids


def download_user_profile_photo(telegram_user_id: str) -> bytes | None:
    """Fetch the user's current Telegram profile photo via Bot API (sync)."""
    settings = get_settings()
    token = settings.tg_bot_token.strip()
    uid = (telegram_user_id or "").strip()
    if not token or not uid:
        return None

    try:
        with httpx.Client(**_httpx_client_kwargs()) as client:
            photos_resp = client.post(
                f"https://api.telegram.org/bot{token}/getUserProfilePhotos",
                json={"user_id": int(uid), "limit": 1},
            )
            photos_data = photos_resp.json()
            if photos_resp.status_code != 200 or not photos_data.get("ok"):
                logger.warning(
                    "Telegram getUserProfilePhotos failed user_id=%s body=%s",
                    uid,
                    photos_resp.text[:200],
                )
                return None
            photos = (photos_data.get("result") or {}).get("photos") or []
            if not photos:
                return None
            sizes = photos[0] or []
            if not sizes:
                return None
            file_id = (sizes[-1] or {}).get("file_id")
            if not file_id:
                return None

            file_resp = client.post(
                f"https://api.telegram.org/bot{token}/getFile",
                json={"file_id": file_id},
            )
            file_data = file_resp.json()
            if file_resp.status_code != 200 or not file_data.get("ok"):
                logger.warning(
                    "Telegram getFile failed user_id=%s body=%s",
                    uid,
                    file_resp.text[:200],
                )
                return None
            file_path = ((file_data.get("result") or {}).get("file_path") or "").strip()
            if not file_path:
                return None

            download = client.get(f"https://api.telegram.org/file/bot{token}/{file_path}")
            if download.status_code != 200 or not download.content:
                logger.warning(
                    "Telegram file download failed user_id=%s status=%s",
                    uid,
                    download.status_code,
                )
                return None
            return download.content
    except Exception as exc:
        logger.warning("Telegram profile photo error user_id=%s: %r", uid, exc)
        return None
