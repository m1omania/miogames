import { useState, type FormEvent } from "react";
import { ApiError, login, register } from "../api/client";
import type { AuthUser } from "../lib/auth";
import { ErrorMessage } from "./ErrorMessage";

type Mode = "login" | "register";

type Props = {
  onAuthenticated: (user: AuthUser) => void;
  initialMode?: Mode;
  compact?: boolean;
};

function EyeIcon({ open }: { open: boolean }) {
  if (open) {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d="M3 3l18 18M10.5 10.6a2.5 2.5 0 0 0 3 3M9.9 5.2A10.5 10.5 0 0 1 12 5c5 0 9.3 3.1 11 7.5a12.4 12.4 0 0 1-4.1 5.1M6.1 6.1A12.3 12.3 0 0 0 1 12.5C2.7 16.9 7 20 12 20c1.6 0 3.1-.3 4.5-.9"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M1 12.5C2.7 8.1 7 5 12 5s9.3 3.1 11 7.5c-1.7 4.4-6 7.5-11 7.5S2.7 16.9 1 12.5Z"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <circle cx="12" cy="12.5" r="3" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

export function SolarAuthForm({ onAuthenticated, initialMode = "login", compact = false }: Props) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const emailN = email.trim().toLowerCase();
    if (!emailN || !password) {
      setError("Укажите email и пароль");
      return;
    }
    if (mode === "register") {
      if (password.length < 6) {
        setError("Пароль не короче 6 символов");
        return;
      }
      if (password !== password2) {
        setError("Пароли не совпадают");
        return;
      }
    }
    setSaving(true);
    try {
      const result =
        mode === "register"
          ? await register({ email: emailN, password, remember })
          : await login({ email: emailN, password, remember });
      onAuthenticated(result.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Не удалось выполнить вход");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={`solar-auth${compact ? " is-compact" : ""}`}>
      <form className="solar-auth-card" onSubmit={onSubmit} noValidate>
        <h1 className="solar-auth-title">Войти или создать профиль</h1>

        <div className="solar-auth-tabs" role="tablist" aria-label="Способ входа">
          <button type="button" className="solar-auth-tab" disabled title="Скоро">
            По почте
          </button>
          <button type="button" className="solar-auth-tab is-active" role="tab" aria-selected>
            По паролю
          </button>
        </div>

        <label className="solar-auth-field">
          <span className="visually-hidden">Email</span>
          <input
            type="email"
            name="email"
            autoComplete="email"
            placeholder="mio.87@mail.ru"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>

        <label className="solar-auth-field solar-auth-field-password">
          <span className="visually-hidden">Пароль</span>
          <input
            type={showPassword ? "text" : "password"}
            name="password"
            autoComplete={mode === "register" ? "new-password" : "current-password"}
            placeholder="Пароль"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={6}
          />
          <button
            type="button"
            className="solar-auth-eye"
            aria-label={showPassword ? "Скрыть пароль" : "Показать пароль"}
            onClick={() => setShowPassword((v) => !v)}
          >
            <EyeIcon open={showPassword} />
          </button>
        </label>

        {mode === "register" ? (
          <label className="solar-auth-field solar-auth-field-password">
            <span className="visually-hidden">Повторите пароль</span>
            <input
              type={showPassword ? "text" : "password"}
              name="password2"
              autoComplete="new-password"
              placeholder="Повторите пароль"
              value={password2}
              onChange={(e) => setPassword2(e.target.value)}
              required
              minLength={6}
            />
          </label>
        ) : null}

        {mode === "login" ? (
          <label className="solar-auth-remember">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
            />
            <span>Запомнить меня</span>
          </label>
        ) : null}

        {error ? <ErrorMessage message={error} /> : null}

        <button type="submit" className="solar-auth-submit" disabled={saving}>
          {saving
            ? "Подождите…"
            : mode === "register"
              ? "Создать профиль"
              : "Войти с паролем"}
        </button>

        <div className="solar-auth-links">
          {mode === "login" ? (
            <>
              <button type="button" className="solar-auth-link" disabled title="Скоро">
                Забыли пароль
              </button>
              <button type="button" className="solar-auth-link" onClick={() => setMode("register")}>
                Создать профиль
              </button>
            </>
          ) : (
            <button type="button" className="solar-auth-link" onClick={() => setMode("login")}>
              Уже есть профиль? Войти
            </button>
          )}
        </div>

        <div className="solar-auth-or" aria-hidden>
          <span>или</span>
        </div>

        <div className="solar-auth-social">
          <button type="button" className="solar-auth-social-btn" disabled title="Скоро">
            <img src="/solar/auth/google.svg" alt="" width={18} height={18} />
            Google
          </button>
          <button type="button" className="solar-auth-social-btn" disabled title="Скоро">
            <img src="/solar/auth/telegram.svg" alt="" width={18} height={18} />
            Telegram
          </button>
        </div>
      </form>

      {!compact ? (
        <footer className="solar-auth-footer">
          <a href="#reg">Уведомление для регулирующих органов</a>
          <a href="#risks">Предупреждение о рисках</a>
          <a href="#privacy">Политика конфиденциальности</a>
          <a href="#152">Обработка персональных данных (ФЗ-152/242)</a>
          <a href="#rules">Правила пользования</a>
          <a href="#offer">Оферта</a>
          <a href="#aml">AML политика</a>
          <a href="#corp">Корпоративные документы SOLARGROUP</a>
          <a href="#contacts">Контакты</a>
        </footer>
      ) : null}
    </div>
  );
}
