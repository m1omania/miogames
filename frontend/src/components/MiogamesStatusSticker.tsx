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

/**
 * Die-cut sticker via CSS (vector text + emoji) — no canvas/PNG rasterization.
 * Keeps edges sharp at any DPR / scale.
 */
export function MiogamesStatusSticker({
  emoji,
  text,
  toneColor,
  className,
  label,
  compact,
  timer,
}: Props) {
  const outline = toneColor || "#ffffff";
  const fill = stickerFillForOutline(outline);
  const glyph = emoji?.trim() || "";
  const body = text?.trim() || "";
  if (!body && !glyph) return null;

  const classes = [
    "miogames-css-sticker",
    compact ? "is-compact" : "",
    timer ? "is-timer" : "",
    className || "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <span
      className={classes}
      role="img"
      aria-label={label || body || glyph}
      style={{
        ["--sticker-color" as string]: outline,
        ["--sticker-fill" as string]: fill,
      }}
    >
      {glyph ? (
        <span className="miogames-live-status-emoji" aria-hidden>
          {glyph}
        </span>
      ) : null}
      {body ? (
        <span className="miogames-live-status-text" data-text={body}>
          {body}
        </span>
      ) : null}
    </span>
  );
}
