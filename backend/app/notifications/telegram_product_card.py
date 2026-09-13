"""Telegram product card after URL analyze (title, price, insight, buttons)."""

from __future__ import annotations

from typing import Any

from app.config import get_settings
from app.models.catalog import Product
from app.services.lamoda_display import lamoda_card_titles
from app.services.marketplace import is_generic_product_title
from app.services.catalog_service import product_price


def _ru_goods(n: int) -> str:
    mod10 = n % 10
    mod100 = n % 100
    if mod10 == 1 and mod100 != 11:
        return "товар"
    if 2 <= mod10 <= 4 and not (12 <= mod100 <= 14):
        return "товара"
    return "товаров"


def format_rub(value: float | None) -> str:
    if value is None:
        return "—"
    amount = int(round(value))
    return f"{amount:,}".replace(",", " ") + " ₽"


def product_display_title(product: Product) -> str:
    brand, subtitle = lamoda_card_titles(product)
    if subtitle:
        return subtitle
    if brand and product.title:
        return product.title
    return (product.title or "Товар").strip()


def is_confident_product(product: Product) -> bool:
    """True when title and price look like a real product listing."""
    if is_generic_product_title(product.title, marketplace=product.marketplace):
        return False
    price = product_price(product)
    return price is not None and float(price) > 0


def insight_conclusion(insight: dict[str, Any] | None) -> str:
    if not insight:
        return "Пока мало данных для вывода."
    summary = str(insight.get("summary") or "").strip()
    if summary:
        return summary
    lines = [
        str(line).strip()
        for line in (insight.get("lines") or [])
        if str(line or "").strip()
    ]
    if lines:
        return "\n".join(lines)
    return "Пока мало данных для вывода."


def build_product_watch_added_message(
    product: Product,
    *,
    price: float | None,
    already_watching: bool = False,
) -> str:
    header = "✅ Уже в отслеживании" if already_watching else "✅ Добавил в отслеживание"
    parts = [
        header,
        "",
        product_display_title(product),
        f"Сейчас: {format_rub(price)}",
        "",
        "Сообщу, если цена снизится.",
    ]
    return "\n".join(parts)


def build_product_watch_uncertain_message() -> str:
    return (
        "⚠️ Не удалось уверенно определить товар и его цену.\n"
        "Проверьте ссылку или откройте анализ."
    )


def build_product_analyze_message(
    product: Product,
    *,
    price: float | None,
    insight: dict[str, Any] | None,
    analogs_count: int | None,
    already_watching: bool = False,
) -> str:
    parts: list[str] = []
    if already_watching:
        parts.append("Этот товар уже есть в вашем списке отслеживания.")
        parts.append("")

    parts.append(product_display_title(product))
    parts.append("")
    parts.append(f"Сейчас: {format_rub(price)}")
    parts.append("")
    parts.append("Предварительный вывод")
    parts.append(insight_conclusion(insight))

    count = analogs_count or 0
    parts.append("")
    if count > 0:
        parts.append(f"Аналоги: {count} {_ru_goods(count)}")
    else:
        parts.append("Аналоги: пока не найдены")

    return "\n".join(parts)


def product_page_url(product_id: int) -> str:
    settings = get_settings()
    base = (settings.public_base_url or "https://skachuha.ru").rstrip("/")
    return f"{base}/p/{product_id}"


def watches_page_url() -> str:
    settings = get_settings()
    base = (settings.public_base_url or "https://skachuha.ru").rstrip("/")
    return f"{base}/watches"


_MARKETPLACE_BUTTON_LABELS = {
    "ozon": "Ozon",
    "wildberries": "Wildberries",
    "wbresale": "WB Resale",
    "lamoda": "Lamoda",
    "avito": "Avito",
    "poizonshop": "Poizon Shop",
    "thepoizon": "POIZON",
    "youla": "Юла",
    "vipavenue": "VIP Avenue",
    "famil": "Familia",
    "km20": "KM20",
    "sv77": "SV77",
}


def marketplace_button_label(marketplace: str | None) -> str:
    key = (marketplace or "").strip().lower()
    return _MARKETPLACE_BUTTON_LABELS.get(key, marketplace or "Маркетплейс")


def product_open_keyboard(product: Product) -> dict[str, Any]:
    """URL buttons: Skachuha card + shop listing (channel / alert style)."""
    rows: list[list[dict[str, str]]] = [
        [{"text": "Смотреть на Скачухе", "url": product_page_url(product.id)}],
    ]
    shop = (product.url or "").strip()
    if shop.startswith("http"):
        label = marketplace_button_label(product.marketplace)
        rows.append([{"text": f"Открыть на {label}", "url": shop}])
    return {"inline_keyboard": rows}


def product_watch_keyboard(product_id: int) -> dict[str, Any]:
    page = product_page_url(product_id)
    return {
        "inline_keyboard": [
            [
                {
                    "text": "Изменить цену уведомления",
                    "callback_data": f"target:{product_id}",
                }
            ],
            [{"text": "Проверить, есть ли дешевле", "url": page}],
            [{"text": "Открыть товар", "url": page}],
        ]
    }


def product_uncertain_keyboard(product_id: int | None = None) -> dict[str, Any] | None:
    if product_id is None:
        return None
    return {
        "inline_keyboard": [
            [{"text": "Открыть анализ на сайте", "url": product_page_url(product_id)}],
        ]
    }


def product_analyze_keyboard(
    product_id: int,
    *,
    already_watching: bool = False,
) -> dict[str, Any]:
    rows: list[list[dict[str, str]]] = [
        [{"text": "Посмотреть аналоги", "url": product_page_url(product_id)}],
    ]
    if already_watching:
        rows.append([{"text": "Открыть мои товары", "url": watches_page_url()}])
    else:
        rows.append(
            [{"text": "Начать отслеживание", "callback_data": f"watch:{product_id}"}]
        )
    return {"inline_keyboard": rows}
