/** Die-cut sticker PNG via canvas silhouette stamp (works for emoji, text, or both). */

/** Keep in sync with `--sticker-paper-ratio` / `--sticker-rim-ratio` in styles.css */
export const MIOGAMES_STICKER_PAPER_RATIO = 0.1;
export const MIOGAMES_STICKER_OUTLINE_RATIO = 0.035;

export type MiogamesStickerPaintOptions = {
  /** Outer colored outline (sticker tone). */
  outlineColor?: string;
  /** Fill color for text glyphs (emoji stay colorful). */
  fillColor?: string;
  /** White paper thickness in CSS px. */
  paperPx?: number;
  /** Colored rim thickness in CSS px. */
  outlinePx?: number;
  /** Extra padding around content in CSS px. */
  paddingPx?: number;
  /** Emoji font size in CSS px. */
  emojiSize?: number;
  /** Text font size in CSS px. */
  textSize?: number;
  /** Max text width before wrap, CSS px. */
  maxTextWidth?: number;
  /**
   * `stack` — emoji above text (default status bubble).
   * `row` — emoji left, text right (campaign timer).
   */
  layout?: "stack" | "row";
};

const cache = new Map<string, string>();

function stampSilhouette(
  ctx: CanvasRenderingContext2D,
  mark: HTMLCanvasElement,
  radius: number,
  steps: number,
): void {
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    ctx.drawImage(mark, Math.cos(a) * radius, Math.sin(a) * radius);
  }
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const raw = text.replace(/\s+/g, " ").trim();
  if (!raw) return [];
  if (maxWidth <= 0) return [raw];
  const words = raw.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const word of words) {
    const next = cur ? `${cur} ${word}` : word;
    if (cur && ctx.measureText(next).width > maxWidth) {
      lines.push(cur);
      cur = word;
    } else {
      cur = next;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

type Layout = {
  width: number;
  height: number;
  emoji?: string;
  emojiSize: number;
  emojiWidth: number;
  textLines: string[];
  textSize: number;
  textFont: string;
  emojiFont: string;
  gap: number;
  pad: number;
  paper: number;
  outline: number;
  dpr: number;
  row: boolean;
};

function measureLayout(
  emoji: string | null | undefined,
  text: string | null | undefined,
  opts: MiogamesStickerPaintOptions,
): Layout | null {
  const dpr = Math.max(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 2);
  const emojiSize = Math.round((opts.emojiSize ?? 52) * dpr);
  const textSize = Math.round((opts.textSize ?? 26) * dpr);
  const paper = Math.max(2, (opts.paperPx ?? 10) * dpr);
  const outline = Math.max(1, (opts.outlinePx ?? 3.5) * dpr);
  const pad = Math.max(4, (opts.paddingPx ?? 8) * dpr) + paper + outline;
  const row = opts.layout === "row";
  const gap = Math.round(textSize * (row ? 0.28 : 0.12));
  const maxTextWidth = Math.round((opts.maxTextWidth ?? 220) * dpr);

  const emojiFont = `${emojiSize}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
  const textFont = `800 ${textSize}px "Nunito","Arial Rounded MT Bold","Hiragino Maru Gothic ProN",ui-rounded,system-ui,sans-serif`;

  const probe = document.createElement("canvas").getContext("2d");
  if (!probe) return null;

  const glyph = emoji?.trim() || "";
  const body = text?.trim() || "";
  probe.font = textFont;
  const textLines = body ? wrapLines(probe, body, maxTextWidth) : [];

  let emojiWidth = 0;
  if (glyph) {
    probe.font = emojiFont;
    emojiWidth = Math.max(probe.measureText(glyph).width, emojiSize * 0.9);
  }

  const lineH = textSize * 1.08;
  let textW = 0;
  let textH = 0;
  if (textLines.length) {
    probe.font = textFont;
    for (const line of textLines) {
      textW = Math.max(textW, probe.measureText(line).width);
    }
    textH = lineH * textLines.length;
  }

  let contentW = 0;
  let contentH = 0;
  if (row && glyph && textLines.length) {
    contentW = emojiWidth + gap + textW;
    contentH = Math.max(emojiSize, textH);
  } else {
    if (glyph) {
      contentW = Math.max(contentW, emojiWidth, emojiSize);
      contentH += emojiSize;
    }
    if (textLines.length) {
      if (glyph) contentH += gap;
      contentW = Math.max(contentW, textW);
      contentH += textH;
    }
  }
  if (!glyph && !textLines.length) return null;

  return {
    width: Math.ceil(contentW + pad * 2),
    height: Math.ceil(contentH + pad * 2),
    emoji: glyph || undefined,
    emojiSize,
    emojiWidth,
    textLines,
    textSize,
    textFont,
    emojiFont,
    gap,
    pad,
    paper,
    outline,
    dpr,
    row,
  };
}

function paintContent(ctx: CanvasRenderingContext2D, layout: Layout, fillColor: string): void {
  const {
    width,
    height,
    pad,
    emoji,
    emojiSize,
    emojiWidth,
    textLines,
    textSize,
    textFont,
    emojiFont,
    gap,
    row,
  } = layout;
  const lineH = textSize * 1.08;
  const textH = textLines.length * lineH;

  if (row && emoji && textLines.length) {
    const contentH = Math.max(emojiSize, textH);
    const top = pad + (height - pad * 2 - contentH) / 2;
    const emojiX = pad + emojiWidth / 2;
    const emojiY = top + (contentH - emojiSize) / 2;
    ctx.font = emojiFont;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(emoji, emojiX, emojiY);

    ctx.font = textFont;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = fillColor;
    let y = top + (contentH - textH) / 2;
    const textX = pad + emojiWidth + gap;
    for (const line of textLines) {
      ctx.fillText(line, textX, y);
      y += lineH;
    }
    return;
  }

  const cx = width / 2;
  let y = pad;

  if (emoji) {
    ctx.font = emojiFont;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(emoji, cx, y);
    y += emojiSize + (textLines.length ? gap : 0);
  }

  if (textLines.length) {
    ctx.font = textFont;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = fillColor;
    for (const line of textLines) {
      ctx.fillText(line, cx, y);
      y += lineH;
    }
  }
}

function makeWhiteMask(layout: Layout, fillColor: string): HTMLCanvasElement {
  const mark = document.createElement("canvas");
  mark.width = layout.width;
  mark.height = layout.height;
  const mctx = mark.getContext("2d");
  if (!mctx) return mark;
  paintContent(mctx, layout, fillColor);
  mctx.globalCompositeOperation = "source-in";
  mctx.fillStyle = "#fff";
  mctx.fillRect(0, 0, layout.width, layout.height);
  return mark;
}

/** Sync build of a die-cut sticker from emoji (line 1) + text (following lines). */
export function messageToStickerDataUrlSync(
  emoji: string | null | undefined,
  text: string | null | undefined,
  opts: MiogamesStickerPaintOptions = {},
): string {
  const outlineColor = opts.outlineColor?.trim() || "#ffb86b";
  const fillColor = opts.fillColor?.trim() || outlineColor;
  const key = [
    emoji || "",
    text || "",
    outlineColor,
    fillColor,
    opts.emojiSize ?? 52,
    opts.textSize ?? 26,
    opts.paperPx ?? 10,
    opts.outlinePx ?? 3.5,
    opts.paddingPx ?? 8,
    opts.maxTextWidth ?? 220,
    opts.layout ?? "stack",
  ].join("|");
  const hit = cache.get(key);
  if (hit) return hit;

  const layout = measureLayout(emoji, text, opts);
  if (!layout) return "";

  const canvas = document.createElement("canvas");
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const mark = makeWhiteMask(layout, fillColor);
  const steps = 36;
  const { paper, outline } = layout;

  stampSilhouette(ctx, mark, paper + outline, steps);
  ctx.globalCompositeOperation = "source-in";
  ctx.fillStyle = outlineColor;
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.globalCompositeOperation = "source-over";

  stampSilhouette(ctx, mark, paper, steps);
  paintContent(ctx, layout, fillColor);

  const url = canvas.toDataURL("image/png");
  cache.set(key, url);
  return url;
}

export async function messageToStickerDataUrl(
  emoji: string | null | undefined,
  text: string | null | undefined,
  opts: MiogamesStickerPaintOptions = {},
): Promise<string> {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      /* ignore */
    }
  }
  return messageToStickerDataUrlSync(emoji, text, opts);
}

/** @deprecated use messageToStickerDataUrl */
export async function emojiToStickerDataUrl(
  emoji: string,
  opts: {
    size?: number;
    outlineColor?: string;
    paperRatio?: number;
    outlineRatio?: number;
  } = {},
): Promise<string> {
  const size = opts.size ?? 128;
  return messageToStickerDataUrl(emoji, null, {
    outlineColor: opts.outlineColor,
    fillColor: opts.outlineColor,
    emojiSize: size * 0.55,
    paperPx: size * (opts.paperRatio ?? MIOGAMES_STICKER_PAPER_RATIO),
    outlinePx: size * (opts.outlineRatio ?? MIOGAMES_STICKER_OUTLINE_RATIO),
    paddingPx: size * 0.06,
  });
}
