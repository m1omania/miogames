import { useCallback, useEffect, useState } from "react";
import {
  getCreditsHistory,
  getSolarIntegration,
  getSolarWallet,
  grantSolarReward,
  listSolarRules,
  startSolarOAuth,
  type CreditTransaction,
  type SolarPromoRule,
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
  const [txs, setTxs] = useState<CreditTransaction[]>([]);
  const [rules, setRules] = useState<SolarPromoRule[]>([]);
  const [linked, setLinked] = useState(false);
  const [solarMode, setSolarMode] = useState("mock");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [promoMsg, setPromoMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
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
      const [w, history, integration] = await Promise.all([
        getSolarWallet(),
        getCreditsHistory(),
        getSolarIntegration(),
      ]);
      setWallet(w);
      setTxs(history.transactions || []);
      setLinked(Boolean(integration.linked || w.solar_player_uid));
      setSolarMode(integration.mode || "mock");
      try {
        setRules(await listSolarRules());
      } catch {
        setRules([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось загрузить кошелёк");
    } finally {
      setLoading(false);
    }
  }, [user]);

  async function onLinkSolar(pendingRule?: string) {
    setBusy(true);
    setPromoMsg(null);
    try {
      if (pendingRule) {
        sessionStorage.setItem("solar.pending_rule", pendingRule);
      } else {
        sessionStorage.removeItem("solar.pending_rule");
      }
      const { authorize_url } = await startSolarOAuth();
      window.location.href = authorize_url;
    } catch (err) {
      setPromoMsg(err instanceof Error ? err.message : "Не удалось начать Solar SSO");
      setBusy(false);
    }
  }

  async function onBuyPromo(ruleCode: string) {
    setBusy(true);
    setPromoMsg(null);
    try {
      if (!linked) {
        setPromoMsg("Сначала привяжем Solar — после входа промокод купится автоматически");
        await onLinkSolar(ruleCode);
        return;
      }
      const res = await grantSolarReward(ruleCode);
      setPromoMsg(
        res.promo_code
          ? `Промокод: ${res.promo_code} (${res.status})`
          : `Заявка ${res.grant_id}: ${res.status}`,
      );
      await load();
    } catch (err) {
      setPromoMsg(err instanceof Error ? err.message : "Не удалось выдать промокод");
    } finally {
      setBusy(false);
    }
  }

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
            Баллы из игры отображаются здесь сразу. Курс: {rate} б. = 1,00 $
          </p>
          <p className="solar-wallet-bonus-points">
            Баллы из игры: {loading ? "…" : credits.toLocaleString("ru-RU")}
          </p>
          <p className="solar-wallet-bonus-note">
            {linked
              ? `Solar привязан · ${solarMode}`
              : `Solar привяжется при покупке промокода · ${solarMode}`}
          </p>
          <div className="solar-wallet-promo-list">
            {rules.length === 0 ? (
              <p className="solar-wallet-hint">Нет доступных промо-правил</p>
            ) : (
              rules.map((r) => (
                <button
                  key={r.rule_code}
                  type="button"
                  className="solar-btn solar-btn-blue"
                  disabled={busy}
                  onClick={() => void onBuyPromo(r.rule_code)}
                >
                  {linked ? `Купить: ${r.title}` : `Получить: ${r.title}`}
                </button>
              ))
            )}
          </div>
          {!linked ? (
            <button
              type="button"
              className="solar-text-link solar-wallet-link"
              onClick={() => void onLinkSolar()}
              disabled={busy}
            >
              Привязать Solar без покупки
            </button>
          ) : null}
          {promoMsg ? <p className="solar-wallet-msg">{promoMsg}</p> : null}
          {error ? <p className="solar-wallet-msg is-error">{error}</p> : null}
        </div>
        <div className="solar-wallet-bonus-side">
          <p>Всего промокодов: {wallet?.promo_codes_count ?? 0}</p>
          <button type="button" className="solar-btn solar-btn-blue" disabled>
            Мои промокоды
          </button>
        </div>
      </section>

      <section className="solar-wallet-tx" aria-label="Транзакции">
        <h2>Транзакции</h2>
        <div className="solar-wallet-tx-head">
          <span className="solar-wallet-card-tag">Движение по счетам</span>
        </div>
        <div className="solar-wallet-tx-filters">
          <div className="solar-wallet-filter">
            <span>Текущий месяц*</span>
            <strong>01.11.2026 — 17.11.2026</strong>
          </div>
          <div className="solar-wallet-filter">
            <span>Основание</span>
            <strong>Все</strong>
          </div>
          <div className="solar-wallet-filter">
            <span>Счёт</span>
            <strong>Все счета</strong>
          </div>
          <div className="solar-wallet-tx-icons">
            <img src="/solar/wallet/search.svg" alt="" width={20} height={20} />
            <img src="/solar/wallet/download.svg" alt="" width={20} height={20} />
          </div>
        </div>

        {txs.length === 0 ? (
          <div className="solar-wallet-empty">
            <img src="/solar/wallet/empty.png" alt="" width={120} height={120} />
            <h3>Пока здесь пусто</h3>
            <p>Пополните счёт или выведите баллы из игры — операции появятся здесь.</p>
          </div>
        ) : (
          <ul className="solar-wallet-tx-list">
            {txs.slice(0, 20).map((tx) => (
              <li key={tx.id}>
                <div>
                  <strong>{tx.reason_label || tx.reason}</strong>
                  <span>{new Date(tx.created_at).toLocaleString("ru-RU")}</span>
                </div>
                <em className={tx.amount >= 0 ? "is-plus" : "is-minus"}>
                  {tx.amount > 0 ? "+" : ""}
                  {tx.amount} б.
                </em>
              </li>
            ))}
          </ul>
        )}
      </section>
    </SolarShell>
  );
}
