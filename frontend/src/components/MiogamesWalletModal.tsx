import { useEffect, useState } from "react";
import {
  donateCredits,
  getCredits,
  getCreditsHistory,
  purchaseCredits,
  requestCreditsWithdraw,
  type CreditPack,
  type CreditTransaction,
} from "../api/client";
import { formatLocalDateTime } from "../lib/datetime";
import { formatCreditsAmount, formatWalletDelta, walletHistoryTitle } from "../lib/miogames";

type Panel = "main" | "deposit" | "withdraw" | "donate";

export function MiogamesWalletModal({
  open,
  onClose,
  onBalanceChange,
}: {
  open: boolean;
  onClose: () => void;
  onBalanceChange?: (balance: number) => void;
}) {
  const [panel, setPanel] = useState<Panel>("main");
  const [packs, setPacks] = useState<CreditPack[]>([]);
  const [txs, setTxs] = useState<CreditTransaction[]>([]);
  const [lifetime, setLifetime] = useState(0);
  const [balance, setBalance] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [amount, setAmount] = useState("10");
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setPanel("main");
    setMsg(null);
    setLoading(true);
    let cancelled = false;
    void Promise.all([getCredits(), getCreditsHistory()])
      .then(([credits, history]) => {
        if (cancelled) return;
        setPacks(credits.packs || []);
        setLifetime(Math.max(0, Number(credits.lifetime_credited) || 0));
        setTxs(history.transactions || []);
        if (typeof credits.balance === "number") {
          setBalance(credits.balance);
          onBalanceChange?.(credits.balance);
        }
      })
      .catch(() => {
        if (!cancelled) setMsg("Не удалось загрузить кошелёк");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refresh only when opened
  }, [open]);

  async function refresh() {
    const [credits, history] = await Promise.all([getCredits(), getCreditsHistory()]);
    setPacks(credits.packs || []);
    setLifetime(Math.max(0, Number(credits.lifetime_credited) || 0));
    setTxs(history.transactions || []);
    if (typeof credits.balance === "number") {
      setBalance(credits.balance);
      onBalanceChange?.(credits.balance);
    }
  }

  async function onBuy(packId: string) {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const result = await purchaseCredits(packId);
      setBalance(result.balance);
      onBalanceChange?.(result.balance);
      setMsg(`Зачислено ${result.credited} кр.`);
      await refresh();
      setPanel("main");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Ошибка пополнения");
    } finally {
      setBusy(false);
    }
  }

  async function onDonate() {
    if (busy) return;
    const n = Math.floor(Number(amount));
    if (!Number.isFinite(n) || n < 1) {
      setMsg("Укажите сумму");
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const result = await donateCredits(n);
      setBalance(result.balance);
      onBalanceChange?.(result.balance);
      setMsg(`Спасибо! Отправлено ${result.donated} кр.`);
      await refresh();
      setPanel("main");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Не удалось отправить");
    } finally {
      setBusy(false);
    }
  }

  async function onWithdraw() {
    if (busy) return;
    const n = Math.floor(Number(amount));
    if (!Number.isFinite(n) || n < 1) {
      setMsg("Укажите сумму");
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const result = await requestCreditsWithdraw(n);
      setMsg(result.message);
      await refresh();
      setPanel("main");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Не удалось создать заявку");
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;

  const display = balance == null ? "…" : formatCreditsAmount(balance);

  return (
    <div className="miogames-contest-modal-root" role="dialog" aria-modal="true" aria-label="Кошелёк">
      <button type="button" className="miogames-contest-modal-backdrop" aria-label="Закрыть" onClick={onClose} />
      <div className="miogames-contest-modal miogames-my-games-wallet-modal">
        <div className="miogames-contest-modal-handle" aria-hidden />
        <div className="miogames-sheet-head">
          <h2>Кошелёк</h2>
          <button type="button" className="miogames-sheet-close" aria-label="Закрыть" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="miogames-sheet-body">
          <div className="miogames-wallet-sheet">
            <div className="miogames-wallet-summary">
              <span className="miogames-wallet-summary-label">Общая сумма</span>
              <div className="miogames-wallet-balance">
                <span className="credit-coin-icon is-emoji" aria-hidden>
                  🪙
                </span>
                <strong>{display}</strong>
                <span>кр.</span>
              </div>
              {lifetime > 0 ? (
                <p className="miogames-wallet-meta">Всего получено: {lifetime} кр.</p>
              ) : null}
            </div>
            {msg ? <p className="miogames-wallet-msg">{msg}</p> : null}
            {panel === "deposit" ? (
              <div className="miogames-wallet-panel">
                <button
                  type="button"
                  className="miogames-wallet-back"
                  onClick={() => {
                    setPanel("main");
                    setMsg(null);
                  }}
                >
                  ← Назад
                </button>
                <p className="miogames-wallet-note">Пополнение (демо) — кредиты зачисляются сразу.</p>
                <div className="miogames-wallet-packs">
                  {packs.map((pack) => (
                    <button
                      key={pack.id}
                      type="button"
                      className="miogames-wallet-pack"
                      disabled={busy}
                      onClick={() => void onBuy(pack.id)}
                    >
                      <strong>{pack.label}</strong>
                      <span>{pack.credits} кр.</span>
                      <span>{busy ? "…" : `${pack.price_rub} ₽`}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : panel === "withdraw" ? (
              <div className="miogames-wallet-panel">
                <button
                  type="button"
                  className="miogames-wallet-back"
                  onClick={() => {
                    setPanel("main");
                    setMsg(null);
                  }}
                >
                  ← Назад
                </button>
                <p className="miogames-wallet-note">Заявка на вывод. Обработка вручную.</p>
                <label className="miogames-wallet-field">
                  Сумма
                  <input
                    type="number"
                    min={1}
                    inputMode="numeric"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </label>
                <button
                  type="button"
                  className="miogames-sheet-primary"
                  disabled={busy}
                  onClick={() => void onWithdraw()}
                >
                  {busy ? "…" : "Оставить заявку"}
                </button>
              </div>
            ) : panel === "donate" ? (
              <div className="miogames-wallet-panel">
                <button
                  type="button"
                  className="miogames-wallet-back"
                  onClick={() => {
                    setPanel("main");
                    setMsg(null);
                  }}
                >
                  ← Назад
                </button>
                <p className="miogames-wallet-note">Донат на развитие сервиса.</p>
                <label className="miogames-wallet-field">
                  Сумма
                  <input
                    type="number"
                    min={1}
                    inputMode="numeric"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </label>
                <div className="miogames-wallet-quick-amounts">
                  {[5, 10, 25, 50].map((n) => (
                    <button
                      key={n}
                      type="button"
                      className="miogames-wallet-chip"
                      onClick={() => setAmount(String(n))}
                    >
                      {n}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="miogames-sheet-primary"
                  disabled={busy}
                  onClick={() => void onDonate()}
                >
                  {busy ? "…" : "Отправить"}
                </button>
              </div>
            ) : (
              <>
                <div className="miogames-wallet-actions">
                  <button
                    type="button"
                    className="miogames-sheet-primary"
                    onClick={() => {
                      setMsg(null);
                      setPanel("deposit");
                    }}
                  >
                    Внести
                  </button>
                  <button
                    type="button"
                    className="miogames-sheet-secondary"
                    onClick={() => {
                      setMsg(null);
                      setAmount("10");
                      setPanel("withdraw");
                    }}
                  >
                    Вывести
                  </button>
                </div>
                <button
                  type="button"
                  className="miogames-sheet-ghost"
                  onClick={() => {
                    setMsg(null);
                    setAmount("10");
                    setPanel("donate");
                  }}
                >
                  На развитие сервиса
                </button>
                <div className="miogames-wallet-history">
                  <h3>История</h3>
                  {loading ? (
                    <p className="miogames-wallet-note">Загружаем…</p>
                  ) : txs.length === 0 ? (
                    <p className="miogames-wallet-note">Пока нет операций.</p>
                  ) : (
                    <ul className="miogames-wallet-tx-list">
                      {txs.slice(0, 12).map((tx) => (
                        <li key={tx.id}>
                          <div>
                            <strong>{walletHistoryTitle(tx)}</strong>
                            <span>
                              {formatLocalDateTime(tx.created_at, { year: "numeric" }) ?? tx.created_at}
                            </span>
                          </div>
                          <em className={tx.amount < 0 ? "is-out" : "is-in"}>
                            {formatWalletDelta(tx.amount)}
                          </em>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
