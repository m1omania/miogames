import { useEffect, useState } from "react";
import { completeSolarOAuth } from "../api/client";
import type { AuthUser } from "../lib/auth";
import { SolarShell } from "../components/SolarShell";

type Props = {
  user?: AuthUser | null;
  onNavigate: (to: string) => void;
  onLogin?: () => void;
  onOpenGames?: () => void;
};

export function SolarOAuthCallbackPage({ user, onNavigate, onLogin, onOpenGames }: Props) {
  const [msg, setMsg] = useState("Привязываем аккаунт Solar…");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get("code")?.trim() || "";
    const state = params.get("state")?.trim() || "";
    if (!code || !state) {
      setError("Нет code/state в URL");
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await completeSolarOAuth(code, state);
        if (cancelled) return;
        setMsg(
          res.linked_user_id
            ? `Готово: привязан ${res.player_uid}`
            : `Solar player: ${res.player_uid}. Войдите в кабинет, чтобы закрепить.`,
        );
        window.setTimeout(() => onNavigate("/wallet"), 900);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Ошибка OAuth callback");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [onNavigate]);

  return (
    <SolarShell
      user={user}
      activeNav="wallet"
      onNavigate={onNavigate}
      onLogin={onLogin}
      onOpenGames={onOpenGames}
    >
      <h1 className="solar-page-title">Solar SSO</h1>
      {error ? <p className="solar-wallet-msg is-error">{error}</p> : <p className="solar-how-lead">{msg}</p>}
      <button type="button" className="solar-btn solar-btn-yellow" onClick={() => onNavigate("/wallet")}>
        В кошелёк
      </button>
    </SolarShell>
  );
}
