/**
 * Lab: reproduce Skachuha frog squeeze (pricewatch @ 48d7c9d).
 * Compare classic mix-blend:darken vs chroma-keyed frames (Safari/TG Desktop).
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  MIOGAMES_SQUEEZE_THEME_PACKS,
  squeezeFrameUrl,
  type SqueezeTheme,
} from "../lib/miogames";
import {
  peekSqueezeFrameUrl,
  resolveSqueezeFrameUrl,
} from "../lib/miogamesSqueezeFrames";

type RenderMode = "skachuha" | "chroma";

export function LabSkachuhaFrogPage({ onBack }: { onBack?: () => void }) {
  const [theme, setTheme] = useState<SqueezeTheme>("frog");
  const [mode, setMode] = useState<RenderMode>("skachuha");
  const [ready, setReady] = useState(false);
  const [loadProgress, setLoadProgress] = useState(0);
  const [frameIndex, setFrameIndex] = useState(0);
  const [hint, setHint] = useState(true);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const sceneRef = useRef<HTMLElement | null>(null);
  const packRef = useRef(MIOGAMES_SQUEEZE_THEME_PACKS.frog);
  const pressedRef = useRef(false);
  const targetRef = useRef(0);
  const pressureRef = useRef(0);
  const velocityRef = useRef(0);
  const frameIndexRef = useRef(0);
  const rafRef = useRef(0);
  const lastTsRef = useRef(0);
  const modeRef = useRef(mode);
  const themeRef = useRef(theme);
  modeRef.current = mode;
  themeRef.current = theme;

  useEffect(() => {
    let cancelled = false;
    const pack = MIOGAMES_SQUEEZE_THEME_PACKS[theme];
    packRef.current = pack;
    setReady(false);
    setLoadProgress(0);
    setFrameIndex(0);
    frameIndexRef.current = 0;
    pressureRef.current = 0;
    velocityRef.current = 0;
    targetRef.current = 0;

    void Promise.all(
      Array.from({ length: pack.frameCount }, (_, i) => {
        if (mode === "chroma") {
          return resolveSqueezeFrameUrl(theme, i).then((url) => {
            if (!cancelled) setLoadProgress((i + 1) / pack.frameCount);
            return url;
          });
        }
        return new Promise<string>((resolve) => {
          const img = new Image();
          img.decoding = "async";
          img.onload = img.onerror = () => {
            if (!cancelled) setLoadProgress((i + 1) / pack.frameCount);
            resolve(squeezeFrameUrl(theme, i));
          };
          img.src = squeezeFrameUrl(theme, i);
        });
      }),
    ).then((urls) => {
      if (cancelled) return;
      const img = imgRef.current;
      if (img && urls[0]) img.src = urls[0];
      setReady(true);
    });

    return () => {
      cancelled = true;
    };
  }, [theme, mode]);

  useEffect(() => {
    if (!ready) return;
    const tick = (ts: number) => {
      const pack = packRef.current;
      const last = lastTsRef.current || ts;
      const dt = Math.min(0.05, (ts - last) / 1000);
      lastTsRef.current = ts;

      let pressure = pressureRef.current;
      let velocity = velocityRef.current;
      const target = targetRef.current;

      if (target > 0.5) {
        const force =
          (1 - pressure) * pack.pressStiffness - velocity * pack.pressDamping;
        velocity += force * dt * pack.pressBoost;
        pressure += velocity * dt;
      } else {
        pressure = Math.max(0, pressure - pack.releaseSpeed * dt);
        velocity = 0;
      }
      pressure = Math.max(0, Math.min(1, pressure));
      pressureRef.current = pressure;
      velocityRef.current = velocity;

      const nextIndex = Math.round(pressure * (pack.frameCount - 1));
      if (nextIndex !== frameIndexRef.current) {
        frameIndexRef.current = nextIndex;
        setFrameIndex(nextIndex);
        const img = imgRef.current;
        if (img) {
          img.src =
            modeRef.current === "chroma"
              ? peekSqueezeFrameUrl(themeRef.current, nextIndex)
              : squeezeFrameUrl(themeRef.current, nextIndex);
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafRef.current);
      lastTsRef.current = 0;
    };
  }, [ready]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !ready) return;

    const press = () => {
      if (pressedRef.current) return;
      pressedRef.current = true;
      targetRef.current = 1;
      velocityRef.current = Math.max(0, velocityRef.current);
      setHint(false);
    };
    const release = () => {
      if (!pressedRef.current) return;
      pressedRef.current = false;
      targetRef.current = 0;
      velocityRef.current = 0;
    };

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      scene.setPointerCapture(e.pointerId);
      press();
    };
    const onUp = () => release();

    scene.addEventListener("pointerdown", onDown);
    scene.addEventListener("pointerup", onUp);
    scene.addEventListener("pointercancel", onUp);
    scene.addEventListener("lostpointercapture", onUp);
    return () => {
      scene.removeEventListener("pointerdown", onDown);
      scene.removeEventListener("pointerup", onUp);
      scene.removeEventListener("pointercancel", onUp);
      scene.removeEventListener("lostpointercapture", onUp);
    };
  }, [ready]);

  const pack = MIOGAMES_SQUEEZE_THEME_PACKS[theme];
  const frameSrc =
    mode === "chroma"
      ? peekSqueezeFrameUrl(theme, frameIndex)
      : squeezeFrameUrl(theme, frameIndex);

  return (
    <main className={`lab-frog lab-frog--${theme} lab-frog--${mode}`}>
      <header className="lab-frog-bar">
        <button type="button" className="lab-frog-back" onClick={() => onBack?.()}>
          ← Назад
        </button>
        <div className="lab-frog-title">
          <strong>Lab · Skachuha frog</strong>
          <span>pricewatch @ 48d7c9d · mix-blend vs chroma</span>
        </div>
      </header>

      <div className="lab-frog-controls" role="toolbar" aria-label="Режим сравнения">
        <div className="lab-frog-seg" role="group" aria-label="Тема">
          <button
            type="button"
            className={theme === "frog" ? "is-on" : undefined}
            onClick={() => setTheme("frog")}
          >
            Лягушка
          </button>
          <button
            type="button"
            className={theme === "whale" ? "is-on" : undefined}
            onClick={() => setTheme("whale")}
          >
            Кит
          </button>
        </div>
        <div className="lab-frog-seg" role="group" aria-label="Рендер">
          <button
            type="button"
            className={mode === "skachuha" ? "is-on" : undefined}
            onClick={() => setMode("skachuha")}
          >
            Skachuha (darken)
          </button>
          <button
            type="button"
            className={mode === "chroma" ? "is-on" : undefined}
            onClick={() => setMode("chroma")}
          >
            Chroma (normal)
          </button>
        </div>
      </div>

      <p className="lab-frog-note">
        {mode === "skachuha"
          ? "Как в Skachuha: сырые webp + mix-blend-mode: darken на сером фоне. В Safari/TG Desktop часто белый экран."
          : "Как сейчас в MioGames: белый фон вырезан в PNG, без mix-blend — должно работать везде."}
      </p>

      <section
        ref={sceneRef}
        className={`lab-frog-scene lab-frog-scene--${theme}${ready ? " is-ready" : ""}`}
        style={
          {
            ["--lab-fw" as string]: theme === "whale" ? 480 : 496,
            ["--lab-fh" as string]: theme === "whale" ? 882 : 608,
          } as CSSProperties
        }
        aria-label="Жми и держи"
      >
        {!ready ? (
          <p className="lab-frog-loading">
            Загрузка… {Math.round(loadProgress * 100)}% / {pack.frameCount}
          </p>
        ) : null}
        <img
          ref={imgRef}
          className="lab-frog-frame"
          src={frameSrc}
          alt=""
          draggable={false}
          decoding="sync"
        />
        {ready && hint ? <p className="lab-frog-hint">Жми</p> : null}
      </section>
    </main>
  );
}
