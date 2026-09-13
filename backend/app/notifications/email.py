"""SMTP email notifications for PriceWatch."""

from __future__ import annotations

import asyncio
import html
import logging
import smtplib
import ssl
from email.message import EmailMessage

from app.config import get_settings

logger = logging.getLogger(__name__)

_RESULT_CID = "skachuha-result@local"


def _smtp_configured() -> bool:
    settings = get_settings()
    return bool(settings.smtp_host.strip() and settings.smtp_from_address)


def _html_body(
    plain: str,
    *,
    image_url: str | None,
    inline_cid: str | None = None,
) -> str:
    escaped = html.escape(plain).replace("\n", "<br>\n")
    image_block = ""
    if inline_cid:
        safe_cid = html.escape(inline_cid, quote=True)
        image_block = (
            f'<p style="margin:0 0 16px 0;">'
            f'<img src="cid:{safe_cid}" alt="Результат" width="560" '
            f'style="display:block;max-width:100%;height:auto;border:0;border-radius:12px;" />'
            f"</p>"
        )
    elif image_url:
        safe = html.escape(image_url, quote=True)
        image_block = (
            f'<p style="margin:0 0 16px 0;">'
            f'<img src="{safe}" alt="Скачуха" width="560" '
            f'style="display:block;max-width:100%;height:auto;border:0;border-radius:12px;" />'
            f"</p>"
        )
    return (
        "<!DOCTYPE html><html><body "
        'style="margin:0;padding:16px;font-family:-apple-system,BlinkMacSystemFont,'
        "Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.45;"
        'color:#1a1a1a;background:#ffffff;">'
        f"{image_block}"
        f'<div style="white-space:normal;">{escaped}</div>'
        "</body></html>"
    )


def _build_message(
    *,
    to: str,
    subject: str,
    body: str,
    include_brand_image: bool = True,
    photo_bytes: bytes | None = None,
    photo_filename: str = "card.png",
) -> EmailMessage:
    settings = get_settings()
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = settings.smtp_from_address
    msg["To"] = to
    msg.set_content(body)

    raw = photo_bytes if isinstance(photo_bytes, (bytes, bytearray)) and photo_bytes else None
    image_url = None
    inline_cid = None
    if raw:
        inline_cid = _RESULT_CID
    elif include_brand_image:
        from app.notifications.branding import notify_image_url

        image_url = notify_image_url()

    msg.add_alternative(
        _html_body(body, image_url=image_url, inline_cid=inline_cid),
        subtype="html",
    )

    if raw:
        filename = (photo_filename or "card.png").strip() or "card.png"
        html_part = msg.get_payload()[-1]
        html_part.add_related(
            bytes(raw),
            maintype="image",
            subtype="png",
            cid=_RESULT_CID,
            filename=filename,
        )
        # Also attach so clients without CID preview still get the file.
        msg.add_attachment(
            bytes(raw),
            maintype="image",
            subtype="png",
            filename=filename,
        )
    return msg


def _send_smtp_sync(
    to: str,
    subject: str,
    body: str,
    *,
    include_brand_image: bool = True,
    photo_bytes: bytes | None = None,
    photo_filename: str = "card.png",
) -> bool:
    settings = get_settings()
    host = settings.smtp_host.strip()
    port = int(settings.smtp_port)
    user = settings.smtp_user.strip()
    password = settings.smtp_password
    use_ssl = bool(settings.smtp_use_ssl)
    use_tls = bool(settings.smtp_use_tls)

    msg = _build_message(
        to=to,
        subject=subject,
        body=body,
        include_brand_image=include_brand_image,
        photo_bytes=photo_bytes,
        photo_filename=photo_filename,
    )
    context = ssl.create_default_context()

    try:
        if use_ssl:
            with smtplib.SMTP_SSL(host, port, context=context, timeout=30) as server:
                if user:
                    server.login(user, password)
                server.send_message(msg)
        else:
            with smtplib.SMTP(host, port, timeout=30) as server:
                server.ehlo()
                if use_tls:
                    server.starttls(context=context)
                    server.ehlo()
                if user:
                    server.login(user, password)
                server.send_message(msg)
        logger.info(
            "Email: sent to %s subject=%s photo=%s",
            to,
            subject[:80],
            bool(photo_bytes),
        )
        return True
    except Exception as exc:
        logger.warning("Email: failed to=%s error=%r", to, exc)
        return False


async def send_email(
    to: str | None,
    subject: str,
    body: str,
    *,
    include_brand_image: bool = True,
    photo_bytes: bytes | None = None,
    photo_filename: str = "card.png",
) -> bool:
    """
    Send an email via SMTP (plain + HTML with brand image by default).
    When photo_bytes is set, embeds the PNG and attaches it (result cards).
    Returns False if recipient/config missing or send fails.
    """
    recipient = (to or "").strip()
    if not recipient:
        logger.info("Email: skipped (no recipient). subject=%s", subject)
        return False

    if not _smtp_configured():
        logger.info(
            "Email: skipped (set SMTP_HOST and SMTP_FROM). to=%s subject=%s",
            recipient,
            subject[:80],
        )
        return False

    return await asyncio.to_thread(
        _send_smtp_sync,
        recipient,
        subject,
        body,
        include_brand_image=include_brand_image,
        photo_bytes=photo_bytes,
        photo_filename=photo_filename,
    )
