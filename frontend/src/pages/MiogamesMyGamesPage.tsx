import { useCallback, useEffect, useState } from "react";
import {
  fetchMyMiogamesGames,
  getCredits,
  listMiogamesPartners,
  type MiogamesMyGame,
  type MiogamesPartner,
} from "../api/client";
import { MiogamesWalletModal } from "../components/MiogamesWalletModal";
import { UserAvatar } from "../components/UserAvatar";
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

function rowSubtitle(g: GameRow, tab: Tab): string {
  if (isFinished(g.status)) {
    if (tab === "mine" && (g.my_payout_credits ?? 0) > 0) {
      return `игра окончена · +${formatCreditsAmount(g.my_payout_credits!)} кр.`;
    }
    return "игра окончена";
  }
  if (tab === "mine") {
    const hold = formatHold(g.my_hold_ms ?? 0);
    const share =
      g.my_estimated_share != null && g.my_estimated_share > 0
        ? ` · ~${formatCreditsExact(g.my_estimated_share)} кр.`
        : "";
    return `${hold}${share}`;
  }
  const pool = Math.floor(Number(g.pool_value) || 0);
  const cap = Math.floor(Number(g.pool_size) || 0);
  if (cap > 0) return `${formatCreditsAmount(pool)} / ${formatCreditsAmount(cap)} кр.`;
  return "идёт";
}

export function MiogamesMyGamesPage({
  user,
  onBack,
  onOpenGame,
  onCreateGame,
}: {
  user: AuthUser;
  onBack: () => void;
  onOpenGame: (slug: string) => void;
  onCreateGame?: () => void;
}) {
  const [tab, setTab] = useState<Tab>("mine");
  const [mine, setMine] = useState<GameRow[]>([]);
  const [all, setAll] = useState<GameRow[]>([]);
  const [balance, setBalance] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [walletOpen, setWalletOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [games, partners, credits] = await Promise.all([
        fetchMyMiogamesGames(),
        listMiogamesPartners(false),
        getCredits().catch(() => null),
      ]);
      setMine(mineFromApi(games));
      setAll(allFromApi(partners));
      if (credits && typeof credits.balance === "number") setBalance(credits.balance);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось загрузить игры");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = tab === "mine" ? mine : all;

  return (
    <main className="app miogames-my-games-page">
      <div className="miogames-my-games">
        <header className="miogames-my-games-header">
          <button type="button" className="back-button" onClick={onBack} aria-label="Назад">
            ←
          </button>
          <img
            className="miogames-my-games-brand"
            src="/mio-games-logo.png"
            alt="Miogames"
            width={72}
            height={64}
            draggable={false}
          />
          <span className="miogames-my-games-header-spacer" aria-hidden />
        </header>

        <section className="miogames-my-games-user">
          <UserAvatar user={user} size={64} className="watches-user-avatar miogames-my-games-avatar" />
          <div className="miogames-my-games-user-meta">
            <h1 className="miogames-my-games-name">{user.display_name || user.email}</h1>
            <button
              type="button"
              className="miogames-my-games-score"
              onClick={() => setWalletOpen(true)}
              aria-label="Открыть кошелёк"
            >
              <span className="credit-coin-icon is-emoji" aria-hidden>
                🪙
              </span>
              <strong>{balance == null ? "…" : formatCreditsAmount(balance)}</strong>
              <span>кр.</span>
            </button>
          </div>
        </section>

        <div className="miogames-partners-tabs" role="tablist" aria-label="Игры">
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

        {loading ? <p className="miogames-wallet-note">Загружаем…</p> : null}
        {error ? <p className="error-message">{error}</p> : null}

        {!loading && !error ? (
          rows.length === 0 ? (
            <p className="miogames-wallet-note">
              {tab === "mine" ? "Вы пока нигде не играете" : "Пока нет состязаний"}
            </p>
          ) : (
            <ul className="miogames-partners-sheet-list miogames-my-games-list" role="tabpanel">
              {rows.map((g) => {
                const finished = isFinished(g.status);
                return (
                  <li key={`${tab}-${g.id}`}>
                    <button
                      type="button"
                      className={`miogames-partners-sheet-item${finished ? " is-past" : ""}`}
                      onClick={() => onOpenGame(g.slug)}
                    >
                      <span className="miogames-partners-sheet-logo" aria-hidden>
                        {g.logo_url ? <img src={g.logo_url} alt="" /> : partnerInitial(g.name)}
                      </span>
                      <span className="miogames-partners-sheet-meta">
                        <strong>{g.name}</strong>
                        <span className={finished ? "miogames-my-games-finished" : undefined}>
                          {rowSubtitle(g, tab)}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )
        ) : null}

        {onCreateGame ? (
          <button
            type="button"
            className="miogames-sheet-ghost miogames-my-games-logout"
            onClick={onCreateGame}
          >
            Создать игру
          </button>
        ) : null}
      </div>

      <MiogamesWalletModal
        open={walletOpen}
        onClose={() => setWalletOpen(false)}
        onBalanceChange={setBalance}
      />
    </main>
  );
}
