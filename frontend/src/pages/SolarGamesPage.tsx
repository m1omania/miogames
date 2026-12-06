import { useEffect, useState } from "react";
import { fetchMe, listMiogamesPartners, type MiogamesPartner } from "../api/client";
import type { AuthUser } from "../lib/auth";
import {
  SOLAR_PROMO_GAME_THEMES,
  isQuizTheme,
  normalizePartnerTheme,
  partnerThemeBlurb,
  partnerThemeHeroUrl,
} from "../lib/miogames";
import { SOLAR_GAME_SLUG, solarCanCreateGames } from "../lib/solarHost";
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
  slug: string | null;
  status: "active" | "missing" | "settled";
  img: string;
};

const FALLBACK: CatalogCard[] = [
  {
    key: "airship",
    title: "Дирижабль вверх",
    detail: "Удерживай дирижабль в потоке и получай вознаграждение",
    theme: "airship",
    slug: SOLAR_GAME_SLUG,
    status: "missing",
    img: partnerThemeHeroUrl("airship"),
  },
  {
    key: "quiz",
    title: "Квиз по сайту",
    detail: "Ищи ответы в статьях и материалах — за верные ответы бонусы",
    theme: "quiz",
    slug: null,
    status: "missing",
    img: partnerThemeHeroUrl("quiz"),
  },
];

export function SolarGamesPage({
  user,
  onNavigate,
  onLogin,
  onLogout,
  onOpenGames,
  onCreateGame,
  onUserChange,
}: Props) {
  const [cards, setCards] = useState<CatalogCard[]>(FALLBACK);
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
        const byTheme = new Map<string, MiogamesPartner>();
        for (const p of rows) {
          const theme = normalizePartnerTheme(p.theme);
          if (!SOLAR_PROMO_GAME_THEMES.includes(theme)) continue;
          const prev = byTheme.get(theme);
          if (!prev || (p.status === "active" && prev.status !== "active")) {
            byTheme.set(theme, p);
          }
        }
        setCards(
          FALLBACK.map((fb) => {
            const live = byTheme.get(fb.theme);
            if (!live) return fb;
            return {
              ...fb,
              title: live.name,
              detail: (live.description || "").trim() || partnerThemeBlurb(normalizePartnerTheme(live.theme)),
              slug: live.slug,
              status: live.status === "active" ? "active" : "settled",
              img: live.logo_url || partnerThemeHeroUrl(normalizePartnerTheme(live.theme)),
            };
          }),
        );
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Не удалось загрузить игры");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function openCard(card: CatalogCard) {
    if (!card.slug) {
      setError(
        isQuizTheme(card.theme)
          ? "Квиз ещё не создан. Нажмите «Создать игру» (админ)."
          : "Игра ещё не создана",
      );
      return;
    }
    if (!viewer) {
      onLogin?.();
      return;
    }
    onNavigate(`/${card.slug}`);
  }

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
        {canCreate ? (
          <button type="button" className="solar-btn solar-btn-yellow solar-games-create-btn" onClick={() => onCreateGame?.()}>
            + Создать игру
          </button>
        ) : null}
      </div>
      <p className="solar-how-lead">Две механики промо: полёт дирижабля и квиз-охота по материалам сайта.</p>
      {error ? <p className="solar-wallet-msg is-error">{error}</p> : null}
      <div className="solar-promo-grid solar-games-grid">
        {cards.map((card) => (
          <article key={card.key} className="solar-promo-card">
            <div className="solar-promo-card-media">
              <img src={card.img} alt="" />
            </div>
            <div className="solar-promo-card-body">
              <span className="solar-wallet-card-tag">
                {card.status === "active" ? "Активна" : card.status === "settled" ? "Завершена" : "Скоро"}
              </span>
              <h2>{card.title}</h2>
              <p>{card.detail}</p>
              <button type="button" className="solar-btn solar-btn-yellow" onClick={() => openCard(card)}>
                {card.status === "missing" ? "Пока недоступно" : "Перейти к игре"}
              </button>
            </div>
          </article>
        ))}
      </div>
    </SolarShell>
  );
}
