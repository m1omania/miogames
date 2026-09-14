import { useEffect, useState } from "react";
import { messageToStickerDataUrl } from "../lib/miogamesStickerEmoji";

type Props = {
  emoji?: string | null;
  text: string;
  /** Sticker tone color (outer contour). Text fill auto-darkens for light tones. */
  toneColor?: string;
  className?: string;
  /** Accessible label; defaults to text. */
  label?: string;
  /** Smaller sticker for chat list rows. */
  compact?: boolean;
  /**
   * Tiny sticker matching the campaign timer footprint
   * (≈14px emoji + ≈13px label).
   */
  timer?: boolean;
};

const SIZE = {
  default: {
    emojiSize: 30,
    textSize: 15,
    paperPx: 6,
    outlinePx: 2,
    paddingPx: 3,
    maxTextWidth: 210,
  },
  compact: {
    emojiSize: 22,
    textSize: 12,
    paperPx: 4.5,
    outlinePx: 1.5,
    paddingPx: 2.5,
    maxTextWidth: 180,
  },
  /** Horizontal tug-board timer: emoji + full duration words. */
  timer: {
    emojiSize: 15,
    textSize: 12,
    paperPx: 3.5,
    outlinePx: 1.25,
    paddingPx: 2,
    maxTextWidth: 168,
    layout: "row" as const,
  },
};

const STICKER_TEXT_DARK = "#1a1a1a";

/** Light rims need a dark glyph fill (white-on-white is unreadable). */
function stickerFillForOutline(outline: string): string {
  const raw = outline.trim().toLowerCase();
  if (raw === "white" || raw === "#fff" || raw === "#ffffff") return STICKER_TEXT_DARK;
  const hex = raw.replace("#", "");
  const full =
    hex.length === 3
      ? hex
          .split("")
          .map((c) => c + c)
          .join("")
      : hex.length === 6
        ? hex
        : "";
  if (!full || !/^[0-9a-f]+$/.test(full)) return outline;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return luminance > 0.72 ? STICKER_TEXT_DARK : outline;
}

/** One die-cut sticker: emoji on first line, message text below — shared contour. */
export function MiogamesStatusSticker({
  emoji,
  text,
  toneColor,
  className,
  label,
  compact,
  timer,
}: Props) {
  const [src, setSrc] = useState<string | null>(null);
  const outline = toneColor || "#ffffff";
  const fill = stickerFillForOutline(outline);
  useEffect(() => {
    let cancelled = false;
    const body = text?.trim() || "";
    const glyph = emoji?.trim() || "";
    if (!body && !glyph) {
      setSrc(null);
      return;
    }
    const paint = timer ? SIZE.timer : compact ? SIZE.compact : SIZE.default;
    void messageToStickerDataUrl(glyph || null, body || null, {
      outlineColor: outline,
      fillColor: fill,
      ...paint,
    }).then((url) => {
      if (!cancelled) setSrc(url || null);
    });
    return () => {
      cancelled = true;
    };
  }, [emoji, text, outline, fill, timer, compact]);

  if (!src) {
    return (
      <span
        className={className}
        role="img"
        aria-label={label || text}
        style={{ ["--sticker-color" as string]: outline, ["--sticker-fill" as string]: fill }}
      >
        {emoji ? <span className="miogames-sticker-emoji">{emoji}</span> : null}
        {text ? (
          <span className="miogames-sticker-text" data-text={text}>
            {text}
          </span>
        ) : null}
      </span>
    );
  }

  return (
    <img
      className={className}
      src={src}
      alt={label || text}
      draggable={false}
    />
  );
}
