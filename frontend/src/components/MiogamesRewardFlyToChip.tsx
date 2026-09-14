import { useRef, type RefObject } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { createFrogCoinParticle } from "./miogamesCoinParticle";

gsap.registerPlugin(useGSAP);

type Point = { x: number; y: number };

export type MiogamesRewardFlyBurst = {
  key: number;
  type: "credit" | "gift";
  count?: number;
};

function centerInRoot(el: HTMLElement, root: HTMLElement): Point {
  const a = el.getBoundingClientRect();
  const b = root.getBoundingClientRect();
  return {
    x: a.left + a.width / 2 - b.left,
    y: a.top + a.height / 2 - b.top,
  };
}

/**
 * One-shot: reward emojis fly from the frog scene into a top/actions chip,
 * then the chip pops.
 */
export function MiogamesRewardFlyToChip({
  burst,
  targetRef,
  sourceRef,
  onDone,
  coinSrc,
}: {
  burst: MiogamesRewardFlyBurst | null;
  targetRef: RefObject<HTMLElement | null>;
  sourceRef?: RefObject<HTMLElement | null>;
  onDone?: () => void;
  coinSrc?: string | null;
}) {
  const rootRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      if (!burst) return;
      const root = rootRef.current;
      if (!root) return;

      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const chip = targetRef.current;
        if (chip) {
          chip.classList.add("is-reward-pop");
          window.setTimeout(() => chip.classList.remove("is-reward-pop"), 450);
        }
        onDone?.();
        return;
      }

      const targetEl = targetRef.current;
      const sourceEl = sourceRef?.current ?? null;
      const S = sourceEl
        ? centerInRoot(sourceEl, root)
        : { x: root.clientWidth * 0.5, y: root.clientHeight * 0.52 };
      const T = targetEl
        ? centerInRoot(targetEl, root)
        : { x: root.clientWidth * 0.5, y: 48 };

      const isGift = burst.type === "gift";
      const n = Math.max(1, Math.min(isGift ? 5 : 8, burst.count ?? (isGift ? 3 : 4)));
      const nodes: HTMLElement[] = [];
      let finished = 0;
      let popped = false;

      const popChip = () => {
        if (popped) return;
        popped = true;
        const chip = targetRef.current;
        if (!chip) return;
        chip.classList.add("is-reward-pop");
        gsap.fromTo(
          chip,
          { scale: 1 },
          {
            scale: 1.14,
            duration: 0.18,
            yoyo: true,
            repeat: 1,
            ease: "power2.out",
            onComplete: () => {
              chip.classList.remove("is-reward-pop");
              gsap.set(chip, { clearProps: "transform" });
            },
          },
        );
      };

      for (let i = 0; i < n; i += 1) {
        const node = isGift
          ? (() => {
              const el = document.createElement("span");
              el.className = "miogames-reward-fly-particle is-emoji";
              el.setAttribute("aria-hidden", "true");
              el.textContent = "🎁";
              return el;
            })()
          : createFrogCoinParticle({ coinSrc, coinEmoji: "🪙" }, "miogames-reward-fly-particle");
        root.appendChild(node);
        nodes.push(node);

        const size = gsap.utils.random(isGift ? 22 : 18, isGift ? 30 : 26);
        const spread = gsap.utils.random(-36, 36);
        const midX = S.x + (T.x - S.x) * 0.4 + spread;
        const midY = S.y + (T.y - S.y) * 0.35 + gsap.utils.random(-28, 12);
        const spin = gsap.utils.random(-160, 160);
        const delay = i * 0.045;

        gsap.set(node, {
          left: S.x + gsap.utils.random(-18, 18),
          top: S.y + gsap.utils.random(-12, 12),
          width: size,
          height: size,
          fontSize: size,
          lineHeight: 1,
          xPercent: -50,
          yPercent: -50,
          scale: 0.35,
          opacity: 0,
          rotation: gsap.utils.random(-24, 24),
        });

        gsap.to(node, {
          keyframes: [
            {
              left: midX,
              top: midY,
              scale: gsap.utils.random(1, 1.2),
              opacity: 1,
              rotation: `+=${spin * 0.35}`,
              duration: 0.32,
              delay,
              ease: "power2.out",
            },
            {
              left: T.x + gsap.utils.random(-6, 6),
              top: T.y + gsap.utils.random(-6, 6),
              scale: 0.25,
              opacity: 0.15,
              rotation: `+=${spin * 0.65}`,
              duration: 0.48,
              ease: "power2.in",
            },
          ],
          onComplete: () => {
            if (i === 0) popChip();
            node.remove();
            finished += 1;
            if (finished >= n) {
              popChip();
              onDone?.();
            }
          },
        });
      }

      return () => {
        gsap.killTweensOf(nodes);
        if (targetEl) gsap.killTweensOf(targetEl);
        nodes.forEach((el) => el.remove());
        targetEl?.classList.remove("is-reward-pop");
      };
    },
    {
      dependencies: [burst?.key, burst?.type, burst?.count, coinSrc],
      scope: rootRef,
      revertOnUpdate: true,
    },
  );

  if (!burst) return null;
  return <div ref={rootRef} className="miogames-reward-fly" aria-hidden />;
}
