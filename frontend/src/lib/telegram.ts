/** Telegram Mini App helpers (window.Telegram.WebApp). */

export type TelegramWebAppUser = {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
};

export type TelegramWebApp = {
  initData: string;
  initDataUnsafe: {
    user?: TelegramWebAppUser;
    auth_date?: number;
    hash?: string;
    /** From Direct Link `?startapp=` / Bot API start_param. */
    start_param?: string;
  };
  version?: string;
  platform?: string;
  ready: () => void;
  expand: () => void;
  close?: () => void;
  isExpanded?: boolean;
  isFullscreen?: boolean;
  colorScheme?: "light" | "dark";
  themeParams?: Record<string, string>;
  isVersionAtLeast?: (version: string) => boolean;
  setHeaderColor?: (color: string | "bg_color" | "secondary_bg_color") => void;
  setBackgroundColor?: (color: string | "bg_color" | "secondary_bg_color") => void;
  /** Bot API 8.0+ — true fullscreen (hides Telegram chrome), not just expand(). */
  requestFullscreen?: () => void;
  exitFullscreen?: () => void;
  /** telegram / ios / android / android_x / tdesktop / web / weba / webk / … */
  HapticFeedback?: {
    impactOccurred: (style: "light" | "medium" | "heavy" | "rigid" | "soft") => void;
    notificationOccurred: (type: "error" | "success" | "warning") => void;
    selectionChanged: () => void;
  };
  onEvent?: (eventType: string, callback: (...args: unknown[]) => void) => void;
  offEvent?: (eventType: string, callback: (...args: unknown[]) => void) => void;
};

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebApp;
    };
  }
}

const TELEGRAM_SCRIPT_SRC = "https://telegram.org/js/telegram-web-app.js";
let telegramScriptPromise: Promise<TelegramWebApp | null> | null = null;
let fullscreenGestureArmed = false;
let lastFullscreenFail: string | null = null;

/** Telegram injects launch params into the URL hash — must not be stripped by the SPA. */
export function isTelegramWebAppLaunchHash(hash = window.location.hash): boolean {
  return hash.includes("tgWebAppData") || hash.includes("tgWebApp");
}

export function mightBeTelegramMiniApp(): boolean {
  return (
    isTelegramWebAppLaunchHash() || Boolean(window.Telegram?.WebApp?.initData)
  );
}

export function readTelegramLoginCodeFromUrl(): string | null {
  try {
    const fromQuery = new URLSearchParams(window.location.search).get("tg_login");
    if (fromQuery?.trim()) return fromQuery.trim();
  } catch {
    /* ignore */
  }
  return null;
}

export function getTelegramWebApp(): TelegramWebApp | null {
  try {
    const wa = window.Telegram?.WebApp;
    if (!wa) return null;
    return wa;
  } catch {
    return null;
  }
}

export function isTelegramMiniApp(): boolean {
  const wa = getTelegramWebApp();
  // Only trust a real Mini App session (signed initData). initDataUnsafe alone is not enough.
  return Boolean(wa?.initData && wa.initData.length > 0);
}

/** Native bridge present (Mini App webview), not a plain in-app browser tab. */
export function hasTelegramNativeBridge(): boolean {
  try {
    const w = window as Window & {
      TelegramWebviewProxy?: { postEvent?: unknown };
      TelegramWebviewProxyProto?: unknown;
    };
    if (typeof w.TelegramWebviewProxy?.postEvent === "function") return true;
    if (w.TelegramWebviewProxyProto) return true;
    // Desktop / some clients expose iframe parent messaging only after script init.
    return isTelegramMiniApp();
  } catch {
    return false;
  }
}

export function getTelegramDiagnostics(): {
  miniApp: boolean;
  bridge: boolean;
  platform: string;
  version: string;
  hasInitData: boolean;
  hasHaptic: boolean;
  canFullscreen: boolean;
  isFullscreen: boolean;
  isExpanded: boolean;
  fullscreenFail: string | null;
  startParam: string | null;
} {
  const wa = getTelegramWebApp();
  const canFs =
    Boolean(wa) &&
    typeof wa?.requestFullscreen === "function" &&
    (typeof wa.isVersionAtLeast !== "function" || wa.isVersionAtLeast("8.0"));
  return {
    miniApp: isTelegramMiniApp(),
    bridge: hasTelegramNativeBridge(),
    platform: (wa?.platform || "").trim() || "—",
    version: (wa?.version || "").trim() || "—",
    hasInitData: Boolean(wa?.initData),
    hasHaptic: Boolean(wa?.HapticFeedback?.impactOccurred),
    canFullscreen: canFs,
    isFullscreen: Boolean(wa?.isFullscreen),
    isExpanded: Boolean(wa?.isExpanded),
    fullscreenFail: lastFullscreenFail,
    startParam: wa?.initDataUnsafe?.start_param?.trim() || null,
  };
}

function bindFullscreenEvents(wa: TelegramWebApp): void {
  if (typeof wa.onEvent !== "function") return;
  const onFail = (...args: unknown[]) => {
    const payload = args[0] as { error?: string } | string | undefined;
    if (typeof payload === "string") lastFullscreenFail = payload;
    else if (payload && typeof payload === "object" && payload.error) {
      lastFullscreenFail = String(payload.error);
    } else lastFullscreenFail = "unknown";
  };
  const onChanged = () => {
    if (wa.isFullscreen) lastFullscreenFail = null;
  };
  try {
    wa.onEvent("fullscreenFailed", onFail);
    wa.onEvent("fullscreenChanged", onChanged);
  } catch {
    /* older clients */
  }
}

export function requestTelegramFullscreen(wa: TelegramWebApp | null = getTelegramWebApp()): void {
  if (!wa) return;
  const requestFs = wa.requestFullscreen;
  const supportsFs =
    typeof requestFs === "function" &&
    (typeof wa.isVersionAtLeast !== "function" || wa.isVersionAtLeast("8.0"));
  if (!supportsFs || wa.isFullscreen) return;
  try {
    requestFs.call(wa);
  } catch {
    /* unsupported / needs gesture */
  }
}

/**
 * Expand the bottom sheet, then request true fullscreen (Bot API 8.0+).
 * Menu Button / web_app always open as a sheet — fullscreen is what makes
 * them match list «Open» / Main Mini App. A few delayed retries are OK;
 * avoid tight polling (that used to restart the launch splash).
 */
export function maximizeTelegramViewport(wa: TelegramWebApp | null = getTelegramWebApp()): void {
  if (!wa) return;
  bindFullscreenEvents(wa);
  try {
    wa.ready();
  } catch {
    /* older clients */
  }
  try {
    wa.setHeaderColor?.("bg_color");
    wa.setBackgroundColor?.("bg_color");
  } catch {
    /* optional */
  }
  try {
    wa.expand?.();
  } catch {
    /* optional */
  }
  requestTelegramFullscreen(wa);
}

let maximizePollTimer: number | null = null;

/** Expand + fullscreen a few times while the sheet animates in. */
export function maximizeTelegramViewportSoon(
  wa: TelegramWebApp | null = getTelegramWebApp(),
): void {
  const run = () => maximizeTelegramViewport(wa ?? getTelegramWebApp());
  run();
  for (const ms of [80, 320, 900]) {
    window.setTimeout(run, ms);
  }
  if (maximizePollTimer != null) {
    window.clearInterval(maximizePollTimer);
    maximizePollTimer = null;
  }
}

/**
 * Some clients only grant fullscreen after a user gesture — keep a fallback.
 */
export function armTelegramFullscreenOnGesture(
  wa: TelegramWebApp | null = getTelegramWebApp(),
): void {
  if (fullscreenGestureArmed || typeof window === "undefined") return;
  fullscreenGestureArmed = true;
  const retry = () => {
    const current = wa ?? getTelegramWebApp();
    if (!current || current.isFullscreen) return;
    maximizeTelegramViewport(current);
  };
  const opts: AddEventListenerOptions = { capture: true, passive: true, once: true };
  window.addEventListener("pointerdown", retry, opts);
  window.addEventListener("touchstart", retry, opts);
  window.setTimeout(() => {
    if (getTelegramWebApp()?.isFullscreen) return;
    window.addEventListener("pointerdown", retry, {
      capture: true,
      passive: true,
      once: true,
    });
  }, 1200);
}

function waitForInitData(timeoutMs: number): Promise<TelegramWebApp | null> {
  const started = Date.now();
  return new Promise((resolve) => {
    const tick = () => {
      const wa = getTelegramWebApp();
      if (wa?.initData) {
        resolve(wa);
        return;
      }
      if (Date.now() - started >= timeoutMs) {
        resolve(wa ?? null);
        return;
      }
      window.setTimeout(tick, 50);
    };
    tick();
  });
}

/** Load telegram-web-app.js on demand (never block initial HTML parse). */
export function loadTelegramWebAppScript(timeoutMs = 8000): Promise<TelegramWebApp | null> {
  const existing = getTelegramWebApp();
  if (existing?.initData) return Promise.resolve(existing);

  if (!telegramScriptPromise) {
    telegramScriptPromise = new Promise((resolve) => {
      const finish = (wa: TelegramWebApp | null) => {
        resolve(wa);
      };

      const already = document.querySelector(`script[src="${TELEGRAM_SCRIPT_SRC}"]`);
      if (already) {
        void waitForInitData(Math.min(2000, timeoutMs)).then(finish);
        return;
      }

      const script = document.createElement("script");
      script.src = TELEGRAM_SCRIPT_SRC;
      script.async = true;
      const timer = window.setTimeout(() => {
        void waitForInitData(500).then(finish);
      }, timeoutMs);

      script.onload = () => {
        window.clearTimeout(timer);
        void waitForInitData(2000).then(finish);
      };
      script.onerror = () => {
        window.clearTimeout(timer);
        script.remove();
        finish(null);
      };
      document.head.appendChild(script);
    });
  }

  return telegramScriptPromise;
}

/** Prepare WebApp UI and return signed initData when inside Telegram Mini App. */
export async function prepareTelegramMiniApp(): Promise<TelegramWebApp | null> {
  if (!mightBeTelegramMiniApp()) return null;
  const wa = (await loadTelegramWebAppScript()) ?? getTelegramWebApp();
  if (!wa) return null;
  maximizeTelegramViewportSoon(wa);
  armTelegramFullscreenOnGesture(wa);
  if (!wa.initData) return null;
  return wa;
}
