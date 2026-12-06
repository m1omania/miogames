import { useEffect, useState } from "react";
import { fetchMe, listMiogamesPartners, type MiogamesPartner } from "../api/client";
import type { AuthUser } from "../lib/auth";
import {
  SOLAR_PROMO_GAME_THEMES,
  normalizePartnerTheme,
  partnerThemeBlurb,
  partnerThemeHeroUrl,
} from "../lib/miogames";
import { solarCanCreateGames } from "../lib/solarHost";
import { SolarShell } from "../components/SolarShell";

type Props = {
  user?: AuthUser | null;
  onNavigate: (to: string) => void;
  onLogin?: () => void;
  onLogout?: () => void;
  onOpenGames?: () => void;
  onCreateGame?: () => void;
  onUserChange?: (user: AuthUser | null) => void;
};

type CatalogCard = {
  key: string;
  title: string;
  detail: string;
  theme: string;
  slug: string;
  status: "active" | "settled";
  img: string;
};

function partnerToCard(p: MiogamesPartner): CatalogCard {
  const theme = normalizePartnerTheme(p.theme);
  return {
    key: p.slug,
    title: p.name,
    detail: (p.description || "").trim() || partnerThemeBlurb(theme),
    theme,
    slug: p.slug,
    status: p.status === "active" ? "active" : "settled",
    img: p.logo_url || partnerThemeHeroUrl(theme),
  };
}

export function SolarGamesPage({
  user,
  onNavigate,
  onLogin,
  onLogout,
  onOpenGames,
  onCreateGame,
  onUserChange,
}: Props) {
  const [cards, setCards] = useState<CatalogCard[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [viewer, setViewer] = useState<AuthUser | null | undefined>(user);
  const canCreate = Boolean(onCreateGame) && solarCanCreateGames(viewer);

  useEffect(() => {
    setViewer(user);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void (async () => {
      try {
        const me = await fetchMe();
        if (cancelled) return;
        setViewer(me);
        onUserChange?.(me);
      } catch {
        /* keep cached user */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, onUserChange]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const rows = await listMiogamesPartners();
        if (cancelled) return;
        const next = rows
          .filter((p) => SOLAR_PROMO_GAME_THEMES.includes(normalizePartnerTheme(p.theme)))
          .map(partnerToCard)
          .sort((a, b) => {
            if (a.status !== b.status) return a.status === "active" ? -1 : 1;
            return a.title.localeCompare(b.title, "ru");
          });
        setCards(next);
        setError(null);
      } catch (err) {
        if (!cancelled) {
          setCards([]);
          setError(err instanceof Error ? err.message : "Не удалось загрузить игры");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function openCard(card: CatalogCard) {
    if (!viewer) {
      onLogin?.();
      return;
    }
    onNavigate(`/${card.slug}`);
  }

  const loading = cards === null;
  const empty = cards !== null && cards.length === 0 && !error;

  return (
    <SolarShell
      user={viewer}
      activeNav="promo-games"
      onNavigate={onNavigate}
      onLogin={onLogin}
      onLogout={onLogout}
      onUserChange={onUserChange}
      onOpenGames={onOpenGames}
    >
      <div className="solar-games-title-row">
        <h1 className="solar-page-title">Игры</h1>
        <div className="solar-games-title-actions">
          <button type="button" className="solar-btn solar-btn-blue-soft" onClick={() => onNavigate("/promo/games/shop")}>
            Магазин купонов
          </button>
          {canCreate ? (
            <button type="button" className="solar-btn solar-btn-yellow solar-games-create-btn" onClick={() => onCreateGame?.()}>
              + Создать игру
            </button>
          ) : null}
        </div>
      </div>
      {error ? <p className="solar-wallet-msg is-error">{error}</p> : null}
      {loading ? <p className="solar-how-lead">Загрузка…</p> : null}
      {empty ? (
        <div className="solar-empty">
          <p>Пока нет созданных игр.</p>
          {canCreate ? (
            <button type="button" className="solar-btn solar-btn-yellow" onClick={() => onCreateGame?.()}>
              + Создать игру
            </button>
          ) : null}
        </div>
      ) : null}
      {cards && cards.length > 0 ? (
        <div className="solar-promo-grid solar-games-grid">
          {cards.map((card) => (
            <article key={card.key} className="solar-promo-card">
              <div className="solar-promo-card-media">
                <img src={card.img} alt="" />
              </div>
              <div className="solar-promo-card-body">
                <span className="solar-wallet-card-tag">
                  {card.status === "active" ? "Активна" : "Завершена"}
                </span>
                <h2>{card.title}</h2>
                <p>{card.detail}</p>
                <button type="button" className="solar-btn solar-btn-yellow" onClick={() => openCard(card)}>
                  Перейти к игре
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : null}
    </SolarShell>
  );
}
