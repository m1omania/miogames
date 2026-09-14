import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ApiError,
  fetchTelegramBotUsername,
  login,
  loginTelegramWebApp,
  loginTelegramWidget,
  pollTelegramLogin,
  register,
  startTelegramLogin,
} from "../api/client";
import type { AuthUser } from "../lib/auth";
import {
  armTelegramFullscreenOnGesture,
  getTelegramWebApp,
  loadTelegramWebAppScript,
  maximizeTelegramViewportSoon,
  mightBeTelegramMiniApp,
} from "../lib/telegram";
import { ErrorMessage } from "./ErrorMessage";

type AuthMethod = "email" | "telegram";
type EmailMode = "login" | "register";

declare global {
  interface Window {
    onSkachuhaTelegramAuth?: (user: Record<string, string | number>) => void;
  }
}

const POLL_MS = 2000;
const POLL_MAX_MS = 10 * 60 * 1000;
const TG_LOGIN_STORAGE_KEY = "skachuha_tg_login";

type StoredTgLogin = {
  code: string;
  deep_link: string;
  started_at: number;
};

function readStoredTgLogin(): StoredTgLogin | null {
  try {
    const raw = sessionStorage.getItem(TG_LOGIN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredTgLogin;
    if (!parsed?.code || !parsed.started_at) return null;
    if (Date.now() - parsed.started_at > POLL_MAX_MS) {
      sessionStorage.removeItem(TG_LOGIN_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeStoredTgLogin(value: StoredTgLogin | null) {
  try {
    if (!value) sessionStorage.removeItem(TG_LOGIN_STORAGE_KEY);
    else sessionStorage.setItem(TG_LOGIN_STORAGE_KEY, JSON.stringify(value));
  } catch {
    /* private mode */
  }
}

function EmailIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden fill="none">
      <path
        d="M4 6.5h16A1.5 1.5 0 0 1 21.5 8v8a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 16V8A1.5 1.5 0 0 1 4 6.5Z"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <path
        d="m3.5 8 8.5 6 8.5-6"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function TelegramIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden fill="currentColor">
      <path d="M21.8 4.3c.3-.1.6 0 .7.3.1.2.1.5 0 .7L18 19.2c-.1.3-.4.5-.7.5-.2 0-.3 0-.5-.1l-5.2-2-2.5 2.4c-.2.2-.5.3-.8.1-.2-.1-.3-.4-.3-.6v-3.5L19.2 6.4 7.4 14.6l-3.8-1.5c-.4-.1-.6-.5-.5-.9.1-.2.2-.4.4-.5L21.8 4.3Z" />
    </svg>
  );
}

export function AuthForm({
  onAuthenticated,
  compact = false,
  initialMode = "login",
  initialMethod = "email",
  title = "Авторизация",
  subtitle = "Выберите способ входа",
}: {
  onAuthenticated: (user: AuthUser) => void;
  compact?: boolean;
  initialMode?: EmailMode;
  initialMethod?: AuthMethod;
  title?: string;
  subtitle?: string;
}) {
  const [method, setMethod] = useState<AuthMethod>(initialMethod);
  const [emailMode, setEmailMode] = useState<EmailMode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [tgWaiting, setTgWaiting] = useState(false);
  const [tgDeepLink, setTgDeepLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [miniApp, setMiniApp] = useState(() => mightBeTelegramMiniApp());
  const widgetRef = useRef<HTMLDivElement | null>(null);
  const onAuthenticatedRef = useRef(onAuthenticated);
  onAuthenticatedRef.current = onAuthenticated;
  const pollStopRef = useRef<(() => void) | null>(null);
  const pollCodeRef = useRef<string | null>(null);
  const pollStartedAtRef = useRef<number>(0);
  const pollInFlightRef = useRef(false);

  useEffect(() => {
    setEmailMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    return () => {
      pollStopRef.current?.();
      pollStopRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mightBeTelegramMiniApp()) return;
    let cancelled = false;
    void loadTelegramWebAppScript().then(async (wa) => {
      if (cancelled) return;
      if (wa) {
        maximizeTelegramViewportSoon(wa);
        armTelegramFullscreenOnGesture(wa);
      }
      const hasInit = Boolean(wa?.initData);
      setMiniApp(hasInit);
      if (!hasInit || !wa?.initData) return;
      setMethod("telegram");
      setSaving(true);
      setError(null);
      try {
        const result = await loginTelegramWebApp(wa.initData);
        if (!cancelled) onAuthenticatedRef.current(result.user);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof ApiError ? err.message : "Не удалось войти через Telegram",
          );
        }
      } finally {
        if (!cancelled) setSaving(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (method !== "telegram" || miniApp || tgWaiting) return;
    const host = widgetRef.current;
    if (!host) return;

    let botUsername = "miogames_bot";
    let cancelled = false;

    void (async () => {
      try {
        botUsername = await fetchTelegramBotUsername();
      } catch {
        /* keep default */
      }
      if (cancelled || !widgetRef.current) return;

      const el = widgetRef.current;
      el.innerHTML = "";
      window.onSkachuhaTelegramAuth = (user) => {
        void (async () => {
          setError(null);
          setSaving(true);
          try {
            const result = await loginTelegramWidget(user);
            onAuthenticatedRef.current(result.user);
          } catch (err) {
            setError(
              err instanceof ApiError ? err.message : "Не удалось войти через Telegram",
            );
          } finally {
            setSaving(false);
          }
        })();
      };

      const script = document.createElement("script");
      script.async = true;
      script.src = "https://telegram.org/js/telegram-widget.js?22";
      script.setAttribute("data-telegram-login", botUsername);
      script.setAttribute("data-size", compact ? "medium" : "large");
      script.setAttribute("data-radius", "8");
      script.setAttribute("data-request-access", "write");
      script.setAttribute("data-userpic", "false");
      script.setAttribute("data-lang", "ru");
      script.setAttribute("data-onauth", "onSkachuhaTelegramAuth(user)");
      el.appendChild(script);
    })();

    return () => {
      cancelled = true;
      delete window.onSkachuhaTelegramAuth;
      if (widgetRef.current) widgetRef.current.innerHTML = "";
    };
  }, [method, miniApp, tgWaiting, compact]);

  function stopTelegramPoll() {
    pollStopRef.current?.();
    pollStopRef.current = null;
    pollCodeRef.current = null;
    pollInFlightRef.current = false;
    setTgWaiting(false);
  }

  async function pollOnce(code: string): Promise<"pending" | "ready" | "error"> {
    if (pollInFlightRef.current) return "pending";
    pollInFlightRef.current = true;
    try {
      const polled = await pollTelegramLogin(code);
      if (polled.status === "ready" && polled.user) {
        writeStoredTgLogin(null);
        stopTelegramPoll();
        setTgDeepLink(null);
        onAuthenticatedRef.current(polled.user);
        return "ready";
      }
      return "pending";
    } catch (err) {
      stopTelegramPoll();
      writeStoredTgLogin(null);
      setTgDeepLink(null);
      setError(
        err instanceof ApiError ? err.message : "Не удалось проверить вход через Telegram",
      );
      return "error";
    } finally {
      pollInFlightRef.current = false;
    }
  }

  function startPollingLoop(code: string, deepLink: string, startedAt: number) {
    pollStopRef.current?.();
    pollCodeRef.current = code;
    pollStartedAtRef.current = startedAt;
    writeStoredTgLogin({ code, deep_link: deepLink, started_at: startedAt });
    setTgDeepLink(deepLink);
    setTgWaiting(true);

    let cancelled = false;
    pollStopRef.current = () => {
      cancelled = true;
    };

    const tick = async () => {
      if (cancelled) return;
      if (Date.now() - pollStartedAtRef.current >= POLL_MAX_MS) {
        stopTelegramPoll();
        writeStoredTgLogin(null);
        setTgDeepLink(null);
        setError("Время ожидания истекло. Попробуйте ещё раз.");
        return;
      }
      // Skip while tab is hidden — mobile browsers freeze timers anyway.
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        window.setTimeout(() => void tick(), POLL_MS);
        return;
      }
      const status = await pollOnce(code);
      if (cancelled || status === "ready" || status === "error") return;
      window.setTimeout(() => void tick(), POLL_MS);
    };

    void tick();
  }

  function resumeStoredTelegramLogin() {
    const stored = readStoredTgLogin();
    if (!stored) return;
    setMethod("telegram");
    setError(null);
    startPollingLoop(stored.code, stored.deep_link, stored.started_at);
  }

  useEffect(() => {
    resumeStoredTelegramLogin();

    function onVisible() {
      if (document.visibilityState !== "visible") return;
      const code = pollCodeRef.current || readStoredTgLogin()?.code;
      if (!code) return;
      if (!pollCodeRef.current) {
        resumeStoredTelegramLogin();
        return;
      }
      void pollOnce(code);
    }

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onVisible);
      window.removeEventListener("focus", onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only resume
  }, []);

  async function onTelegramDeepLinkLogin() {
    setError(null);
    setSaving(true);
    stopTelegramPoll();
    writeStoredTgLogin(null);
    try {
      const started = await startTelegramLogin();
      window.open(started.deep_link, "_blank", "noopener,noreferrer");
      setSaving(false);
      startPollingLoop(started.code, started.deep_link, Date.now());
    } catch (err) {
      setSaving(false);
      setTgWaiting(false);
      setError(err instanceof ApiError ? err.message : "Не удалось начать вход через Telegram");
    }
  }

  async function onTelegramContinue() {
    const code = pollCodeRef.current || readStoredTgLogin()?.code;
    if (!code) {
      setError("Сессия входа не найдена. Нажмите «Войти через Telegram» ещё раз.");
      return;
    }
    setError(null);
    setSaving(true);
    const status = await pollOnce(code);
    setSaving(false);
    if (status === "pending") {
      setError("Telegram ещё не подтвердил вход. Нажмите Start в боте и попробуйте снова.");
      setTgWaiting(true);
    }
  }

  async function onTelegramMiniAppLogin() {
    setError(null);
    setSaving(true);
    try {
      const wa = (await loadTelegramWebAppScript()) ?? getTelegramWebApp();
      if (!wa?.initData) {
        setError("Не удалось получить данные Telegram. Откройте сайт из Mini App.");
        return;
      }
      const result = await loginTelegramWebApp(wa.initData);
      onAuthenticated(result.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Не удалось войти через Telegram");
    } finally {
      setSaving(false);
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const result =
        emailMode === "register"
          ? await register({ email, password })
          : await login({ email, password });
      onAuthenticated(result.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Не удалось войти");
    } finally {
      setSaving(false);
    }
  }

  function selectMethod(next: AuthMethod) {
    if (next === method) return;
    stopTelegramPoll();
    setTgDeepLink(null);
    setError(null);
    setMethod(next);
  }

  const heading =
    method === "email" && emailMode === "register" ? "Создать аккаунт" : title;
  const headingSubtitle =
    method === "email" && emailMode === "register"
      ? "Заполните данные для регистрации"
      : subtitle;

  return (
    <div className={compact ? "auth-form-panel" : "auth-card"} data-testid="auth-form">
      <header className="auth-form-header">
        {!compact ? (
          <img
            className="auth-brand-logo"
            src="/mio-games-logo.png"
            alt="Miogames"
            width={96}
            height={86}
            draggable={false}
          />
        ) : null}
        <h1>{heading}</h1>
        <p className="auth-form-subtitle">{headingSubtitle}</p>
      </header>

      <div className="auth-method-switch" role="tablist" aria-label="Способ входа">
        <button
          type="button"
          role="tab"
          aria-selected={method === "email"}
          className={method === "email" ? "auth-method active" : "auth-method"}
          data-testid="auth-method-email"
          onClick={() => selectMethod("email")}
        >
          <EmailIcon />
          <span>Email</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={method === "telegram"}
          className={method === "telegram" ? "auth-method active auth-method-tg" : "auth-method"}
          data-testid="auth-method-telegram"
          onClick={() => selectMethod("telegram")}
        >
          <TelegramIcon />
          <span>Telegram</span>
        </button>
      </div>

      <div className="auth-method-body">
        {method === "telegram" ? (
          <div className="auth-telegram-pane" data-testid="auth-telegram">
            {tgWaiting || saving ? (
              <div className="auth-loading-dots" aria-live="polite" aria-label="Загрузка">
                <span />
                <span />
                <span />
              </div>
            ) : miniApp ? (
              <button
                type="button"
                className="primary-button auth-telegram-btn"
                data-testid="auth-telegram-mini-button"
                onClick={() => void onTelegramMiniAppLogin()}
              >
                Войти через Telegram
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="primary-button auth-telegram-btn"
                  data-testid="auth-telegram-button"
                  onClick={() => void onTelegramDeepLinkLogin()}
                >
                  Войти через Telegram
                </button>
                <p className="auth-tg-hint product-muted">
                  Может потребоваться VPN
                </p>
                <div
                  className="auth-telegram-widget"
                  data-testid="auth-telegram-widget"
                  ref={widgetRef}
                />
              </>
            )}
            {tgWaiting && tgDeepLink ? (
              <div className="auth-tg-waiting-hint">
                <p className="auth-tg-hint">
                  Откройте бота и нажмите Start.{" "}
                  <a href={tgDeepLink} target="_blank" rel="noopener noreferrer">
                    Открыть снова
                  </a>
                </p>
                <button
                  type="button"
                  className="primary-button auth-telegram-btn"
                  data-testid="auth-telegram-continue"
                  disabled={saving}
                  onClick={() => void onTelegramContinue()}
                >
                  {saving ? "…" : "Я вошёл — продолжить"}
                </button>
                <p className="auth-tg-hint product-muted">
                  После сообщения в Telegram вернитесь сюда и нажмите кнопку выше
                  {" · "}
                  <button
                    type="button"
                    className="link-button"
                    data-testid="auth-telegram-cancel"
                    onClick={() => {
                      stopTelegramPoll();
                      writeStoredTgLogin(null);
                      setTgDeepLink(null);
                      setError(null);
                    }}
                  >
                    Отмена
                  </button>
                </p>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="auth-email-pane" data-testid="auth-email">
            <form className="watch-form auth-form" onSubmit={(e) => void onSubmit(e)}>
              <label>
                Email
                <input
                  data-testid="auth-email-input"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  required
                  autoComplete="email"
                />
              </label>
              <label>
                Пароль
                <input
                  data-testid="auth-password-input"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={emailMode === "register" ? "минимум 6 символов" : ""}
                  required
                  minLength={emailMode === "register" ? 6 : 1}
                  autoComplete={emailMode === "register" ? "new-password" : "current-password"}
                />
              </label>

              <button
                className="primary-button"
                type="submit"
                data-testid="auth-submit"
                disabled={saving}
              >
                {saving ? "…" : emailMode === "login" ? "Войти" : "Создать аккаунт"}
              </button>
            </form>

            <p className="auth-switch-account">
              {emailMode === "login" ? (
                <button
                  type="button"
                  className="link-button"
                  data-testid="auth-tab-register"
                  onClick={() => {
                    setEmailMode("register");
                    setError(null);
                  }}
                >
                  У меня нет аккаунта
                </button>
              ) : (
                <button
                  type="button"
                  className="link-button"
                  data-testid="auth-tab-login"
                  onClick={() => {
                    setEmailMode("login");
                    setError(null);
                  }}
                >
                  Уже есть аккаунт
                </button>
              )}
            </p>
          </div>
        )}

        {error ? <ErrorMessage message={error} /> : null}
      </div>

      <footer className="auth-legal">
        Продолжая, вы принимаете условия{" "}
        <a href="/terms" data-testid="auth-terms-link">
          пользовательского соглашения
        </a>
      </footer>
    </div>
  );
}
