import { useCallback, useEffect, useState } from "react";
import {
  getCreditsHistory,
  getSolarWallet,
  listMySolarCoupons,
  type CreditTransaction,
  type SolarCoupon,
  type SolarWalletInfo,
} from "../api/client";
import type { AuthUser } from "../lib/auth";
import { SolarShell } from "../components/SolarShell";

type Props = {
  user?: AuthUser | null;
  onNavigate: (to: string) => void;
  onLogin?: () => void;
  onLogout?: () => void;
  onUserChange?: (user: AuthUser | null) => void;
  onOpenGames?: () => void;
};

function formatMoney(n: number): string {
  return n.toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function pad2(n: number) {
  return String(Math.max(0, n)).padStart(2, "0");
}

function useCountdown(endsAt: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const left = Math.max(0, endsAt - now);
  const sec = Math.floor(left / 1000);
  return {
    days: Math.floor(sec / 86400),
    hours: Math.floor((sec % 86400) / 3600),
    minutes: Math.floor((sec % 3600) / 60),
  };
}

const PROMO_ENDS = Date.UTC(2026, 11, 1, 12, 0, 0);

export function SolarWalletPage({ user, onNavigate, onLogin, onLogout, onUserChange, onOpenGames }: Props) {
  const [wallet, setWallet] = useState<SolarWalletInfo | null>(null);
  const [coupons, setCoupons] = useState<SolarCoupon[]>([]);
  const [txs, setTxs] = useState<CreditTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [supportAmount, setSupportAmount] = useState("0");
  const countdown = useCountdown(PROMO_ENDS);

  const load = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [w, history, mine] = await Promise.all([
        getSolarWallet(),
        getCreditsHistory(),
        listMySolarCoupons(),
      ]);
      setWallet(w);
      setTxs(history.transactions || []);
      setCoupons(mine);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось загрузить кошелёк");
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const credits = wallet?.credits_balance ?? 0;
  const bonusUsd = wallet?.bonus_usd ?? 0;
  const rate = wallet?.credits_per_dollar ?? 100;
  const supportTotal = Math.max(0, Number(supportAmount) || 0);

  if (!user) {
    return (
      <SolarShell
        user={user}
        activeNav="wallet"
        onNavigate={onNavigate}
        onLogin={onLogin}
        onLogout={onLogout}
        onUserChange={onUserChange}
        onOpenGames={onOpenGames}
      >
        <h1 className="solar-page-title">Кошелёк</h1>
        <p className="solar-how-lead">Войдите, чтобы видеть бонусный счёт с баллами из игры.</p>
        <button type="button" className="solar-btn solar-btn-yellow" onClick={onLogin}>
          Войти
        </button>
      </SolarShell>
    );
  }

  return (
    <SolarShell
      user={user}
      activeNav="wallet"
      onNavigate={onNavigate}
      onLogin={onLogin}
      onLogout={onLogout}
      onUserChange={onUserChange}
      onOpenGames={onOpenGames}
    >
      <section className="solar-wallet-promo" aria-label="Промо">
        <div className="solar-wallet-promo-timer">
          Осталось {pad2(countdown.days)}д : {pad2(countdown.hours)}ч : {pad2(countdown.minutes)}м
        </div>
        <div className="solar-wallet-promo-body">
          <div>
            <h2>
              Получайте бонус 500 $ за каждые 5&nbsp;000 $ инвестиций в «Дирижабли нового поколения»
            </h2>
            <button type="button" className="solar-btn solar-btn-green">
              Инвестировать
            </button>
          </div>
          <img src="/solar/wallet/promo-banner.png" alt="" width={136} height={136} />
        </div>
      </section>

      <section className="solar-wallet-progress" aria-label="Ваш прогресс">
        <h2>Ваш прогресс</h2>
        <div className="solar-wallet-stats">
          {[
            { label: "Личных инвестиций", value: "0 $" },
            { label: "Привлечено инвестиций", value: "0 $" },
            { label: "Получено", value: "0 $" },
            { label: "До следующего вознаграждения", value: "5 000 $" },
          ].map((s) => (
            <div key={s.label} className="solar-wallet-stat">
              <span>{s.label}</span>
              <strong>{s.value}</strong>
            </div>
          ))}
        </div>
      </section>

      <section className="solar-wallet-refill" aria-label="Пополнение">
        <div className="solar-wallet-refill-copy">
          <img src="/solar/wallet/wallet-icon.png" alt="" width={48} height={46} />
          <div>
            <h3>Пополните счёт</h3>
            <p>
              Более 88 000 человек уже инвестировали в проекты SOLARGROUP. Станьте частью сообщества!
            </p>
          </div>
        </div>
        <button type="button" className="solar-btn solar-btn-yellow">
          Пополнить
        </button>
      </section>

      <section className="solar-wallet-accounts" aria-label="Счета">
        <article className="solar-wallet-card">
          <h3>Поддержать проект</h3>
          <label className="solar-wallet-field">
            <span>Сумма</span>
            <div className="solar-wallet-input-row">
              <input
                type="number"
                min={0}
                value={supportAmount}
                onChange={(e) => setSupportAmount(e.target.value)}
              />
              <span>$</span>
            </div>
          </label>
          <p className="solar-wallet-hint">1 $ = 1 $</p>
          <div className="solar-wallet-total">
            <span>Итого</span>
            <strong>{formatMoney(supportTotal)} $</strong>
          </div>
          <button type="button" className="solar-btn solar-btn-yellow solar-btn-block" disabled>
            Купить
          </button>
          <button type="button" className="solar-btn solar-btn-blue solar-btn-block" disabled>
            Получить скидку
          </button>
        </article>

        <article className="solar-wallet-card">
          <div className="solar-wallet-card-tag">Основной счёт</div>
          <p className="solar-wallet-balance">
            {formatMoney(0)} <span>$</span>
          </p>
          <p className="solar-wallet-fx">83 $ | 92 € | 110 £</p>
          <button type="button" className="solar-btn solar-btn-yellow solar-btn-block" disabled>
            Пополнить счёт
          </button>
          <button type="button" className="solar-text-link solar-wallet-link" disabled>
            Перевести средства
          </button>
        </article>

        <article className="solar-wallet-card">
          <div className="solar-wallet-card-tag">Партнёрский счёт</div>
          <p className="solar-wallet-balance">
            {formatMoney(0)} <span>$</span>
          </p>
          <button type="button" className="solar-btn solar-btn-blue-soft solar-btn-block" disabled>
            Вывести средства
          </button>
          <button type="button" className="solar-text-link solar-wallet-link" disabled>
            Перевести средства
          </button>
        </article>
      </section>

      <section className="solar-wallet-bonus" aria-label="Бонусный счёт">
        <div className="solar-wallet-bonus-main">
          <div className="solar-wallet-card-tag">
            Бонусный счёт
            <img src="/solar/wallet/info.svg" alt="" width={16} height={16} />
          </div>
          <p className="solar-wallet-balance">
            {loading ? "…" : formatMoney(bonusUsd)} <span>$</span>
          </p>
          <p className="solar-wallet-bonus-note">
            Баллы из игр. Курс: {rate} б. = 1,00 $. Купоны покупаются в магазине.
          </p>
          <p className="solar-wallet-bonus-points">
            Баллы: {loading ? "…" : credits.toLocaleString("ru-RU")}
          </p>
          <button
            type="button"
            className="solar-btn solar-btn-yellow"
            onClick={() => onNavigate("/promo/games/shop")}
          >
            Открыть магазин купонов
          </button>
          {error ? <p className="solar-wallet-msg is-error">{error}</p> : null}

          <div className="solar-wallet-coupons">
            <h3>Мои купоны</h3>
            {loading ? <p className="solar-wallet-hint">Загрузка…</p> : null}
            {!loading && coupons.length === 0 ? (
              <p className="solar-wallet-hint">Пока нет купленных купонов.</p>
            ) : null}
            <ul className="solar-wallet-coupon-list">
              {coupons.map((c) => (
                <li key={c.id}>
                  <div>
                    <strong>{c.title}</strong>
                    <span>{c.face_value_usd.toLocaleString("ru-RU")} $</span>
                  </div>
                  <code>{c.promo_code}</code>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="solar-wallet-bonus-side">
          <p>Купонов: {coupons.length}</p>
        </div>
      </section>

      <section className="solar-wallet-tx" aria-label="Транзакции">
        <h2>Транзакции</h2>
        <div className="solar-wallet-tx-head">
          <span className="solar-wallet-card-tag">Движение по счетам</span>
        </div>
        <div className="solar-wallet-tx-filters">
          <button type="button" className="is-active" disabled>
            Все
          </button>
        </div>
        <div className="solar-wallet-tx-list">
          {txs.length === 0 ? (
            <p className="solar-wallet-hint">Пока нет операций</p>
          ) : (
            txs.slice(0, 20).map((tx) => (
              <div key={tx.id} className="solar-wallet-tx-row">
                <div>
                  <strong>{tx.reason_label || tx.reason}</strong>
                  <span>{tx.note || ""}</span>
                </div>
                <strong className={tx.amount >= 0 ? "is-plus" : "is-minus"}>
                  {tx.amount >= 0 ? "+" : ""}
                  {tx.amount}
                </strong>
              </div>
            ))
          )}
        </div>
      </section>
    </SolarShell>
  );
}
