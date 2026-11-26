/**
 * Shared airship visual — sprite from reference + Graphics fallback.
 * Facing right (nose → +X).
 */
import { Assets, Container, Graphics, Sprite, type Texture } from "pixi.js";

export const AIRSHIP_SPRITE_URL = "/airship/airship.png?v=3";

/** Hit box for the airship (local space at scale 1 around center). */
export const AIRSHIP_HIT = { w: 148, h: 118, ox: 0, oy: 8 };

const COL = {
  hull: 0x3b82f6,
  hullDim: 0x2f6fd4,
  stripe: 0xf59a3a,
  fin: 0xf97316,
  gondola: 0x2563eb,
  highlight: 0xffffff,
  shade: 0x1e40af,
};

/** Legacy Graphics draw — used only if sprite fails to load. */
export function drawAirshipPrimitive(g: Graphics, active: boolean, scale = 1) {
  g.clear();
  const s = scale;
  const hull = active ? COL.hull : COL.hullDim;
  const fin = active ? COL.fin : 0xc26a1a;
  const stripe = active ? COL.stripe : 0xd4892e;

  // Vertical fin (rear)
  g.roundRect(-62 * s, -28 * s, 14 * s, 22 * s, 4 * s);
  g.fill({ color: fin });
  g.roundRect(-62 * s, 6 * s, 14 * s, 22 * s, 4 * s);
  g.fill({ color: fin });
  // Side fin
  g.moveTo(-58 * s, -6 * s);
  g.lineTo(-78 * s, -14 * s);
  g.lineTo(-78 * s, 14 * s);
  g.closePath();
  g.fill({ color: fin });

  // Hull
  g.ellipse(0, 0, 58 * s, 28 * s);
  g.fill({ color: hull });
  // Underside shade
  g.ellipse(0, 8 * s, 50 * s, 16 * s);
  g.fill({ color: COL.shade, alpha: 0.22 });
  // Top highlight
  g.ellipse(10 * s, -10 * s, 28 * s, 10 * s);
  g.fill({ color: COL.highlight, alpha: active ? 0.28 : 0.16 });
  // Orange mid stripe
  g.roundRect(-48 * s, -3.5 * s, 96 * s, 7 * s, 3 * s);
  g.fill({ color: stripe });

  // Gondola
  g.roundRect(-10 * s, 22 * s, 28 * s, 16 * s, 5 * s);
  g.fill({ color: COL.gondola });
  g.roundRect(-6 * s, 26 * s, 16 * s, 4 * s, 2 * s);
  g.fill({ color: COL.highlight, alpha: 0.2 });
}

export type AirshipView = {
  root: Container;
  setActive: (active: boolean) => void;
  destroy: () => void;
};

/**
 * Creates a centered airship display (sprite preferred).
 * Call `await` after adding to stage is fine — sprite swaps in when loaded.
 */
export function createAirshipView(scale = 1): AirshipView {
  const root = new Container();
  const fallback = new Graphics();
  drawAirshipPrimitive(fallback, false, scale);
  root.addChild(fallback);

  let sprite: Sprite | null = null;
  let active = false;
  let dead = false;

  const applyActive = () => {
    if (sprite) {
      sprite.alpha = active ? 1 : 0.92;
      sprite.tint = active ? 0xffffff : 0xe8e8e8;
    } else {
      drawAirshipPrimitive(fallback, active, scale);
    }
  };

  void Assets.load(AIRSHIP_SPRITE_URL)
    .then((tex: Texture) => {
      if (dead) return;
      const src = tex.source;
      if (src) {
        src.scaleMode = "linear";
        src.autoGenerateMipmaps = true;
      }
      sprite = new Sprite(tex);
      sprite.anchor.set(0.5);
      // Fit roughly to game footprint (~168×80 at scale 1)
      const targetW = 168 * scale;
      const k = targetW / Math.max(1, sprite.texture.width);
      sprite.scale.set(k);
      root.removeChild(fallback);
      fallback.destroy();
      root.addChild(sprite);
      applyActive();
    })
    .catch(() => {
      /* keep Graphics fallback */
    });

  return {
    root,
    setActive: (next: boolean) => {
      active = next;
      applyActive();
    },
    destroy: () => {
      dead = true;
      root.destroy({ children: true });
    },
  };
}
