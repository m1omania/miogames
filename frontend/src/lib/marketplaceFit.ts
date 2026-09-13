/** Fashion-only boards should not be searched for PCs, bikes, realty, etc. */

const FASHION_ONLY = new Set([
  "lamoda",
  "famil",
  "vipavenue",
  "sv77",
  "km20",
  "poizonshop",
  "thepoizon",
]);

const NON_FASHION_CATEGORIES = new Set([
  "computers",
  "electronics",
  "phones",
  "photo",
  "home",
  "auto",
  "food",
  "pets",
  "books",
  "realty",
]);

const NON_FASHION_TITLE_RE =
  /велосипед|\bbike\b|самокат|недвижим|квартир|апартамент|rtx\b|gtx\b|видеокарт|процессор|материнск|\bi\d[-\s]?\d{3,5}\b|ryzen|ноутбук|компьютер|монитор|системн(?:ый|ого)\s+блок/i;

export function productLooksNonFashion(product: {
  title?: string | null;
  url?: string | null;
  category_slug?: string | null;
}): boolean {
  const slug = (product.category_slug || "").trim().toLowerCase();
  if (slug && NON_FASHION_CATEGORIES.has(slug)) return true;
  const blob = `${product.title || ""} ${product.url || ""}`;
  return NON_FASHION_TITLE_RE.test(blob);
}

export function marketplacesForProduct(
  order: string[],
  product: {
    marketplace?: string | null;
    title?: string | null;
    url?: string | null;
    category_slug?: string | null;
  },
): string[] {
  const source = (product.marketplace || "").trim().toLowerCase();
  const nonFashion = productLooksNonFashion(product);
  return order.filter((mp) => {
    const key = mp.trim().toLowerCase();
    if (!key || key === source) return false;
    if (nonFashion && FASHION_ONLY.has(key)) return false;
    return true;
  });
}
