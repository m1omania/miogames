/** Solar Group white-label hosts. */

/** Single contest that Solar opens immediately (no /games vitrine). */
export const SOLAR_GAME_SLUG = (
  (typeof import.meta !== "undefined" && import.meta.env?.VITE_SOLAR_GAME_SLUG) ||
  "dirizhabl-vverh"
)
  .toString()
  .trim()
  .toLowerCase() || "dirizhabl-vverh";

export const SOLAR_GAME_PATH = `/${SOLAR_GAME_SLUG}`;

export function isSolarHost(hostname = typeof window !== "undefined" ? window.location.hostname : ""): boolean {
  const host = (hostname || "").toLowerCase();
  if (["solar.miogames.ru", "www.solar.miogames.ru", "games.devastation.ru"].includes(host)) return true;
  if (typeof window === "undefined") return false;
  try {
    if (/[?&]site=solar(?:&|$)/.test(window.location.search)) return true;
    if (localStorage.getItem("solar.dev") === "1") return true;
  } catch {
    /* ignore */
  }
  return false;
}

/** Solar players go straight into the one game; only admins may create contests. */
export function solarCanCreateGames(user: { is_admin?: boolean } | null | undefined): boolean {
  return Boolean(user?.is_admin);
}

export function applySolarDocumentChrome(): void {
  if (!isSolarHost()) return;
  document.title = "SOLARGROUP — личный кабинет";
  const theme = document.querySelector('meta[name="theme-color"]');
  if (theme) theme.setAttribute("content", "#ffffff");
  document.documentElement.classList.add("solar-host");
  document.documentElement.style.background = "#ffffff";
  const desc = document.querySelector('meta[name="description"]');
  if (desc) {
    desc.setAttribute(
      "content",
      "Личный кабинет SOLARGROUP: инвестиции, кошелёк, партнёрская программа и новости проекта.",
    );
  }
}
