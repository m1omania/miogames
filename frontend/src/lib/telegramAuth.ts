/** Silent Telegram Mini App login — no buttons, just initData. */

import { loginTelegramWebApp } from "../api/client";
import type { AuthUser } from "./auth";
import {
  getTelegramWebApp,
  loadTelegramWebAppScript,
  maximizeTelegramViewportSoon,
  mightBeTelegramMiniApp,
  prepareTelegramMiniApp,
} from "./telegram";

async function waitForInitData(timeoutMs: number): Promise<string | null> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const wa = getTelegramWebApp();
    const raw = wa?.initData?.trim();
    if (raw) return raw;
    await new Promise((r) => window.setTimeout(r, 50));
  }
  return getTelegramWebApp()?.initData?.trim() || null;
}

/**
 * Log in via Telegram WebApp initData when running inside Mini App.
 * Returns the user, or null if not in Telegram / no initData / API error.
 */
export async function trySilentTelegramLogin(
  timeoutMs = 4000,
): Promise<AuthUser | null> {
  if (typeof window === "undefined") return null;
  if (!mightBeTelegramMiniApp() && !window.Telegram?.WebApp) {
    // Still try loading script once — Menu Button may inject bridge late.
    await loadTelegramWebAppScript(Math.min(2000, timeoutMs));
  }
  const wa = (await prepareTelegramMiniApp()) ?? getTelegramWebApp();
  if (wa) maximizeTelegramViewportSoon(wa);
  const initData = wa?.initData?.trim() || (await waitForInitData(timeoutMs));
  if (!initData) return null;
  try {
    const result = await loginTelegramWebApp(initData);
    return result.user;
  } catch {
    return null;
  }
}

/**
 * True only in a real Telegram client / Mini App session.
 *
 * IMPORTANT: `index.html` always loads `/telegram-web-app.js`, so
 * `window.Telegram.WebApp` exists in Safari/Chrome too — with empty initData.
 * Never treat mere presence of WebApp as Telegram.
 */
export function isTelegramClientLikely(): boolean {
  if (typeof window === "undefined") return false;
  // Launch hash or signed initData — real Mini App.
  if (mightBeTelegramMiniApp()) return true;
  try {
    const w = window as Window & {
      TelegramWebviewProxy?: { postEvent?: unknown };
      TelegramWebviewProxyProto?: unknown;
    };
    if (typeof w.TelegramWebviewProxy?.postEvent === "function") return true;
    if (w.TelegramWebviewProxyProto) return true;
  } catch {
    /* ignore */
  }
  return false;
}

/** True inside Telegram Mini App / WebView — no login/logout CTAs. */
export function isMiogamesTelegramUi(): boolean {
  return isTelegramClientLikely();
}

/** Plain browser (Safari/Chrome) — show login/logout and auth deep links. */
export function isMiogamesWebBrowser(): boolean {
  return !isMiogamesTelegramUi();
}
