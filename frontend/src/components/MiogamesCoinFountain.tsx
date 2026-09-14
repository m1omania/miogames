import { useRef, type RefObject } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { createFrogCoinParticle } from "./miogamesCoinParticle";

gsap.registerPlugin(useGSAP);

type Point = { x: number; y: number };

function centerInRoot(el: HTMLElement, root: HTMLElement): Point {
  const a = el.getBoundingClientRect();
  const b = root.getBoundingClientRect();
  return {
    x: a.left + a.width / 2 - b.left,
    y: a.top + a.height / 2 - b.top,
  };
}

function normInRoot(
  norm: { x: number; y: number },
  spaceEl: HTMLElement,
  root: HTMLElement,
  offsetY = 0,
): Point {
  const s = spaceEl.getBoundingClientRect();
  const b = root.getBoundingClientRect();
  return {
    x: s.left + norm.x * s.width - b.left,
    y: s.top + norm.y * s.height - b.top + offsetY,
  };
}

/**
 * Coins spawn under the finger in the press zone and fly into the personal score chip.
 * Mount only while pressing — unmount clears everything instantly.
 */
export function MiogamesCoinFountain({
  sourceRef,
  targetRef,
  sceneRef,
  fingerPoint,
  coinSrc,
  coinEmoji,
}: {
  /** Optional DOM source; ignored when fingerPoint is set. */
  sourceRef?: RefObject<HTMLElement | null>;
  targetRef: RefObject<HTMLElement | null>;
  sceneRef: RefObject<HTMLElement | null>;
  /** Scene-normalized 0..1 finger point — primary spawn origin. */
  fingerPoint?: { x: number; y: number } | null;
  /** Optional custom coin image; when omitted, uses emoji. */
  coinSrc?: string | null;
  coinEmoji?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const sourcePt = useRef<Point>({ x: 0, y: 0 });
  const targetPt = useRef<Point>({ x: 0, y: 0 });
  const aliveRef = useRef(true);
  const fingerRef = useRef(fingerPoint);
  fingerRef.current = fingerPoint;

  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root) return;

      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        return;
      }

      aliveRef.current = true;

      const syncPoints = () => {
        const finger = fingerRef.current;
        if (finger && sceneRef.current) {
          sourcePt.current = normInRoot(finger, sceneRef.current, root, 0);
        } else {
          const sourceEl = sourceRef?.current ?? null;
          if (sourceEl) {
            sourcePt.current = centerInRoot(sourceEl, root);
          } else {
            const scene = sceneRef.current;
            if (scene) {
              const s = scene.getBoundingClientRect();
              const b = root.getBoundingClientRect();
              sourcePt.current = {
                x: s.left + s.width * 0.5 - b.left,
                y: s.top + s.height * 0.52 - b.top,
              };
            } else {
              sourcePt.current = { x: root.clientWidth * 0.5, y: root.clientHeight * 0.52 };
            }
          }
        }

        const targetEl = targetRef.current;
        if (targetEl) {
          targetPt.current = centerInRoot(targetEl, root);
        } else {
          const scene = sceneRef.current;
          if (scene) {
            const s = scene.getBoundingClientRect();
            const b = root.getBoundingClientRect();
            targetPt.current = {
              x: s.left + s.width * 0.5 - b.left,
              y: s.top + s.height * 0.08 - b.top,
            };
          }
        }
      };

      syncPoints();

      const spawnOne = () => {
        if (!aliveRef.current || !rootRef.current) return;
        syncPoints();

        const S = sourcePt.current;
        const T = targetPt.current;
        const dx = T.x - S.x;
        const dy = T.y - S.y;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len;
        const uy = dy / len;
        const px = -uy;
        const py = ux;

        // Wide mouth under finger → tip at personal score
        const mouth = gsap.utils.random(28, 56);
        const along0 = gsap.utils.random(-6, 10);
        const side0 = gsap.utils.random(-mouth, mouth);

        const startX = S.x + ux * along0 + px * side0;
        const startY = S.y + uy * along0 + py * side0;

        const midT = gsap.utils.random(0.35, 0.5);
        const midSpread = mouth * gsap.utils.random(0.35, 0.65);
        const midSide = (side0 / mouth) * midSpread;
        const midX = S.x + dx * midT + px * midSide;
        const midY = S.y + dy * midT + py * midSide;

        const tipJitter = gsap.utils.random(-3, 3);
        const endX = T.x + px * tipJitter * 0.3;
        const endY = T.y + py * tipJitter * 0.3;

        const node = createFrogCoinParticle({ coinSrc, coinEmoji }, "miogames-coin-fountain-coin");
        root.appendChild(node);

        const size = gsap.utils.random(16, 28);
        const spin = gsap.utils.random(-220, 220);
        const dur1 = gsap.utils.random(0.18, 0.28);
        const dur2 = gsap.utils.random(0.32, 0.5);

        gsap.set(node, {
          left: startX,
          top: startY,
          width: size,
          height: size,
          fontSize: size,
          lineHeight: 1,
          xPercent: -50,
          yPercent: -50,
          scale: gsap.utils.random(0.95, 1.25),
          rotation: gsap.utils.random(-40, 40),
          opacity: 1,
        });

        gsap.to(node, {
          keyframes: [
            {
              left: midX,
              top: midY,
              scale: gsap.utils.random(0.75, 1.05),
              rotation: `+=${spin * 0.45}`,
              duration: dur1,
              ease: "power2.out",
            },
            {
              left: endX,
              top: endY,
              scale: 0.08,
              opacity: 0,
              rotation: `+=${spin * 0.55}`,
              duration: dur2,
              ease: "power3.in",
            },
          ],
          onComplete: () => {
            node.remove();
          },
        });
      };

      const burst = () => {
        if (!aliveRef.current) return;
        spawnOne();
        if (Math.random() < 0.5) spawnOne();
        if (Math.random() < 0.22) spawnOne();
      };

      burst();
      const id = window.setInterval(burst, 46);
      const syncId = window.setInterval(syncPoints, 32);

      return () => {
        aliveRef.current = false;
        window.clearInterval(id);
        window.clearInterval(syncId);
        gsap.killTweensOf(root.querySelectorAll(".miogames-coin-fountain-coin"));
        root.replaceChildren();
      };
    },
    { scope: rootRef, dependencies: [coinSrc, coinEmoji] },
  );

  return <div ref={rootRef} className="miogames-coin-fountain" aria-hidden />;
}
