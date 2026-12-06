import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { logout as apiLogout } from "../api/client";
import { clearAuth, type AuthUser } from "../lib/auth";

export type SolarNavId =
  | "home"
  | "wallet"
  | "invest"
  | "my-invest"
  | "partners"
  | "news"
  | "events"
  | "promo"
  | "promo-investors"
  | "promo-partners"
  | "promo-games"
  | "shares"
  | "support"
  | "faq";

type Props = {
  user?: AuthUser | null;
  activeNav: SolarNavId;
  children: ReactNode;
  onNavigate: (to: string) => void;
  onLogin?: () => void;
  onLogout?: () => void;
  onUserChange?: (user: AuthUser | null) => void;
  onOpenGames?: () => void;
};

const NAV_TOP = [
  { id: "home" as const, label: "Главная", icon: "/solar/nav/home.svg", to: "/" },
  { id: "wallet" as const, label: "Кошелёк", icon: "/solar/nav/wallet.svg", to: "/wallet" },
  { id: "invest" as const, label: "Инвестировать", icon: "/solar/nav/invest.svg", chevron: true },
  { id: "my-invest" as const, label: "Мои инвестиции", icon: "/solar/nav/my-invest.svg", chevron: true },
  { id: "partners" as const, label: "Партнёрам", icon: "/solar/nav/partners.svg", chevron: true },
  { id: "news" as const, label: "Новости", icon: "/solar/nav/news.svg", chevron: true },
  { id: "events" as const, label: "Мероприятия", icon: "/solar/nav/events.svg", chevron: true },
];

const NAV_BOTTOM = [
  { id: "shares" as const, label: "Получение акций", icon: "/solar/nav/shares.svg" },
  { id: "support" as const, label: "Поддержка", icon: "/solar/nav/support.svg" },
  { id: "faq" as const, label: "FAQ", icon: "/solar/nav/faq.svg" },
];

function initialsFromUser(user?: AuthUser | null): string {
  const name = (user?.display_name || user?.email || "").trim();
  if (!name) return "SG";
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

function displayName(user?: AuthUser | null): string {
  const name = (user?.display_name || user?.email || "гость").trim();
  if (name.length <= 12) return name;
  return `${name.slice(0, 10)}…`;
}

export function SolarShell({
  user,
  activeNav,
  children,
  onNavigate,
  onLogin,
  onLogout,
  onUserChange,
  onOpenGames,
}: Props) {
  const [navOpen, setNavOpen] = useState(false);
  const promoActive = activeNav === "promo" || activeNav.startsWith("promo-");
  const [promoOpen, setPromoOpen] = useState(promoActive);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const menuRefDesktop = useRef<HTMLDivElement | null>(null);
  const menuRefMobile = useRef<HTMLDivElement | null>(null);
  const avatar = useMemo(() => initialsFromUser(user), [user]);

  useEffect(() => {
    if (!userMenuOpen) return;
    function onDoc(ev: MouseEvent) {
      const t = ev.target as Node;
      if (menuRefDesktop.current?.contains(t) || menuRefMobile.current?.contains(t)) return;
      setUserMenuOpen(false);
    }
    function onKey(ev: KeyboardEvent) {
      if (ev.key === "Escape") setUserMenuOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [userMenuOpen]);

  function go(to: string) {
    setNavOpen(false);
    setUserMenuOpen(false);
    onNavigate(to);
  }

  function toggleUserMenu() {
    if (!user) {
      onLogin?.();
      return;
    }
    setUserMenuOpen((v) => !v);
  }

  async function handleLogout() {
    if (logoutBusy) return;
    setLogoutBusy(true);
    setUserMenuOpen(false);
    try {
      if (onLogout) {
        await Promise.resolve(onLogout());
      } else {
        try {
          await apiLogout();
        } catch {
          /* ignore network */
        }
        clearAuth();
        onUserChange?.(null);
        onNavigate("/");
      }
    } finally {
      setLogoutBusy(false);
    }
  }

  const userMenu = userMenuOpen && user ? (
    <div className="solar-user-menu" role="menu">
      <button type="button" role="menuitem" onClick={() => go("/wallet")}>
        Кошелёк
      </button>
      <button type="button" role="menuitem" className="is-danger" disabled={logoutBusy} onClick={() => void handleLogout()}>
        {logoutBusy ? "Выходим…" : "Выйти"}
      </button>
    </div>
  ) : null;

  return (
    <div className={`solar-app${navOpen ? " is-nav-open" : ""}`}>
      <div className="solar-backdrop" onClick={() => setNavOpen(false)} aria-hidden />

      <div className="solar-mobile-bar">
        <button type="button" className="solar-collapse" aria-label="Меню" onClick={() => setNavOpen(true)}>
          <img src="/solar/nav/collapse.svg" alt="" width={16} height={14} />
        </button>
        <button type="button" className="solar-logo-btn" onClick={() => go("/")}>
          <img className="solar-logo" src="/solar/nav/logo.svg" alt="SOLARGROUP" height={28} />
        </button>
        <div className="solar-user-wrap" ref={menuRefMobile}>
          <button type="button" className="solar-user" onClick={toggleUserMenu} aria-expanded={userMenuOpen}>
            <span className="solar-avatar" aria-hidden>
              {avatar}
            </span>
          </button>
          {userMenu}
        </div>
      </div>

      <div className="solar-shell">
        <aside className="solar-sidebar" aria-label="Навигация">
          <div className="solar-sidebar-top">
            <button type="button" className="solar-logo-btn" onClick={() => go("/")} aria-label="Главная страница">
              <img className="solar-logo" src="/solar/nav/logo.svg" alt="SOLARGROUP" />
            </button>
            <button
              type="button"
              className="solar-collapse"
              aria-label="Свернуть меню"
              onClick={() => setNavOpen(false)}
            >
              <img src="/solar/nav/collapse.svg" alt="" width={16} height={14} />
            </button>
          </div>

          <nav className="solar-nav">
            {NAV_TOP.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`solar-nav-item${activeNav === item.id ? " is-active" : ""}`}
                onClick={() => {
                  if (item.id === "wallet") {
                    go("/wallet");
                    return;
                  }
                  if ("to" in item && item.to) {
                    go(item.to);
                    return;
                  }
                  if (item.id === "invest") {
                    setNavOpen(false);
                    onOpenGames?.();
                    return;
                  }
                  setNavOpen(false);
                }}
              >
                <img src={item.icon} alt="" width={18} height={18} />
                <span className="solar-nav-item-label">{item.label}</span>
                {"chevron" in item && item.chevron ? (
                  <img className="solar-chevron" src="/solar/nav/chevron.svg" alt="" width={16} height={16} />
                ) : null}
              </button>
            ))}

            <div className={`solar-nav-group${promoOpen || promoActive ? " is-open" : ""}`}>
              <button
                type="button"
                className={`solar-nav-item${promoActive ? " is-section" : ""}`}
                aria-expanded={promoOpen || promoActive}
                onClick={() => setPromoOpen((v) => !v)}
              >
                <img src="/solar/nav/promo.svg" alt="" width={18} height={18} />
                <span className="solar-nav-item-label">
                  Промоакции
                  <span className="solar-badge">3</span>
                </span>
                <img
                  className={`solar-chevron${promoOpen || promoActive ? " is-up" : ""}`}
                  src="/solar/nav/chevron.svg"
                  alt=""
                  width={16}
                  height={16}
                />
              </button>
              {(promoOpen || promoActive) && (
                <div className="solar-nav-sub">
                  <button
                    type="button"
                    className={`solar-nav-subitem${activeNav === "promo-investors" ? " is-active" : ""}`}
                    onClick={() => go("/promo/investors")}
                  >
                    <span>Инвесторам</span>
                    <span className="solar-badge solar-badge-blue">9</span>
                  </button>
                  <button
                    type="button"
                    className={`solar-nav-subitem${activeNav === "promo-partners" ? " is-active" : ""}`}
                    onClick={() => setNavOpen(false)}
                  >
                    <span>Партнёрам</span>
                    <span className="solar-badge solar-badge-blue">2</span>
                  </button>
                  <button
                    type="button"
                    className={`solar-nav-subitem${activeNav === "promo-games" ? " is-active" : ""}`}
                    onClick={() => go("/promo/games")}
                  >
                    <span>Игры</span>
                    <span className="solar-badge solar-badge-blue">2</span>
                  </button>
                </div>
              )}
            </div>

            {NAV_BOTTOM.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`solar-nav-item${activeNav === item.id ? " is-active" : ""}`}
                onClick={() => setNavOpen(false)}
              >
                <img src={item.icon} alt="" width={18} height={18} />
                <span className="solar-nav-item-label">{item.label}</span>
              </button>
            ))}
          </nav>

          <div className="solar-side-cards">
            <a className="solar-side-card" href="#roadmap-airships">
              <img src="/solar/media/roadmap-airships.png" alt="" width={68} height={68} />
              <div>
                <strong>Дирижабли нового поколения</strong>
                <small>Дорожная карта</small>
              </div>
            </a>
            <a className="solar-side-card" href="#roadmap-sovelmash">
              <img src="/solar/media/roadmap-sovelmash.png" alt="" width={68} height={68} />
              <div>
                <strong>Совэлмаш</strong>
                <small>Дорожная карта</small>
              </div>
            </a>
          </div>
        </aside>

        <main className="solar-main">
          <header className="solar-header">
            <div className="solar-header-actions">
              <button type="button" className="solar-icon-btn" aria-label="Телефон">
                <img src="/solar/icons/phone.svg" alt="" width={24} height={24} />
              </button>
              <button type="button" className="solar-icon-btn" aria-label="Уведомления">
                <img src="/solar/icons/bell.svg" alt="" width={24} height={24} />
                <span className="dot" />
              </button>
              <button type="button" className="solar-lang" aria-label="Язык">
                <img src="/solar/media/flag-ru.png" alt="" width={30} height={22} />
                <span>ru</span>
              </button>
              <div className="solar-user-wrap" ref={menuRefDesktop}>
                <button
                  type="button"
                  className="solar-user"
                  onClick={toggleUserMenu}
                  aria-expanded={userMenuOpen}
                  aria-haspopup="menu"
                >
                  <span className="solar-avatar" aria-hidden>
                    {avatar}
                  </span>
                  <span>{displayName(user)}</span>
                  <img src="/solar/nav/chevron.svg" alt="" width={16} height={16} />
                </button>
                {userMenu}
              </div>
            </div>
          </header>
          {children}
        </main>
      </div>
    </div>
  );
}
