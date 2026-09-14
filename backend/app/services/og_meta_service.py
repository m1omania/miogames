"""Open Graph / link-preview HTML for crawlers (Telegram, etc.)."""

from __future__ import annotations

import html
import re
from dataclasses import dataclass

from fastapi import Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models.catalog import Product
from app.models.miogames import MiogamesPartner
from app.services import collection_service, profile_service
from app.services.telegram_avatar_service import is_cached_avatar, local_avatar_url
from app.sources.image_preview import to_preview_url

_LINK_PREVIEW_BOTS = (
    "telegrambot",
    "twitterbot",
    "facebookexternalhit",
    "facebot",
    "linkedinbot",
    "slackbot",
    "discordbot",
    "whatsapp",
    "skypeuripreview",
    "vkshare",
    "viber",
    "pinterest",
    "redditbot",
    "embedly",
)

_PATH_COLLECTION = re.compile(r"^c/([^/]+)/?$")
_PATH_PRODUCT = re.compile(r"^p/(\d+)/?$")
_PATH_PROFILE = re.compile(r"^u/(\d+)/?$")
_PATH_MIOGAMES_LEGACY = re.compile(r"^frog/([^/]+)/?$", re.I)
_PATH_PARTNER = re.compile(r"^([a-z0-9][a-z0-9-]{0,79})/?$", re.I)

_RESERVED_SLUGS = frozenset(
    {
        "frog",
        "catalog",
        "search",
        "login",
        "auth",
        "terms",
        "podborki",
        "brendy",
        "profile",
        "predictions",
        "questions",
        "widgets",
        "collections",
        "balance",
        "notifications",
        "watches",
        "cart",
        "orders",
        "admin",
        "api",
        "assets",
        "media",
        "w",
        "c",
        "q",
        "u",
        "a",
        "p",
        "bots",
        "skacooha",
        "skachooha",
    }
)

SITE_NAME = "Скачуха"
DEFAULT_DESCRIPTION = (
    "Следите за ценами на маркетплейсах, собирайте подборки и ловите скидки."
)
# Absolute path under the static frontend; JPEG/PNG for Telegram compatibility.
DEFAULT_OG_IMAGE = "/S-LG.png"
MIOGAMES_OG_IMAGE = "/frog-bg.jpg"


@dataclass(frozen=True)
class OgPage:
    title: str
    description: str
    url: str
    image: str | None = None
    page_type: str = "website"


def is_link_preview_bot(user_agent: str | None) -> bool:
    ua = (user_agent or "").lower()
    return any(token in ua for token in _LINK_PREVIEW_BOTS)


def public_origin(request: Request | None = None) -> str:
    settings = get_settings()
    base = (settings.public_base_url or "").strip().rstrip("/")
    if base:
        return base
    if request is not None:
        return str(request.base_url).rstrip("/")
    return "https://skachuha.ru"


def absolute_url(origin: str, path_or_url: str | None) -> str | None:
    raw = (path_or_url or "").strip()
    if not raw:
        return None
    if raw.startswith("//"):
        return f"https:{raw}"
    if raw.startswith("http://") or raw.startswith("https://"):
        return raw
    if raw.startswith("/"):
        return f"{origin}{raw}"
    return f"{origin}/{raw}"


def _fmt_price(value: float | None) -> str | None:
    if value is None:
        return None
    try:
        n = float(value)
    except (TypeError, ValueError):
        return None
    if n <= 0:
        return None
    return f"{int(round(n)):,}".replace(",", " ") + " ₽"


def _escape(value: str) -> str:
    return html.escape(value or "", quote=True)


def render_og_html(page: OgPage) -> str:
    title = page.title.strip() or SITE_NAME
    description = (page.description or DEFAULT_DESCRIPTION).strip()
    image = (page.image or "").strip() or None
    url = page.url

    tags = [
        f"<title>{_escape(title)}</title>",
        f'<meta name="description" content="{_escape(description)}" />',
        f'<meta property="og:site_name" content="{_escape(SITE_NAME)}" />',
        f'<meta property="og:type" content="{_escape(page.page_type)}" />',
        f'<meta property="og:title" content="{_escape(title)}" />',
        f'<meta property="og:description" content="{_escape(description)}" />',
        f'<meta property="og:url" content="{_escape(url)}" />',
        f'<meta property="og:locale" content="ru_RU" />',
        '<meta name="twitter:card" content="summary_large_image" />',
        f'<meta name="twitter:title" content="{_escape(title)}" />',
        f'<meta name="twitter:description" content="{_escape(description)}" />',
        f'<link rel="canonical" href="{_escape(url)}" />',
    ]
    if image:
        tags.extend(
            [
                f'<meta property="og:image" content="{_escape(image)}" />',
                f'<meta property="og:image:secure_url" content="{_escape(image)}" />',
                f'<meta name="twitter:image" content="{_escape(image)}" />',
            ]
        )

    body_img = (
        f'<p><img src="{_escape(image)}" alt="" width="600" /></p>' if image else ""
    )
    return (
        "<!doctype html>\n"
        '<html lang="ru">\n'
        "<head>\n"
        '<meta charset="UTF-8" />\n'
        '<meta name="viewport" content="width=device-width, initial-scale=1.0" />\n'
        + "\n".join(tags)
        + "\n</head>\n"
        "<body>\n"
        f"<h1>{_escape(title)}</h1>\n"
        f"<p>{_escape(description)}</p>\n"
        f"{body_img}"
        f'<p><a href="{_escape(url)}">{_escape(url)}</a></p>\n'
        "</body>\n"
        "</html>\n"
    )


def default_site_og(origin: str) -> OgPage:
    return OgPage(
        title=SITE_NAME,
        description=DEFAULT_DESCRIPTION,
        url=f"{origin}/",
        image=absolute_url(origin, DEFAULT_OG_IMAGE),
        page_type="website",
    )


def _default_image(origin: str, path: str = DEFAULT_OG_IMAGE) -> str:
    return absolute_url(origin, path) or f"{origin}{path}"


def resolve_og_page(db: Session, path: str, origin: str) -> OgPage | None:
    """Return OG payload for known public paths, or None to use SPA."""
    path = (path or "").strip().lstrip("/")

    if not path:
        return default_site_og(origin)

    m = _PATH_COLLECTION.match(path)
    if m:
        return _collection_og(db, m.group(1), origin)

    m = _PATH_PRODUCT.match(path)
    if m:
        return _product_og(db, int(m.group(1)), origin)

    m = _PATH_PROFILE.match(path)
    if m:
        return _profile_og(db, int(m.group(1)), origin)

    m = _PATH_MIOGAMES_LEGACY.match(path)
    if m:
        slug = m.group(1)
        if slug.lower() != "partners":
            return _partner_og(db, slug, origin)

    m = _PATH_PARTNER.match(path)
    if m:
        slug = m.group(1)
        if slug.lower() not in _RESERVED_SLUGS and "." not in slug:
            page = _partner_og(db, slug, origin)
            if page is not None:
                return page

    return None


def _collection_og(db: Session, public_key: str, origin: str) -> OgPage:
    key = public_key.strip()
    url = f"{origin}/c/{key}"
    try:
        if collection_service.is_system_collection_key(key):
            col = collection_service.get_system_collection(db, key)
        else:
            collection = collection_service.get_public_collection(db, key, viewer=None)
            previews = collection_service.preview_images_for_collections(db, [collection.id])
            col = collection_service.collection_to_out(
                collection,
                include_items=True,
                include_owner=True,
                preview_images=previews.get(collection.id, []),
                db=db,
            )
    except Exception:
        return OgPage(
            title=f"Подборка · {SITE_NAME}",
            description=DEFAULT_DESCRIPTION,
            url=url,
        )

    title = f"{col.title} · {SITE_NAME}"
    bits: list[str] = []
    if col.description:
        bits.append(col.description.strip())
    bits.append(f"{col.items_count} товаров")
    if col.owner and not col.is_system:
        bits.append(f"от {col.owner.display_name}")
    description = " · ".join(bits)

    image = None
    if col.preview_images:
        image = absolute_url(origin, col.preview_images[0])
    elif col.items:
        image = absolute_url(origin, col.items[0].product.image_url)

    if image:
        image = to_preview_url(image) or image

    return OgPage(
        title=title,
        description=description,
        url=url,
        image=image,
        page_type="website",
    )


def _product_og(db: Session, product_id: int, origin: str) -> OgPage:
    url = f"{origin}/p/{product_id}"
    product = db.get(Product, product_id)
    if product is None or product.deleted_at is not None:
        return OgPage(
            title=f"Товар · {SITE_NAME}",
            description=DEFAULT_DESCRIPTION,
            url=url,
        )

    title = f"{(product.title or 'Товар').strip()} · {SITE_NAME}"
    price = _fmt_price(
        product.card_price if product.card_price is not None else product.last_price
    )
    parts = []
    if price:
        parts.append(price)
    if product.marketplace:
        parts.append(str(product.marketplace))
    parts.append("История цены в Скачухе")
    description = " · ".join(parts)

    image = absolute_url(origin, product.image_url)
    if image:
        image = to_preview_url(image) or image

    return OgPage(
        title=title,
        description=description,
        url=url,
        image=image,
        page_type="product",
    )


def _profile_og(db: Session, user_id: int, origin: str) -> OgPage:
    url = f"{origin}/u/{user_id}"
    try:
        profile = profile_service.get_public_profile(db, user_id, viewer=None)
    except Exception:
        return OgPage(
            title=f"Профиль · {SITE_NAME}",
            description=DEFAULT_DESCRIPTION,
            url=url,
            image=_default_image(origin),
        )

    name = (profile.display_name or "Пользователь").strip()
    title = f"{name} · {SITE_NAME}"
    if not profile.is_public:
        description = "Профиль скрыт"
    else:
        n = len(profile.watches or [])
        description = f"Публичный профиль · {n} товаров в отслеживании"

    image = _profile_image(origin, user_id, profile.telegram_photo_url)
    return OgPage(
        title=title,
        description=description,
        url=url,
        image=image,
        page_type="profile",
    )


def _profile_image(origin: str, user_id: int, photo_url: str | None) -> str:
    """Prefer same-origin cached avatar; Telegram CDN often fails as og:image."""
    raw = (photo_url or "").strip()
    if raw:
        if is_cached_avatar(raw, user_id) or raw == local_avatar_url(user_id):
            return absolute_url(origin, local_avatar_url(user_id)) or _default_image(origin)
        if raw.startswith("/media/"):
            return absolute_url(origin, raw) or _default_image(origin)
        # Same-origin absolute or other http(s) that is not Telegram CDN
        low = raw.lower()
        if raw.startswith("http") and "t.me/" not in low and "telegram" not in low:
            return absolute_url(origin, raw) or raw
    return _default_image(origin)


def _partner_og(db: Session, slug: str, origin: str) -> OgPage | None:
    key = (slug or "").strip()
    if not key:
        return None
    partner = db.scalar(select(MiogamesPartner).where(MiogamesPartner.slug == key))
    if partner is None:
        return None

    name = (partner.name or key).strip() or key
    url = f"{origin}/{partner.slug}"
    title = f"{name} · лягушка · {SITE_NAME}"
    desc = (partner.description or "").strip()
    if not desc:
        pool = int(partner.pool_size or 0)
        desc = (
            f"Жми лягушку в «{name}» — общий счёт до {pool} ₽. Залетай, пока не сдулся!"
            if pool > 0
            else f"Жми лягушку в «{name}» на Скачухе."
        )
    else:
        desc = desc[:240]

    image = absolute_url(origin, partner.logo_url)
    if image:
        image = to_preview_url(image) or image
    if not image:
        image = _default_image(origin, MIOGAMES_OG_IMAGE)

    return OgPage(
        title=title,
        description=desc,
        url=url,
        image=image,
        page_type="website",
    )
