import { useCallback, useEffect, useState } from "react";
import {
  buySolarCoupon,
  getSolarWallet,
  listSolarCouponCatalog,
  type SolarCouponOffer,
  type SolarWalletInfo,
} from "../api/client";
import type { AuthUser } from "../lib/auth";
import { SolarShell } from "../components/SolarShell";
import { formatSolarUsd } from "../lib/solarHost";

type Props = {
  user?: AuthUser | null;
  onNavigate: (to: string) => void;
  onLogin?: () => void;
  onLogout?: () => void;
  onUserChange?: (user: AuthUser | null) => void;
  onOpenGames?: () => void;
};

export function SolarCouponShopPage({
  user,
  onNavigate,
  onLogin,
  onLogout,
  onUserChange,
  onOpenGames,
}: Props) {
  const [offers, setOffers] = useState<SolarCouponOffer[]>([]);
  const [wallet, setWallet] = useState<SolarWalletInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busySku, setBusySku] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [catalog, w] = await Promise.all([listSolarCouponCatalog(), getSolarWallet()]);
      setOffers(catalog);
      setWallet(w);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось загрузить магазин");
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onBuy(offer: SolarCouponOffer) {
    if (!user || busySku) return;
    setBusySku(offer.sku);
    setMsg(null);
    setError(null);
    try {
      const bought = await buySolarCoupon(offer.sku);
      setMsg(`Купон «${bought.title}» куплен · код ${bought.promo_code}`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось купить купон");
    } finally {
      setBusySku(null);
    }
  }

  const credits = wallet?.credits_balance ?? 0;

  return (
    <SolarShell
      user={user}
      activeNav="promo-games"
      onNavigate={onNavigate}
      onLogin={onLogin}
      onLogout={onLogout}
      onUserChange={onUserChange}
      onOpenGames={onOpenGames}
    >
      <button type="button" className="solar-back-link" onClick={() => onNavigate("/promo/games")}>
        ← К играм
      </button>
      <div className="solar-games-title-row">
        <h1 className="solar-page-title">Магазин купонов</h1>
      </div>

      {!user ? (
        <>
          <p className="solar-how-lead">Войдите, чтобы покупать купоны за бонусные доллары из игр.</p>
          <button type="button" className="solar-btn solar-btn-yellow" onClick={onLogin}>
            Войти
          </button>
        </>
      ) : (
        <>
          <p className="solar-coupon-balance">
            На счёте: <strong>{loading ? "…" : formatSolarUsd(credits)}</strong>
            <button type="button" className="solar-text-link" onClick={() => onNavigate("/wallet")}>
              Бонусный счёт
            </button>
          </p>
          {error ? <p className="solar-wallet-msg is-error">{error}</p> : null}
          {msg ? <p className="solar-wallet-msg">{msg}</p> : null}

          <div className="solar-coupon-grid">
            {offers.map((offer) => {
              const canBuy = credits >= offer.cost_credits;
              return (
                <article key={offer.sku} className="solar-coupon-card">
                  <div className="solar-coupon-face">
                    <strong>{offer.face_value_usd} $</strong>
                    <span>номинал</span>
                  </div>
                  <h2>{offer.title}</h2>
                  <p>{offer.blurb}</p>
                  <p className="solar-coupon-price">
                    Цена: <strong>{formatSolarUsd(offer.cost_credits)}</strong>
                  </p>
                  <button
                    type="button"
                    className="solar-btn solar-btn-yellow"
                    disabled={Boolean(busySku) || !canBuy}
                    onClick={() => void onBuy(offer)}
                  >
                    {busySku === offer.sku ? "Покупаем…" : canBuy ? "Купить" : "Не хватает $"}
                  </button>
                </article>
              );
            })}
          </div>
          {!loading && offers.length === 0 ? <div className="solar-empty">Магазин пока пуст.</div> : null}
        </>
      )}
    </SolarShell>
  );
}
