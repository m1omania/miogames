import { useEffect, useState } from "react";
import { completeSolarOAuth, grantSolarReward } from "../api/client";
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

const PENDING_RULE_KEY = "solar.pending_rule";

export function SolarOAuthCallbackPage({ user, onNavigate, onLogin, onLogout, onUserChange, onOpenGames }: Props) {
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

        const pendingRule = sessionStorage.getItem(PENDING_RULE_KEY)?.trim() || "";
        sessionStorage.removeItem(PENDING_RULE_KEY);

        if (pendingRule && res.linked_user_id) {
          setMsg("Аккаунт привязан. Покупаем промокод…");
          try {
            const grant = await grantSolarReward(pendingRule);
            if (cancelled) return;
            setMsg(
              grant.promo_code
                ? `Промокод: ${grant.promo_code}`
                : `Заявка ${grant.grant_id}: ${grant.status}`,
            );
          } catch (grantErr) {
            if (cancelled) return;
            setMsg(
              grantErr instanceof Error
                ? `Solar привязан, но промокод не выдан: ${grantErr.message}`
                : "Solar привязан, но промокод не выдан",
            );
          }
        } else {
          setMsg(
            res.linked_user_id
              ? `Готово: привязан ${res.player_uid}`
              : `Solar player: ${res.player_uid}. Войдите в кабинет, чтобы закрепить.`,
          );
        }
        window.setTimeout(() => onNavigate("/wallet"), 1100);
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
      onLogout={onLogout}
      onUserChange={onUserChange}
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
