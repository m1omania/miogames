import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  ApiError,
  createTelegramLink,
  getCredits,
  getTelegramStatus,
  linkEmailAccount,
  logout,
  unlinkTelegram,
  type CreditsInfo,
  type TelegramStatus,
} from "../api/client";
import { type AuthUser } from "../lib/auth";
import { UserAvatar } from "../components/UserAvatar";
import { formatCreditsAmount, TG_MINIAPP_URL } from "../lib/miogames";
import { isMiogamesWebBrowser } from "../lib/telegramAuth";

function isPlaceholderEmail(email: string | undefined | null): boolean {
  const value = (email || "").trim().toLowerCase();
  return value.endsWith("@telegram.local") || value.endsWith("@miogames.local");
}

export type MiogamesProfilePanelProps = {
  user: AuthUser | null;
  /** Close sheet / dismiss. */
  onClose?: () => void;
  /** Back to play (closes sheet). */
  onPlay?: () => void;
  onLogout?: () => void;
  onUserChange?: (user: AuthUser) => void;
  /** Ask parent to open login. */
  onRequestLogin?: () => void;
};

/** Profile body for the contest bottom sheet (not a standalone page). */
export function MiogamesProfilePanel({
  user,
  onClose,
  onPlay,
  onLogout,
  onUserChange,
  onRequestLogin,
}: MiogamesProfilePanelProps) {
  const [info, setInfo] = useState<CreditsInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [tg, setTg] = useState<TelegramStatus | null>(null);
  const [deepLink, setDeepLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailHint, setEmailHint] = useState<string | null>(null);
  const pollRef = useRef<number | null>(null);

  const needsEmail = Boolean(user && (!user.has_real_email || isPlaceholderEmail(user.email)));
  const tgOn = Boolean(tg?.linked);

  const loadTg = useCallback(async () => {
    try {
      const status = await getTelegramStatus();
      setTg(status);
      if (status.linked) setDeepLink(null);
      return status;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Ошибка Telegram");
      return null;
    }
  }, []);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      setInfo(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void getCredits()
      .then((data) => {
        if (!cancelled) {
          setInfo(data);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    void loadTg();
    return () => {
      cancelled = true;
    };
  }, [user, loadTg]);

  useEffect(() => {
    return () => {
      if (pollRef.current != null) window.clearInterval(pollRef.current);
    };
  }, []);

  function stopPolling() {
    if (pollRef.current != null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }

  function startPolling() {
    stopPolling();
    pollRef.current = window.setInterval(() => {
      void loadTg().then((status) => {
        if (status?.linked) stopPolling();
      });
    }, 2000);
  }

  async function handleLogout() {
    try {
      await logout();
      onLogout?.();
      onClose?.();
    } catch {
      // ignore
    }
  }

  async function onToggleTelegram(next: boolean) {
    setBusy(true);
    setError(null);
    try {
      if (next) {
        if (tg?.linked) {
          setBusy(false);
          return;
        }
        const link = await createTelegramLink();
        setDeepLink(link.deep_link);
        window.open(link.deep_link, "_blank", "noopener,noreferrer");
        await loadTg();
        startPolling();
      } else {
        stopPolling();
        setDeepLink(null);
        const status = await unlinkTelegram();
        setTg(status);
        if (user) {
          onUserChange?.({
            ...user,
            telegram_linked: false,
            telegram_username: null,
          });
        }
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Не удалось изменить Telegram");
    } finally {
      setBusy(false);
    }
  }

  async function onLinkEmail(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setEmailHint(null);
    try {
      const result = await linkEmailAccount({ email, password });
      onUserChange?.(result.user);
      setPassword("");
      setEmailHint(
        result.merged
          ? "Аккаунты объединены: Telegram и почта теперь в одном профиле."
          : "Почта привязана — можно входить и через email.",
      );
      await loadTg();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Не удалось привязать почту");
    } finally {
      setBusy(false);
    }
  }

  if (!user) {
    return (
      <div className="miogames-profile-panel">
        <p className="miogames-wallet-note">Войдите, чтобы увидеть профиль и баланс.</p>
        {isMiogamesWebBrowser() ? (
          <>
            <button
              type="button"
              className="miogames-sheet-primary"
              onClick={() => onRequestLogin?.()}
            >
              Войти
            </button>
            <p className="miogames-wallet-note" style={{ marginTop: 12 }}>
              <a href="/login" className="miogames-board-link">
                Страница авторизации
              </a>
              {" · "}
              <a href={TG_MINIAPP_URL} className="miogames-board-link" target="_blank" rel="noopener noreferrer">
                Открыть в Telegram
              </a>
            </p>
          </>
        ) : (
          <p className="miogames-wallet-note">
            В Telegram вход автоматический. Перезапустите игру из бота, если профиль не подтянулся.
          </p>
        )}
      </div>
    );
  }

  const shownEmail = needsEmail ? null : user.email;
  const tgLabel = tg?.username ? `@${tg.username}` : tgOn ? "привязан" : "не привязан";

  return (
    <div className="miogames-profile-panel">
      <div className="profile-card miogames-profile-card">
        <div className="profile-avatar-section">
          <UserAvatar user={user} size={72} className="watches-user-avatar" />
          <div className="profile-user-info">
            <h2 className="profile-display-name">{user.display_name}</h2>
            {shownEmail ? <p className="product-muted">{shownEmail}</p> : null}
          </div>
        </div>

        {loading ? (
          <p className="product-muted">Загружаем баланс…</p>
        ) : info ? (
          <div className="profile-balance-section">
            <div className="balance-card">
              <div className="balance-label">Баланс</div>
              <div className="balance-amount">{formatCreditsAmount(info.balance)} кр.</div>
            </div>
            {info.lifetime_credited != null ? (
              <div className="balance-card">
                <div className="balance-label">Заработано</div>
                <div className="balance-amount">
                  {formatCreditsAmount(info.lifetime_credited)} кр.
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="profile-actions">
          {onPlay ? (
            <button
              type="button"
              className="profile-action-button"
              onClick={() => {
                onPlay();
              }}
            >
              Играть
            </button>
          ) : null}
          {isMiogamesWebBrowser() ? (
            <button
              type="button"
              className="profile-action-button profile-logout-button"
              onClick={() => void handleLogout()}
            >
              Выйти
            </button>
          ) : null}
        </div>
      </div>

      <section className="profile-notify" data-testid="profile-settings">
        <h2>Настройки</h2>
        {error ? <p className="credits-error">{error}</p> : null}
        {emailHint ? <p className="product-muted">{emailHint}</p> : null}

        <div className="notify-row">
          <div>
            <span>Telegram</span>
            <p className="product-muted" style={{ margin: "4px 0 0" }}>
              {tg == null ? "…" : tgLabel}
            </p>
          </div>
          <label className="switch">
            <input
              type="checkbox"
              role="switch"
              data-testid="profile-telegram-switch"
              checked={tgOn}
              disabled={busy || tg == null}
              onChange={(e) => void onToggleTelegram(e.target.checked)}
            />
            <span className="switch-slider" />
          </label>
        </div>

        {!tgOn && deepLink ? (
          <a
            className="link-button"
            href={deepLink}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="telegram-open-bot"
          >
            Открыть бота для привязки
          </a>
        ) : null}

        {needsEmail ? (
          <form className="profile-link-email" onSubmit={(e) => void onLinkEmail(e)}>
            <p className="product-muted" style={{ margin: "12px 0 8px" }}>
              Привяжите почту, чтобы входить и через email. Если аккаунт с этой почтой уже есть —
              введите его пароль, и мы объединим профили.
            </p>
            <label className="profile-field">
              <span>Email</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                data-testid="profile-link-email"
                disabled={busy}
              />
            </label>
            <label className="profile-field">
              <span>Пароль</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
                autoComplete="new-password"
                data-testid="profile-link-password"
                disabled={busy}
              />
            </label>
            <button
              type="submit"
              className="profile-action-button"
              disabled={busy || !email.trim() || password.length < 6}
              data-testid="profile-link-email-submit"
            >
              {busy ? "…" : "Привязать почту"}
            </button>
          </form>
        ) : (
          <div className="notify-row">
            <div>
              <span>Почта</span>
              <p className="product-muted" style={{ margin: "4px 0 0" }}>
                {user.email}
              </p>
            </div>
            <span className="profile-linked-badge">привязана</span>
          </div>
        )}
      </section>
    </div>
  );
}
