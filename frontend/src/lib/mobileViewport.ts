/** Fix iOS Safari layout after keyboard / fixed overlays. */
export function resetMobileViewport(): void {
  if (typeof window === "undefined") return;
  const active = document.activeElement;
  if (active instanceof HTMLElement) active.blur();

  const snap = () => {
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  };

  snap();
  // Keyboard dismiss and address-bar resize finish asynchronously on iOS.
  window.setTimeout(snap, 50);
  window.setTimeout(snap, 320);
}

/**
 * Lock document scroll while a fullscreen overlay is open.
 * Prevents Safari from leaving a non-zero scroll offset under fixed UI.
 */
export function lockDocumentScroll(): () => void {
  if (typeof document === "undefined") return () => undefined;

  const html = document.documentElement;
  const body = document.body;
  const scrollY = window.scrollY || window.pageYOffset || 0;

  const prev = {
    htmlOverflow: html.style.overflow,
    bodyOverflow: body.style.overflow,
    bodyPosition: body.style.position,
    bodyTop: body.style.top,
    bodyWidth: body.style.width,
    bodyLeft: body.style.left,
    bodyRight: body.style.right,
  };

  html.style.overflow = "hidden";
  body.style.overflow = "hidden";
  body.style.position = "fixed";
  body.style.top = `-${scrollY}px`;
  body.style.left = "0";
  body.style.right = "0";
  body.style.width = "100%";

  return () => {
    html.style.overflow = prev.htmlOverflow;
    body.style.overflow = prev.bodyOverflow;
    body.style.position = prev.bodyPosition;
    body.style.top = prev.bodyTop;
    body.style.left = prev.bodyLeft;
    body.style.right = prev.bodyRight;
    body.style.width = prev.bodyWidth;
    window.scrollTo(0, scrollY);
    resetMobileViewport();
  };
}
