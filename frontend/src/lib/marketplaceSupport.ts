/** Partner inbox for shops that want to join the catalog. */
export const PARTNER_CATALOG_EMAIL = "mioprice@yandex.ru";

export const UNSUPPORTED_MARKETPLACE_MESSAGE =
  `Этот сайт пока не поддерживается. Если это ваш интернет-магазин — напишите на ${PARTNER_CATALOG_EMAIL}, добавим его в каталог.`;

/** Hosts we can scrape (keep in sync with backend SUPPORTED_MARKETPLACES). */
const SUPPORTED_HOST_SUFFIXES = [
  "ozon.ru",
  "wildberries.ru",
  "wb.ru",
  "avito.ru",
  "lamoda.ru",
  "lamoda.by",
  "lamoda.kz",
  "lamoda.ua",
  "famil.ru",
  "vipavenue.ru",
  "sv77.com",
  "km20.ru",
  "poizonshop.ru",
  "thepoizon.ru",
  "youla.ru",
] as const;

function hostnameFromUrl(raw: string): string | null {
  const trimmed = (raw || "").trim();
  if (!trimmed) return null;
  try {
    const withScheme = trimmed.includes("://") ? trimmed : `https://${trimmed}`;
    const host = new URL(withScheme).hostname.toLowerCase();
    return host.replace(/^www\./, "");
  } catch {
    return null;
  }
}

export function isSupportedProductUrl(raw: string): boolean {
  const host = hostnameFromUrl(raw);
  if (!host) return false;
  return SUPPORTED_HOST_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
}
