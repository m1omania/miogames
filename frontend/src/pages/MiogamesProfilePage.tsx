import { useEffect, useState } from "react";
import { getCredits, logout, type CreditsInfo } from "../api/client";
import { type AuthUser } from "../lib/auth";
import { UserAvatar } from "../components/UserAvatar";
import { formatCreditsAmount } from "../lib/miogames";

export function MiogamesProfilePage({
  user,
  onBack,
  onOpenFrog,
  onLogout,
}: {
  user: AuthUser | null;
  onBack: () => void;
  onOpenFrog?: () => void;
  onLogout?: () => void;
}) {
  const [info, setInfo] = useState<CreditsInfo | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    let cancelled = false;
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
    return () => {
      cancelled = true;
    };
  }, [user]);

  async function handleLogout() {
    try {
      await logout();
      if (onLogout) onLogout();
    } catch {
      // ignore
    }
  }

  if (!user) {
    return (
      <main className="app">
        <div className="profile-page">
          <div className="profile-header">
            <button
              type="button"
              className="back-button"
              onClick={onBack}
              aria-label="Назад"
            >
              ←
            </button>
            <h1 className="page-title">Профиль</h1>
          </div>
          <div className="profile-content">
            <p className="product-muted">Войдите, чтобы увидеть профиль</p>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="app">
      <div className="profile-page">
        <div className="profile-header">
          <button
            type="button"
            className="back-button"
            onClick={onBack}
            aria-label="Назад"
          >
            ←
          </button>
          <h1 className="page-title">Профиль</h1>
        </div>

        <div className="profile-content">
          <div className="profile-card">
            <div className="profile-avatar-section">
              <UserAvatar user={user} size={80} />
              <div className="profile-user-info">
                <h2 className="profile-display-name">{user.display_name}</h2>
              </div>
            </div>

            {loading ? (
              <p className="product-muted">Загружаем баланс…</p>
            ) : info ? (
              <div className="profile-balance-section">
                <div className="balance-card">
                  <div className="balance-label">Баланс</div>
                  <div className="balance-amount">
                    {formatCreditsAmount(info.balance)} кр.
                  </div>
                </div>
                {info.lifetime_credited != null && (
                  <div className="balance-card">
                    <div className="balance-label">Заработано</div>
                    <div className="balance-amount">
                      {formatCreditsAmount(info.lifetime_credited)} кр.
                    </div>
                  </div>
                )}
              </div>
            ) : null}

            <div className="profile-actions">
              {onOpenFrog && (
                <button
                  type="button"
                  className="profile-action-button"
                  onClick={onOpenFrog}
                >
                  🐸 Играть
                </button>
              )}
              <button
                type="button"
                className="profile-action-button profile-logout-button"
                onClick={() => void handleLogout()}
              >
                Выйти
              </button>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
