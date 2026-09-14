import { useRef, type RefObject } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP);

type NormPoint = { x: number; y: number };

/**
 * Clicker-style floating reward / % pops near the finger while pressing.
 * Mount only while pressing — unmount clears instantly.
 */
export function MiogamesFloatPops({
  sceneRef,
  point,
  rewardLabel,
  pctLabel,
  burstEmoji = "",
}: {
  sceneRef: RefObject<HTMLElement | null>;
  point: NormPoint | null;
  /** e.g. "+120" — empty skips reward pops */
  rewardLabel: string;
  /** e.g. "12.5%" — empty skips pct pops */
  pctLabel: string;
  /** Optional emoji burst (e.g. shield on floor hit) mixed into the stream */
  burstEmoji?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const pointRef = useRef(point);
  const rewardRef = useRef(rewardLabel);
  const pctRef = useRef(pctLabel);
  const burstRef = useRef(burstEmoji);
  pointRef.current = point;
  rewardRef.current = rewardLabel;
  pctRef.current = pctLabel;
  burstRef.current = burstEmoji;

  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

      let alive = true;
      let toggle = 0;

      const spawn = () => {
        if (!alive || !rootRef.current) return;
        const scene = sceneRef.current;
        const pt = pointRef.current;
        if (!scene || !pt) return;

        const reward = rewardRef.current.trim();
        const pct = pctRef.current.trim();
        const burst = burstRef.current.trim();
        if (!reward && !pct && !burst) return;

        toggle += 1;
        let text: string;
        let kind: "reward" | "pct" | "shield";
        if (burst && (toggle % 2 === 0 || (!reward && !pct))) {
          kind = "shield";
          text = burst;
        } else if (reward && pct) {
          kind = toggle % 3 === 0 ? "pct" : "reward";
          text = kind === "pct" ? pct : reward;
        } else if (reward) {
          kind = "reward";
          text = reward;
        } else if (pct) {
          kind = "pct";
          text = pct;
        } else {
          kind = "shield";
          text = burst;
        }

        const s = scene.getBoundingClientRect();
        const b = root.getBoundingClientRect();
        const baseX = s.left + pt.x * s.width - b.left;
        const baseY = s.top + pt.y * s.height - b.top;
        const jitterX = gsap.utils.random(-56, 56);
        const jitterY = gsap.utils.random(-48, 28);
        const startX = baseX + jitterX;
        const startY = baseY + jitterY - 8;

        const node = document.createElement("span");
        node.className = `miogames-float-pop miogames-float-pop--${kind}`;
        node.textContent = text;
        root.appendChild(node);

        const fontSize = gsap.utils.random(18, 42);
        const driftX = gsap.utils.random(-28, 28);
        const driftY = gsap.utils.random(-70, -36);
        const dur = gsap.utils.random(0.7, 1.15);

        gsap.set(node, {
          left: startX,
          top: startY,
          xPercent: -50,
          yPercent: -50,
          fontSize,
          scale: gsap.utils.random(0.55, 0.85),
          opacity: 0,
          rotation: gsap.utils.random(-12, 12),
        });

        gsap
          .timeline({
            onComplete: () => node.remove(),
          })
          .to(node, {
            opacity: 1,
            scale: 1,
            duration: 0.14,
            ease: "back.out(2.4)",
          })
          .to(
            node,
            {
              left: startX + driftX,
              top: startY + driftY,
              opacity: 0,
              scale: gsap.utils.random(0.85, 1.15),
              rotation: `+=${gsap.utils.random(-18, 18)}`,
              duration: dur,
              ease: "power1.out",
            },
            0.08,
          );
      };

      spawn();
      const id = window.setInterval(spawn, 160);

      return () => {
        alive = false;
        window.clearInterval(id);
        gsap.killTweensOf(root.querySelectorAll(".miogames-float-pop"));
        root.replaceChildren();
      };
    },
    { scope: rootRef, dependencies: [] },
  );

  return <div ref={rootRef} className="miogames-float-pops" aria-hidden />;
}
