import { useEffect, useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import {
  formatCreditsExact,
  formatCreditsHeader,
  formatCreditsScore,
} from "../lib/miogames";

type Trend = "up" | "down" | "flat";
type Mode = "bidirectional" | "upOnly";
type Format = "exact" | "header" | "score";

/** Dual 0–9 strip so we can wrap 9→0 / 0→9 without measuring pixels. */
const REEL_CELLS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

function formatAmount(value: number, format: Format): string {
  if (format === "header") return formatCreditsHeader(value);
  if (format === "score") return formatCreditsScore(value);
  return formatCreditsExact(value);
}

function snapStep(format: Format): number {
  if (format === "header") return 0.1;
  if (format === "score") return 0.01;
  return 0.01;
}

/**
 * One digit column. Uses em-based translateY (no offsetHeight) so Telegram
 * WebView doesn't mis-measure and stack glyphs.
 */
function DigitReel({
  digit,
  direction,
  instant = false,
}: {
  digit: string;
  direction: 1 | -1 | 0;
  instant?: boolean;
}) {
  const stripRef = useRef<HTMLSpanElement>(null);
  const prevRef = useRef(digit);
  const readyRef = useRef(false);
  const lastAt = useRef(0);
  const [offset, setOffset] = useState(() => (/^\d$/.test(digit) ? Number(digit) : 0));
  const [animate, setAnimate] = useState(false);

  useLayoutEffect(() => {
    if (!/^\d$/.test(digit)) return;
    const next = Number(digit);
    const now = performance.now();
    const rapid = now - lastAt.current < 90;
    lastAt.current = now;

    if (!readyRef.current || instant || direction === 0 || rapid) {
      readyRef.current = true;
      prevRef.current = digit;
      setAnimate(false);
      setOffset(next);
      return;
    }

    const prev = /^\d$/.test(prevRef.current) ? Number(prevRef.current) : next;
    prevRef.current = digit;
    if (prev === next) {
      setAnimate(false);
      setOffset(next);
      return;
    }

    let from = prev;
    let to = next;
    // Up across 9→0: ride into the second copy (index 10+).
    if (direction > 0 && next < prev) {
      from = prev;
      to = next + 10;
    }
    // Down across 0→9: start on second copy's 0, roll back to 9.
    else if (direction < 0 && next > prev) {
      from = prev + 10;
      to = next;
    }

    setAnimate(false);
    setOffset(from);
    // Double rAF so Telegram WebView paints the start frame before transitioning.
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setAnimate(true);
        setOffset(to);
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [digit, direction, instant]);

  useEffect(() => {
    const el = stripRef.current;
    if (!el || !animate) return;
    const onEnd = (ev: TransitionEvent) => {
      if (ev.propertyName !== "transform") return;
      const n = /^\d$/.test(digit) ? Number(digit) : 0;
      setAnimate(false);
      setOffset(n);
    };
    el.addEventListener("transitionend", onEnd);
    return () => el.removeEventListener("transitionend", onEnd);
  }, [animate, digit, offset]);

  if (!/^\d$/.test(digit)) {
    return <span className="miogames-odometer-sep">{digit}</span>;
  }

  return (
    <span className="miogames-odometer-digit" aria-hidden>
      <span
        ref={stripRef}
        className={`miogames-odometer-strip${animate ? " is-spinning" : ""}`}
        style={{ transform: `translate3d(0, ${-offset}em, 0)` }}
      >
        {REEL_CELLS.map((n, i) => (
          <span key={i} className="miogames-odometer-cell">
            {n}
          </span>
        ))}
      </span>
    </span>
  );
}

/**
 * Money counter: value tween + mechanical digit reel (Telegram-safe em transforms).
 */
export function MiogamesMoneyOdometer({
  value,
  trend,
  suffix = "кр.",
  instant = false,
  mode = "bidirectional",
  signStyle = "delta",
  format = "exact",
  className = "",
}: {
  value: number;
  trend: Trend;
  suffix?: string;
  /** Jump to value without tween (campaign switch). */
  instant?: boolean;
  mode?: Mode;
  /** How to render the leading sign. */
  signStyle?: "delta" | "reward" | "none";
  format?: Format;
  className?: string;
}) {
  const target = Math.max(0, Number.isFinite(value) ? value : 0);
  const [display, setDisplay] = useState(target);
  const displayRef = useRef(target);
  const [direction, setDirection] = useState<1 | -1 | 0>(0);
  const [signTrend, setSignTrend] = useState<Trend>(trend);

  useEffect(() => {
    const from = displayRef.current;
    const to = target;
    const step = snapStep(format);
    if (instant || Math.abs(to - from) < step / 2) {
      displayRef.current = to;
      setDisplay(to);
      setDirection(0);
      if (instant) setSignTrend(trend);
      return;
    }

    if (mode === "upOnly" && to < from) {
      setDirection(0);
      setSignTrend("flat");
      return;
    }

    const dir: 1 | -1 = to > from ? 1 : -1;
    setDirection(dir);
    if (signStyle === "reward") {
      setSignTrend(dir > 0 ? "up" : "flat");
    } else {
      setSignTrend(dir > 0 ? "up" : "down");
    }

    const proxy = { v: from };
    const dist = Math.abs(to - from);
    const tween = gsap.to(proxy, {
      v: to,
      duration: Math.min(0.85, 0.28 + dist * 0.035),
      ease: "power2.out",
      onUpdate: () => {
        displayRef.current = proxy.v;
        const next = Math.round(proxy.v / step) * step;
        setDisplay((prev) =>
          Math.abs(Math.round(prev / step) * step - next) < step / 4 ? prev : next,
        );
      },
      onComplete: () => {
        displayRef.current = to;
        setDisplay(to);
        setDirection(0);
      },
    });

    return () => {
      tween.kill();
    };
  }, [target, instant, mode, trend, signStyle, format]);

  const visualTrend =
    mode === "upOnly" || signStyle === "reward"
      ? signTrend === "up"
        ? "up"
        : "flat"
      : signTrend;
  const amount = Math.max(0, display);
  const amountText = formatAmount(amount, format);
  const sign =
    signStyle === "none"
      ? ""
      : signStyle === "reward"
        ? amount > 0
          ? "+"
          : ""
        : visualTrend === "up"
          ? "+"
          : visualTrend === "down"
            ? "\u2212"
            : "";
  const label = `${sign}${amountText}${suffix ? ` ${suffix}` : " кр."}`;
  const chars = amountText.split("");

  return (
    <strong
      className={`miogames-tug-amount miogames-odometer is-${visualTrend}${
        format === "header" ? " miogames-odometer--header" : ""
      }${format === "score" ? " miogames-odometer--score" : ""}${className ? ` ${className}` : ""}`}
      aria-label={label}
    >
      {sign ? <span className="miogames-odometer-sign">{sign}</span> : null}
      <span className="miogames-odometer-track">
        {chars.map((ch, i) =>
          /^\d$/.test(ch) ? (
            <DigitReel
              key={`c${i}`}
              digit={ch}
              direction={direction}
              instant={instant || (mode === "upOnly" && direction <= 0)}
            />
          ) : (
            <span key={`c${i}`} className="miogames-odometer-sep">
              {ch}
            </span>
          ),
        )}
      </span>
      {suffix ? (
        <span className="miogames-odometer-suffix">
          {"\u00a0"}
          {suffix}
        </span>
      ) : null}
    </strong>
  );
}
