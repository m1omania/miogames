import type { AppNotification } from "../api/client";

export type NotificationTone = "down" | "up" | "target" | "alt" | "predict" | "like" | "order" | "system";

export type NotificationVisual = {
  tone: NotificationTone;
  label: string;
  ariaLabel: string;
};

export function resolveNotificationVisual(n: Pick<AppNotification, "kind" | "title">): NotificationVisual {
  const title = (n.title || "").toLowerCase();
  if (n.kind === "price_change") {
    if (title.includes("сниз") || title.includes("упал") || title.includes("дешев")) {
      return { tone: "down", label: "Снижение", ariaLabel: "Цена снизилась" };
    }
    if (title.includes("вырос") || title.includes("дорож")) {
      return { tone: "up", label: "Рост", ariaLabel: "Цена выросла" };
    }
    return { tone: "system", label: "Цена", ariaLabel: "Изменение цены" };
  }
  if (n.kind === "price_target") {
    return { tone: "target", label: "Цель", ariaLabel: "Достигнута своя цена" };
  }
  if (n.kind === "cheaper_alternative") {
    return { tone: "alt", label: "Аналог", ariaLabel: "Найден более дешёвый аналог" };
  }
  if (n.kind === "prediction") {
    return { tone: "predict", label: "Прогноз", ariaLabel: "Прогноз цены" };
  }
  if (n.kind === "product_like") {
    return { tone: "like", label: "Лайк", ariaLabel: "Лайк товара" };
  }
  if (n.kind === "order") {
    return { tone: "order", label: "Заказ", ariaLabel: "Заказ" };
  }
  if (
    n.kind === "miogames_sos" ||
    n.kind === "miogames_press" ||
    n.kind === "miogames_guaranteed" ||
    n.kind === "miogames_settled"
  ) {
    return { tone: "system", label: "Игра", ariaLabel: n.title || "Уведомление игры" };
  }
  return { tone: "system", label: "Система", ariaLabel: "Системное уведомление" };
}

export function NotificationEventIcon({ tone }: { tone: NotificationTone }) {
  const common = {
    width: 20,
    height: 20,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2.2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };

  if (tone === "down") {
    return (
      <svg {...common}>
        <path d="M12 5v14" />
        <path d="m19 12-7 7-7-7" />
      </svg>
    );
  }
  if (tone === "up") {
    return (
      <svg {...common}>
        <path d="M12 19V5" />
        <path d="m5 12 7-7 7 7" />
      </svg>
    );
  }
  if (tone === "target") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="8" />
        <circle cx="12" cy="12" r="3.5" />
        <path d="M12 2v3" />
        <path d="M12 19v3" />
        <path d="M2 12h3" />
        <path d="M19 12h3" />
      </svg>
    );
  }
  if (tone === "alt") {
    return (
      <svg {...common}>
        <path d="M7 7h11l-3-3" />
        <path d="M17 17H6l3 3" />
        <path d="M7 7v4" />
        <path d="M17 17v-4" />
      </svg>
    );
  }
  if (tone === "predict") {
    return (
      <svg {...common}>
        <path d="M4 19V5" />
        <path d="M4 19h16" />
        <path d="m8 15 3-4 3 2 4-6" />
      </svg>
    );
  }
  if (tone === "like") {
    return (
      <svg {...common}>
        <path d="M12 20s-7-4.4-7-9.2A3.8 3.8 0 0 1 12 8.2a3.8 3.8 0 0 1 7 2.6C19 15.6 12 20 12 20z" />
      </svg>
    );
  }
  if (tone === "order") {
    return (
      <svg {...common}>
        <path d="M21 8H7l-1-3H3" />
        <path d="M7 8l2 11h10l2-11" />
        <circle cx="10" cy="21" r="1" />
        <circle cx="18" cy="21" r="1" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  );
}
