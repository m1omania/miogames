import type { ReactNode } from "react";

export type MiogamesBubbleProps = {
  text?: string | null;
  /** Optional image inside the bubble (same clipped shape). */
  imageUrl?: string | null;
  /** Emoji / sticker badge in the top-right corner. */
  emoji?: string | null;
  /** Optional badge (sticker/emoji) in the top-right — not for chat avatars. */
  badge?: ReactNode;
  /** Incoming (left tail) vs outgoing (right tail). */
  side?: "left" | "right";
  /** Status tone for background tint. */
  tone?: string | null;
  className?: string;
  label?: string;
  compact?: boolean;
  /** Flat chat bubble: speech tail, no die-cut rim / drop shadow. */
  plain?: boolean;
};

/**
 * Speech bubble with a simple triangle tail.
 * Corner badge is for stickers/emoji only — put avatars beside the bubble.
 * `plain` keeps the same shape for chat (no extra chrome).
 */
export function MiogamesBubble({
  text,
  imageUrl,
  emoji,
  badge,
  side = "left",
  tone,
  className,
  label,
  compact,
  plain,
}: MiogamesBubbleProps) {
  const body = text?.trim() || "";
  const media = imageUrl?.trim() || "";
  if (!body && !media) return null;

  const corner = badge ?? (emoji?.trim() ? <span aria-hidden>{emoji.trim()}</span> : null);

  return (
    <div
      className={[
        "miogames-bubble-wrap",
        side === "right" ? "is-right" : "is-left",
        compact ? "is-compact" : "",
        plain ? "is-plain" : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      role="img"
      aria-label={label || body || "Сообщение"}
    >
      <div className="miogames-bubble-shell">
        <div
          className={[
            "miogames-bubble",
            side === "right" ? "is-right" : "is-left",
            compact ? "is-compact" : "",
          ]
            .filter(Boolean)
            .join(" ")}
          data-tone={tone || undefined}
        >
          {media ? (
            <img className="miogames-bubble-media" src={media} alt="" draggable={false} />
          ) : null}
          {body ? <p className="miogames-bubble-text">{body}</p> : null}
        </div>
      </div>
      {corner ? <span className="miogames-bubble-badge">{corner}</span> : null}
    </div>
  );
}
