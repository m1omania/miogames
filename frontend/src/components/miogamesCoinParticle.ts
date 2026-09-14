/** Shared coin particle for GSAP bursts — emoji by default, optional custom image. */

export const MIOGAMES_COIN_EMOJI_DEFAULT = "🪙";

export type MiogamesCoinVisual = {
  /** Custom coin image URL. When set, particles use <img> instead of emoji. */
  coinSrc?: string | null;
  /** Emoji used when coinSrc is empty. */
  coinEmoji?: string;
};

export function createFrogCoinParticle(
  visual: MiogamesCoinVisual = {},
  className: string,
): HTMLElement {
  const src = visual.coinSrc?.trim();
  if (src) {
    const node = document.createElement("img");
    node.src = src;
    node.alt = "";
    node.className = className;
    node.setAttribute("aria-hidden", "true");
    node.draggable = false;
    return node;
  }

  const node = document.createElement("span");
  node.className = `${className} is-emoji`;
  node.setAttribute("aria-hidden", "true");
  node.textContent = visual.coinEmoji?.trim() || MIOGAMES_COIN_EMOJI_DEFAULT;
  return node;
}
