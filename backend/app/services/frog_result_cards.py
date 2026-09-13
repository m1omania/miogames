"""Render frog contest result / top-10 cards as PNG for Telegram."""

from __future__ import annotations

import io
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

_ASSETS = Path(__file__).resolve().parent.parent / "assets"
_W = 720
_PAD = 36


@lru_cache(maxsize=8)
def _font(size: int, *, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    name = "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"
    path = _ASSETS / name
    try:
        return ImageFont.truetype(str(path), size=size)
    except OSError:
        return ImageFont.load_default()


def _fit(text: str, font: ImageFont.ImageFont, max_w: int) -> str:
    raw = (text or "").strip() or "—"
    if font.getlength(raw) <= max_w:
        return raw
    ell = "…"
    while raw and font.getlength(raw + ell) > max_w:
        raw = raw[:-1]
    return (raw + ell) if raw else ell


def _round_rect(
    draw: ImageDraw.ImageDraw,
    xy: tuple[int, int, int, int],
    radius: int,
    fill: tuple[int, int, int],
) -> None:
    draw.rounded_rectangle(xy, radius=radius, fill=fill)


def render_personal_result_png(
    *,
    partner_name: str,
    display_name: str,
    hold_label: str,
    reward_credits: int,
    contribution_pct: float | None = None,
) -> bytes:
    """Personal settle card — mirrors the in-app result share card."""
    h = 520
    img = Image.new("RGB", (_W, h), (255, 255, 255))
    draw = ImageDraw.Draw(img)

    title_font = _font(22, bold=True)
    name_font = _font(34, bold=True)
    label_font = _font(20)
    value_font = _font(36, bold=True)
    legal_font = _font(16)

    brand = _fit(partner_name or "Состязание", title_font, _W - _PAD * 2)
    draw.text((_PAD, 28), brand, fill=(120, 120, 120), font=title_font)

    # Avatar circle
    cx, cy, r = _W // 2, 150, 48
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(255, 122, 24))
    initial = (display_name or "?").strip()[:1].upper() or "?"
    iw = name_font.getlength(initial)
    draw.text((cx - iw / 2, cy - 22), initial, fill=(255, 255, 255), font=name_font)

    name = _fit(display_name or "Игрок", name_font, _W - _PAD * 2)
    nw = name_font.getlength(name)
    draw.text(((_W - nw) / 2, 220), name, fill=(26, 26, 26), font=name_font)

    # Stats row
    card_y = 290
    gap = 16
    card_w = (_W - _PAD * 2 - gap) // 2
    left = (_PAD, card_y, _PAD + card_w, card_y + 110)
    right = (_PAD + card_w + gap, card_y, _PAD + card_w + gap + card_w, card_y + 110)
    _round_rect(draw, left, 18, (247, 247, 247))
    _round_rect(draw, right, 18, (247, 247, 247))

    contrib = (
        f"{contribution_pct:.1f}%".rstrip("0").rstrip(".")
        if contribution_pct is not None and contribution_pct >= 0
        else hold_label
    )
    reward = f"{max(0, int(reward_credits))} кр."

    draw.text((_PAD + 18, card_y + 16), "Вклад", fill=(120, 120, 120), font=label_font)
    draw.text((_PAD + 18, card_y + 48), _fit(contrib, value_font, card_w - 36), fill=(26, 26, 26), font=value_font)

    draw.text((_PAD + card_w + gap + 18, card_y + 16), "Начисление", fill=(120, 120, 120), font=label_font)
    draw.text(
        (_PAD + card_w + gap + 18, card_y + 48),
        _fit(reward, value_font, card_w - 36),
        fill=(22, 163, 74),
        font=value_font,
    )

    hold_line = f"Удержание {hold_label}" if hold_label else ""
    if hold_line:
        hw = label_font.getlength(hold_line)
        draw.text(((_W - hw) / 2, 420), hold_line, fill=(90, 90, 90), font=label_font)

    legal = "Кр. — бонусные единицы Скачухи, не деньги."
    lw = legal_font.getlength(legal)
    draw.text(((_W - lw) / 2, 460), legal, fill=(150, 150, 150), font=legal_font)

    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    return buf.getvalue()


def render_top10_png(
    *,
    partner_name: str,
    rows: list[dict],
) -> bytes:
    """Top-10 board: rank, name, reward, hold."""
    row_h = 52
    header_h = 120
    h = header_h + max(1, len(rows)) * row_h + 48
    img = Image.new("RGB", (_W, h), (255, 255, 255))
    draw = ImageDraw.Draw(img)

    title_font = _font(22, bold=True)
    head_font = _font(32, bold=True)
    row_font = _font(22)
    row_bold = _font(22, bold=True)
    muted = _font(18)

    brand = _fit(partner_name or "Состязание", title_font, _W - _PAD * 2)
    draw.text((_PAD, 24), brand, fill=(120, 120, 120), font=title_font)
    draw.text((_PAD, 58), "Топ-10 игроков", fill=(26, 26, 26), font=head_font)

    y = header_h
    if not rows:
        draw.text((_PAD, y), "Пока никого в рейтинге", fill=(120, 120, 120), font=row_font)
    for i, row in enumerate(rows[:10]):
        bg = (247, 247, 247) if i % 2 == 0 else (255, 255, 255)
        _round_rect(draw, (_PAD - 8, y, _W - _PAD + 8, y + row_h - 6), 14, bg)
        rank = int(row.get("rank") or (i + 1))
        name = _fit(str(row.get("display_name") or "Игрок"), row_bold, 280)
        reward = f"{max(0, int(row.get('reward') or 0))} кр."
        hold = str(row.get("hold_label") or "")
        draw.text((_PAD + 4, y + 12), f"{rank}.", fill=(26, 26, 26), font=row_bold)
        draw.text((_PAD + 48, y + 12), name, fill=(26, 26, 26), font=row_font)
        rw = row_bold.getlength(reward)
        draw.text((_W - _PAD - rw, y + 8), reward, fill=(22, 163, 74), font=row_bold)
        if hold:
            hw = muted.getlength(hold)
            draw.text((_W - _PAD - hw, y + 30), hold, fill=(140, 140, 140), font=muted)
        y += row_h

    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    return buf.getvalue()
