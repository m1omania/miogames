declare global {
  interface Window {
    ym?: (counterId: number, method: string, ...args: unknown[]) => void;
    dataLayer?: unknown[];
  }
}

export const YANDEX_METRIKA_ID = 112284679;

/** SPA pageview for Yandex Metrika after client-side navigation. */
export function trackMetrikaHit(url?: string) {
  if (typeof window === "undefined" || typeof window.ym !== "function") return;
  const href = url || `${window.location.pathname}${window.location.search}${window.location.hash}`;
  window.ym(YANDEX_METRIKA_ID, "hit", href, {
    referer: document.referrer,
    title: document.title,
  });
}
