import { useCallback, useEffect, useMemo, useState } from "react";
import {
  fetchMyMiogamesGames,
  listMiogamesPartners,
  type MiogamesMyGame,
  type MiogamesPartner,
} from "../api/client";
import { type AuthUser } from "../lib/auth";
import { formatCreditsAmount, formatCreditsExact, formatHold } from "../lib/miogames";

type Tab = "mine" | "all";

type GameRow = {
  id: number;
  name: string;
  slug: string;
  logo_url?: string | null;
  status: string;
  my_hold_ms?: number;
  my_payout_credits?: number;
  my_estimated_share?: number | null;
  pool_size?: number;
  pool_value?: number;
};

function partnerInitial(name: string): string {
  const t = name.trim();
  return t ? t[0]!.toUpperCase() : "?";
}

function isFinished(status: string): boolean {
  return status !== "active";
}

function mineFromApi(games: { active: MiogamesMyGame[]; past: MiogamesMyGame[] }): GameRow[] {
  const rows = [...(games.active || []), ...(games.past || [])];
  rows.sort((a, b) => {
    const af = isFinished(a.status) ? 1 : 0;
    const bf = isFinished(b.status) ? 1 : 0;
    if (af !== bf) return af - bf;
    return b.id - a.id;
  });
  return rows.map((g) => ({
    id: g.id,
    name: g.name,
    slug: g.slug,
    logo_url: g.logo_url,
    status: g.status,
    my_hold_ms: g.my_hold_ms,
    my_payout_credits: g.my_payout_credits,
    my_estimated_share: g.my_estimated_share,
    pool_size: g.pool_size,
    pool_value: g.pool_value,
  }));
}

function allFromApi(partners: MiogamesPartner[]): GameRow[] {
  const rows = [...partners];
  rows.sort((a, b) => {
    const af = isFinished(a.status) ? 1 : 0;
    const bf = isFinished(b.status) ? 1 : 0;
    if (af !== bf) return af - bf;
    return b.id - a.id;
  });
  return rows.map((p) => ({
    id: p.id,
    name: p.name,
    slug: p.slug,
    logo_url: p.logo_url,
    status: p.status,
    pool_size: p.pool_size,
    pool_value: p.pool_value,
  }));
}

function tileStats(g: GameRow, tab: Tab): string {
  if (tab === "mine") {
    if (isFinished(g.status) && (g.my_payout_credits ?? 0) > 0) {
      return `+${formatCreditsAmount(g.my_payout_credits!)}`;
    }
    const hold = formatHold(g.my_hold_ms ?? 0);
    if (g.my_estimated_share != null && g.my_estimated_share > 0) {
      return `${hold} · ~${formatCreditsExact(g.my_estimated_share)}`;
    }
    return hold || "—";
  }
  const pool = Math.floor(Number(g.pool_value) || 0);
  const cap = Math.floor(Number(g.pool_size) || 0);
  if (cap > 0) return `${formatCreditsAmount(pool)}/${formatCreditsAmount(cap)}`;
  return "идёт";
}

export function MiogamesMyGamesPage({
  user: _user,
  fromSlug = null,
  onOpenGame,
  onCreateGame,
}: {
  user: AuthUser;
  /** Contest the user left to open this list — shown as bottom island. */
  fromSlug?: string | null;
  onOpenGame: (slug: string) => void;
  onCreateGame?: () => void;
}) {
  const [tab, setTab] = useState<Tab>("all");
  const [mine, setMine] = useState<GameRow[]>([]);
  const [all, setAll] = useState<GameRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [games, partners] = await Promise.all([
        fetchMyMiogamesGames(),
        listMiogamesPartners(false),
      ]);
      const nextMine = mineFromApi(games);
      const nextAll = allFromApi(partners);
      setMine(nextMine);
      setAll(nextAll);
      // No games yet → show everyone, no tabs. Once playing → tabs Мои / Все.
      setTab(nextMine.length > 0 ? "mine" : "all");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось загрузить игры");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const showTabs = !loading && mine.length > 0;
  const activeTab: Tab = showTabs ? tab : "all";
  const rows = activeTab === "mine" ? mine : all;

  const fromGame = useMemo(() => {
    const slug = (fromSlug || "").trim().toLowerCase();
    if (!slug) return null;
    const hit =
      all.find((g) => g.slug.toLowerCase() === slug) ||
      mine.find((g) => g.slug.toLowerCase() === slug);
    if (hit) return hit;
    return {
      id: -1,
      name: fromSlug!,
      slug: fromSlug!,
      logo_url: null,
      status: "active",
    } satisfies GameRow;
  }, [fromSlug, all, mine]);

  const hasIsland = Boolean(fromGame);
  const hasCreate = Boolean(onCreateGame);

  return (
    <main
      className={`app miogames-my-games-page${hasIsland ? " has-island" : ""}${
        hasCreate ? " has-create" : ""
      }`}
    >
      <div className="miogames-my-games">
        <header className="miogames-my-games-header">
          <img
            className="miogames-my-games-brand"
            src="/mio-games-logo.png"
            alt="Miogames"
            width={110}
            height={78}
            draggable={false}
          />
        </header>

        {showTabs ? (
          <div className="miogames-partners-tabs miogames-my-games-tabs" role="tablist" aria-label="Игры">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "mine"}
              className={`miogames-partners-tab${tab === "mine" ? " is-active" : ""}`}
              onClick={() => setTab("mine")}
            >
              Мои
              <span className="miogames-partners-tab-count">{mine.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "all"}
              className={`miogames-partners-tab${tab === "all" ? " is-active" : ""}`}
              onClick={() => setTab("all")}
            >
              Все
              <span className="miogames-partners-tab-count">{all.length}</span>
            </button>
          </div>
        ) : null}

        <div className="miogames-my-games-body">
          {loading ? <p className="miogames-wallet-note">Загружаем…</p> : null}
          {error ? <p className="error-message">{error}</p> : null}

          {!loading && !error ? (
            rows.length === 0 ? (
              <p className="miogames-wallet-note">
                {activeTab === "mine" ? "Вы пока нигде не играете" : "Пока нет состязаний"}
              </p>
            ) : (
              <ul className="miogames-my-games-grid" role="tabpanel">
                {rows.map((g) => {
                  const finished = isFinished(g.status);
                  const isFrom = fromGame && g.slug === fromGame.slug;
                  return (
                    <li key={`${activeTab}-${g.id}`}>
                      <button
                        type="button"
                        className={`miogames-my-games-tile${finished ? " is-past" : ""}${
                          isFrom ? " is-from" : ""
                        }`}
                        onClick={() => onOpenGame(g.slug)}
                        aria-label={finished ? `${g.name}, игра окончена` : g.name}
                      >
                        <span className="miogames-my-games-tile-media" aria-hidden>
                          {g.logo_url ? (
                            <img src={g.logo_url} alt="" draggable={false} />
                          ) : (
                            <span className="miogames-my-games-tile-fallback">
                              {partnerInitial(g.name)}
                            </span>
                          )}
                          {finished ? (
                            <span className="miogames-my-games-tile-flag" title="Игра окончена">
                              🏁
                            </span>
                          ) : null}
                        </span>
                        <strong className="miogames-my-games-tile-name">{g.name}</strong>
                        <span className="miogames-my-games-tile-stats">{tileStats(g, activeTab)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )
          ) : null}

          {onCreateGame && !fromGame ? (
            <div className="miogames-my-games-create-wrap">
              <button
                type="button"
                className="primary-button miogames-my-games-create"
                onClick={onCreateGame}
              >
                Создать игру
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {fromGame || onCreateGame ? (
        <div
          className={`miogames-my-games-island-dock${fromGame ? " has-island" : ""}${
            onCreateGame && fromGame ? " has-create" : ""
          }`}
        >
          {onCreateGame && fromGame ? (
            <button
              type="button"
              className="miogames-sheet-ghost miogames-my-games-create-ghost"
              onClick={onCreateGame}
            >
              Создать игру
            </button>
          ) : null}
          {fromGame ? (
            <button
              type="button"
              className="miogames-my-games-island"
              onClick={() => onOpenGame(fromGame.slug)}
              aria-label={`Вернуться в «${fromGame.name}»`}
            >
              <span className="miogames-my-games-island-logo" aria-hidden>
                {fromGame.logo_url ? (
                  <img src={fromGame.logo_url} alt="" draggable={false} />
                ) : (
                  <span>{partnerInitial(fromGame.name)}</span>
                )}
              </span>
              <span className="miogames-my-games-island-meta">
                <span className="miogames-my-games-island-kicker">Назад в игру</span>
                <strong className="miogames-my-games-island-name">{fromGame.name}</strong>
              </span>
            </button>
          ) : null}
        </div>
      ) : null}
    </main>
  );
}
