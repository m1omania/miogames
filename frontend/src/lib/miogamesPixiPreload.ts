/**
 * Preload Pixi play-theme textures before revealing contest UI.
 * Uses Pixi Assets cache so boards hit warm textures on mount.
 */
import { Assets } from "pixi.js";
import { AIRSHIP_SPRITE_URL } from "./airshipPrimitive";

export const MIOGAMES_AIRSHIP_ASSET_URLS: readonly string[] = [
  AIRSHIP_SPRITE_URL,
  "/airship/bg/c1.png",
  "/airship/bg/c2.png",
  "/airship/bg/c3.png",
  "/airship/bg/c4.png",
  "/airship/bg/ground-layer-1.png",
  "/airship/bg/ground-layer-2-left.png",
  "/airship/bg/ground-layer-2.png",
  "/airship/bg/ground-layer-2-right.png",
  "/airship/bg/ground-layer-3.png",
  "/airship/bg/ground-layer-4.png?v=3",
];

export const MIOGAMES_TAPPY_ASSET_URLS: readonly string[] = [
  AIRSHIP_SPRITE_URL,
  "/tappy/puff-toy.png",
  "/tappy/rock-up-hill.png",
  "/airship/bg/is1.png",
  "/airship/bg/is2.png",
  "/airship/bg/c1.png",
  "/airship/bg/c2.png",
  "/airship/bg/c3.png",
  "/airship/bg/c4.png",
  "/airship/bg/ground-layer-1.png",
  "/airship/bg/ground-layer-2-left.png",
  "/airship/bg/ground-layer-2.png",
  "/airship/bg/ground-layer-2-right.png",
  "/airship/bg/ground-layer-3.png",
  "/airship/bg/ground-layer-4.png?v=3",
];

export function miogamesPixiAssetUrls(theme: "airship" | "tappy"): readonly string[] {
  return theme === "tappy" ? MIOGAMES_TAPPY_ASSET_URLS : MIOGAMES_AIRSHIP_ASSET_URLS;
}

export async function preloadMiogamesPixiAssets(
  theme: "airship" | "tappy",
  onProgress?: (progress01: number) => void,
): Promise<void> {
  const urls = miogamesPixiAssetUrls(theme);
  const total = Math.max(1, urls.length);
  let loaded = 0;
  onProgress?.(0);
  await Promise.all(
    urls.map(async (url) => {
      try {
        await Assets.load(url);
      } catch {
        /* keep going — board has its own fallbacks */
      }
      loaded += 1;
      onProgress?.(Math.min(1, loaded / total));
    }),
  );
  onProgress?.(1);
}
