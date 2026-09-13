import { ApiError, checkWatch, createWatch, startProductAnalyze, startProductAnalyzeFromQuery } from "../api/client";
import type { AnalyzeJob } from "../api/client";
import type { Watch } from "../types/watch";

/** Start async analyze job (202). Does not wait for scrape/analogs. */
export async function startProductAnalyzeJob(productUrl: string): Promise<AnalyzeJob> {
  return startProductAnalyze(productUrl.trim());
}

/** Text query → marketplace search → product + analogs. */
export async function startProductAnalyzeFromQueryJob(query: string): Promise<AnalyzeJob> {
  return startProductAnalyzeFromQuery(query.trim());
}

/**
 * Create a watch from a product URL, then run the first price check.
 * Prefer startProductAnalyzeJob for paste; use this when the user explicitly wants tracking.
 */
export async function createWatchWithPriceCheck(productUrl: string): Promise<{
  watch: Watch;
  checkError: string | null;
}> {
  const created = await createWatch({ product_url: productUrl.trim() });
  try {
    const loaded = await checkWatch(created.id);
    return { watch: loaded, checkError: null };
  } catch (err) {
    const message =
      err instanceof ApiError
        ? err.message || "Товар добавлен, но не удалось загрузить цену"
        : "Товар добавлен, но не удалось загрузить цену";
    return { watch: created, checkError: message };
  }
}
