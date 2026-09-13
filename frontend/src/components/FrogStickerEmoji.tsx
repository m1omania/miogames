import { useEffect, useState } from "react";
import {
  emojiToStickerDataUrl,
  FROG_STICKER_OUTLINE_RATIO,
  FROG_STICKER_PAPER_RATIO,
} from "../lib/frogStickerEmoji";

type Props = {
  emoji: string;
  /** Sticker tone color (outer contour). */
  outlineColor?: string;
  className?: string;
};

/** Status-bubble emoji with die-cut contour border (not a circle badge). */
export function FrogStickerEmoji({ emoji, outlineColor, className }: Props) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const glyph = emoji?.trim();
    if (!glyph) {
      setSrc(null);
      return;
    }
    void emojiToStickerDataUrl(glyph, {
      size: 128,
      outlineColor: outlineColor || "#ffffff",
      paperRatio: FROG_STICKER_PAPER_RATIO,
      outlineRatio: FROG_STICKER_OUTLINE_RATIO,
    }).then((url) => {
      if (!cancelled) setSrc(url || null);
    });
    return () => {
      cancelled = true;
    };
  }, [emoji, outlineColor]);

  if (!src) {
    return (
      <span className={className} aria-hidden>
        {emoji}
      </span>
    );
  }

  return <img className={className} src={src} alt="" draggable={false} aria-hidden />;
}
