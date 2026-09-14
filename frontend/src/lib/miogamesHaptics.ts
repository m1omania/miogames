/** Press / tap feedback for Telegram Mini Apps (+ Android vibrate fallback). */

import { getTelegramWebApp, isTelegramMiniApp } from "./telegram";

type ImpactStyle = "light" | "medium" | "heavy" | "rigid" | "soft";
type NotifyStyle = "error" | "success" | "warning";

function tgPlatform(): string {
  try {
    return (getTelegramWebApp()?.platform || "").toLowerCase();
  } catch {
    return "";
  }
}

function isAndroidTg(): boolean {
  const p = tgPlatform();
  return p === "android" || p === "android_x" || p.startsWith("android");
}

function ensureTgReady(): ReturnType<typeof getTelegramWebApp> {
  const wa = getTelegramWebApp();
  if (!wa?.initData) return null;
  try {
    wa.ready?.();
  } catch {
    /* ignore */
  }
  return wa;
}

/**
 * One haptic event per user action.
 * Stacking several impactOccurred in the same tick is often throttled/ignored by Telegram.
 */
function tgImpact(style: ImpactStyle): boolean {
  try {
    const haptic = ensureTgReady()?.HapticFeedback;
    if (!haptic?.impactOccurred) return false;
    haptic.impactOccurred(style);
    return true;
  } catch {
    return false;
  }
}

function tgNotify(style: NotifyStyle): boolean {
  try {
    const haptic = ensureTgReady()?.HapticFeedback;
    if (!haptic?.notificationOccurred) return false;
    haptic.notificationOccurred(style);
    return true;
  } catch {
    return false;
  }
}

function vibratePattern(pattern: number | number[]): boolean {
  try {
    if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") {
      return false;
    }
    return Boolean(navigator.vibrate(pattern));
  } catch {
    return false;
  }
}

/** Strong squeeze start. */
export function miogamesHapticPress(): void {
  if (tgImpact("heavy")) return;
  if (isTelegramMiniApp() && tgNotify("warning")) return;
  // Outside Mini App / desktop: best-effort vibration (often blocked in TG webview).
  if (isAndroidTg() || !isTelegramMiniApp()) {
    vibratePattern([32, 20, 40]);
  }
}

/** Release. */
export function miogamesHapticRelease(): void {
  if (tgImpact("medium")) return;
  if (isAndroidTg() || !isTelegramMiniApp()) {
    vibratePattern([14, 10, 18]);
  }
}

/** UI button tap. */
export function miogamesHapticTap(): void {
  if (tgImpact("medium")) return;
  if (isAndroidTg() || !isTelegramMiniApp()) {
    vibratePattern(18);
  }
}

/** Milestone (несгораемая, раздача, крупный unlock). */
export function miogamesHapticSuccess(): void {
  if (tgNotify("success")) return;
  if (tgImpact("heavy")) return;
  if (isAndroidTg() || !isTelegramMiniApp()) {
    vibratePattern([28, 40, 48]);
  }
}

/** Combo latch — pressed another player's cursor. */
export function miogamesHapticCombo(): void {
  if (tgNotify("success")) return;
  if (tgImpact("rigid")) return;
  if (isAndroidTg() || !isTelegramMiniApp()) {
    vibratePattern([22, 18, 36, 18, 28]);
  }
}
