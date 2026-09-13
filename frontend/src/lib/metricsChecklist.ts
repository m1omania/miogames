/** Чеклист метрик бизнеса — отмечаем ready, когда появляется калькулятор/учёт. */

export interface ChecklistItem {
  id: string;
  label: string;
  /** true = метрика уже покрыта калькулятором или учётом */
  ready: boolean;
}

export const METRICS_CHECKLIST: ChecklistItem[] = [
  {
    id: "cost-per-active-product-month",
    label: "Сколько реально стоит один активный товар в месяц.",
    ready: false,
  },
  {
    id: "checks-per-day",
    label: "Сколько проверок выполняется в день.",
    ready: false,
  },
  {
    id: "avg-traffic-per-check",
    label: "Средний размер трафика на одну проверку.",
    ready: false,
  },
  {
    id: "success-rate",
    label: "Доля успешных проверок.",
    ready: false,
  },
  {
    id: "http-403-timeout-captcha",
    label: "Количество HTTP 403, timeout и captcha.",
    ready: false,
  },
  {
    id: "avg-products-per-user",
    label: "Среднее количество товаров на одного пользователя.",
    ready: false,
  },
  {
    id: "cost-free-user",
    label: "Стоимость одного бесплатного пользователя.",
    ready: false,
  },
  {
    id: "paid-plan-price",
    label: "Цена платного тарифа.",
    ready: false,
  },
  {
    id: "avg-profit-paying-user",
    label: "Средняя прибыль с одного платящего пользователя.",
    ready: false,
  },
  {
    id: "trial-to-paid-conversion",
    label: "Конверсия из trial в оплату.",
    ready: false,
  },
  {
    id: "renewal-rate",
    label: "Доля пользователей, которые продлевают подписку.",
    ready: false,
  },
  {
    id: "cac",
    label: "Стоимость привлечения одного платящего пользователя — CAC.",
    ready: false,
  },
  {
    id: "ltv-after-cac",
    label: "Доход с одного платящего пользователя после CAC.",
    ready: false,
  },
  {
    id: "free-per-paying",
    label: "Количество бесплатных пользователей на одного платящего.",
    ready: false,
  },
  {
    id: "total-free-plan-cost",
    label: "Общая стоимость бесплатного тарифа.",
    ready: false,
  },
  {
    id: "avg-affiliate-revenue",
    label: "Средний доход с партнёрских покупок.",
    ready: false,
  },
  {
    id: "payment-fee",
    label: "Комиссия платёжной системы.",
    ready: false,
  },
  {
    id: "taxes",
    label: "Налоги.",
    ready: false,
  },
  {
    id: "server-and-services",
    label: "Стоимость сервера и других сервисов.",
    ready: false,
  },
  {
    id: "support-cost",
    label: "Расходы на поддержку.",
    ready: false,
  },
  {
    id: "refunds-chargebacks",
    label: "Возвраты и отмены платежей.",
    ready: false,
  },
  {
    id: "monthly-expenses",
    label: "Общие расходы за месяц.",
    ready: false,
  },
  {
    id: "monthly-revenue",
    label: "Общий доход за месяц.",
    ready: false,
  },
  {
    id: "gross-profit",
    label: "Валовая прибыль.",
    ready: false,
  },
  {
    id: "net-profit",
    label: "Чистая прибыль.",
    ready: false,
  },
  {
    id: "margin-percent",
    label: "Маржа в процентах.",
    ready: false,
  },
  {
    id: "payback-period",
    label: "Срок окупаемости привлечения пользователя.",
    ready: false,
  },
  {
    id: "cash-runway",
    label: "Денежный запас и количество месяцев до его окончания.",
    ready: false,
  },
  {
    id: "cohort-profitability",
    label: "Прибыльность каждой когорты пользователей.",
    ready: false,
  },
  {
    id: "plan-limit-usage",
    label: "Фактическое использование тарифного лимита.",
    ready: false,
  },
  {
    id: "idle-users-resource",
    label: "Количество пользователей, которые не пользуются сервисом, но продолжают занимать ресурсы.",
    ready: false,
  },
  {
    id: "shared-check-reuse",
    label: "Повторное использование одного результата проверки для нескольких пользователей.",
    ready: false,
  },
  {
    id: "cacheable-checks-share",
    label: "Доля проверок, которые можно заменить кэшем.",
    ready: false,
  },
  {
    id: "revenue-per-active-product",
    label: "Доход с одного активного товара.",
    ready: false,
  },
  {
    id: "loss-per-free-user",
    label: "Убыток на одного бесплатного пользователя.",
    ready: false,
  },
  {
    id: "profit-per-paying-after-all",
    label: "Прибыль с одного платящего пользователя после всех расходов.",
    ready: false,
  },
];

const STORAGE_KEY = "pricewatch.metricsChecklist.v1";

/** Ручные отметки поверх ready из кода. */
export function loadManualDone(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, boolean>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function saveManualDone(map: Record<string, boolean>): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
}

export function isItemDone(
  item: ChecklistItem,
  manual: Record<string, boolean>
): boolean {
  if (item.ready) return true;
  return manual[item.id] === true;
}
