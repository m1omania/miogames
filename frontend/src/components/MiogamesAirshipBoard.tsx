/**
 * Pixi airship board — steer course; toy-style sky/clouds/hills + airship sprite.
 * Steer X to stay in the drifting corridor; on-course = hold/pulse.
 */
import { useEffect, useRef } from "react";
import { Application, Assets, BlurFilter, ColorMatrixFilter, Container, Graphics, Sprite, Text, TilingSprite, type Texture } from "pixi.js";
import { createAirshipView } from "../lib/airshipPrimitive";
import { createBirdView, createVFormation, type BirdView } from "../lib/airshipBirds";
import { createRandomDotPatches, syncDotPatchesVertical, DOT_SPAN, type DotPatch } from "../lib/miogamesDotPattern";

type Props = {
  /** Contribution / budget, 0..1 — ship altitude. */
  progress: number;
  /** Anyone on the pad (visual wind / activity). */
  pressersCount?: number;
  enabled?: boolean;
  /** Contest finished — Pixi grayscale wash over the board. */
  desaturated?: boolean;
  /** True while finger steers and ship is inside the corridor. */
  onCourseChange?: (onCourse: boolean) => void;
  /** Normalized pointer 0..1 inside the board (for HUD pops). */
  onPointerNorm?: (point: { x: number; y: number } | null) => void;
  className?: string;
};

function clamp(n: number, a: number, b: number) {
  return Math.max(a, Math.min(b, n));
}

const CLOUD_URLS = [
  "/airship/bg/c1.png",
  "/airship/bg/c2.png",
  "/airship/bg/c3.png",
  "/airship/bg/c4.png",
];
const ISLAND_URLS = ["/airship/bg/is1.png", "/airship/bg/is2.png"];
/** Ground: far L4 seamless → L3 strip → per-side L2/L1 corner chunks. */
const GROUND_LAYER_1_URL = "/airship/bg/ground-layer-1.png";
const GROUND_LAYER_2_LEFT_URL = "/airship/bg/ground-layer-2-left.png";
const GROUND_LAYER_1_RIGHT_URL = "/airship/bg/ground-layer-2.png";
const GROUND_LAYER_2_RIGHT_URL = "/airship/bg/ground-layer-2-right.png";
const GROUND_LAYER_3_URL = "/airship/bg/ground-layer-3.png";
const GROUND_LAYER_4_URL = "/airship/bg/ground-layer-4.png?v=3";

export function MiogamesAirshipBoard({
  progress,
  pressersCount = 0,
  enabled = true,
  desaturated = false,
  onCourseChange,
  onPointerNorm,
  className,
}: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const progressRef = useRef(progress);
  const pressersRef = useRef(pressersCount);
  const enabledRef = useRef(enabled);
  const desaturatedRef = useRef(desaturated);
  const onCourseChangeRef = useRef(onCourseChange);
  const onPointerNormRef = useRef(onPointerNorm);
  const grayFilterRef = useRef<ColorMatrixFilter | null>(null);
  const worldRef = useRef<Container | null>(null);

  progressRef.current = progress;
  pressersRef.current = pressersCount;
  enabledRef.current = enabled;
  desaturatedRef.current = desaturated;
  onCourseChangeRef.current = onCourseChange;
  onPointerNormRef.current = onPointerNorm;

  useEffect(() => {
    const world = worldRef.current;
    const gray = grayFilterRef.current;
    if (!world || !gray) return;
    if (desaturated) {
      gray.desaturate();
      world.filters = [gray];
    } else {
      gray.reset();
      world.filters = null;
    }
  }, [desaturated]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let disposed = false;
    let app: Application | null = null;
    let raf = 0;
    let lastTs = 0;
    let onCourse = false;
    let steering = false;
    let pointerId: number | null = null;

    /** Extra continuous descent of clouds while rising / on course. */
    let cloudScroll = 0;
    let prevProg = 0;
    /** Monotonic visual climb 0..1+ — drives ground off-screen. */
    let climbVisual = 0;
    /** Flock progress across screen (wraps). */
    let flockT = Math.random() * 0.6;
    let flock2T = Math.random() * 0.6 + 0.3;
    let windPhaseLocal = 0;
    let corridorFlow = 0;

    // World state (normalized-ish screen space)
    let shipX = 0.5;
    let shipY = 0.48;
    let targetX = 0.5;
    let targetY = 0.48;
    let corridorX = 0.5;
    let windPhase = Math.random() * Math.PI * 2;
    let bobPhase = 0;

    const sky = new Graphics();
    const islandsFar = new Container();
    const dotsLayer = new Container();
    const clouds = new Container();
    const islandsNear = new Container();
    const birdsLayer = new Container();
    const wind = new Graphics();
    const corridor = new Graphics();
    const ceiling = new Graphics();
    const airship = createAirshipView(1.35);
    const ship = airship.root;

    const groundLayer = new Container();
    const groundFill = new Graphics();
    // Warm horizon wash (SVG-style #FFD489 @ 0.8 + blur) — furthest back, full-bleed.
    const groundGlow = new Graphics();
    const glowBlur = new BlurFilter({ strength: 64, quality: 3 });
    glowBlur.padding = 160;
    groundGlow.filters = [glowBlur];
    // Back→front: glow → fill → far L4 seamless → L1-dupe props → L3 → L2 → L1.
    const groundFar = new TilingSprite({ width: 1, height: 1 });
    groundFar.visible = false;
    const groundL4Left = new Sprite();
    groundL4Left.anchor.set(0, 1);
    groundL4Left.visible = false;
    const groundL4Right = new Sprite();
    groundL4Right.anchor.set(1, 1);
    groundL4Right.visible = false;
    const groundL3 = new TilingSprite({ width: 1, height: 1 });
    groundL3.visible = false;
    const groundL2Left = new Sprite();
    groundL2Left.anchor.set(0, 1);
    groundL2Left.visible = false;
    const groundL1 = new Sprite();
    groundL1.anchor.set(0, 1);
    groundL1.visible = false;
    const groundL2Right = new Sprite();
    groundL2Right.anchor.set(1, 1);
    groundL2Right.visible = false;
    const groundL1Right = new Sprite();
    groundL1Right.anchor.set(1, 1);
    groundL1Right.visible = false;
    groundLayer.addChild(
      groundGlow,
      groundFill,
      groundFar,
      groundL4Left,
      groundL4Right,
      groundL3,
      groundL2Left,
      groundL2Right,
      groundL1,
      groundL1Right,
    );

    const heightLabel = new Text({
      text: "0%",
      style: {
        fill: 0x2a3544,
        fontSize: 13,
        fontWeight: "700",
        fontFamily: "system-ui, sans-serif",
      },
    });
    heightLabel.anchor.set(1, 0.5);

    const flock = createVFormation(9, 0.92);
    birdsLayer.addChild(flock.root);
    // Second smaller klin + a couple of stragglers for depth.
    const flock2 = createVFormation(5, 0.62);
    flock2.root.scale.x = -1; // fly the other way
    birdsLayer.addChild(flock2.root);
    type SoloBird = { bird: BirdView; xNorm: number; yNorm: number; dir: 1 | -1; speed: number };
    const solos: SoloBird[] = [];
    for (let i = 0; i < 3; i++) {
      const b = createBirdView(0.55 + (i % 2) * 0.12);
      const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
      b.root.scale.x = dir;
      birdsLayer.addChild(b.root);
      solos.push({
        bird: b,
        xNorm: 0.15 + i * 0.28,
        yNorm: 0.18 + (i % 3) * 0.12,
        dir,
        speed: 0.045 + i * 0.012,
      });
    }

    const world = new Container();
    worldRef.current = world;
    const grayFilter = new ColorMatrixFilter();
    grayFilterRef.current = grayFilter;
    if (desaturatedRef.current) {
      grayFilter.desaturate();
      world.filters = [grayFilter];
    }
    // Back→front: sky → far islands → dots → clouds → near islands → birds → ground → …
    world.addChild(
      sky,
      islandsFar,
      dotsLayer,
      clouds,
      islandsNear,
      birdsLayer,
      groundLayer,
      corridor,
      wind,
      ceiling,
      ship,
      heightLabel,
    );

    const dotPatches: DotPatch[] = createRandomDotPatches(dotsLayer, 3);

    // Vertical drift bits — wrap top↔bottom so altitude reads as rising (parallax via speed).
    type SkyBit = {
      sprite: Sprite;
      baseY: number;
      xNorm: number;
      speed: number;
      scale: number;
      xDrift: number;
      phase: number;
    };
    const cloudBits: SkyBit[] = [];
    const islandBits: SkyBit[] = [];
    const CLOUD_SPAN = 1.8;
    const ISLAND_SPAN = 2.2;

    const buildClouds = (textures: Texture[]) => {
      clouds.removeChildren();
      cloudBits.length = 0;
      // c1–c4 ~200–400px — mid scales so sky stays airy.
      const scales = [0.28, 0.38, 0.48, 0.32, 0.55, 0.24, 0.42, 0.3, 0.5, 0.22, 0.36, 0.44];
      for (let i = 0; i < 12; i++) {
        const tex = textures[i % textures.length];
        const sprite = new Sprite(tex);
        sprite.anchor.set(0.5);
        const scale = scales[i % scales.length];
        sprite.scale.set(scale);
        sprite.alpha = 0.88 + (i % 3) * 0.04;
        const bit: SkyBit = {
          sprite,
          baseY: (i / 12) * CLOUD_SPAN,
          xNorm: 0.08 + ((i * 41) % 84) / 100,
          speed: 0.55 + (i % 4) * 0.16,
          scale,
          xDrift: 0.008 + (i % 3) * 0.004,
          phase: i * 0.7,
        };
        clouds.addChild(sprite);
        cloudBits.push(bit);
      }
    };

    const buildIslands = (textures: Texture[]) => {
      islandsFar.removeChildren();
      islandsNear.removeChildren();
      islandBits.length = 0;
      if (!textures.length) return;
      // Same art, different sizes & planes — far (slow/small) then near (fast/larger).
      const specs: { scale: number; speed: number; far: boolean; xNorm: number; baseY: number }[] = [
        { scale: 0.18, speed: 0.32, far: true, xNorm: 0.18, baseY: 0.15 },
        { scale: 0.22, speed: 0.4, far: true, xNorm: 0.72, baseY: 0.55 },
        { scale: 0.16, speed: 0.28, far: true, xNorm: 0.42, baseY: 0.95 },
        { scale: 0.2, speed: 0.36, far: true, xNorm: 0.88, baseY: 1.4 },
        { scale: 0.34, speed: 0.95, far: false, xNorm: 0.28, baseY: 0.35 },
        { scale: 0.42, speed: 1.15, far: false, xNorm: 0.78, baseY: 0.85 },
        { scale: 0.28, speed: 1.05, far: false, xNorm: 0.12, baseY: 1.35 },
        { scale: 0.38, speed: 1.25, far: false, xNorm: 0.58, baseY: 1.75 },
      ];
      for (let i = 0; i < specs.length; i++) {
        const spec = specs[i]!;
        const tex = textures[i % textures.length]!;
        const sprite = new Sprite(tex);
        sprite.anchor.set(0.5);
        sprite.scale.set(spec.scale);
        sprite.alpha = spec.far ? 0.78 : 0.92;
        const bit: SkyBit = {
          sprite,
          baseY: spec.baseY,
          xNorm: spec.xNorm,
          speed: spec.speed,
          scale: spec.scale,
          xDrift: (spec.far ? 0.012 : 0.022) * (i % 2 === 0 ? 1 : -1),
          phase: i * 1.1,
        };
        (spec.far ? islandsFar : islandsNear).addChild(sprite);
        islandBits.push(bit);
      }
    };

    const setCourse = (next: boolean) => {
      if (onCourse === next) return;
      onCourse = next;
      onCourseChangeRef.current?.(next);
    };

    const layout = (w: number, h: number) => {
      // Sky is CSS on the host (radial + screen wash) — keep Pixi sky empty.
      sky.clear();

      heightLabel.x = w - 12;
      heightLabel.y = h * 0.5;
    };

    const paintSky = (_w: number, _h: number, _progress01: number) => {
      sky.clear();
    };

    const paintGround = (w: number, h: number, climb01: number) => {
      groundFill.clear();
      groundGlow.clear();
      // Sink/fade as we climb so altitude still reads.
      // Foreground chunks stay small vs old full-bleed hills.
      const layerH = h * (0.22 / 3);
      const sink = climb01 * (layerH + h * 0.55);
      const alpha = Math.max(0, 1 - climb01 * 1.8);
      const baseY = h + sink;
      if (alpha <= 0.02 || baseY - layerH * 0.15 > h + 20) {
        groundGlow.visible = false;
        groundFar.visible = false;
        groundL3.visible = false;
        groundL1.visible = false;
        groundL2Left.visible = false;
        groundL1Right.visible = false;
        groundL2Right.visible = false;
        groundL4Left.visible = false;
        groundL4Right.visible = false;
        return;
      }

      // Warm blurred horizon band — full width, stretches with screen (SVG #FFD489).
      const glowH = Math.max(h * 0.32, layerH * 4);
      const glowTop = baseY - glowH;
      glowBlur.strength = Math.min(100, Math.max(40, w * 0.08));
      groundGlow.visible = true;
      groundGlow.moveTo(0, glowTop + glowH * 0.55);
      groundGlow.quadraticCurveTo(w * 0.5, glowTop, w, glowTop + glowH * 0.55);
      groundGlow.lineTo(w, baseY + glowH * 0.4);
      groundGlow.lineTo(0, baseY + glowH * 0.4);
      groundGlow.closePath();
      groundGlow.fill({ color: 0xffd489, alpha: 0.8 * alpha });

      // Soft green underlay for uncovered bottom strip.
      const fillTop = Math.max(h * 0.9 + sink * 0.4, baseY - layerH * 0.35);
      if (fillTop < h + 40) {
        groundFill.rect(0, fillTop, w, h - fillTop + layerH + 80);
        groundFill.fill({ color: 0x5fad3a, alpha: alpha * 0.85 });
      }

      // Furthest seamless soft hills — taller band sitting on the horizon.
      const farH = layerH * 3.5;
      if (groundFar.texture && groundFar.texture.width > 1) {
        groundFar.visible = true;
        groundFar.alpha = alpha;
        groundFar.x = 0;
        groundFar.y = baseY - farH;
        groundFar.width = w;
        groundFar.height = farH;
        const texH = Math.max(1, groundFar.texture.height);
        const tileScale = farH / texH;
        groundFar.tileScale.set(tileScale, tileScale);
        groundFar.tilePosition.set(0, 0);
      } else {
        groundFar.visible = false;
      }

      if (groundL3.texture && groundL3.texture.width > 1) {
        groundL3.visible = true;
        groundL3.alpha = alpha;
        groundL3.x = 0;
        groundL3.y = baseY - layerH;
        groundL3.width = w;
        groundL3.height = layerH;
        const texH = Math.max(1, groundL3.texture.height);
        const tileScale = layerH / texH;
        groundL3.tileScale.set(tileScale, tileScale);
        groundL3.tilePosition.set(0, 0);
      } else {
        groundL3.visible = false;
      }

      const placeChunk = (sprite: Sprite, edgeX: number, heightPx: number) => {
        if (!(sprite.texture && sprite.texture.width > 1)) {
          sprite.visible = false;
          return;
        }
        sprite.visible = true;
        sprite.alpha = alpha;
        const aspect = sprite.texture.width / Math.max(1, sprite.texture.height);
        sprite.height = heightPx;
        sprite.width = heightPx * aspect;
        sprite.x = edgeX;
        sprite.y = baseY;
      };

      // L4 props = same art as L1, smaller, pinned to bottom behind L3/L2.
      const layer2H = layerH * 2;
      const layer4H = layerH * 1.15;
      placeChunk(groundL4Left, 0, layer4H);
      placeChunk(groundL4Right, w, layer4H);
      placeChunk(groundL2Left, 0, layer2H);
      placeChunk(groundL2Right, w, layer2H);
      placeChunk(groundL1, 0, layerH);
      placeChunk(groundL1Right, w, layerH);
    };

    /**
     * Soft thermal column: rising wavy streamlines instead of dashed UI box.
     * On-course → brighter cyan lift; off → cooler dimmer ribbon.
     */
    const paintCorridor = (
      w: number,
      h: number,
      cx: number,
      halfW: number,
      ok: boolean,
      steeringNow: boolean,
      dt: number,
    ) => {
      corridor.clear();
      corridorFlow += dt * (ok ? 2.4 : 1.1);
      const left = (cx - halfW) * w;
      const right = (cx + halfW) * w;
      const mid = (left + right) / 2;
      const bandW = right - left;
      // Full interactive canvas — edge to edge (slight bleed avoids subpixel gaps).
      const y0 = -2;
      const y1 = h + 2;

      const bodyAlpha = steeringNow ? (ok ? 0.16 : 0.1) : 0.07;
      corridor.rect(left, y0, bandW, y1 - y0);
      corridor.fill({ color: ok ? 0x7ec8ff : 0xffd089, alpha: bodyAlpha });

      const edgeCol = ok ? 0xffffff : 0xffe0a8;
      for (const edgeX of [left, right]) {
        corridor.moveTo(edgeX, y0);
        for (let y = y0; y <= y1; y += 10) {
          const wobble = Math.sin(y * 0.045 + corridorFlow * 1.6) * 4;
          corridor.lineTo(edgeX + wobble * (edgeX === left ? -1 : 1) * 0.35, y);
        }
        corridor.stroke({
          width: steeringNow ? 3.5 : 2.2,
          color: edgeCol,
          alpha: ok ? 0.55 : 0.35,
        });
      }

      for (let i = 0; i < 5; i++) {
        const t = (i + 0.5) / 5;
        const baseX = left + bandW * t;
        const amp = 6 + (i % 3) * 3;
        corridor.moveTo(baseX, y1);
        for (let y = y1; y >= y0; y -= 8) {
          const phase = corridorFlow * 2.2 + i * 1.1 + y * 0.028;
          const x = baseX + Math.sin(phase) * amp * (0.55 + t * 0.5);
          corridor.lineTo(x, y);
        }
        corridor.stroke({
          width: ok && steeringNow ? 2.2 : 1.4,
          color: ok ? 0xffffff : 0xfff0d0,
          alpha: (ok ? 0.45 : 0.22) * (steeringNow ? 1 : 0.65),
        });
      }

      corridor.rect(mid - bandW * 0.12, y0, bandW * 0.24, y1 - y0);
      corridor.fill({ color: 0xffffff, alpha: ok && steeringNow ? 0.08 : 0.03 });
    };

    /** Wavy lift streams under the ship while the finger is down. */
    const paintWind = (sx: number, sy: number, active: boolean, dt: number) => {
      wind.clear();
      if (!active) return;
      windPhaseLocal += dt * 3.2;
      const baseY = sy + 28;
      for (let i = 0; i < 6; i++) {
        const spread = (i - 2.5) * 16;
        const len = 48 + (i % 3) * 18;
        const yStart = baseY + (i % 2) * 8;
        wind.moveTo(sx + spread * 0.2, yStart);
        for (let s = 0; s <= 1.001; s += 0.08) {
          const y = yStart + s * len;
          const x =
            sx +
            spread * (0.3 + s * 0.9) +
            Math.sin(windPhaseLocal * 2.4 + i * 0.9 + s * 5) * (10 + s * 8);
          wind.lineTo(x, y);
        }
        wind.stroke({
          width: 2.4 - (i % 3) * 0.35,
          color: 0xffffff,
          alpha: 0.55 - i * 0.05,
        });
      }
      for (let i = 0; i < 3; i++) {
        const y0 = baseY + 10 + i * 14;
        wind.moveTo(sx - 40 - i * 8, y0);
        for (let x = sx - 40 - i * 8; x <= sx + 40 + i * 8; x += 10) {
          const yy = y0 + Math.sin(windPhaseLocal * 1.8 + x * 0.08 + i) * 5;
          wind.lineTo(x, yy);
        }
        wind.stroke({ width: 1.6, color: 0xb8e4ff, alpha: 0.28 });
      }
    };

    const paintCeiling = (w: number, h: number, progress01: number) => {
      ceiling.clear();
      // Progress tick only — no top guide line (corridor is full-bleed).
      const y = h * (0.82 - progress01 * 0.68);
      ceiling.moveTo(w - 28, y);
      ceiling.lineTo(w - 8, y);
      ceiling.stroke({ width: 3, color: 0xc45c26, alpha: 0.85 });
      heightLabel.text = `${Math.round(progress01 * 100)}%`;
      heightLabel.y = y;
    };

    const syncShip = (w: number, h: number, dt: number) => {
      bobPhase += dt * 2.2;
      const bob = steering ? 0 : Math.sin(bobPhase) * 5;
      ship.x = shipX * w;
      ship.y = shipY * h + bob;
      // Bank toward pointer / corridor offset.
      const tiltX = steering ? (targetX - shipX) * 1.2 : (shipX - corridorX) * 0.45;
      const tiltY = steering ? (targetY - shipY) * 0.35 : 0;
      ship.rotation = tiltX + tiltY;
      airship.setActive(onCourse && steering);
      ship.scale.set(onCourse && steering ? 1.04 : 1);
    };

    const syncSkyBits = (
      bits: SkyBit[],
      span: number,
      w: number,
      h: number,
      worldY: number,
      dt: number,
      pad: number,
    ) => {
      for (const bit of bits) {
        bit.phase += dt * bit.xDrift * 8;
        let ny = bit.baseY + worldY * bit.speed;
        ny = ((ny % span) + span) % span;
        const y = (ny / span) * (h + pad * 2) - pad;
        const xWobble = Math.sin(bit.phase) * 0.04;
        bit.sprite.x = (bit.xNorm + xWobble) * w;
        bit.sprite.y = y;
      }
    };

    const syncClouds = (
      w: number,
      h: number,
      progress01: number,
      dt: number,
      rising: boolean,
    ) => {
      if (rising) cloudScroll += dt * 0.22;
      const worldY = progress01 * CLOUD_SPAN * 0.85 + cloudScroll;
      syncSkyBits(cloudBits, CLOUD_SPAN, w, h, worldY, dt, 70);
      for (const bit of cloudBits) {
        bit.sprite.alpha = 0.82 + bit.scale * 0.35;
      }
      // Dot patches: same vertical parallax as clouds, slightly slower plane.
      const dotWorldY = progress01 * DOT_SPAN * 0.85 + cloudScroll * 0.9;
      syncDotPatchesVertical(dotPatches, DOT_SPAN, w, h, dotWorldY, dt, 80);
      // Islands share climb scroll but with their own span/parallax speeds.
      const islandWorldY = progress01 * ISLAND_SPAN * 0.7 + cloudScroll * 0.85;
      syncSkyBits(islandBits, ISLAND_SPAN, w, h, islandWorldY, dt, 110);
    };

    const syncBirds = (w: number, h: number, progress01: number, dt: number, rising: boolean) => {
      const riseBoost = rising ? 1.25 : 1;
      flockT += dt * 0.055 * riseBoost;
      flock2T += dt * 0.038 * riseBoost;
      if (flockT > 1.35) flockT -= 1.55;
      if (flock2T > 1.35) flock2T -= 1.55;

      // Main klin: cross upper sky left→right, slight dive with altitude scroll.
      const fx = -0.18 + flockT * 1.35;
      const fy = 0.22 + Math.sin(flockT * Math.PI) * 0.06 - progress01 * 0.12;
      flock.root.x = fx * w;
      flock.root.y = fy * h;
      flock.root.rotation = -0.12;
      flock.root.alpha = 0.88;
      for (const m of flock.members) {
        m.bird.root.x = m.ox;
        m.bird.root.y = m.oy + Math.sin(flockT * 8 + m.ox * 0.05) * 1.2;
        m.bird.tick(dt, m.flapHz * (rising ? 1.15 : 1));
      }

      // Counter-klin deeper / smaller.
      const fx2 = 1.18 - flock2T * 1.35;
      const fy2 = 0.38 + Math.sin(flock2T * Math.PI + 1) * 0.05 - progress01 * 0.08;
      flock2.root.x = fx2 * w;
      flock2.root.y = fy2 * h;
      flock2.root.rotation = 0.1;
      flock2.root.alpha = 0.72;
      for (const m of flock2.members) {
        m.bird.root.x = m.ox;
        m.bird.root.y = m.oy;
        m.bird.tick(dt, m.flapHz * 0.95);
      }

      for (const s of solos) {
        s.xNorm += dt * s.speed * s.dir * riseBoost;
        if (s.dir > 0 && s.xNorm > 1.12) s.xNorm = -0.12;
        if (s.dir < 0 && s.xNorm < -0.12) s.xNorm = 1.12;
        const yDrift = progress01 * 0.1;
        s.bird.root.x = s.xNorm * w;
        s.bird.root.y = (s.yNorm - yDrift) * h;
        s.bird.root.rotation = s.dir > 0 ? -0.08 : 0.08;
        s.bird.root.alpha = 0.8;
        s.bird.tick(dt, 3.8 + s.speed * 20);
      }
    };

    const tick = (ts: number) => {
      if (disposed || !app) return;
      const last = lastTs || ts;
      const dt = Math.min(0.05, (ts - last) / 1000);
      lastTs = ts;
      const w = app.screen.width;
      const h = app.screen.height;
      if (w <= 0 || h <= 0) {
        raf = requestAnimationFrame(tick);
        return;
      }

      const prog = clamp(progressRef.current, 0, 1);
      const activity = Math.max(0, pressersRef.current);
      const windAmp = 0.12 + Math.min(0.12, activity * 0.02);
      const windSpeed = 0.55 + Math.min(0.55, activity * 0.08);
      windPhase += dt * windSpeed;
      corridorX = 0.5 + Math.sin(windPhase) * windAmp;

      if (steering) {
        const follow = Math.min(1, dt * 14);
        shipX += (targetX - shipX) * follow;
        shipY += (targetY - shipY) * follow;
      } else {
        shipX += (0.5 - shipX) * dt * 0.35;
        shipY += (0.48 - shipY) * dt * 0.35;
      }
      shipX = clamp(shipX, 0.06, 0.94);
      shipY = clamp(shipY, 0.12, 0.88);

      const halfW = 0.11;
      const inLane = Math.abs(shipX - corridorX) <= halfW;
      const courseNow = Boolean(enabledRef.current && steering && inLane);
      setCourse(courseNow);

      const risingNow = courseNow || prog > prevProg + 0.0005;
      prevProg = prog;
      // Ground leaves with climb: contribution + continuous rise while on course.
      climbVisual = Math.max(climbVisual, prog);
      if (risingNow) climbVisual = Math.min(1.25, climbVisual + dt * 0.28);
      // If already fully contributed, hide ground immediately.
      if (prog >= 0.98) climbVisual = Math.max(climbVisual, 1.1);

      paintSky(w, h, Math.min(1, climbVisual));
      paintGround(w, h, Math.min(1, climbVisual));
      paintCorridor(w, h, corridorX, halfW, courseNow, steering, dt);
      paintCeiling(w, h, prog);
      syncShip(w, h, dt);
      paintWind(ship.x, ship.y, steering, dt);
      syncClouds(w, h, prog, dt, risingNow);
      syncBirds(w, h, prog, dt, risingNow);

      raf = requestAnimationFrame(tick);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (!enabledRef.current) return;
      if (e.button !== 0 && e.pointerType === "mouse") return;
      const rect = host.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerId = e.pointerId;
      host.setPointerCapture(e.pointerId);
      steering = true;
      targetX = clamp((e.clientX - rect.left) / rect.width, 0.05, 0.95);
      targetY = clamp((e.clientY - rect.top) / rect.height, 0.1, 0.9);
      shipX = targetX;
      shipY = targetY;
      onPointerNormRef.current?.({ x: targetX, y: targetY });
      e.preventDefault();
    };
    const onPointerMove = (e: PointerEvent) => {
      if (pointerId !== e.pointerId || !steering) return;
      const rect = host.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      targetX = clamp((e.clientX - rect.left) / rect.width, 0.05, 0.95);
      targetY = clamp((e.clientY - rect.top) / rect.height, 0.1, 0.9);
      onPointerNormRef.current?.({ x: targetX, y: targetY });
    };
    const endSteer = (e: PointerEvent) => {
      if (pointerId !== null && e.pointerId !== pointerId) return;
      if (pointerId !== null && host.hasPointerCapture(pointerId)) {
        try {
          host.releasePointerCapture(pointerId);
        } catch {
          /* ignore */
        }
      }
      pointerId = null;
      steering = false;
      setCourse(false);
      onPointerNormRef.current?.(null);
    };

    void (async () => {
      let cloudTextures: Texture[] = [];
      let islandTextures: Texture[] = [];
      let groundL1Texture: Texture | null = null;
      let groundL2LeftTexture: Texture | null = null;
      let groundL1RightTexture: Texture | null = null;
      let groundL2RightTexture: Texture | null = null;
      let groundL3Texture: Texture | null = null;
      let groundFarTexture: Texture | null = null;
      try {
        cloudTextures = await Promise.all(CLOUD_URLS.map((url) => Assets.load(url)));
      } catch {
        cloudTextures = [];
      }
      try {
        islandTextures = await Promise.all(ISLAND_URLS.map((url) => Assets.load(url)));
      } catch {
        islandTextures = [];
      }
      try {
        groundL1Texture = await Assets.load(GROUND_LAYER_1_URL);
      } catch {
        groundL1Texture = null;
      }
      try {
        groundL2LeftTexture = await Assets.load(GROUND_LAYER_2_LEFT_URL);
      } catch {
        groundL2LeftTexture = null;
      }
      try {
        groundL1RightTexture = await Assets.load(GROUND_LAYER_1_RIGHT_URL);
      } catch {
        groundL1RightTexture = null;
      }
      try {
        groundL2RightTexture = await Assets.load(GROUND_LAYER_2_RIGHT_URL);
      } catch {
        groundL2RightTexture = null;
      }
      try {
        groundL3Texture = await Assets.load(GROUND_LAYER_3_URL);
      } catch {
        groundL3Texture = null;
      }
      try {
        groundFarTexture = await Assets.load(GROUND_LAYER_4_URL);
      } catch {
        groundFarTexture = null;
      }
      if (disposed) return;

      const next = new Application();
      await next.init({
        resizeTo: host,
        backgroundAlpha: 0,
        antialias: true,
        autoDensity: true,
        resolution: Math.min(2, window.devicePixelRatio || 1),
      });
      if (disposed) {
        next.destroy(true);
        return;
      }
      app = next;
      host.appendChild(next.canvas);
      next.canvas.style.width = "100%";
      next.canvas.style.height = "100%";
      next.canvas.style.touchAction = "none";
      next.canvas.style.display = "block";
      next.stage.addChild(world);
      layout(next.screen.width, next.screen.height);
      if (cloudTextures.length) buildClouds(cloudTextures);
      if (islandTextures.length) buildIslands(islandTextures);
      if (groundFarTexture) {
        groundFar.texture = groundFarTexture;
        groundFar.visible = true;
      }
      if (groundL3Texture) {
        groundL3.texture = groundL3Texture;
        groundL3.visible = true;
      }
      if (groundL2LeftTexture) {
        groundL2Left.texture = groundL2LeftTexture;
        groundL2Left.visible = true;
      }
      if (groundL1Texture) {
        groundL4Left.texture = groundL1Texture;
        groundL4Left.visible = true;
        groundL1.texture = groundL1Texture;
        groundL1.visible = true;
      }
      if (groundL2RightTexture) {
        groundL2Right.texture = groundL2RightTexture;
        groundL2Right.visible = true;
      }
      if (groundL1RightTexture) {
        groundL4Right.texture = groundL1RightTexture;
        groundL4Right.visible = true;
        groundL1Right.texture = groundL1RightTexture;
        groundL1Right.visible = true;
      }
      airship.setActive(false);

      host.addEventListener("pointerdown", onPointerDown);
      host.addEventListener("pointermove", onPointerMove);
      host.addEventListener("pointerup", endSteer);
      host.addEventListener("pointercancel", endSteer);
      host.addEventListener("lostpointercapture", endSteer as EventListener);

      const onResize = () => {
        if (!app) return;
        layout(app.screen.width, app.screen.height);
      };
      window.addEventListener("resize", onResize);
      (host as HTMLDivElement & { __airshipResize?: () => void }).__airshipResize = onResize;

      raf = requestAnimationFrame(tick);
    })();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      setCourse(false);
      host.removeEventListener("pointerdown", onPointerDown);
      host.removeEventListener("pointermove", onPointerMove);
      host.removeEventListener("pointerup", endSteer);
      host.removeEventListener("pointercancel", endSteer);
      host.removeEventListener("lostpointercapture", endSteer as EventListener);
      const resize = (host as HTMLDivElement & { __airshipResize?: () => void }).__airshipResize;
      if (resize) window.removeEventListener("resize", resize);
      if (app) {
        try {
          flock.destroy();
          flock2.destroy();
          for (const s of solos) s.bird.destroy();
          airship.destroy();
          app.destroy(true, { children: true });
        } catch {
          /* ignore */
        }
        app = null;
      }
      worldRef.current = null;
      grayFilterRef.current = null;
      host.replaceChildren();
    };
  }, []);

  return (
    <div
      ref={hostRef}
      className={`${className ?? "miogames-airship-board"}${desaturated ? " is-desaturated" : ""}`}
      aria-label="Дирижабль. Веди курс пальцем, чтобы набирать вклад."
    />
  );
}
