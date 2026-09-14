/** Result card snapshot + invite share text for frog contests. */

import { toPng } from "html-to-image";

export function miogamesResultShareText(gameTitle: string, inviteUrl: string): string {
  const title = (gameTitle || "Скачуху").trim() || "Скачуху";
  return `Жму лягушку в «${title}» 🐸 Залетай, пока общий счёт не сдулся!\n${inviteUrl}`;
}

/**
 * Snapshot a DOM card. Cross-origin images (e.g. Telegram CDN) are temporarily
 * hidden so the canvas is not tainted; same-origin logos stay visible.
 */
export async function snapshotFrogResultCard(node: HTMLElement): Promise<{ blob: Blob; dataUrl: string }> {
  const imgs = Array.from(node.querySelectorAll("img"));
  const prevDisplay = imgs.map((img) => img.style.display);
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  imgs.forEach((img) => {
    try {
      const src = img.currentSrc || img.src;
      if (!src) return;
      const url = new URL(src, origin || "https://skachuha.ru");
      if (origin && url.origin !== origin) {
        img.style.display = "none";
      }
    } catch {
      img.style.display = "none";
    }
  });
  try {
    const dataUrl = await toPng(node, {
      pixelRatio: 2,
      cacheBust: true,
      backgroundColor: "#ffffff",
    });
    return { blob: await dataUrlToBlob(dataUrl), dataUrl };
  } finally {
    imgs.forEach((img, i) => {
      img.style.display = prevDisplay[i] ?? "";
    });
  }
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

export async function shareFrogResultCard(opts: {
  blob: Blob;
  text: string;
  title?: string;
}): Promise<"shared" | "copied" | "cancelled"> {
  const file = new File([opts.blob], "skachuha-result.png", { type: "image/png" });
  try {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      const withFiles = { title: opts.title || "Скачуха", text: opts.text, files: [file] };
      const canFiles =
        typeof navigator.canShare !== "function" || navigator.canShare({ files: [file] });
      if (canFiles) {
        await navigator.share(withFiles);
        return "shared";
      }
      await navigator.share({ title: opts.title || "Скачуха", text: opts.text });
      return "shared";
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") return "cancelled";
  }
  try {
    await navigator.clipboard.writeText(opts.text);
    return "copied";
  } catch {
    throw new Error("Не удалось поделиться");
  }
}
