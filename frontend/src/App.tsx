import { useEffect, useState, type ReactNode } from "react";
import { fetchMe, logout, pollTelegramLogin } from "./api/client";
import {
  clearAuth,
  getStoredToken,
  getStoredUser,
  type AuthUser,
} from "./lib/auth";
import { AuthGateProvider } from "./lib/authGate";
import { AuthPage } from "./pages/AuthPage";
import { MiogamesContestPage } from "./pages/MiogamesContestPage";
import { MiogamesPartnersPage } from "./pages/MiogamesPartnersPage";
import { MIOGAMES_GAME_PATH, MIOGAMES_GAME_SLUG, applyTelegramMiogamesStartParam } from "./lib/miogames";
import { resetMobileViewport } from "./lib/mobileViewport";
import { trackMetrikaHit } from "./lib/metrika";
import {
  armTelegramFullscreenOnGesture,
  isTelegramWebAppLaunchHash,
  mightBeTelegramMiniApp,
  prepareTelegramMiniApp,
  readTelegramLoginCodeFromUrl,
} from "./lib/telegram";
import { isTelegramClientLikely, trySilentTelegramLogin } from "./lib/telegramAuth";
import { MiogamesMyGamesPage } from "./pages/MiogamesMyGamesPage";
import { LabSkachuhaFrogPage } from "./pages/LabSkachuhaFrogPage";

function normalizePath(pathname: string): string {
  if (!pathname || pathname === "/") return "/";
  return pathname.replace(/\/+$/, "") || "/";
}

function pathFromLocation(): string {
  // Support legacy hash routes briefly (never treat Telegram launch hash as a route).
  if (isTelegramWebAppLaunchHash()) {
    return normalizePath(window.location.pathname);
  }
  const hash = window.location.hash.replace(/^#\/?/, "");
  if (hash === "balance" || hash === "profile") return "/profile";
  if (hash.startsWith("frog")) return `/${hash}`;
  return normalizePath(window.location.pathname);
}

function parseFrogPartnerRoute(path: string): string | null {
  // Preferred: /{slug}  (e.g. miogames.ru/ozon)
  // Legacy: /frog/{slug}
  if (path === "/" || path === "/frog" || path === "/frog/partners") return null;
  const reserved = new Set([
    "frog",
    "profile",
    "balance",
    "games",
    "partners",
    "login",
    "auth",
    "api",
    "assets",
    "bots",
    "lab",
  ]);
  const root = path.match(/^\/([^/]+)$/);
  if (root) {
    const slug = decodeURIComponent(root[1]);
    if (!reserved.has(slug.toLowerCase()) && !slug.includes(".")) return slug;
  }
  const legacy = path.match(/^\/frog\/([^/]+)$/);
  if (legacy) {
    const slug = decodeURIComponent(legacy[1]);
    if (slug.toLowerCase() !== "partners") return slug;
  }
  return null;
}

function parseFrogPlayersRoute(path: string): string | null {
  const match = path.match(/^\/([^/]+)\/players\/?$/);
  if (!match) return null;
  const slug = decodeURIComponent(match[1]);
  if (!slug || slug.includes(".")) return null;
  const reserved = new Set([
    "frog",
    "profile",
    "balance",
    "games",
    "partners",
    "api",
    "assets",
    "bots",
    "lab",
  ]);
  if (reserved.has(slug.toLowerCase())) return null;
  return slug;
}

export default function App() {
  const [path, setPath] = useState(() => {
    const startSlug = applyTelegramMiogamesStartParam();
    if (startSlug) return `/${startSlug}`;
    return pathFromLocation();
  });
  const [user, setUser] = useState<AuthUser | null>(() => getStoredUser());
  const [contestCreateOpen, setContestCreateOpen] = useState(false);
  // Until silent Telegram login finishes — avoid flashing email registration UI.
  const [authBooting, setAuthBooting] = useState(() => isTelegramClientLikely());

  // Set document title
  useEffect(() => {
    document.title = "MioGames";
  }, []);

  useEffect(() => {
    // Direct Link start_param may land after telegram-web-app.js injects initDataUnsafe.
    const startSlug = applyTelegramMiogamesStartParam();
    if (startSlug) setPath(`/${startSlug}`);
    else setPath(pathFromLocation());
    if (mightBeTelegramMiniApp() || isTelegramClientLikely()) {
      armTelegramFullscreenOnGesture();
      void prepareTelegramMiniApp();
    }
  }, []);

  useEffect(() => {
    const sync = () => {
      setPath(pathFromLocation());
      trackMetrikaHit();
    };
    window.addEventListener("popstate", sync);
    window.addEventListener("hashchange", sync);
    // Legacy hash routes on `/#profile` → `/profile`. Never strip Telegram Mini App
    // launch hash (`#tgWebAppData=...`) — initData is parsed from it.
    if (
      window.location.hash &&
      !window.location.pathname.slice(1) &&
      !isTelegramWebAppLaunchHash()
    ) {
      const next = pathFromLocation();
      window.history.replaceState({}, "", next);
      setPath(next);
    }
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("hashchange", sync);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const token = getStoredToken();
    if (!token) return;

    void fetchMe()
      .then((me) => {
        if (!cancelled) setUser(me);
      })
      .catch(() => {
        if (!cancelled) {
          clearAuth();
          setUser(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Mini App: silent login via initData (no register buttons). Also ?tg_login= from bot.
  useEffect(() => {
    const loginCode = readTelegramLoginCodeFromUrl();
    const inTelegram = isTelegramClientLikely() || mightBeTelegramMiniApp();
    if (!loginCode && !inTelegram) {
      setAuthBooting(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        if (loginCode) {
          const polled = await pollTelegramLogin(loginCode);
          if (!cancelled && polled.status === "ready" && polled.user) {
            setUser(polled.user);
            const url = new URL(window.location.href);
            url.searchParams.delete("tg_login");
            window.history.replaceState(
              {},
              "",
              `${url.pathname}${url.search}${url.hash}`,
            );
            return;
          }
        }
        if (!inTelegram) return;
        const startSlug = applyTelegramMiogamesStartParam();
        if (startSlug) setPath(`/${startSlug}`);
        else setPath(pathFromLocation());
        // Already have a session — still refresh identity from Telegram when possible.
        const next = await trySilentTelegramLogin();
        if (!cancelled && next) setUser(next);
      } catch {
        /* stay guest; Mini App can retry via AuthForm */
      } finally {
        if (!cancelled) setAuthBooting(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function navigate(to: string) {
    const url = new URL(to, window.location.origin);
    const next = normalizePath(url.pathname);
    const search = url.search;
    const hash = url.hash;
    const full = `${next}${search}${hash}`;
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (current !== full) {
      window.history.pushState({}, "", full);
      trackMetrikaHit(full);
    }
    setPath(next);
  }

  function openContestCreate(_fromSlug?: string | null) {
    setContestCreateOpen(true);
  }

  function closeContestCreate() {
    setContestCreateOpen(false);
  }

  function contestCreateReturnPath(): string {
    const from = new URLSearchParams(window.location.search).get("from")?.trim() || "";
    if (/^[a-z0-9][a-z0-9-]{0,79}$/i.test(from)) return `/${from}`;
    const partner = parseFrogPartnerRoute(path);
    if (partner) return `/${partner}`;
    return user ? "/games" : "/";
  }

  function renderContestCreateOverlay() {
    if (!contestCreateOpen && path !== "/frog/partners" && path !== "/partners") return null;
    return (
      <MiogamesPartnersPage
        user={user}
        onBack={() => {
          closeContestCreate();
          if (path === "/frog/partners" || path === "/partners") navigate(contestCreateReturnPath());
        }}
        onOpen={(slug) => {
          closeContestCreate();
          resetMobileViewport();
          navigate(`/${slug}`);
        }}
      />
    );
  }

  function withFrogShell(node: ReactNode) {
    return withAuthGate(node);
  }

  async function onLogout() {
    await logout();
    setUser(null);
    navigate("/");
  }

  function goHome() {
    navigate(user ? "/games" : "/");
  }

  function goGamesFromContest(slug: string) {
    const s = (slug || "").trim();
    if (user && s) {
      navigate(`/games?from=${encodeURIComponent(s)}`);
      return;
    }
    goHome();
  }

  function gamesFromSlug(): string | null {
    const from = new URLSearchParams(window.location.search).get("from")?.trim() || "";
    return /^[a-z0-9][a-z0-9-]{0,79}$/i.test(from) ? from : null;
  }

  function withAuthGate(node: ReactNode) {
    return (
      <AuthGateProvider user={user} onAuthenticated={setUser}>
        {node}
        {renderContestCreateOverlay()}
      </AuthGateProvider>
    );
  }

  function renderTelegramBoot() {
    return withAuthGate(
      <main className="app miogames-tg-boot" aria-busy="true" aria-label="Вход через Telegram">
        <img
          className="miogames-tg-boot-logo"
          src="/mio-games-logo.png"
          alt=""
          width={96}
          height={86}
          draggable={false}
        />
        <div className="auth-loading-dots" aria-hidden>
          <span />
          <span />
          <span />
        </div>
        <p className="miogames-tg-boot-text">Входим через Telegram…</p>
      </main>,
    );
  }

  // "/" — landing (auth) for guests; signed-in users go to their games.
  // Do NOT rewrite "/" → /skacooha (legacy Skachuha default game).
  if (path === "/") {
    if (user) {
      if (typeof window !== "undefined") {
        const search = window.location.search;
        const hash = window.location.hash;
        const target = `/games${search}${hash}`;
        const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
        if (current !== target) {
          window.history.replaceState({}, "", target);
        }
      }
      return withAuthGate(
        <MiogamesMyGamesPage
          user={user}
          fromSlug={gamesFromSlug()}
          onOpenGame={(slug) => navigate(`/${slug}`)}
          onCreateGame={() => openContestCreate()}
        />,
      );
    }
    if (authBooting) return renderTelegramBoot();
    return withAuthGate(
      <main className="app">
        <AuthPage
          onAuthenticated={(next) => {
            setUser(next);
            navigate("/games");
          }}
        />
      </main>,
    );
  }

  // While Telegram identity is resolving, keep contest shells mounted but hide auth flash.
  if (authBooting && !user && isTelegramClientLikely()) {
    return renderTelegramBoot();
  }

  // Lab: Skachuha frog squeeze reference (pricewatch @ 48d7c9d).
  if (path === "/lab/skachuha-frog" || path === "/lab/frog") {
    return (
      <LabSkachuhaFrogPage
        onBack={() => navigate(user ? "/games" : "/")}
      />
    );
  }

  // Legacy aliases for the default contest slug (optional deep links only).
  if (path === "/frog" || path === "/skachooha") {
    const search = typeof window !== "undefined" ? window.location.search : "";
    const hash = typeof window !== "undefined" ? window.location.hash : "";
    const target = `${MIOGAMES_GAME_PATH}${search}${hash}`;
    if (typeof window !== "undefined") {
      window.history.replaceState({}, "", target);
    }
    return withFrogShell(
      <MiogamesContestPage
        user={user}
        partnerSlug={MIOGAMES_GAME_SLUG}
        onBack={() => goGamesFromContest(MIOGAMES_GAME_SLUG)}
        onOpenPartners={() => openContestCreate(MIOGAMES_GAME_SLUG)}
        onOpenPartner={(slug) => navigate(`/${slug}`)}
        onOpenUserProfile={(id) => navigate(`/u/${id}`)}
        onLogout={user ? () => void onLogout() : undefined}
        onUserChange={setUser}
      />,
    );
  }

  // /frog/partners or /partners → contest create
  if (path === "/frog/partners" || path === "/partners") {
    const from = new URLSearchParams(window.location.search).get("from")?.trim() || "";
    const slug = /^[a-z0-9][a-z0-9-]{0,79}$/i.test(from) ? from : MIOGAMES_GAME_SLUG;
    return withFrogShell(
      <MiogamesContestPage
        user={user}
        partnerSlug={slug}
        onBack={() => goGamesFromContest(slug)}
        onOpenPartners={() => openContestCreate(slug)}
        onOpenPartner={(s) => navigate(`/${s}`)}
        onOpenUserProfile={(id) => navigate(`/u/${id}`)}
        onLogout={user ? () => void onLogout() : undefined}
        onUserChange={setUser}
      />,
    );
  }

  // /{slug}/players → MiogamesContestPage with players sheet
  const miogamesPlayersSlug = parseFrogPlayersRoute(path);
  if (miogamesPlayersSlug) {
    if (typeof window !== "undefined") {
      const search = window.location.search;
      const hash = window.location.hash;
      window.history.replaceState({}, "", `/${miogamesPlayersSlug}${search}${hash}`);
    }
    return withFrogShell(
      <MiogamesContestPage
        user={user}
        partnerSlug={miogamesPlayersSlug}
        onBack={() => goGamesFromContest(miogamesPlayersSlug)}
        onOpenPartners={() => openContestCreate(miogamesPlayersSlug)}
        onOpenPartner={(slug) => navigate(`/${slug}`)}
        onOpenUserProfile={(id) => navigate(`/u/${id}`)}
        onLogout={user ? () => void onLogout() : undefined}
        onUserChange={setUser}
        initialSheet="players"
      />,
    );
  }

  // /{slug} → partner contest
  const miogamesPartnerSlug = parseFrogPartnerRoute(path);
  if (miogamesPartnerSlug) {
    return withFrogShell(
      <MiogamesContestPage
        user={user}
        partnerSlug={miogamesPartnerSlug}
        onBack={() => goGamesFromContest(miogamesPartnerSlug)}
        onOpenPartners={() => openContestCreate(miogamesPartnerSlug)}
        onOpenPartner={(slug) => navigate(`/${slug}`)}
        onOpenUserProfile={(id) => navigate(`/u/${id}`)}
        onLogout={user ? () => void onLogout() : undefined}
        onUserChange={setUser}
      />,
    );
  }

  // /games → my contests (auth)
  if (path === "/games") {
    if (!user) {
      return withAuthGate(
        <main className="app">
          <AuthPage
            onAuthenticated={(next) => {
              setUser(next);
              navigate("/games");
            }}
          />
        </main>,
      );
    }
    return withAuthGate(
      <MiogamesMyGamesPage
        user={user}
        fromSlug={gamesFromSlug()}
        onOpenGame={(slug) => navigate(`/${slug}`)}
        onCreateGame={() => openContestCreate()}
      />,
    );
  }

  // /profile or /balance → contest shell with profile bottom sheet
  if (path === "/profile" || path === "/balance") {
    if (typeof window !== "undefined") {
      const search = window.location.search;
      const hash = window.location.hash;
      window.history.replaceState({}, "", `${MIOGAMES_GAME_PATH}${search}${hash}`);
    }
    return withFrogShell(
      <MiogamesContestPage
        user={user}
        partnerSlug={MIOGAMES_GAME_SLUG}
        onBack={() => goGamesFromContest(MIOGAMES_GAME_SLUG)}
        onOpenPartners={() => openContestCreate(MIOGAMES_GAME_SLUG)}
        onOpenPartner={(slug) => navigate(`/${slug}`)}
        onOpenUserProfile={(id) => navigate(`/u/${id}`)}
        onLogout={user ? () => void onLogout() : undefined}
        onUserChange={setUser}
        initialSheet="profile"
      />,
    );
  }

  // /login or /auth
  if (!user && (path === "/login" || path === "/auth")) {
    return withAuthGate(
      <main className="app">
        <AuthPage
          onAuthenticated={(next) => {
            setUser(next);
            navigate("/games");
          }}
        />
      </main>,
    );
  }

  // Fallback: unknown path → landing (not skacooha)
  if (typeof window !== "undefined" && window.location.pathname !== "/") {
    const search = window.location.search;
    const hash = window.location.hash;
    window.history.replaceState({}, "", `/${search}${hash}`.replace(/^\/+/, "/") || "/");
  }
  return withAuthGate(
    <main className="app">
      <AuthPage
        onAuthenticated={(next) => {
          setUser(next);
          navigate("/games");
        }}
      />
    </main>,
  );
}
