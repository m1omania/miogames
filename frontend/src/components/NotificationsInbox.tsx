import { useCallback, useEffect, useState } from "react";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type AppNotification,
} from "../api/client";
import { formatLocalDateTime } from "../lib/datetime";
import {
  NotificationEventIcon,
  resolveNotificationVisual,
} from "./NotificationEventIcon";

function formatWhen(value: string): string {
  return formatLocalDateTime(value) ?? "";
}

export function useNotifications(refreshKey = 0) {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await listNotifications();
      setItems(data.items);
      setUnread(data.unread_count);
    } catch {
      // keep previous
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 30_000);
    return () => window.clearInterval(timer);
  }, [load, refreshKey]);

  const onRead = useCallback(
    async (id: number) => {
      try {
        await markNotificationRead(id);
        await load();
      } catch {
        // ignore
      }
    },
    [load],
  );

  const onReadAll = useCallback(async () => {
    try {
      await markAllNotificationsRead();
      await load();
    } catch {
      // ignore
    }
  }, [load]);

  return { items, unread, loading, setLoading, load, onRead, onReadAll };
}

export function NotificationsList({
  items,
  loading,
  unread,
  onRead,
  onReadAll,
  onOpen,
  hideHeader = false,
}: {
  items: AppNotification[];
  loading: boolean;
  unread: number;
  onRead: (id: number) => void;
  onReadAll: () => void;
  /** Called after marking read when the notification has a product. */
  onOpen?: (notification: AppNotification) => void;
  hideHeader?: boolean;
}) {
  return (
    <>
      {hideHeader ? null : (
        <div className="notifications-panel-header">
          <strong>Уведомления</strong>
          {unread > 0 ? (
            <button
              type="button"
              className="link-button"
              data-testid="notifications-read-all"
              onClick={() => void onReadAll()}
            >
              Прочитать все
            </button>
          ) : null}
        </div>
      )}
      {hideHeader && unread > 0 ? (
        <div className="home-notifications-actions">
          <button
            type="button"
            className="link-button"
            data-testid="notifications-read-all"
            onClick={() => void onReadAll()}
          >
            Прочитать все
          </button>
        </div>
      ) : null}
      {loading && items.length === 0 ? (
        <p className="product-muted notifications-empty">Загрузка…</p>
      ) : items.length === 0 ? (
        <p className="product-muted notifications-empty">Пока нет уведомлений</p>
      ) : (
        <ul className="notifications-list" data-testid="notifications-list">
          {items.map((n) => {
            const visual = resolveNotificationVisual(n);
            return (
              <li
                key={n.id}
                className={n.read_at ? "notifications-item is-read" : "notifications-item"}
              >
                <button
                  type="button"
                  className="notifications-item-btn"
                  onClick={() => {
                    if (!n.read_at) void onRead(n.id);
                    if (n.product_id != null) onOpen?.(n);
                  }}
                >
                  <span className="notifications-thumb-wrap" aria-hidden={!n.image_url}>
                    {n.image_url ? (
                      <img
                        className="notifications-thumb"
                        src={n.image_url}
                        alt=""
                        loading="lazy"
                        decoding="async"
                      />
                    ) : (
                      <span className={`notifications-event-icon tone-${visual.tone}`}>
                        <NotificationEventIcon tone={visual.tone} />
                      </span>
                    )}
                    {n.image_url ? (
                      <span
                        className={`notifications-event-badge tone-${visual.tone}`}
                        title={visual.ariaLabel}
                      >
                        <NotificationEventIcon tone={visual.tone} />
                      </span>
                    ) : null}
                  </span>
                  <span className="notifications-item-main">
                    <span className="notifications-item-top">
                      <span className={`notifications-kind tone-${visual.tone}`}>
                        {visual.label}
                      </span>
                      <span className="product-muted">{formatWhen(n.created_at)}</span>
                    </span>
                    <span className="notifications-item-title">{n.title}</span>
                    <span className="notifications-item-body">{n.body}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
