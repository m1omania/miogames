import type { CatalogProduct } from "../api/client";

export type AltFilterTab = "all" | "similar" | "used";

export function isUsedListing(alt: CatalogProduct): boolean {
  if (alt.condition_label) return true;
  return (alt.marketplace || "").toLowerCase() === "avito";
}

export function splitAlternativesByKind(alts: CatalogProduct[]): {
  similar: CatalogProduct[];
  used: CatalogProduct[];
  tabs: { id: AltFilterTab; label: string }[];
} {
  const similar = alts.filter((alt) => !isUsedListing(alt));
  const used = alts.filter(isUsedListing);
  const tabs: { id: AltFilterTab; label: string }[] = [];
  if (alts.length > 0) tabs.push({ id: "all", label: "Все" });
  if (similar.length > 0) tabs.push({ id: "similar", label: "Только новые" });
  if (used.length > 0) tabs.push({ id: "used", label: "Б/У" });
  return { similar, used, tabs };
}

export function filterAlternativesByTab(
  alts: CatalogProduct[],
  tab: AltFilterTab,
  split: { similar: CatalogProduct[]; used: CatalogProduct[] },
): CatalogProduct[] {
  if (tab === "similar") return split.similar;
  if (tab === "used") return split.used;
  return alts;
}

export function shouldShowAltTabs(split: {
  similar: CatalogProduct[];
  used: CatalogProduct[];
}): boolean {
  // Tabs only help when both new and used exist — otherwise "Все" ≈ the single kind.
  return split.similar.length > 0 && split.used.length > 0;
}
