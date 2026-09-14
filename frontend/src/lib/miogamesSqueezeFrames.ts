/**
 * Squeeze frames are shot on white/pale plate. Knock that out to transparency
 * so we never depend on mix-blend-mode: darken (broken in Safari + TG Desktop WebView).
 */

import { squeezeFrameUrl, type SqueezeTheme } from "./miogames";

const cache = new Map<string, string>();

function knockAlpha(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const spread = max - min;
  // Pure / near-white plate (frog + whale).
  if (luma >= 248) return 0;
  // Flat studio grey / pale desaturated sky.
  if (luma >= 232 && spread <= 30) return 0;
  if (luma >= 224 && spread <= 22) return 0;
  // Soft edge so the cut isn't jagged.
  if (luma >= 216 && spread <= 34) {
    return Math.round(255 * Math.min(1, (248 - luma) / 28));
  }
  return 255;
}

function chromaKeyToBlobUrl(img: HTMLImageElement): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth || img.width;
  canvas.height = img.naturalHeight || img.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx || !canvas.width || !canvas.height) return Promise.resolve(img.src);
  ctx.drawImage(img, 0, 0);
  const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = frame.data;
  for (let i = 0; i < data.length; i += 4) {
    data[i + 3] = knockAlpha(data[i]!, data[i + 1]!, data[i + 2]!);
  }
  ctx.putImageData(frame, 0, 0);
  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          resolve(img.src);
          return;
        }
        resolve(URL.createObjectURL(blob));
      },
      "image/png",
    );
  });
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`frame load failed: ${url}`));
    img.src = url;
  });
}

/** Display URL for a squeeze frame — chroma-keyed PNG blob (cached). */
export async function resolveSqueezeFrameUrl(
  theme: SqueezeTheme,
  index: number,
): Promise<string> {
  const raw = squeezeFrameUrl(theme, index);
  const hit = cache.get(raw);
  if (hit) return hit;
  try {
    const img = await loadImage(raw);
    const keyed = await chromaKeyToBlobUrl(img);
    cache.set(raw, keyed);
    return keyed;
  } catch {
    cache.set(raw, raw);
    return raw;
  }
}

export function peekSqueezeFrameUrl(theme: SqueezeTheme, index: number): string {
  const raw = squeezeFrameUrl(theme, index);
  return cache.get(raw) || raw;
}
