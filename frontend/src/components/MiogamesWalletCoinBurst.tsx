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

/**
 * One-shot burst: coins fly out of the wallet chip toward a target (entry CTA).
 */
export function MiogamesWalletCoinBurst({
  active,
  sourceRef,
  targetRef,
  count = 8,
  onDone,
  coinSrc,
  coinEmoji,
}: {
  active: boolean;
  sourceRef: RefObject<HTMLElement | null>;
  targetRef: RefObject<HTMLElement | null>;
  count?: number;
  onDone?: () => void;
  /** Optional custom coin image; when omitted, uses emoji. */
  coinSrc?: string | null;
  coinEmoji?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      if (!active) return;
      const root = rootRef.current;
      if (!root) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        onDone?.();
        return;
      }

      const sourceEl = sourceRef.current;
      const targetEl = targetRef.current;
      if (!sourceEl) {
        onDone?.();
        return;
      }

      const S = centerInRoot(sourceEl, root);
      const T = targetEl
        ? centerInRoot(targetEl, root)
        : { x: root.clientWidth * 0.5, y: root.clientHeight * 0.55 };

      const nodes: HTMLElement[] = [];
      const n = Math.max(4, Math.min(14, count));
      let finished = 0;

      for (let i = 0; i < n; i += 1) {
        const node = createFrogCoinParticle({ coinSrc, coinEmoji }, "miogames-wallet-coin-burst-coin");
        root.appendChild(node);
        nodes.push(node);

        const size = gsap.utils.random(14, 22);
        const midX = S.x + (T.x - S.x) * 0.45 + gsap.utils.random(-48, 48);
        const midY = S.y + (T.y - S.y) * 0.35 + gsap.utils.random(-70, -20);
        const spin = gsap.utils.random(-200, 200);
        const delay = i * 0.035;

        gsap.set(node, {
          left: S.x,
          top: S.y,
          width: size,
          height: size,
          fontSize: size,
          lineHeight: 1,
          xPercent: -50,
          yPercent: -50,
          scale: 0.4,
          opacity: 0,
          rotation: gsap.utils.random(-30, 30),
        });

        gsap.to(node, {
          keyframes: [
            {
              left: midX,
              top: midY,
              scale: gsap.utils.random(0.95, 1.25),
              opacity: 1,
              rotation: `+=${spin * 0.4}`,
              duration: 0.28,
              delay,
              ease: "power2.out",
            },
            {
              left: T.x + gsap.utils.random(-10, 10),
              top: T.y + gsap.utils.random(-10, 10),
              scale: 0.2,
              opacity: 0,
              rotation: `+=${spin * 0.6}`,
              duration: 0.42,
              ease: "power2.in",
            },
          ],
          onComplete: () => {
            node.remove();
            finished += 1;
            if (finished >= n) onDone?.();
          },
        });
      }

      return () => {
        gsap.killTweensOf(nodes);
        nodes.forEach((el) => el.remove());
      };
    },
    { dependencies: [active, coinSrc, coinEmoji], scope: rootRef, revertOnUpdate: true },
  );

  if (!active) return null;
  return <div ref={rootRef} className="miogames-wallet-coin-burst" aria-hidden />;
}
