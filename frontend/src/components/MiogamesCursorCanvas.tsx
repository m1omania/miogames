import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from "react";
import { formatCreditsExact, formatHold } from "../lib/miogames";

export type MiogamesCursorPeerInput = {
  key: string;
  name: string;
  photoUrl?: string | null;
  share: number;
  holdMs: number;
  x: number;
  y: number;
};

export type MiogamesCursorCanvasHandle = {
  /** Push latest peer samples (normalized 0..1). Canvas predicts + damps between pulses. */
  setPeers: (peers: MiogamesCursorPeerInput[]) => void;
  /** Local finger for combo links; null when not pressing. */
  setLocal: (pos: { x: number; y: number } | null, pressing: boolean) => void;
  /**
   * Latch combo if (normX, normY) hits another player's cursor chip.
   * Returns true when a peer was latched (call on pointerdown).
   */
  tryLatchCombo: (normX: number, normY: number) => boolean;
  /** Clear latched peers (call on release). */
  clearComboLatch: () => void;
  clear: () => void;
};

type PeerDraw = {
  key: string;
  name: string;
  photoUrl: string | null;
  share: number;
  holdMs: number;
  color: string;
  /** Last sample from the network. */
  targetX: number;
  targetY: number;
  /** Estimated velocity in normalized units / second. */
  vx: number;
  vy: number;
  sampleAt: number;
  /** Smoothed display position. */
  x: number;
  y: number;
  linked: boolean;
  /** performance.now when this peer was latched — drives connect flash. */
  latchFlashAt: number;
  avatar: HTMLImageElement | null;
};

/** Keep combo only while peer stays near the finger; start is click-only. */
const COMBO_KEEP_RADIUS = 0.16;
/** Higher = snappier follow of the predicted path (Figma-like damping). */
const SMOOTH = 16;
/** Cap how far ahead we extrapolate after the last sample. */
const PREDICT_MAX_SEC = 0.42;
const CHIP_H = 36;
const AVATAR = 28;
const HIT_PAD = 14;
const LATCH_FLASH_MS = 700;

function cursorColor(key: string): string {
  let h = 0;
  for (let i = 0; i < key.length; i += 1) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return `hsl(${h % 360} 72% 46%)`;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

function dist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = a.x - b.x;
  const dy = (a.y - b.y) * 1.2;
  return Math.hypot(dx, dy);
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function measureChipWidth(ctx: CanvasRenderingContext2D, shareLabel: string, holdLabel: string): number {
  ctx.font = "800 13px system-ui, -apple-system, Segoe UI, sans-serif";
  const primaryW = ctx.measureText(`🪙 ${shareLabel}`).width;
  ctx.font = "500 11px system-ui, -apple-system, Segoe UI, sans-serif";
  const secondaryW = ctx.measureText(holdLabel).width;
  const textW = Math.max(primaryW, secondaryW);
  return 4 + AVATAR + 8 + textW + 14;
}

function chipOrigin(peer: PeerDraw, w: number, h: number): { x: number; y: number } {
  return { x: peer.x * w - 8, y: peer.y * h - 8 };
}

function drawAmountChip(
  ctx: CanvasRenderingContext2D,
  peer: PeerDraw,
  originX: number,
  originY: number,
  now: number,
) {
  const shareLabel = formatCreditsExact(Math.max(0, peer.share));
  const holdLabel = formatHold(Math.max(0, peer.holdMs));
  const chipW = measureChipWidth(ctx, shareLabel, holdLabel);
  const x = originX;
  const y = originY;
  const flashT =
    peer.linked && peer.latchFlashAt > 0
      ? Math.max(0, 1 - (now - peer.latchFlashAt) / LATCH_FLASH_MS)
      : 0;

  ctx.save();
  if (peer.linked) {
    ctx.shadowColor = "rgba(255, 140, 40, 0.55)";
    ctx.shadowBlur = 18 + flashT * 22;
  } else {
    ctx.shadowColor = "rgba(0, 0, 0, 0.22)";
    ctx.shadowBlur = 12;
  }
  const scale = peer.linked ? 1 + flashT * 0.12 : 1;
  if (scale !== 1) {
    const cx = x + chipW / 2;
    const cy = y + CHIP_H / 2;
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.translate(-cx, -cy);
  }
  roundRect(ctx, x, y, chipW, CHIP_H, CHIP_H / 2);
  if (peer.linked) {
    ctx.fillStyle = `rgba(255, 122, 24, ${0.88 + flashT * 0.1})`;
  } else {
    ctx.fillStyle = "rgba(22, 22, 24, 0.92)";
  }
  ctx.fill();
  if (peer.linked) {
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = `rgba(255, 220, 140, ${0.75 + flashT * 0.25})`;
    ctx.stroke();
  }
  ctx.restore();

  const ax = x + 4;
  const ay = y + (CHIP_H - AVATAR) / 2;
  ctx.save();
  if (scale !== 1) {
    const cx = x + chipW / 2;
    const cy = y + CHIP_H / 2;
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.translate(-cx, -cy);
  }
  ctx.beginPath();
  ctx.arc(ax + AVATAR / 2, ay + AVATAR / 2, AVATAR / 2, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (peer.avatar && peer.avatar.complete && peer.avatar.naturalWidth > 0) {
    ctx.drawImage(peer.avatar, ax, ay, AVATAR, AVATAR);
  } else {
    ctx.fillStyle = peer.linked ? "#fff7ed" : peer.color;
    ctx.fillRect(ax, ay, AVATAR, AVATAR);
    ctx.fillStyle = peer.linked ? "#c2410c" : "#fff";
    ctx.font = "800 12px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(initials(peer.name), ax + AVATAR / 2, ay + AVATAR / 2 + 0.5);
  }
  ctx.restore();

  ctx.save();
  if (scale !== 1) {
    const cx = x + chipW / 2;
    const cy = y + CHIP_H / 2;
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.translate(-cx, -cy);
  }
  const tx = ax + AVATAR + 8;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#fff";
  ctx.font = "800 13px system-ui, -apple-system, Segoe UI, sans-serif";
  ctx.fillText(`🪙 ${shareLabel}`, tx, y + 15);
  ctx.fillStyle = peer.linked ? "rgba(255,255,255,0.88)" : "rgba(255,255,255,0.72)";
  ctx.font = "500 11px system-ui, -apple-system, Segoe UI, sans-serif";
  ctx.fillText(holdLabel, tx, y + 28);
  ctx.restore();
}

/**
 * Canvas2D presence layer: one surface for many peer chips (avatar + share + hold).
 * Combo: latch by pressing on a peer chip (not proximity).
 */
export const MiogamesCursorCanvas = forwardRef<
  MiogamesCursorCanvasHandle,
  {
    onComboChange?: (combo: { sig: string; mult: number }) => void;
  }
>(function MiogamesCursorCanvas({ onComboChange }, ref) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const peersRef = useRef<Map<string, PeerDraw>>(new Map());
  const avatarCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const localRef = useRef<{ x: number; y: number } | null>(null);
  const pressingRef = useRef(false);
  const latchedKeysRef = useRef<Set<string>>(new Set());
  const comboSigRef = useRef("");
  const onComboChangeRef = useRef(onComboChange);
  onComboChangeRef.current = onComboChange;
  const rafRef = useRef(0);
  const lastFrameRef = useRef(0);
  const sizeRef = useRef({ w: 1, h: 1, dpr: 1 });

  const publishCombo = () => {
    const keys = [...latchedKeysRef.current].filter((k) => peersRef.current.has(k)).sort();
    const sig = keys.join("|");
    const mult = keys.length ? 1 + keys.length : 1;
    if (sig !== comboSigRef.current) {
      comboSigRef.current = sig;
      onComboChangeRef.current?.({ sig, mult });
    }
  };

  const hitPeerKey = (normX: number, normY: number): string | null => {
    const { w, h } = sizeRef.current;
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx || w <= 0 || h <= 0) return null;
    const px = normX * w;
    const py = normY * h;
    // Top-most chip wins (later draw order ≈ later in map iteration — check reverse).
    const peers = [...peersRef.current.values()].reverse();
    for (const peer of peers) {
      const shareLabel = formatCreditsExact(Math.max(0, peer.share));
      const holdLabel = formatHold(Math.max(0, peer.holdMs));
      const chipW = measureChipWidth(ctx, shareLabel, holdLabel);
      const origin = chipOrigin(peer, w, h);
      if (
        px >= origin.x - HIT_PAD &&
        px <= origin.x + chipW + HIT_PAD &&
        py >= origin.y - HIT_PAD &&
        py <= origin.y + CHIP_H + HIT_PAD
      ) {
        return peer.key;
      }
    }
    return null;
  };

  useImperativeHandle(
    ref,
    () => ({
      setPeers(peers) {
        const map = peersRef.current;
        const cache = avatarCacheRef.current;
        const now = performance.now();
        const seen = new Set<string>();
        for (const p of peers) {
          seen.add(p.key);
          const prev = map.get(p.key);
          const color = prev?.color ?? cursorColor(p.key);
          const photoUrl = p.photoUrl || null;
          let avatar = prev?.avatar ?? null;
          if (photoUrl) {
            const cached = cache.get(photoUrl);
            if (cached) {
              avatar = cached;
            } else {
              const img = new Image();
              img.decoding = "async";
              img.referrerPolicy = "no-referrer";
              img.src = photoUrl;
              cache.set(photoUrl, img);
              avatar = img;
            }
          } else {
            avatar = null;
          }
          if (prev) {
            const dtSec = Math.max(0.08, (now - prev.sampleAt) / 1000);
            const dx = p.x - prev.targetX;
            const dy = p.y - prev.targetY;
            const jump = Math.hypot(dx, dy);
            if (jump > 0.4) {
              prev.vx = 0;
              prev.vy = 0;
              prev.x = p.x;
              prev.y = p.y;
            } else if (jump > 0.0005) {
              const rawVx = dx / dtSec;
              const rawVy = dy / dtSec;
              prev.vx = prev.vx * 0.4 + rawVx * 0.6;
              prev.vy = prev.vy * 0.4 + rawVy * 0.6;
              const spd = Math.hypot(prev.vx, prev.vy);
              if (spd > 0.55) {
                prev.vx *= 0.55 / spd;
                prev.vy *= 0.55 / spd;
              }
            }
            prev.name = p.name;
            prev.photoUrl = photoUrl;
            prev.share = p.share;
            prev.holdMs = p.holdMs;
            prev.targetX = p.x;
            prev.targetY = p.y;
            prev.sampleAt = now;
            prev.avatar = avatar;
          } else {
            map.set(p.key, {
              key: p.key,
              name: p.name,
              photoUrl,
              share: p.share,
              holdMs: p.holdMs,
              color,
              targetX: p.x,
              targetY: p.y,
              vx: 0,
              vy: 0,
              sampleAt: now,
              x: p.x,
              y: p.y,
              linked: false,
              latchFlashAt: 0,
              avatar,
            });
          }
        }
        for (const key of [...map.keys()]) {
          if (!seen.has(key)) {
            map.delete(key);
            latchedKeysRef.current.delete(key);
          }
        }
        publishCombo();
      },
      setLocal(pos, pressing) {
        localRef.current = pos;
        pressingRef.current = pressing;
        if (!pressing) {
          latchedKeysRef.current.clear();
          for (const peer of peersRef.current.values()) {
            peer.linked = false;
            peer.latchFlashAt = 0;
          }
          publishCombo();
        }
      },
      tryLatchCombo(normX, normY) {
        const key = hitPeerKey(normX, normY);
        if (!key) return false;
        const peer = peersRef.current.get(key);
        if (!peer) return false;
        if (!latchedKeysRef.current.has(key)) {
          latchedKeysRef.current.add(key);
          peer.latchFlashAt = performance.now();
        }
        peer.linked = true;
        publishCombo();
        return true;
      },
      clearComboLatch() {
        latchedKeysRef.current.clear();
        for (const peer of peersRef.current.values()) {
          peer.linked = false;
          peer.latchFlashAt = 0;
        }
        publishCombo();
      },
      clear() {
        peersRef.current.clear();
        latchedKeysRef.current.clear();
        localRef.current = null;
        pressingRef.current = false;
        comboSigRef.current = "";
        onComboChangeRef.current?.({ sig: "", mult: 1 });
      },
    }),
    [],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;

    const resize = () => {
      const rect = parent.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      sizeRef.current = { w, h, dpr };
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(parent);
    lastFrameRef.current = performance.now();

    const tick = () => {
      const ctx = canvas.getContext("2d");
      const { w, h, dpr } = sizeRef.current;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0, (now - lastFrameRef.current) / 1000));
      lastFrameRef.current = now;
      if (!ctx) {
        rafRef.current = requestAnimationFrame(tick);
        return;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const local = localRef.current;
      const pressing = pressingRef.current;
      const peers = [...peersRef.current.values()];
      const latched = latchedKeysRef.current;
      const near: PeerDraw[] = [];
      const follow = 1 - Math.exp(-SMOOTH * dt);

      for (const peer of peers) {
        const age = Math.min(PREDICT_MAX_SEC, Math.max(0, (now - peer.sampleAt) / 1000));
        const predX = peer.targetX + peer.vx * age;
        const predY = peer.targetY + peer.vy * age;
        peer.x += (predX - peer.x) * follow;
        peer.y += (predY - peer.y) * follow;

        // Click latches; staying near the finger keeps it. Proximity alone never starts combo.
        if (pressing && local && latched.has(peer.key)) {
          if (dist(local, { x: peer.x, y: peer.y }) > COMBO_KEEP_RADIUS) {
            latched.delete(peer.key);
            peer.linked = false;
            peer.latchFlashAt = 0;
          } else {
            peer.linked = true;
            near.push(peer);
          }
        } else {
          if (latched.has(peer.key) && (!pressing || !local)) {
            latched.delete(peer.key);
          }
          peer.linked = false;
          peer.latchFlashAt = 0;
        }
      }

      // Drop latches for peers that left the scene.
      for (const key of [...latched]) {
        if (!peersRef.current.has(key)) latched.delete(key);
      }
      publishCombo();

      if (pressing && local && near.length) {
        const points = [local, ...near.map((p) => ({ x: p.x, y: p.y }))];
        const xs = points.map((p) => p.x);
        const ys = points.map((p) => p.y);
        const padX = 0.08;
        const padY = 0.1;
        const minX = Math.max(0, Math.min(...xs) - padX);
        const maxX = Math.min(1, Math.max(...xs) + padX);
        const minY = Math.max(0, Math.min(...ys) - padY);
        const maxY = Math.min(1, Math.max(...ys) + padY);
        const ax = minX * w;
        const ay = minY * h;
        const aw = Math.max((maxX - minX) * w, w * 0.14);
        const ah = Math.max((maxY - minY) * h, h * 0.12);

        const grad = ctx.createRadialGradient(
          ax + aw / 2,
          ay + ah / 2,
          0,
          ax + aw / 2,
          ay + ah / 2,
          Math.max(aw, ah) / 2,
        );
        grad.addColorStop(0, "rgba(255, 140, 40, 0.28)");
        grad.addColorStop(0.55, "rgba(255, 122, 24, 0.1)");
        grad.addColorStop(1, "rgba(255, 122, 24, 0)");
        roundRect(ctx, ax, ay, aw, ah, 28);
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 170, 64, 0.65)";
        ctx.lineWidth = 1.5;
        ctx.stroke();

        const dashOffset = (now / 28) % 14;
        ctx.save();
        ctx.setLineDash([5, 5]);
        ctx.lineDashOffset = -dashOffset;
        ctx.strokeStyle = "rgba(255, 190, 80, 0.9)";
        ctx.lineWidth = 2;
        for (const peer of near) {
          const flashT =
            peer.latchFlashAt > 0
              ? Math.max(0, 1 - (now - peer.latchFlashAt) / LATCH_FLASH_MS)
              : 0;
          ctx.globalAlpha = 0.65 + flashT * 0.35;
          ctx.beginPath();
          ctx.moveTo(local.x * w, local.y * h);
          ctx.lineTo(peer.x * w, peer.y * h);
          ctx.stroke();

          // Traveling spark along the link on latch.
          if (flashT > 0) {
            const t = 1 - flashT;
            const sx = local.x * w + (peer.x * w - local.x * w) * t;
            const sy = local.y * h + (peer.y * h - local.y * h) * t;
            ctx.globalAlpha = flashT;
            ctx.fillStyle = "#fff7ed";
            ctx.beginPath();
            ctx.arc(sx, sy, 4 + flashT * 4, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }

      for (const peer of peers) {
        const origin = chipOrigin(peer, w, h);
        drawAmountChip(ctx, peer, origin.x, origin.y, now);
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return <canvas ref={canvasRef} className="miogames-cursor-canvas" aria-hidden />;
});
