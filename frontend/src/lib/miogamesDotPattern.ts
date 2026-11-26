/**
 * Limited-size white square-dot grid on transparent background (sky décor).
 * Parallax like clouds — same wrap/scroll, different art.
 */
import { Container, Graphics } from "pixi.js";

export type DotPatch = {
  root: Container;
  /** Horizontal pixel position (tappy sidescroll). */
  x: number;
  xNorm: number;
  yNorm: number;
  /** Vertical stack position for airship wrap (0..span). */
  baseY: number;
  speed: number;
  phase: number;
  xDrift: number;
};

type DotPatternOpts = {
  cols?: number;
  rows?: number;
  /** Pixel size of each square “dot”. */
  dot?: number;
  /** Gap between dots (edge to edge). */
  gap?: number;
  color?: number;
  alpha?: number;
};

/** Draw one finite rectangular patch of dots. */
export function drawDotPattern(opts: DotPatternOpts = {}): Graphics {
  const cols = opts.cols ?? 18;
  const rows = opts.rows ?? 5;
  const dot = opts.dot ?? 2;
  const gap = opts.gap ?? 7;
  const color = opts.color ?? 0xffffff;
  const alpha = opts.alpha ?? 0.55;
  const step = dot + gap;
  const g = new Graphics();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      g.rect(c * step, r * step, dot, dot);
      g.fill({ color, alpha });
    }
  }
  return g;
}

export const DOT_SPAN = 1.8;

/**
 * Spawn a few randomly placed patches (behind clouds).
 * Parallax speeds sit slightly behind typical cloud speeds.
 */
export function createRandomDotPatches(
  layer: Container,
  count = 4,
): DotPatch[] {
  layer.removeChildren();
  const patches: DotPatch[] = [];
  for (let i = 0; i < count; i++) {
    const root = new Container();
    const cols = 14 + Math.floor(Math.random() * 8); // 14..21
    const rows = 4 + Math.floor(Math.random() * 3); // 4..6
    const g = drawDotPattern({
      cols,
      rows,
      dot: 2,
      gap: 6 + (i % 2),
      alpha: 0.45 + (i % 3) * 0.08,
    });
    root.addChild(g);
    root.alpha = 0.85;
    const patch: DotPatch = {
      root,
      x: 0,
      xNorm: 0.05 + ((i * 29) % 80) / 100,
      yNorm: 0.08 + ((i * 37) % 50) / 100,
      baseY: (i / Math.max(1, count)) * DOT_SPAN,
      // Slightly slower than clouds → reads as farther plane.
      speed: 0.4 + (i % 4) * 0.12,
      phase: i * 0.9,
      xDrift: 0.006 + (i % 3) * 0.003,
    };
    layer.addChild(root);
    patches.push(patch);
  }
  return patches;
}

/** Initial / resize placement for tappy (pixel x from width). */
export function layoutDotPatches(patches: DotPatch[], w: number, h: number) {
  for (let i = 0; i < patches.length; i++) {
    const p = patches[i]!;
    p.x = ((i / Math.max(1, patches.length)) * 1.35 - 0.05) * w;
    p.root.x = p.x;
    p.root.y = p.yNorm * h;
  }
}

/** Airship: vertical wrap parallax (same idea as clouds). */
export function syncDotPatchesVertical(
  patches: DotPatch[],
  span: number,
  w: number,
  h: number,
  worldY: number,
  dt: number,
  pad = 80,
) {
  for (const p of patches) {
    p.phase += dt * p.xDrift * 8;
    let ny = p.baseY + worldY * p.speed;
    ny = ((ny % span) + span) % span;
    const y = (ny / span) * (h + pad * 2) - pad;
    const xWobble = Math.sin(p.phase) * 0.035;
    p.root.x = (p.xNorm + xWobble) * w;
    p.root.y = y;
  }
}

/** Tappy: horizontal scroll parallax (same idea as clouds). */
export function syncDotPatchesHorizontal(
  patches: DotPatch[],
  w: number,
  h: number,
  scrollSpeed: number,
  dt: number,
) {
  for (const p of patches) {
    // p.speed is airship-scale (~0.4–0.8); map down to cloud side-scroll range.
    const scrollFactor = 0.08 + p.speed * 0.14;
    p.x -= scrollSpeed * w * dt * scrollFactor;
    const half = 90;
    if (p.x < -half) p.x += w + half * 2.2;
    p.root.x = p.x;
    p.root.y = p.yNorm * h;
  }
}
