/**
 * Flappy-style tappy board: toy sky + floating islands + clouds + rocks + birds.
 * Contribution + reward animation only on tap (short pulse), not while gliding.
 */
import { useEffect, useRef } from "react";
import {
  Application,
  Assets,
  BlurFilter,
  ColorMatrixFilter,
  Container,
  Graphics,
  Sprite,
  Text,
  Texture,
  TilingSprite,
} from "pixi.js";
import { AIRSHIP_HIT, createAirshipView } from "../lib/airshipPrimitive";
import { createBirdView, createVFormation, type BirdView } from "../lib/airshipBirds";
import { createRandomDotPatches, layoutDotPatches, syncDotPatchesHorizontal, type DotPatch } from "../lib/miogamesDotPattern";

type Props = {
  progress: number;
  enabled?: boolean;
  /** Contest finished — Pixi grayscale wash over the board. */
  desaturated?: boolean;
  /** True only during a short post-tap credit pulse (not whole flight). */
  onCourseChange?: (onCourse: boolean) => void;
  onPointerNorm?: (point: { x: number; y: number } | null) => void;
  className?: string;
};

type PipePair = {
  x: number;
  gapY: number;
  gapH: number;
  scored: boolean;
  top: Sprite;
  bot: Sprite;
};

type CloudBit = {
  sprite: Sprite;
  x: number;
  yNorm: number;
  speed: number;
  scale: number;
};

function clamp(n: number, a: number, b: number) {
  return Math.max(a, Math.min(b, n));
}

const ASSETS = {
  puff: "/tappy/puff-toy.png",
  /** Bottom + top obstacles = floating islands. */
  rockUp: ["/airship/bg/is1.png", "/airship/bg/is2.png"],
  rockDown: ["/airship/bg/is1.png", "/airship/bg/is2.png"],
  clouds: [
    "/airship/bg/c1.png",
    "/airship/bg/c2.png",
    "/airship/bg/c3.png",
    "/airship/bg/c4.png",
  ],
  groundL3: "/airship/bg/ground-layer-3.png",
  groundFar: "/airship/bg/ground-layer-4.png?v=3",
};

function softTexture(tex: Texture): Texture {
  const src = tex.source;
  if (src) {
    src.scaleMode = "linear";
    src.autoGenerateMipmaps = false;
  }
  return tex;
}

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

export function MiogamesTappyBoard({
  progress,
  enabled = true,
  desaturated = false,
  onCourseChange,
  onPointerNorm,
  className,
}: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const progressRef = useRef(progress);
  const enabledRef = useRef(enabled);
  const desaturatedRef = useRef(desaturated);
  const onCourseChangeRef = useRef(onCourseChange);
  const onPointerNormRef = useRef(onPointerNorm);
  const grayFilterRef = useRef<ColorMatrixFilter | null>(null);
  const worldRef = useRef<Container | null>(null);

  progressRef.current = progress;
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

    let alive = false;
    let waitingTap = true;
    let vy = 0;
    let shipY = 0.5;
    const shipX = 0.28;
    let pipes: PipePair[] = [];
    let runDistance = 0;
    let bestGapEase = 0;
    let flockT = Math.random() * 0.5;

    const GRAVITY = 2.15;
    const FLAP = -0.92;
    const BASE_SPEED = 0.28;
    const SHIP_SCALE = 0.82;
    const TAP_CREDIT_MS = 240;

    let tapActive = false;
    let tapReleaseTimer: ReturnType<typeof setTimeout> | null = null;

    const world = new Container();
    worldRef.current = world;
    const grayFilter = new ColorMatrixFilter();
    grayFilterRef.current = grayFilter;
    if (desaturatedRef.current) {
      grayFilter.desaturate();
      world.filters = [grayFilter];
    }
    const skyFill = new Graphics();
    const dotsLayer = new Container();
    const cloudLayer = new Container();
    const birdsLayer = new Container();
    const pipeLayer = new Container();
    const groundLayer = new Container();
    const groundFill = new Graphics();
    const groundGlow = new Graphics();
    const glowBlur = new BlurFilter({ strength: 64, quality: 3 });
    glowBlur.padding = 160;
    groundGlow.filters = [glowBlur];
    const groundFar = new TilingSprite({ width: 1, height: 1 });
    groundFar.visible = false;
    const groundL3 = new TilingSprite({ width: 1, height: 1 });
    groundL3.visible = false;
    groundLayer.addChild(
      groundGlow,
      groundFill,
      groundFar,
      groundL3,
    );
    const fxLayer = new Container();
    const sunSprite = new Sprite();
    sunSprite.anchor.set(0.5);
    sunSprite.visible = false;

    const airship = createAirshipView(SHIP_SCALE);
    const ship = airship.root;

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

    const flock = createVFormation(7, 0.7);
    birdsLayer.addChild(flock.root);
    type SoloBird = { bird: BirdView; xNorm: number; yNorm: number; dir: 1 | -1; speed: number };
    const solos: SoloBird[] = [];
    for (let i = 0; i < 4; i++) {
      const b = createBirdView(0.5 + (i % 3) * 0.08);
      const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
      b.root.scale.x = dir;
      birdsLayer.addChild(b.root);
      solos.push({
        bird: b,
        xNorm: 0.1 + i * 0.22,
        yNorm: 0.14 + (i % 4) * 0.1,
        dir,
        speed: 0.04 + i * 0.01,
      });
    }

    world.addChild(
      skyFill,
      sunSprite,
      dotsLayer,
      cloudLayer,
      birdsLayer,
      groundLayer,
      pipeLayer,
      ship,
      fxLayer,
      heightLabel,
    );

    let texPuff: Texture | null = null;
    let texRockUp: Texture[] = [];
    let texRockDown: Texture[] = [];
    let texClouds: Texture[] = [];
    let groundScroll = 0;
    const cloudBits: CloudBit[] = [];
    const dotPatches: DotPatch[] = createRandomDotPatches(dotsLayer, 3);

    const setCourse = (next: boolean) => {
      onCourseChangeRef.current?.(next);
    };

    const endTapCredit = () => {
      if (tapReleaseTimer != null) {
        clearTimeout(tapReleaseTimer);
        tapReleaseTimer = null;
      }
      if (!tapActive) return;
      tapActive = false;
      setCourse(false);
      airship.setActive(false);
    };

    const pulseTapCredit = () => {
      if (tapActive) {
        setCourse(false);
        tapActive = false;
      }
      tapActive = true;
      setCourse(true);
      airship.setActive(true);
      if (tapReleaseTimer != null) clearTimeout(tapReleaseTimer);
      tapReleaseTimer = setTimeout(endTapCredit, TAP_CREDIT_MS);
    };

    const spawnPuff = (w: number, h: number) => {
      if (!texPuff) return;
      const s = new Sprite(texPuff);
      s.anchor.set(0.5);
      s.x = shipX * w - 20;
      s.y = shipY * h + 10;
      s.scale.set(1.2);
      s.alpha = 0.9;
      fxLayer.addChild(s);
      const start = performance.now();
      const tickPuff = () => {
        if (disposed || s.destroyed) return;
        const t = (performance.now() - start) / 380;
        if (t >= 1) {
          s.destroy();
          return;
        }
        s.alpha = 0.9 * (1 - t);
        s.scale.set(1.2 + t * 0.8);
        s.x -= 40 * (1 / 60);
        requestAnimationFrame(tickPuff);
      };
      requestAnimationFrame(tickPuff);
    };

    const gapForProgress = (prog: number, h: number) => {
      const base = h * (0.34 - prog * 0.06);
      return clamp(base, h * 0.24, h * 0.38);
    };

    const makePipe = (x: number, w: number, h: number, prog: number): PipePair | null => {
      if (!texRockUp.length || !texRockDown.length) return null;
      const gapH = gapForProgress(prog, h);
      const margin = h * 0.12;
      const gapY = margin + gapH / 2 + Math.random() * (h - margin * 2 - gapH);
      const top = new Sprite(pick(texRockDown));
      const bot = new Sprite(pick(texRockUp));
      top.anchor.set(0.5, 1);
      bot.anchor.set(0.5, 0);
      // Scale each island to a target width independently (varied silhouettes).
      const targetW = w * (0.18 + Math.random() * 0.08);
      top.scale.set(targetW / Math.max(1, top.texture.width));
      bot.scale.set(targetW / Math.max(1, bot.texture.width));
      top.x = x;
      bot.x = x;
      top.y = gapY - gapH / 2;
      bot.y = gapY + gapH / 2;
      pipeLayer.addChild(top, bot);
      return { x, gapY, gapH, scored: false, top, bot };
    };

    const clearPipes = () => {
      for (const p of pipes) {
        p.top.destroy();
        p.bot.destroy();
      }
      pipes = [];
    };

    const resetRun = (w: number, h: number, keepWaiting: boolean) => {
      clearPipes();
      shipY = 0.45;
      vy = 0;
      runDistance = 0;
      alive = false;
      waitingTap = keepWaiting;
      endTapCredit();
      airship.setActive(false);
      if (w > 0) {
        const prog = clamp(progressRef.current, 0, 1);
        for (let i = 0; i < 3; i++) {
          const p = makePipe(w * (1.15 + i * 0.55), w, h, prog);
          if (p) pipes.push(p);
        }
      }
    };

    const flap = (w: number, h: number) => {
      if (!enabledRef.current) return;
      if (waitingTap || !alive) {
        waitingTap = false;
        alive = true;
      }
      vy = FLAP;
      spawnPuff(w, h);
      pulseTapCredit();
    };

    const paintSkyFill = (_w: number, _h: number) => {
      // Sky is CSS on the host (same gradient as Dirigible) — keep Pixi sky empty.
      skyFill.clear();
    };

    const buildClouds = (w: number, h: number) => {
      cloudLayer.removeChildren();
      cloudBits.length = 0;
      if (!texClouds.length) return;
      // c1–c4 ~200–400px — match Dirigible mid scales.
      const scales = [0.28, 0.38, 0.48, 0.32, 0.55, 0.24, 0.42, 0.3, 0.5, 0.22, 0.36, 0.44];
      for (let i = 0; i < 12; i++) {
        const tex = texClouds[i % texClouds.length]!;
        const sprite = new Sprite(tex);
        sprite.anchor.set(0.5);
        const scale = scales[i % scales.length]!;
        sprite.scale.set(scale);
        sprite.alpha = 0.88 + (i % 3) * 0.04;
        const bit: CloudBit = {
          sprite,
          x: ((i / 12) * 1.35 - 0.08) * w,
          yNorm: 0.1 + ((i * 37) % 55) / 100,
          speed: 0.14 + (i % 5) * 0.045,
          scale,
        };
        sprite.x = bit.x;
        sprite.y = bit.yNorm * h;
        cloudLayer.addChild(sprite);
        cloudBits.push(bit);
      }
    };

    const paintGround = (w: number, h: number) => {
      groundFill.clear();
      groundGlow.clear();
      // Same Dirigible stack, pinned to bottom (no climb sink in tappy).
      const layerH = h * (0.22 / 3);
      const alpha = 1;
      const baseY = h;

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

      const fillTop = Math.max(h * 0.9, baseY - layerH * 0.35);
      groundFill.rect(0, fillTop, w, h - fillTop + layerH + 80);
      groundFill.fill({ color: 0x5fad3a, alpha: alpha * 0.85 });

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
        groundFar.tilePosition.y = 0;
        groundFar.tilePosition.x = -groundScroll * 0.35;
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
        groundL3.tilePosition.y = 0;
        groundL3.tilePosition.x = -groundScroll * 0.7;
      } else {
        groundL3.visible = false;
      }
    };

    const layoutScene = (w: number, h: number) => {
      paintSkyFill(w, h);
      sunSprite.visible = false;
      layoutDotPatches(dotPatches, w, h);

      buildClouds(w, h);
      paintGround(w, h);
    };

    const syncBirds = (w: number, h: number, dt: number, speed: number) => {
      flockT += dt * (0.04 + speed * 0.08);
      if (flockT > 1.4) flockT -= 1.55;
      const fx = -0.2 + flockT * 1.4;
      const fy = 0.2 + Math.sin(flockT * Math.PI) * 0.05;
      flock.root.x = fx * w;
      flock.root.y = fy * h;
      flock.root.rotation = -0.1;
      flock.root.alpha = 0.88;
      for (const m of flock.members) {
        m.bird.root.x = m.ox;
        m.bird.root.y = m.oy;
        m.bird.tick(dt, m.flapHz);
      }
      for (const s of solos) {
        s.xNorm += dt * s.speed * s.dir;
        if (s.dir > 0 && s.xNorm > 1.15) s.xNorm = -0.15;
        if (s.dir < 0 && s.xNorm < -0.15) s.xNorm = 1.15;
        s.bird.root.x = s.xNorm * w;
        s.bird.root.y = s.yNorm * h;
        s.bird.root.rotation = s.dir > 0 ? -0.08 : 0.08;
        s.bird.tick(dt, 3.6 + s.speed * 18);
      }
    };

    const hitTest = (w: number, h: number): boolean => {
      const sx = shipX * w;
      const sy = shipY * h;
      const hw = (AIRSHIP_HIT.w * SHIP_SCALE) / 2;
      const hh = (AIRSHIP_HIT.h * SHIP_SCALE) / 2;
      const left = sx - hw * 0.7;
      const right = sx + hw * 0.7;
      const top = sy - hh * 0.55;
      const bot = sy + hh * 0.75;

      const groundY = h * 0.84;
      if (bot >= groundY || top <= h * 0.02) return true;

      for (const p of pipes) {
        const rw = Math.max(p.top.width, p.bot.width) * 0.5;
        const px = p.x;
        if (right < px - rw || left > px + rw) continue;
        const gapTop = p.gapY - p.gapH / 2;
        const gapBot = p.gapY + p.gapH / 2;
        if (top < gapTop || bot > gapBot) return true;
      }
      return false;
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
      heightLabel.text = `${Math.round(prog * 100)}%`;
      heightLabel.x = w - 12;
      heightLabel.y = h * (0.82 - prog * 0.68);
      const speed = BASE_SPEED + prog * 0.12 + bestGapEase * 0.04;

      if (alive && enabledRef.current) {
        vy += GRAVITY * dt;
        shipY += vy * dt * 0.55;
        shipY = clamp(shipY, 0.04, 0.92);
        runDistance += speed * dt;
        bestGapEase = Math.min(1, runDistance / 40);

        for (const p of pipes) {
          p.x -= speed * w * dt;
          p.top.x = p.x;
          p.bot.x = p.x;
        }

        while (pipes.length && pipes[0]!.x < -w * 0.2) {
          const old = pipes.shift()!;
          old.top.destroy();
          old.bot.destroy();
          const lastX = pipes.length ? pipes[pipes.length - 1]!.x : w;
          const next = makePipe(lastX + w * 0.52, w, h, prog);
          if (next) pipes.push(next);
        }

        if (hitTest(w, h)) {
          alive = false;
          waitingTap = true;
          endTapCredit();
          airship.setActive(false);
        }
      }

      // Parallax clouds (wrap).
      for (const bit of cloudBits) {
        bit.x -= speed * w * dt * bit.speed;
        const half = (bit.sprite.width || 80) * 0.6;
        if (bit.x < -half) bit.x += w + half * 2.2;
        bit.sprite.x = bit.x;
        bit.sprite.y = bit.yNorm * h;
      }

      // Dot patches — same horizontal parallax as clouds, pattern instead of sprite.
      syncDotPatchesHorizontal(dotPatches, w, h, speed, dt);

      // Parallax Dirigible ground (tile scroll).
      if (alive && enabledRef.current) {
        groundScroll += speed * w * dt;
      }
      paintGround(w, h);

      syncBirds(w, h, dt, speed);

      ship.x = shipX * w;
      ship.y = shipY * h;
      ship.rotation = clamp(vy * 0.12, -0.45, 0.55);

      raf = requestAnimationFrame(tick);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (!enabledRef.current) return;
      if (e.button !== 0 && e.pointerType === "mouse") return;
      const rect = host.getBoundingClientRect();
      if (rect.width <= 0) return;
      const target = e.target;
      if (
        target instanceof Element &&
        target.closest(
          "button, a, input, textarea, [role='button'], .miogames-bottom-chrome, .miogames-menu-bar, .miogames-me-center",
        )
      ) {
        return;
      }
      if (!app) return;
      const w = app.screen.width;
      const h = app.screen.height;
      // After a crash, clear pipes and respawn — don't resume mid-obstacle.
      if (waitingTap && !alive) {
        resetRun(w, h, false);
      }
      flap(w, h);
      // Cursor UI tracks the ship (tap physics), not finger XY — unlike airship follow.
      onPointerNormRef.current?.({
        x: clamp((e.clientX - rect.left) / rect.width, 0.05, 0.95),
        y: clamp(shipY, 0.05, 0.95),
      });
      e.preventDefault();
    };

    const onPointerUp = () => {
      onPointerNormRef.current?.(null);
    };

    void (async () => {
      const loadOne = async (url: string): Promise<Texture | null> => {
        try {
          return softTexture(await Assets.load(url));
        } catch {
          return null;
        }
      };
      const loadMany = async (urls: string[]) => {
        const out: Texture[] = [];
        for (const url of urls) {
          const t = await loadOne(url);
          if (t) out.push(t);
        }
        return out;
      };

      const [puff, rockUp, rockDown, clouds, gL3, gFar] =
        await Promise.all([
          loadOne(ASSETS.puff),
          loadMany(ASSETS.rockUp),
          loadMany(ASSETS.rockDown),
          loadMany(ASSETS.clouds),
          loadOne(ASSETS.groundL3),
          loadOne(ASSETS.groundFar),
        ]);
      if (disposed) return;
      texPuff = puff;
      texRockUp = rockUp;
      texRockDown = rockDown;
      texClouds = clouds;
      if (gFar) {
        groundFar.texture = gFar;
        groundFar.visible = true;
      }
      if (gL3) {
        groundL3.texture = gL3;
        groundL3.visible = true;
      }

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

      layoutScene(next.screen.width, next.screen.height);
      resetRun(next.screen.width, next.screen.height, true);
      airship.setActive(false);

      host.addEventListener("pointerdown", onPointerDown);
      host.addEventListener("pointerup", onPointerUp);
      host.addEventListener("pointercancel", onPointerUp);

      const onResize = () => {
        if (!app) return;
        layoutScene(app.screen.width, app.screen.height);
      };
      window.addEventListener("resize", onResize);
      (host as HTMLDivElement & { __tappyResize?: () => void }).__tappyResize = onResize;

      raf = requestAnimationFrame(tick);
    })();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      endTapCredit();
      host.removeEventListener("pointerdown", onPointerDown);
      host.removeEventListener("pointerup", onPointerUp);
      host.removeEventListener("pointercancel", onPointerUp);
      const resize = (host as HTMLDivElement & { __tappyResize?: () => void }).__tappyResize;
      if (resize) window.removeEventListener("resize", resize);
      if (app) {
        try {
          flock.destroy();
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
      className={`${className ?? "miogames-tappy-board"}${desaturated ? " is-desaturated" : ""}`}
      aria-label="Тапалка. Тапай, чтобы дирижабль взлетал."
    />
  );
}
