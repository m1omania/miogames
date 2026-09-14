import { useEffect, useState } from "react";
import { getTelegramDiagnostics, maximizeTelegramViewport, getTelegramWebApp } from "../lib/telegram";

/** Open any frog URL with `?tgdebug=1` inside Telegram to inspect Mini App bridge. */
export function MiogamesTelegramDebug() {
  const enabled =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("tgdebug") === "1";
  const [info, setInfo] = useState(() => (enabled ? getTelegramDiagnostics() : null));

  useEffect(() => {
    if (!enabled) return;
    const tick = () => setInfo(getTelegramDiagnostics());
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [enabled]);

  if (!enabled || !info) return null;

  return (
    <div className="miogames-tg-debug" role="status">
      <strong>TG debug</strong>
      <div>miniApp: {info.miniApp ? "yes" : "NO"}</div>
      <div>bridge: {info.bridge ? "yes" : "NO"}</div>
      <div>platform: {info.platform}</div>
      <div>version: {info.version}</div>
      <div>initData: {info.hasInitData ? "yes" : "NO"}</div>
      <div>haptic API: {info.hasHaptic ? "yes" : "NO"}</div>
      <div>can FS: {info.canFullscreen ? "yes" : "NO"}</div>
      <div>is FS: {info.isFullscreen ? "yes" : "no"}</div>
      <div>expanded: {info.isExpanded ? "yes" : "no"}</div>
      <div>FS fail: {info.fullscreenFail || "—"}</div>
      <div>start: {info.startParam || "—"}</div>
      <button
        type="button"
        className="miogames-tg-debug-btn"
        onClick={() => {
          maximizeTelegramViewport(getTelegramWebApp());
          const haptic = getTelegramWebApp()?.HapticFeedback;
          try {
            haptic?.impactOccurred("heavy");
          } catch {
            /* ignore */
          }
          setInfo(getTelegramDiagnostics());
        }}
      >
        Test FS + haptic
      </button>
    </div>
  );
}
