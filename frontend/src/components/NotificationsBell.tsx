import { useEffect, useState } from "react";
import { getUnreadNotificationCount } from "../api/client";

export function NotificationsBell({
  refreshKey = 0,
  onNavigate,
}: {
  refreshKey?: number;
  onNavigate?: (path: string) => void;
}) {
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function loadCount() {
      try {
        const count = await getUnreadNotificationCount();
        if (!cancelled) setUnread(count);
      } catch {
        /* keep previous */
      }
    }
    void loadCount();
    const timer = window.setInterval(() => void loadCount(), 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [refreshKey]);

  return (
    <div className="notifications-root" data-notifications-root data-testid="notifications-bell">
      <button
        type="button"
        className="notifications-trigger"
        aria-label={unread > 0 ? `Уведомления, непрочитанных: ${unread}` : "Уведомления"}
        onClick={() => onNavigate?.("/notifications")}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {unread > 0 ? (
          <span className="notifications-badge" data-testid="notifications-unread">
            {unread > 99 ? "99+" : unread}
          </span>
        ) : null}
      </button>
    </div>
  );
}
