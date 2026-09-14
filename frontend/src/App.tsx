import { useEffect, useState, type ReactNode } from "react";
import { fetchMe, loginTelegramWebApp, logout, pollTelegramLogin } from "./api/client";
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
import { MiogamesProfilePage } from "./pages/MiogamesProfilePage";
import { MiogamesMyGamesPage } from "./pages/MiogamesMyGamesPage";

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

  // Set document title
  useEffect(() => {
    document.title = "Miogames";
  }, []);

  useEffect(() => {
    // Direct Link start_param may land after telegram-web-app.js injects initDataUnsafe.
    const startSlug = applyTelegramMiogamesStartParam();
    if (startSlug) setPath(`/${startSlug}`);
    else setPath(pathFromLocation());
    if (mightBeTelegramMiniApp()) {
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

  // Mini App / Telegram return: auto-login via initData and/or ?tg_login= code from bot button.
  useEffect(() => {
    const loginCode = readTelegramLoginCodeFromUrl();
    const maybeMiniApp = mightBeTelegramMiniApp();
    if (!loginCode && !maybeMiniApp) return;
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
        if (!maybeMiniApp) return;
        const wa = await prepareTelegramMiniApp();
        if (cancelled) return;
        const startSlug = applyTelegramMiogamesStartParam();
        if (startSlug) setPath(`/${startSlug}`);
        else setPath(pathFromLocation());
        if (!wa?.initData) return;
        const result = await loginTelegramWebApp(wa.initData);
        if (!cancelled) setUser(result.user);
      } catch {
        /* stay guest; user can open Auth manually */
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
    return withAuthGate(
      <>
        {node}
        {renderContestCreateOverlay()}
      </>,
    );
  }

  async function onLogout() {
    await logout();
    setUser(null);
    navigate("/");
  }

  function goHome() {
    navigate(user ? "/games" : "/");
  }

  function withAuthGate(node: ReactNode) {
    return (
      <AuthGateProvider user={user} onAuthenticated={setUser}>
        {node}
      </AuthGateProvider>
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
          onBack={() => navigate("/")}
          onOpenGame={(slug) => navigate(`/${slug}`)}
          onCreateGame={() => openContestCreate()}
        />,
      );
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
        onBack={goHome}
        onOpenProfile={() => navigate("/profile")}
        onOpenPartners={() => openContestCreate(MIOGAMES_GAME_SLUG)}
        onOpenPartner={(slug) => navigate(`/${slug}`)}
        onOpenUserProfile={(id) => navigate(`/u/${id}`)}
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
        onBack={goHome}
        onOpenProfile={() => navigate("/profile")}
        onOpenPartners={() => openContestCreate(slug)}
        onOpenPartner={(s) => navigate(`/${s}`)}
        onOpenUserProfile={(id) => navigate(`/u/${id}`)}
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
        onBack={goHome}
        onOpenProfile={() => navigate("/profile")}
        onOpenPartners={() => openContestCreate(miogamesPlayersSlug)}
        onOpenPartner={(slug) => navigate(`/${slug}`)}
        onOpenUserProfile={(id) => navigate(`/u/${id}`)}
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
        onBack={goHome}
        onOpenProfile={() => navigate("/profile")}
        onOpenPartners={() => openContestCreate(miogamesPartnerSlug)}
        onOpenPartner={(slug) => navigate(`/${slug}`)}
        onOpenUserProfile={(id) => navigate(`/u/${id}`)}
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
        onBack={() => navigate("/")}
        onOpenGame={(slug) => navigate(`/${slug}`)}
        onCreateGame={() => openContestCreate()}
      />,
    );
  }

  // /profile or /balance → minimal wallet page
  if (path === "/profile" || path === "/balance") {
    return withAuthGate(
      <MiogamesProfilePage
        user={user}
        onBack={goHome}
        onOpenFrog={goHome}
        onLogout={user ? () => void onLogout() : undefined}
        onUserChange={setUser}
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
