import { useEffect, useId } from "react";
import { createPortal } from "react-dom";
import type { AuthUser } from "../lib/auth";
import { isSolarHost } from "../lib/solarHost";
import { AuthForm } from "./AuthForm";
import { SolarAuthForm } from "./SolarAuthForm";

export function AuthModal({
  open,
  reason,
  onClose,
  onAuthenticated,
}: {
  open: boolean;
  reason?: string | null;
  onClose: () => void;
  onAuthenticated: (user: AuthUser) => void;
}) {
  const titleId = useId();
  const solar = isSolarHost();

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div className="auth-modal-root" data-testid="auth-modal">
      <button type="button" className="auth-modal-backdrop" aria-label="Закрыть" onClick={onClose} />
      <div
        className={`auth-modal${solar ? " auth-modal-solar" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="auth-modal-top">
          <h2 id={titleId} className="visually-hidden">
            Вход и регистрация
          </h2>
          <button
            type="button"
            className="auth-modal-close"
            aria-label="Закрыть"
            data-testid="auth-modal-close"
            onClick={onClose}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path
                d="M6 6l12 12M18 6L6 18"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
        {solar ? (
          <SolarAuthForm compact onAuthenticated={onAuthenticated} />
        ) : (
          <AuthForm
            compact
            onAuthenticated={onAuthenticated}
            title="Авторизация"
            subtitle={reason?.trim() || "Выберите способ входа"}
          />
        )}
      </div>
    </div>,
    document.body,
  );
}
