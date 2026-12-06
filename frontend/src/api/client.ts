import { authHeaders, clearAuth, getStoredToken, storeAuth, type AuthUser } from "../lib/auth";
import type {
  AlternativeShop,
  AlternativesResult,
  CheckMetrics,
  ProductCheck,
  Watch,
  WatchCreatePayload,
  WatchUpdatePayload,
} from "../types/watch";

const API_BASE = import.meta.env.VITE_API_BASE ?? "";

export class ApiError extends Error {
  status: number;
  metrics?: CheckMetrics;
  code?: string;
  title?: string;

  constructor(
    message: string,
    status: number,
    metrics?: CheckMetrics,
    extra?: { code?: string; title?: string },
  ) {
    super(message);
    this.status = status;
    this.name = "ApiError";
    this.metrics = metrics;
    this.code = extra?.code;
    this.title = extra?.title;
  }
}

async function parseError(response: Response, fallback: string): Promise<ApiError> {
  let detail = fallback;
  try {
    const body = await response.json();
    if (typeof body.detail === "string") {
      detail = body.detail;
    } else if (body.detail && typeof body.detail === "object" && !Array.isArray(body.detail)) {
      const nested = body.detail as {
        message?: string;
        metrics?: CheckMetrics;
        code?: string;
        title?: string;
      };
      if (typeof nested.message === "string") {
        detail = nested.message;
      }
      const err = new ApiError(detail, response.status, nested.metrics, {
        code: typeof nested.code === "string" ? nested.code : undefined,
        title: typeof nested.title === "string" ? nested.title : undefined,
      });
      return err;
    } else if (Array.isArray(body.detail)) {
      detail = body.detail
        .map((e: { msg?: string }) => e.msg)
        .filter(Boolean)
        .join("; ");
    }
  } catch {
    // ignore JSON parse errors
  }
  return new ApiError(detail, response.status);
}

async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  const auth = authHeaders();
  for (const [k, v] of Object.entries(auth)) {
    headers.set(k, v);
  }
  const response = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (response.status === 401) {
    clearAuth();
  }
  return response;
}

export interface AuthResult {
  token: string;
  user: AuthUser;
}

export async function register(payload: {
  email: string;
  password: string;
  display_name?: string;
  remember?: boolean;
}): Promise<AuthResult> {
  const { remember = true, ...body } = payload;
  const response = await fetch(`${API_BASE}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось зарегистрироваться");
  }
  const data = (await response.json()) as AuthResult;
  storeAuth(data.token, data.user, remember);
  return data;
}

export async function login(payload: {
  email: string;
  password: string;
  remember?: boolean;
}): Promise<AuthResult> {
  const { remember = true, email, password } = payload;
  const response = await fetch(`${API_BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось войти");
  }
  const data = (await response.json()) as AuthResult;
  storeAuth(data.token, data.user, remember);
  return data;
}

export async function logout(): Promise<void> {
  try {
    await apiFetch("/api/auth/logout", { method: "POST" });
  } finally {
    clearAuth();
  }
}

export async function deleteAccount(): Promise<void> {
  const response = await apiFetch("/api/auth/me", { method: "DELETE" });
  if (!response.ok) {
    throw await parseError(response, "Не удалось удалить профиль");
  }
  clearAuth();
}

export async function fetchMe(): Promise<AuthUser> {
  const response = await apiFetch("/api/auth/me");
  if (!response.ok) {
    throw await parseError(response, "Сессия недействительна");
  }
  const user = (await response.json()) as AuthUser;
  const token = getStoredToken();
  if (token) storeAuth(token, user);
  return user;
}

export async function updateEmailNotify(enabled: boolean): Promise<AuthUser> {
  const response = await apiFetch("/api/auth/me/notifications", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email_notify_enabled: enabled }),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось сохранить уведомления");
  }
  const user = (await response.json()) as AuthUser;
  const token = getStoredToken();
  if (token) storeAuth(token, user);
  return user;
}

export async function updatePublicProfile(enabled: boolean): Promise<AuthUser> {
  const response = await apiFetch("/api/auth/me/settings", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ public_profile_enabled: enabled }),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось сохранить настройки профиля");
  }
  const user = (await response.json()) as AuthUser;
  const token = getStoredToken();
  if (token) storeAuth(token, user);
  return user;
}

export async function linkEmailAccount(payload: {
  email: string;
  password: string;
}): Promise<{ user: AuthUser; token?: string | null; merged: boolean }> {
  const response = await apiFetch("/api/auth/me/email", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось привязать почту");
  }
  const data = (await response.json()) as {
    user: AuthUser;
    token?: string | null;
    merged: boolean;
  };
  if (data.token) {
    storeAuth(data.token, data.user);
  } else {
    const token = getStoredToken();
    if (token) storeAuth(token, data.user);
  }
  return data;
}

export interface PublicWatchItem {
  id: number;
  title: string;
  product_url: string;
  marketplace: string;
  product_id?: number | null;
  image_url?: string | null;
  last_price?: number | null;
  card_price?: number | null;
  regular_price?: number | null;
  prev_card_price?: number | null;
  in_stock: boolean;
  last_checked_at?: string | null;
}

export interface PublicProfile {
  id: number;
  display_name: string;
  telegram_photo_url?: string | null;
  is_public: boolean;
  is_owner?: boolean;
  is_admin_viewer?: boolean;
  is_bot?: boolean;
  miogames_press_count?: number;
  miogames_hold_ms?: number;
  miogames_credits_earned?: number;
  miogames_status_title?: string | null;
  watches: PublicWatchItem[];
}

export async function fetchPublicProfile(userId: number): Promise<PublicProfile> {
  const response = await apiFetch(`/api/users/${userId}/public`);
  if (!response.ok) {
    throw await parseError(response, "Профиль недоступен");
  }
  return response.json();
}

export async function startTelegramLogin(): Promise<{
  code: string;
  deep_link: string;
  bot_username: string;
  expires_at: string;
}> {
  const response = await fetch(`${API_BASE}/api/auth/telegram/start`, { method: "POST" });
  if (!response.ok) {
    throw await parseError(response, "Не удалось начать вход через Telegram");
  }
  return response.json();
}

export async function pollTelegramLogin(
  code: string
): Promise<{ status: "pending" | "ready"; token?: string; user?: AuthUser }> {
  const response = await fetch(
    `${API_BASE}/api/auth/telegram/poll?code=${encodeURIComponent(code)}`
  );
  if (!response.ok) {
    throw await parseError(response, "Не удалось проверить вход через Telegram");
  }
  const data = (await response.json()) as {
    status: "pending" | "ready";
    token?: string;
    user?: AuthUser;
  };
  if (data.status === "ready" && data.token && data.user) {
    storeAuth(data.token, data.user);
  }
  return data;
}

export async function loginTelegramWebApp(initData: string): Promise<AuthResult> {
  const response = await fetch(`${API_BASE}/api/auth/telegram/webapp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ init_data: initData }),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось войти через Mini App");
  }
  const data = (await response.json()) as AuthResult;
  storeAuth(data.token, data.user);
  return data;
}

export async function fetchTelegramBotUsername(): Promise<string> {
  const response = await fetch(`${API_BASE}/api/auth/telegram/bot`);
  if (!response.ok) {
    throw await parseError(response, "Не удалось получить имя бота");
  }
  const data = (await response.json()) as { bot_username: string };
  return data.bot_username;
}

export async function loginTelegramWidget(payload: Record<string, string | number>): Promise<AuthResult> {
  const response = await fetch(`${API_BASE}/api/auth/telegram/widget`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось войти через Telegram");
  }
  const data = (await response.json()) as AuthResult;
  storeAuth(data.token, data.user);
  return data;
}

export async function listWatches(): Promise<Watch[]> {
  const response = await apiFetch("/api/watches");
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить список наблюдений");
  }
  return response.json();
}

export async function searchWatchAlternatives(watchId: number): Promise<AlternativesResult> {
  let signal: AbortSignal | undefined;
  try {
    signal = AbortSignal.timeout(90_000);
  } catch {
    signal = undefined;
  }
  try {
    const response = await apiFetch(`/api/watches/${watchId}/alternatives`, { signal });
    if (!response.ok) {
      throw await parseError(response, "Не удалось найти аналоги");
    }
    return response.json();
  } catch (err) {
    if (err instanceof ApiError) throw err;
    const name = err instanceof Error ? err.name : "";
    if (name === "TimeoutError" || name === "AbortError") {
      throw new ApiError("Поиск аналогов занял слишком много времени. Попробуйте ещё раз.", 408);
    }
    throw new ApiError("Нет связи с API. Убедитесь, что backend запущен на :8000.", 0);
  }
}

export async function fetchWatchLamodaAlternatives(watchId: number): Promise<AlternativeShop> {
  const response = await apiFetch(`/api/watches/${watchId}/alternatives/lamoda`);
  if (!response.ok) {
    throw await parseError(response, "Не удалось проверить статус Lamoda");
  }
  return response.json();
}

export async function createWatch(payload: WatchCreatePayload): Promise<Watch> {
  const response = await apiFetch("/api/watches", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось создать наблюдение");
  }
  return response.json();
}

export async function updateWatch(id: number, payload: WatchUpdatePayload): Promise<Watch> {
  const response = await apiFetch(`/api/watches/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось обновить наблюдение");
  }
  return response.json();
}

export async function deleteWatch(id: number): Promise<void> {
  const response = await apiFetch(`/api/watches/${id}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось удалить наблюдение");
  }
}

export async function checkWatch(id: number): Promise<Watch> {
  let signal: AbortSignal | undefined;
  try {
    signal = AbortSignal.timeout(240_000);
  } catch {
    signal = undefined;
  }
  try {
    const response = await apiFetch(`/api/watches/${id}/check`, {
      method: "POST",
      signal,
    });
    if (!response.ok) {
      throw await parseError(response, "Не удалось проверить цену");
    }
    return response.json();
  } catch (err) {
    if (err instanceof ApiError) throw err;
    const name = err instanceof Error ? err.name : "";
    if (name === "TimeoutError" || name === "AbortError") {
      throw new ApiError(
        "Проверка заняла слишком много времени (Ozon/капча, до ~3 мин). Попробуйте ещё раз.",
        408
      );
    }
    throw new ApiError(
      "Нет связи с API. Убедитесь, что backend запущен на :8000.",
      0
    );
  }
}

export async function listProductChecks(productId: number): Promise<ProductCheck[]> {
  const response = await apiFetch(`/api/catalog/products/${productId}/checks`);
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить историю проверок");
  }
  return response.json();
}

export interface PriceInsightMetrics {
  current_price?: number | null;
  median?: number | null;
  minimum?: number | null;
  median_90d?: number | null;
  minimum_90d?: number | null;
  minimum_at?: string | null;
  days_since_minimum?: number | null;
  percent_change?: number | null;
  percent_change_days?: number | null;
  percent_change_7d?: number | null;
  vs_median_percent?: number | null;
  vs_minimum_rub?: number | null;
  close_to_minimum?: boolean;
  samples?: number;
  samples_90d?: number;
  samples_7d?: number;
  observation_days?: number;
  period_label?: string;
  first_check_at?: string | null;
  has_enough_data?: boolean;
}

export interface PriceInsight {
  metrics: PriceInsightMetrics;
  lines: string[];
  summary?: string | null;
  source?: string;
  prompt_version?: string | null;
}

export async function fetchProductPriceInsight(productId: number): Promise<PriceInsight> {
  const response = await apiFetch(`/api/catalog/products/${productId}/price-insight`);
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить вывод по цене");
  }
  return response.json();
}

export interface PricePrediction {
  id: number;
  product_id: number;
  direction: "up" | "down" | string;
  status: "open" | "won" | "lost" | "void" | string;
  stake_credits: number;
  win_credits: number;
  price_at_bet: number;
  resolved_price?: number | null;
  void_reason?: string | null;
  created_at: string;
  resolves_at: string;
  resolved_at?: string | null;
  product_title?: string | null;
  product_image_url?: string | null;
  product_marketplace?: string | null;
}

export interface ProductPredictionPulse {
  up: number;
  down: number;
  outcome?: "up" | "down" | "flat" | string | null;
}

export interface PricePredictionState {
  rules: {
    stake_credits: number;
    win_credits: number;
    resolve_days: number;
    min_change_rub: number;
  };
  current_price?: number | null;
  my_prediction?: PricePrediction | null;
  can_predict: boolean;
  can_predict_reason?: string | null;
  next_available_at?: string | null;
  crowd: { up: number; down: number };
  watching_required?: boolean;
  needs_top_up?: boolean;
}

export interface PricePredictionList {
  items: PricePrediction[];
  open_count: number;
  won_count: number;
  lost_count: number;
}

export async function fetchProductPrediction(
  productId: number,
): Promise<PricePredictionState> {
  const response = await apiFetch(`/api/catalog/products/${productId}/prediction`);
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить прогноз");
  }
  return response.json();
}

export async function listMyPredictions(limit = 50): Promise<PricePredictionList> {
  const response = await apiFetch(
    `/api/catalog/predictions/mine?limit=${encodeURIComponent(String(limit))}`,
  );
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить прогнозы");
  }
  return response.json();
}

export async function placeProductPrediction(
  productId: number,
  direction: "up" | "down",
): Promise<PricePredictionState> {
  const response = await apiFetch(`/api/catalog/products/${productId}/prediction`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ direction }),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось сделать прогноз");
  }
  return response.json();
}

export interface AnalyzeJobModules {
  product: string;
  offers: string;
  analogs: string;
  analysis: string;
  ai: string;
}

export interface AnalyzeJobProduct {
  id: number;
  title: string;
  brand_title?: string | null;
  product_subtitle?: string | null;
  marketplace: string;
  url: string;
  image_url?: string | null;
  last_price?: number | null;
  card_price?: number | null;
  in_stock?: boolean | null;
}

export interface AnalyzeJobFields {
  title: string;
  price: string;
  image: string;
  stock: string;
}

export interface AnalyzeJob {
  job_id: string;
  status: string;
  product_id?: number | null;
  product?: AnalyzeJobProduct | null;
  modules: AnalyzeJobModules;
  fields?: AnalyzeJobFields;
  analogs_count?: number | null;
  error_message?: string | null;
  message?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export async function startProductAnalyze(productUrl: string): Promise<AnalyzeJob> {
  let signal: AbortSignal | undefined;
  try {
    signal = AbortSignal.timeout(30_000);
  } catch {
    signal = undefined;
  }
  try {
    const response = await apiFetch("/api/catalog/products/from-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ product_url: productUrl.trim() }),
      signal,
    });
    if (!response.ok) {
      throw await parseError(response, "Не удалось начать проверку ссылки");
    }
    return response.json();
  } catch (err) {
    if (err instanceof ApiError) throw err;
    const name = err instanceof Error ? err.name : "";
    if (name === "TimeoutError" || name === "AbortError") {
      throw new ApiError("Сервер не ответил вовремя. Попробуйте ещё раз.", 408);
    }
    throw new ApiError(
      "Нет связи с API. Убедитесь, что backend запущен на :8000.",
      0,
    );
  }
}

export async function startProductAnalyzeFromQuery(query: string): Promise<AnalyzeJob> {
  let signal: AbortSignal | undefined;
  try {
    signal = AbortSignal.timeout(30_000);
  } catch {
    signal = undefined;
  }
  try {
    const response = await apiFetch("/api/catalog/products/from-query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: query.trim() }),
      signal,
    });
    if (!response.ok) {
      throw await parseError(response, "Не удалось начать поиск на площадках");
    }
    return response.json();
  } catch (err) {
    if (err instanceof ApiError) throw err;
    const name = err instanceof Error ? err.name : "";
    if (name === "TimeoutError" || name === "AbortError") {
      throw new ApiError("Сервер не ответил вовремя. Попробуйте ещё раз.", 408);
    }
    throw new ApiError(
      "Нет связи с API. Убедитесь, что backend запущен на :8000.",
      0,
    );
  }
}

export async function fetchProductAnalyzeJob(jobId: string): Promise<AnalyzeJob> {
  const response = await apiFetch(`/api/catalog/products/analyze/${jobId}`);
  if (!response.ok) {
    throw await parseError(response, "Не удалось получить статус проверки");
  }
  return response.json();
}

export async function fetchCatalogProduct(productId: number): Promise<CatalogProduct> {
  const response = await apiFetch(`/api/catalog/products/${productId}`);
  if (!response.ok) {
    throw await parseError(response, "Товар не найден");
  }
  return response.json();
}

export interface ProductReactionState {
  likes_count: number;
  dislikes_count: number;
  my_reaction?: "like" | "dislike" | null;
}

export async function setProductReaction(
  productId: number,
  value: "like" | "dislike",
): Promise<ProductReactionState> {
  const response = await apiFetch(`/api/catalog/products/${productId}/reaction`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ value }),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось сохранить реакцию");
  }
  return response.json();
}

export async function listProductAlternatives(productId: number): Promise<CatalogProduct[]> {
  const response = await apiFetch(`/api/catalog/products/${productId}/alternatives`);
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить аналоги");
  }
  return response.json();
}

export interface DiscoverAlternativesResult {
  products: CatalogProduct[];
  lamoda_pending: boolean;
  lamoda_message?: string | null;
  from_cache?: boolean;
  credits_charged?: number;
}

export async function discoverProductAlternatives(
  productId: number
): Promise<DiscoverAlternativesResult> {
  const response = await apiFetch(`/api/catalog/products/${productId}/alternatives/discover`, {
    method: "POST",
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось найти аналоги");
  }
  return response.json();
}

export interface DiscoverStepResult {
  marketplace: string;
  shop: AlternativeShop;
  products: CatalogProduct[];
  query: string;
  from_cache?: boolean;
  credits_charged?: number;
}

export async function discoverProductAlternativesStep(
  productId: number,
  marketplace: string
): Promise<DiscoverStepResult> {
  const response = await apiFetch(
    `/api/catalog/products/${productId}/alternatives/discover/${encodeURIComponent(marketplace)}`,
    { method: "POST" }
  );
  if (!response.ok) {
    throw await parseError(response, "Не удалось найти аналоги");
  }
  return response.json();
}

export async function fetchProductLamodaAlternatives(
  productId: number
): Promise<AlternativeShop> {
  const response = await apiFetch(`/api/catalog/products/${productId}/alternatives/lamoda`);
  if (!response.ok) {
    throw await parseError(response, "Не удалось проверить статус Lamoda");
  }
  return response.json();
}

export interface CatalogProduct {
  id: number;
  marketplace: string;
  external_id: string;
  url: string;
  title: string;
  brand_title?: string | null;
  product_subtitle?: string | null;
  image_url?: string | null;
  category_slug?: string | null;
  category_name?: string | null;
  sku?: string | null;
  last_price?: number | null;
  card_price?: number | null;
  regular_price?: number | null;
  prev_card_price?: number | null;
  prev_regular_price?: number | null;
  in_stock?: boolean | null;
  stock_qty?: number | null;
  last_checked_at?: string | null;
  created_at: string;
  short_description?: string | null;
  description?: string | null;
  pros?: string[] | null;
  limitations?: string[] | null;
  seo_title?: string | null;
  seo_description?: string | null;
  tags?: string[] | null;
  ai_status?: string | null;
  condition_label?: string | null;
  watchers?: Array<{ id: number; display_name: string; target_price?: number | null }>;
  watchers_count?: number;
  likes_count?: number;
  dislikes_count?: number;
  my_reaction?: "like" | "dislike" | null;
  prediction?: ProductPredictionPulse | null;
  attributes?: {
    gender?: string | null;
    brand?: string | null;
    [key: string]: unknown;
  } | null;
}

export async function listCatalogProducts(): Promise<CatalogProduct[]> {
  const response = await apiFetch("/api/catalog/products");
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить каталог товаров");
  }
  return response.json();
}

export interface BrandSummary {
  name: string;
  slug: string;
  products_count: number;
  preview_images: string[];
  public_path: string;
}

export interface BrandDetail extends BrandSummary {
  products: CatalogProduct[];
}

export async function listCatalogBrands(limit = 200): Promise<BrandSummary[]> {
  const response = await fetch(
    `${API_BASE}/api/catalog/brands?limit=${encodeURIComponent(String(limit))}`,
  );
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить бренды");
  }
  return response.json();
}

export async function fetchCatalogBrand(slug: string, limit = 60): Promise<BrandDetail> {
  const response = await fetch(
    `${API_BASE}/api/catalog/brands/${encodeURIComponent(slug)}?limit=${encodeURIComponent(String(limit))}`,
  );
  if (!response.ok) {
    throw await parseError(response, "Бренд не найден");
  }
  return response.json();
}

export interface CatalogSearchHit {
  id: number;
  title: string;
  brand_title?: string | null;
  product_subtitle?: string | null;
  marketplace: string;
  url: string;
  image_url?: string | null;
  last_price?: number | null;
  card_price?: number | null;
  regular_price?: number | null;
  in_stock?: boolean | null;
  prediction?: ProductPredictionPulse | null;
}

export async function searchCatalogProducts(
  query: string,
  limit = 8,
  signal?: AbortSignal,
): Promise<CatalogSearchHit[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const response = await fetch(
    `${API_BASE}/api/catalog/products/search?q=${encodeURIComponent(q)}&limit=${encodeURIComponent(String(limit))}`,
    { signal },
  );
  if (!response.ok) {
    throw await parseError(response, "Не удалось найти товары");
  }
  return response.json();
}

export interface SearchSuggest {
  mode: "featured" | "query" | string;
  collections: CollectionSummary[];
  products: CatalogSearchHit[];
}

export async function fetchSearchSuggest(
  query = "",
  signal?: AbortSignal,
): Promise<SearchSuggest> {
  const q = query.trim();
  const response = await fetch(
    `${API_BASE}/api/catalog/search/suggest?q=${encodeURIComponent(q)}`,
    { signal },
  );
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить подсказки");
  }
  return response.json();
}

export interface SearchPromoConfig {
  collection_ids: number[];
  product_ids: number[];
}

export async function getAdminSearchPromo(): Promise<SearchPromoConfig> {
  const response = await apiFetch("/api/admin/search-promo");
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить настройки поиска");
  }
  return response.json();
}

export async function updateAdminSearchPromo(
  payload: SearchPromoConfig,
): Promise<SearchPromoConfig> {
  const response = await apiFetch("/api/admin/search-promo", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось сохранить настройки поиска");
  }
  return response.json();
}

export interface MarketplaceConfigItem {
  slug: string;
  label: string;
  group: string;
  enabled: boolean;
}

export interface MarketplacesConfig {
  discover_order: string[];
  marketplaces: MarketplaceConfigItem[];
}

export async function getMarketplaces(): Promise<MarketplacesConfig> {
  const response = await fetch(`${API_BASE}/api/catalog/marketplaces`);
  if (!response.ok) {
    throw new ApiError("Не удалось загрузить список магазинов", response.status);
  }
  return response.json();
}

export async function getAdminMarketplaces(): Promise<MarketplacesConfig> {
  const response = await apiFetch("/api/admin/marketplaces");
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить настройки магазинов");
  }
  return response.json();
}

export async function updateAdminMarketplaces(payload: {
  enabled: Record<string, boolean>;
}): Promise<MarketplacesConfig> {
  const response = await apiFetch("/api/admin/marketplaces", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось сохранить настройки магазинов");
  }
  return response.json();
}

export async function checkHealth(): Promise<{ status: string }> {
  const response = await fetch(`${API_BASE}/api/health`);
  if (!response.ok) {
    throw new ApiError("Сервис недоступен", response.status);
  }
  return response.json();
}

export interface CreditPack {
  id: string;
  credits: number;
  price_rub: number;
  label: string;
}

export interface CreditsInfo {
  balance: number;
  lifetime_credited?: number;
  credits_per_check: number;
  credits_per_alternatives_shop?: number;
  alternatives_discovery_cache_hours?: number;
  packs: CreditPack[];
}

export async function getCredits(): Promise<CreditsInfo> {
  const response = await apiFetch("/api/credits");
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить баланс кредитов");
  }
  return response.json();
}

export async function purchaseCredits(
  packId: string
): Promise<{ balance: number; credited: number; pack_id: string; price_rub: number }> {
  const response = await apiFetch("/api/credits/purchase", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pack_id: packId }),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось купить кредиты");
  }
  return response.json();
}

export async function donateCredits(
  amount: number,
): Promise<{ balance: number; donated: number }> {
  const response = await apiFetch("/api/credits/donate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ amount }),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось отправить донат");
  }
  return response.json();
}

export async function requestCreditsWithdraw(
  amount: number,
): Promise<{ balance: number; requested: number; message: string }> {
  const response = await apiFetch("/api/credits/withdraw", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ amount }),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось создать заявку на вывод");
  }
  return response.json();
}

export interface CreditTransaction {
  id: number;
  amount: number;
  balance_after: number;
  reason: string;
  reason_label?: string;
  note?: string | null;
  watch_id?: number | null;
  created_at: string;
}

export interface CreditsHistory {
  balance: number;
  transactions: CreditTransaction[];
}

export async function getCreditsHistory(): Promise<CreditsHistory> {
  const response = await apiFetch("/api/credits/history");
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить историю кредитов");
  }
  return response.json();
}

export interface SolarWalletInfo {
  credits_balance: number;
  bonus_cents: number;
  bonus_usd: number;
  credits_per_dollar: number;
  promo_codes_count: number;
  solar_player_uid?: string | null;
}

export async function getSolarWallet(): Promise<SolarWalletInfo> {
  const response = await apiFetch("/api/solar/wallet");
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить кошелёк");
  }
  return response.json();
}

export interface SolarIntegrationStatus {
  mode: string;
  configured: boolean;
  base_url?: string | null;
  app_id_set?: boolean;
  redirect_uri?: string | null;
  linked: boolean;
  solar_player_uid?: string | null;
}

export async function getSolarIntegration(): Promise<SolarIntegrationStatus> {
  const response = await apiFetch("/api/solar/integration");
  if (!response.ok) {
    throw await parseError(response, "Не удалось проверить интеграцию Solar");
  }
  return response.json();
}

export async function startSolarOAuth(): Promise<{ authorize_url: string; state: string; mode: string }> {
  const response = await apiFetch("/api/solar/oauth/start");
  if (!response.ok) {
    throw await parseError(response, "Не удалось начать вход Solar");
  }
  return response.json();
}

export async function completeSolarOAuth(code: string, state: string): Promise<{
  player_uid: string;
  display_name?: string | null;
  linked_user_id?: number | null;
  mode: string;
}> {
  const response = await apiFetch("/api/solar/oauth/callback", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, state }),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось завершить вход Solar");
  }
  return response.json();
}

export interface SolarPromoRule {
  rule_code: string;
  title: string;
  remaining_quota?: number | null;
}

export async function listSolarRules(): Promise<SolarPromoRule[]> {
  const response = await apiFetch("/api/solar/rules");
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить правила промокодов");
  }
  return response.json();
}

export async function grantSolarReward(
  ruleCode: string,
  idempotencyKey?: string,
): Promise<{
  grant_id: string;
  status: string;
  promo_code?: string | null;
  rule_code?: string | null;
  credits_charged: number;
  credits_balance?: number | null;
}> {
  const response = await apiFetch("/api/solar/rewards/grant", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      rule_code: ruleCode,
      idempotency_key: idempotencyKey || crypto.randomUUID(),
    }),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось выдать промокод Solar");
  }
  return response.json();
}

export type SolarCouponOffer = {
  sku: string;
  title: string;
  face_value_usd: number;
  cost_credits: number;
  blurb: string;
};

export type SolarCoupon = {
  id: number;
  sku: string;
  title: string;
  face_value_usd: number;
  cost_credits: number;
  promo_code: string;
  status: string;
  created_at?: string | null;
};

export async function listSolarCouponCatalog(): Promise<SolarCouponOffer[]> {
  const response = await apiFetch("/api/solar/coupons/catalog");
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить магазин купонов");
  }
  return response.json();
}

export async function listMySolarCoupons(): Promise<SolarCoupon[]> {
  const response = await apiFetch("/api/solar/coupons");
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить купоны");
  }
  return response.json();
}

export async function buySolarCoupon(sku: string): Promise<SolarCoupon> {
  const response = await apiFetch("/api/solar/coupons/buy", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sku }),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось купить купон");
  }
  return response.json();
}

export interface AppNotification {
  id: number;
  kind: string;
  title: string;
  body: string;
  watch_id?: number | null;
  product_id?: number | null;
  image_url?: string | null;
  read_at?: string | null;
  created_at: string;
}

export interface NotificationsList {
  unread_count: number;
  items: AppNotification[];
}

export async function listNotifications(): Promise<NotificationsList> {
  const response = await apiFetch("/api/notifications");
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить уведомления");
  }
  return response.json();
}

export async function getUnreadNotificationCount(): Promise<number> {
  const response = await apiFetch("/api/notifications/unread-count");
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить счётчик уведомлений");
  }
  const data = (await response.json()) as { unread_count: number };
  return data.unread_count;
}

export async function markNotificationRead(id: number): Promise<AppNotification> {
  const response = await apiFetch(`/api/notifications/${id}/read`, { method: "POST" });
  if (!response.ok) {
    throw await parseError(response, "Не удалось отметить уведомление");
  }
  return response.json();
}

export async function markAllNotificationsRead(): Promise<void> {
  const response = await apiFetch("/api/notifications/read-all", { method: "POST" });
  if (!response.ok) {
    throw await parseError(response, "Не удалось отметить все уведомления");
  }
}

export interface AdminUser {
  id: number;
  email: string;
  display_name: string;
  is_admin: boolean;
  created_at: string;
  balance: number;
  watches_count: number;
  public_profile_enabled?: boolean;
  telegram_linked: boolean;
  telegram_username: string | null;
  telegram_chat_id: string | null;
  telegram_notify_enabled: boolean;
}

export interface AdminDashboard {
  users_count: number;
  watches_count: number;
  products_count: number;
  checks_count: number;
  active_watches_count: number;
}

export async function listAdminUsers(): Promise<AdminUser[]> {
  const response = await apiFetch("/api/admin/users");
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить пользователей");
  }
  const data = (await response.json()) as { users: AdminUser[] };
  return data.users;
}

export async function adminGrantCredits(
  userId: number,
  amount: number,
  note?: string,
): Promise<{ user_id: number; credited: number; balance: number }> {
  const response = await apiFetch(`/api/admin/users/${userId}/credits`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ amount, ...(note ? { note } : {}) }),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось начислить кредиты");
  }
  return response.json();
}

export async function getAdminDashboard(): Promise<AdminDashboard> {
  const response = await apiFetch("/api/admin/dashboard");
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить дашборд");
  }
  return response.json();
}

export interface AiTextBatchItem {
  id: number;
  title: string;
  ai_status?: string | null;
  ok: boolean;
  error?: string | null;
  short_description?: string | null;
  description?: string | null;
}

export interface AiTextBatchResult {
  processed: number;
  items: AiTextBatchItem[];
}

export async function adminGenerateProductAiTexts(payload?: {
  limit?: number;
  force?: boolean;
  ids?: number[];
}): Promise<AiTextBatchResult> {
  const response = await apiFetch("/api/admin/ai-text/products/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload ?? { limit: 10 }),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось сгенерировать описания товаров");
  }
  return response.json();
}

export async function adminGenerateCollectionAiTexts(payload?: {
  limit?: number;
  force?: boolean;
  ids?: number[];
}): Promise<AiTextBatchResult> {
  const response = await apiFetch("/api/admin/ai-text/collections/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload ?? { limit: 10 }),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось сгенерировать описания подборок");
  }
  return response.json();
}

export interface ReportReason {
  code: string;
  label: string;
}

export interface ContentReport {
  id: number;
  reporter_user_id?: number | null;
  reporter_name?: string | null;
  target_type: string;
  target_id: number;
  target_title?: string | null;
  target_path?: string | null;
  target_url?: string | null;
  target_marketplace?: string | null;
  target_image_url?: string | null;
  target_type_label?: string | null;
  reason: string;
  reason_label: string;
  comment?: string | null;
  status: string;
  created_at: string;
  resolved_at?: string | null;
  resolved_by_admin_id?: number | null;
  admin_note?: string | null;
}

export async function fetchReportReasons(): Promise<ReportReason[]> {
  const response = await fetch(`${API_BASE}/api/reports/reasons`);
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить причины");
  }
  return response.json();
}

export async function createContentReport(payload: {
  target_type: string;
  target_id: number;
  reason: string;
  comment?: string;
}): Promise<ContentReport> {
  const response = await apiFetch("/api/reports", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось отправить жалобу");
  }
  return response.json();
}

export async function listAdminReports(status = "open"): Promise<ContentReport[]> {
  const response = await apiFetch(
    `/api/admin/reports?status=${encodeURIComponent(status)}`,
  );
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить жалобы");
  }
  return response.json();
}

export async function updateAdminReport(
  id: number,
  payload: { status?: string; admin_note?: string },
): Promise<ContentReport> {
  const response = await apiFetch(`/api/admin/reports/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось обновить жалобу");
  }
  return response.json();
}

export async function adminDeleteProduct(productId: number): Promise<void> {
  const response = await apiFetch(`/api/admin/products/${productId}`, { method: "DELETE" });
  if (!response.ok) {
    throw await parseError(response, "Не удалось удалить товар");
  }
}

export async function adminDeleteCollection(collectionId: number): Promise<void> {
  const response = await apiFetch(`/api/admin/collections/${collectionId}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось удалить подборку");
  }
}

export interface TelegramStatus {
  linked: boolean;
  notify_enabled: boolean;
  username?: string | null;
  chat_id?: string | null;
  bot_username?: string | null;
  deep_link?: string | null;
  link_pending?: boolean;
}

export async function getTelegramStatus(): Promise<TelegramStatus> {
  const response = await apiFetch("/api/telegram/status");
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить статус Telegram");
  }
  return response.json();
}

export async function createTelegramLink(): Promise<{
  deep_link: string;
  bot_username: string;
  expires_at: string;
}> {
  const response = await apiFetch("/api/telegram/link", { method: "POST" });
  if (!response.ok) {
    throw await parseError(response, "Не удалось создать ссылку Telegram");
  }
  return response.json();
}

export async function unlinkTelegram(): Promise<TelegramStatus> {
  const response = await apiFetch("/api/telegram/link", { method: "DELETE" });
  if (!response.ok) {
    throw await parseError(response, "Не удалось отвязать Telegram");
  }
  return response.json();
}

export async function updateTelegramSettings(notifyEnabled: boolean): Promise<TelegramStatus> {
  const response = await apiFetch("/api/telegram/settings", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ notify_enabled: notifyEnabled }),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось сохранить настройки Telegram");
  }
  return response.json();
}

export interface WidgetInfo {
  id: number;
  public_key: string;
  name: string;
  is_active: boolean;
  enable_ozon: boolean;
  enable_wildberries: boolean;
  enable_lamoda: boolean;
  enable_avito: boolean;
  site_priority: string;
  logo_url?: string | null;
  accent_color: string;
  background_color: string;
  text_color: string;
  button_text_color: string;
  embed_snippet: string;
  created_at: string;
}

export interface WidgetPublicInfo {
  public_key: string;
  name: string;
  is_active: boolean;
  enable_ozon: boolean;
  enable_wildberries: boolean;
  enable_lamoda: boolean;
  enable_avito: boolean;
  site_priority: string;
  logo_url?: string | null;
  accent_color: string;
  background_color: string;
  text_color: string;
  button_text_color: string;
  owner?: { id: number; display_name: string } | null;
}

export interface WidgetSiteResult {
  marketplace: string;
  status: string;
  charged: boolean;
  title?: string | null;
  url?: string | null;
  price?: number | null;
  image_url?: string | null;
  error?: string | null;
  search_url?: string | null;
  product_id?: number | null;
  cached?: boolean;
}

export interface WidgetCompareResult {
  query: string;
  mode?: string;
  source_marketplace?: string | null;
  source_url: string;
  results: WidgetSiteResult[];
  charged_total: number;
  balance_after: number;
  quota_exhausted: boolean;
  credits_per_check: number;
  source_product_id?: number | null;
  price_summary?: {
    average_price: number;
    min_price?: number | null;
    max_price?: number | null;
    samples: number;
    source: string;
    product_id?: number | null;
    history_path?: string | null;
  } | null;
}

export async function listWidgets(): Promise<WidgetInfo[]> {
  const response = await apiFetch("/api/widgets");
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить виджеты");
  }
  return response.json();
}

export async function createWidget(name?: string): Promise<WidgetInfo> {
  const response = await apiFetch("/api/widgets", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: name || "Виджет сравнения" }),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось создать виджет");
  }
  return response.json();
}

export async function updateWidget(
  id: number,
  payload: Partial<{
    name: string;
    is_active: boolean;
    enable_ozon: boolean;
    enable_wildberries: boolean;
    enable_lamoda: boolean;
    enable_avito: boolean;
    logo_url: string | null;
    accent_color: string;
    background_color: string;
    text_color: string;
    button_text_color: string;
  }>
): Promise<WidgetInfo> {
  const response = await apiFetch(`/api/widgets/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось обновить виджет");
  }
  return response.json();
}

export async function deleteWidget(id: number): Promise<void> {
  const response = await apiFetch(`/api/widgets/${id}`, { method: "DELETE" });
  if (!response.ok) {
    throw await parseError(response, "Не удалось удалить виджет");
  }
}

export async function fetchPublicWidget(publicKey: string): Promise<WidgetPublicInfo> {
  const response = await fetch(`${API_BASE}/api/widgets/public/${encodeURIComponent(publicKey)}`);
  if (!response.ok) {
    throw await parseError(response, "Виджет не найден");
  }
  return response.json();
}

export async function compareWidgetProduct(
  publicKey: string,
  query: string
): Promise<WidgetCompareResult> {
  let signal: AbortSignal | undefined;
  try {
    signal = AbortSignal.timeout(240_000);
  } catch {
    signal = undefined;
  }
  const response = await fetch(
    `${API_BASE}/api/widgets/public/${encodeURIComponent(publicKey)}/compare`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query }),
      signal,
    }
  );
  if (!response.ok) {
    throw await parseError(response, "Не удалось сравнить цены");
  }
  return response.json();
}

export type WidgetCompareProgress = {
  type: string;
  message?: string;
  step?: number;
  total?: number;
  marketplace?: string;
  result?: WidgetSiteResult;
  payload?: WidgetCompareResult;
  status?: number;
};

export async function compareWidgetProductStream(
  publicKey: string,
  query: string,
  onEvent: (event: WidgetCompareProgress) => void
): Promise<WidgetCompareResult> {
  let signal: AbortSignal | undefined;
  try {
    signal = AbortSignal.timeout(240_000);
  } catch {
    signal = undefined;
  }
  const response = await fetch(
    `${API_BASE}/api/widgets/public/${encodeURIComponent(publicKey)}/compare/stream`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify({ query }),
      signal,
    }
  );
  if (!response.ok) {
    throw await parseError(response, "Не удалось сравнить цены");
  }
  if (!response.body) {
    throw new ApiError("Поток ответа недоступен", 0);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalPayload: WidgetCompareResult | null = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split("\n\n");
    buffer = chunks.pop() || "";
    for (const chunk of chunks) {
      const lines = chunk.split("\n");
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const raw = line.slice(5).trim();
        if (!raw) continue;
        let event: WidgetCompareProgress;
        try {
          event = JSON.parse(raw) as WidgetCompareProgress;
        } catch {
          continue;
        }
        onEvent(event);
        if (event.type === "error") {
          throw new ApiError(event.message || "Ошибка сравнения", event.status || 500);
        }
        if (event.type === "done" && event.payload) {
          finalPayload = event.payload;
        }
      }
    }
  }

  if (!finalPayload) {
    throw new ApiError("Сравнение завершилось без результата", 500);
  }
  return finalPayload;
}

export async function subscribeWidgetEmail(
  publicKey: string,
  payload: { email: string; product_url: string; target_price?: number | null }
): Promise<{ status: string; message: string; debug_code?: string | null }> {
  const response = await fetch(
    `${API_BASE}/api/widgets/public/${encodeURIComponent(publicKey)}/subscribe/email`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
  if (!response.ok) {
    throw await parseError(response, "Не удалось отправить письмо");
  }
  return response.json();
}

export async function confirmWidgetSubscribe(code: string): Promise<{
  token: string;
  user: AuthUser;
  watch_id: number;
}> {
  const response = await fetch(
    `${API_BASE}/api/widgets/subscribe/confirm?code=${encodeURIComponent(code)}`,
    { method: "POST" }
  );
  if (!response.ok) {
    throw await parseError(response, "Не удалось подтвердить подписку");
  }
  const data = (await response.json()) as {
    token: string;
    user: AuthUser;
    watch_id: number;
  };
  storeAuth(data.token, data.user);
  return data;
}


export interface CollectionOwner {
  id: number;
  display_name: string;
  telegram_photo_url?: string | null;
}

export interface CollectionProduct {
  id: number;
  marketplace: string;
  url: string;
  title: string;
  brand_title?: string | null;
  product_subtitle?: string | null;
  image_url?: string | null;
  last_price?: number | null;
  card_price?: number | null;
  regular_price?: number | null;
  prev_card_price?: number | null;
  discount_percent?: number | null;
  prediction?: ProductPredictionPulse | null;
}

export interface CollectionItem {
  id: number;
  product_id: number;
  note?: string | null;
  position: number;
  product: CollectionProduct;
  created_at: string;
}

export interface CollectionInfo {
  id: number;
  public_key: string;
  title: string;
  slug: string;
  description?: string | null;
  is_public: boolean;
  is_owner?: boolean;
  is_system?: boolean;
  is_subscribed?: boolean;
  subscribers_count?: number;
  items_count: number;
  public_path: string;
  created_at: string;
  updated_at: string;
  items?: CollectionItem[];
  owner?: CollectionOwner | null;
  preview_images?: string[];
}

export interface CollectionSummary {
  id: number;
  public_key: string;
  title: string;
  slug: string;
  description?: string | null;
  items_count: number;
  public_path: string;
  is_public?: boolean;
  is_system?: boolean;
  preview_images?: string[];
  owner: CollectionOwner;
  created_at: string;
  updated_at: string;
}

export async function listMyCollections(): Promise<CollectionInfo[]> {
  const response = await apiFetch("/api/collections");
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить подборки");
  }
  return response.json();
}

export async function createCollection(payload: {
  title: string;
  description?: string;
  is_public?: boolean;
}): Promise<CollectionInfo> {
  const response = await apiFetch("/api/collections", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось создать подборку");
  }
  return response.json();
}

export async function fetchMyCollection(id: number): Promise<CollectionInfo> {
  const response = await apiFetch(`/api/collections/${id}`);
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить подборку");
  }
  return response.json();
}

export async function updateCollection(
  id: number,
  payload: { title?: string; description?: string; is_public?: boolean },
): Promise<CollectionInfo> {
  const response = await apiFetch(`/api/collections/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось сохранить подборку");
  }
  return response.json();
}

export async function deleteCollection(id: number): Promise<void> {
  const response = await apiFetch(`/api/collections/${id}`, { method: "DELETE" });
  if (!response.ok) {
    throw await parseError(response, "Не удалось удалить подборку");
  }
}

export async function addToCollection(
  collectionId: number,
  payload: { product_id?: number; url?: string; note?: string },
): Promise<CollectionInfo> {
  const response = await apiFetch(`/api/collections/${collectionId}/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось добавить в подборку");
  }
  return response.json();
}

export async function removeFromCollection(
  collectionId: number,
  productId: number,
): Promise<CollectionInfo> {
  const response = await apiFetch(
    `/api/collections/${collectionId}/items/${productId}`,
    { method: "DELETE" },
  );
  if (!response.ok) {
    throw await parseError(response, "Не удалось убрать из подборки");
  }
  return response.json();
}

export async function listPublicCollections(limit = 100): Promise<CollectionSummary[]> {
  const response = await fetch(
    `${API_BASE}/api/collections/public?limit=${encodeURIComponent(String(limit))}`,
  );
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить подборки");
  }
  return response.json();
}

export async function fetchPublicCollection(publicKey: string): Promise<CollectionInfo> {
  const response = await apiFetch(`/api/collections/public/${encodeURIComponent(publicKey)}`);
  if (!response.ok) {
    throw await parseError(response, "Подборка не найдена");
  }
  return response.json();
}

export async function subscribeToCollection(collectionId: number): Promise<CollectionInfo> {
  const response = await apiFetch(`/api/collections/${collectionId}/subscribe`, {
    method: "POST",
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось подписаться на подборку");
  }
  return response.json();
}

export async function unsubscribeFromCollection(collectionId: number): Promise<CollectionInfo> {
  const response = await apiFetch(`/api/collections/${collectionId}/subscribe`, {
    method: "DELETE",
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось отписаться от подборки");
  }
  return response.json();
}

export async function listUserCollections(userId: number): Promise<CollectionSummary[]> {
  const response = await apiFetch(`/api/users/${userId}/collections`);
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить подборки пользователя");
  }
  return response.json();
}

export interface CollectionMateProduct {
  id: number;
  marketplace: string;
  url: string;
  title: string;
  image_url?: string | null;
  last_price?: number | null;
  card_price?: number | null;
  regular_price?: number | null;
  prev_card_price?: number | null;
  discount_percent?: number | null;
  prediction?: ProductPredictionPulse | null;
}

export interface CollectionMatesGroup {
  id: number;
  public_key: string;
  title: string;
  public_path: string;
  products: CollectionMateProduct[];
}

export async function listProductCollectionMates(
  productId: number,
): Promise<CollectionMatesGroup[]> {
  const response = await apiFetch(`/api/products/${productId}/collection-mates`);
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить товары из подборок");
  }
  return response.json();
}

export async function listProductCollections(
  productId: number,
): Promise<CollectionSummary[]> {
  const response = await apiFetch(`/api/products/${productId}/collections`);
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить подборки товара");
  }
  return response.json();
}

export interface CartItem {
  id: number;
  product_id: number;
  quantity: number;
  title: string;
  marketplace: string;
  product_url: string;
  image_url?: string | null;
  unit_price?: number | null;
  line_total?: number | null;
}

export interface Cart {
  items: CartItem[];
  items_count: number;
  total_rub: number;
}

export interface OrderItem {
  id: number;
  product_id?: number | null;
  title: string;
  marketplace: string;
  product_url: string;
  image_url?: string | null;
  unit_price: number;
  quantity: number;
  line_total: number;
}

export interface OrderEvent {
  id: number;
  status: string;
  title: string;
  body: string;
  created_at: string;
}

export interface OrderStage {
  code: string;
  title: string;
  state: "done" | "current" | "pending" | string;
}

export interface Order {
  id: number;
  status: string;
  status_label: string;
  is_mock: boolean;
  total_rub: number;
  currency: string;
  recipient_name: string;
  recipient_phone: string;
  delivery_address: string;
  payment_method: string;
  payment_method_label: string;
  tracking_code?: string | null;
  stage_changed_at: string;
  next_stage_at?: string | null;
  created_at: string;
  items: OrderItem[];
  events: OrderEvent[];
  stages: OrderStage[];
}

export interface OrderSummary {
  id: number;
  status: string;
  status_label: string;
  total_rub: number;
  items_count: number;
  created_at: string;
  tracking_code?: string | null;
  title: string;
}

export interface CheckoutPayload {
  recipient_name: string;
  recipient_phone: string;
  delivery_address: string;
  payment_method: string;
  product_id?: number;
  quantity?: number;
}

export async function fetchCart(): Promise<Cart> {
  const response = await apiFetch("/api/cart");
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить корзину");
  }
  return response.json();
}

export async function addToCart(productId: number, quantity = 1): Promise<Cart> {
  const response = await apiFetch("/api/cart/items", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ product_id: productId, quantity }),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось добавить в корзину");
  }
  return response.json();
}

export async function updateCartItem(itemId: number, quantity: number): Promise<Cart> {
  const response = await apiFetch(`/api/cart/items/${itemId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ quantity }),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось обновить корзину");
  }
  return response.json();
}

export async function removeCartItem(itemId: number): Promise<Cart> {
  const response = await apiFetch(`/api/cart/items/${itemId}`, { method: "DELETE" });
  if (!response.ok) {
    throw await parseError(response, "Не удалось убрать из корзины");
  }
  return response.json();
}

export async function checkoutOrder(payload: CheckoutPayload): Promise<Order> {
  const response = await apiFetch("/api/orders/checkout", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось оформить заказ");
  }
  return response.json();
}

export async function listOrders(): Promise<OrderSummary[]> {
  const response = await apiFetch("/api/orders");
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить заказы");
  }
  return response.json();
}

export async function fetchOrder(orderId: number): Promise<Order> {
  const response = await apiFetch(`/api/orders/${orderId}`);
  if (!response.ok) {
    throw await parseError(response, "Заказ не найден");
  }
  return response.json();
}

export interface QuestionOwner {
  id: number;
  display_name: string;
}

export interface QuestionProduct {
  id: number;
  title: string;
  marketplace: string;
  url: string;
  image_url?: string | null;
  brand_title?: string | null;
  product_subtitle?: string | null;
  card_price?: number | null;
  last_price?: number | null;
}

export interface QuestionOption {
  id: number;
  product_id: number;
  position: number;
  votes_count: number;
  product: QuestionProduct;
}

export interface QuestionVote {
  id: number;
  option_id: number;
  user_id: number;
  display_name: string;
  comment?: string | null;
  created_at: string;
}

export interface QuestionInfo {
  id: number;
  public_key: string;
  title: string;
  body?: string | null;
  public_path: string;
  is_owner: boolean;
  votes_count: number;
  options: QuestionOption[];
  votes: QuestionVote[];
  my_vote_option_id?: number | null;
  my_vote_comment?: string | null;
  owner?: QuestionOwner | null;
  created_at: string;
}

export interface QuestionSummary {
  id: number;
  public_key: string;
  title: string;
  public_path: string;
  votes_count: number;
  options_count: number;
  created_at: string;
  owner?: QuestionOwner | null;
}

export async function listMyQuestions(limit = 50): Promise<QuestionSummary[]> {
  const response = await apiFetch(`/api/questions/mine?limit=${encodeURIComponent(String(limit))}`);
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить вопросы");
  }
  return response.json();
}

export async function listRecentQuestions(limit = 30): Promise<QuestionSummary[]> {
  const response = await apiFetch(
    `/api/questions/recent?limit=${encodeURIComponent(String(limit))}`,
  );
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить вопросы");
  }
  return response.json();
}

export async function createQuestion(payload: {
  title: string;
  body?: string;
  options: Array<{ product_id?: number; url?: string }>;
}): Promise<QuestionInfo> {
  const response = await apiFetch("/api/questions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось создать вопрос");
  }
  return response.json();
}

export async function fetchPublicQuestion(publicKey: string): Promise<QuestionInfo> {
  const response = await apiFetch(`/api/questions/public/${encodeURIComponent(publicKey)}`);
  if (!response.ok) {
    throw await parseError(response, "Вопрос не найден");
  }
  return response.json();
}

export async function voteOnQuestion(
  publicKey: string,
  payload: { option_id: number; comment?: string },
): Promise<QuestionInfo> {
  const response = await apiFetch(`/api/questions/public/${encodeURIComponent(publicKey)}/vote`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось проголосовать");
  }
  return response.json();
}

export async function deleteQuestion(questionId: number): Promise<void> {
  const response = await apiFetch(`/api/questions/${questionId}`, { method: "DELETE" });
  if (!response.ok) {
    throw await parseError(response, "Не удалось удалить вопрос");
  }
}

export type {
  MiogamesFriends,
  MiogamesGift,
  MiogamesLeaderboard,
  MiogamesLeaderboardEntry,
  MiogamesScore,
  MiogamesStatus,
} from "../lib/miogames";

export async function fetchMiogamesLeaderboard(
  opts: { limit?: number; sort?: "score" | "presses" | "hold" } = {},
): Promise<import("../lib/miogames").MiogamesLeaderboard> {
  const params = new URLSearchParams();
  if (opts.limit) params.set("limit", String(opts.limit));
  if (opts.sort) params.set("sort", opts.sort);
  const qs = params.toString();
  const response = await apiFetch(`/api/miogames/leaderboard${qs ? `?${qs}` : ""}`);
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить рейтинг");
  }
  return response.json();
}

export async function fetchMiogamesWeekLeaderboard(
  opts: { limit?: number } = {},
): Promise<import("../lib/miogames").MiogamesLeaderboard> {
  const params = new URLSearchParams();
  if (opts.limit) params.set("limit", String(opts.limit));
  const qs = params.toString();
  const response = await apiFetch(`/api/miogames/week/leaderboard${qs ? `?${qs}` : ""}`);
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить топ недели");
  }
  return response.json();
}

export async function fetchMiogamesPartnerLeaderboard(
  slug: string,
  opts: { limit?: number } = {},
): Promise<import("../lib/miogames").MiogamesLeaderboard> {
  const params = new URLSearchParams();
  if (opts.limit) params.set("limit", String(opts.limit));
  const qs = params.toString();
  const response = await apiFetch(
    `/api/miogames/partners/${encodeURIComponent(slug)}/leaderboard${qs ? `?${qs}` : ""}`,
  );
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить топ состязания");
  }
  return response.json();
}

export async function fetchMyMiogamesScore(): Promise<import("../lib/miogames").MiogamesScore> {
  const response = await apiFetch("/api/miogames/me");
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить прогресс");
  }
  return response.json();
}

export async function syncMiogamesScore(payload: {
  presses_added: number;
  hold_ms_added: number;
  credits_added?: number;
  gifts?: Array<{
    client_id: string;
    title: string;
    partner: string;
    promo_code: string;
    kind: string;
  }>;
  ref_code?: string | null;
  partner_slug?: string | null;
}): Promise<import("../lib/miogames").MiogamesScore> {
  const response = await apiFetch("/api/miogames/sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось сохранить прогресс");
  }
  return response.json();
}

export async function fetchMiogamesGifts(): Promise<import("../lib/miogames").MiogamesGift[]> {
  const response = await apiFetch("/api/miogames/gifts");
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить подарки");
  }
  return response.json();
}

export async function fetchMiogamesFriends(): Promise<import("../lib/miogames").MiogamesFriends> {
  const response = await apiFetch("/api/miogames/friends");
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить друзей");
  }
  return response.json();
}

export interface MiogamesPresser {
  session_key: string;
  user_id: number | null;
  display_name: string;
  photo_url?: string | null;
  is_me: boolean;
  hold_ms?: number;
  estimated_share?: number;
  pointer_x?: number | null;
  pointer_y?: number | null;
}

export interface MiogamesParticipant {
  user_id: number;
  display_name: string;
  photo_url?: string | null;
  is_me?: boolean;
}

export interface MiogamesLive {
  week_key: string;
  pool_value: number;
  pressers_count: number;
  pressers: MiogamesPresser[];
  grow_per_presser_per_sec: number;
  deflate_per_sec: number;
  week_ends_at: string;
  min_hold_ms_for_payout: number;
  my_week_hold_ms: number;
  eligible_for_payout: boolean;
}

export interface MiogamesChatMessage {
  id: number;
  user_id: number | null;
  display_name: string;
  text: string;
  created_at: string;
  likes_count?: number;
  liked_by_me?: boolean;
  photo_url?: string | null;
}

export async function fetchMiogamesLive(sessionKey?: string): Promise<MiogamesLive> {
  const qs = sessionKey ? `?session_key=${encodeURIComponent(sessionKey)}` : "";
  const response = await apiFetch(`/api/miogames/live${qs}`);
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить общий счёт");
  }
  return response.json();
}

export async function pulseMiogames(payload: {
  session_key: string;
  pressing: boolean;
  hold_delta_ms?: number;
  display_name?: string;
  pointer_x?: number | null;
  pointer_y?: number | null;
}): Promise<MiogamesLive> {
  const response = await apiFetch("/api/miogames/pulse", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось обновить присутствие");
  }
  return response.json();
}

export async function fetchMiogamesChat(afterId = 0, sessionKey?: string): Promise<MiogamesChatMessage[]> {
  const params = new URLSearchParams();
  if (afterId > 0) params.set("after_id", String(afterId));
  if (sessionKey) params.set("session_key", sessionKey);
  const qs = params.toString() ? `?${params}` : "";
  const response = await apiFetch(`/api/miogames/chat${qs}`);
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить чат");
  }
  return response.json();
}

export async function postMiogamesChat(payload: {
  text: string;
  session_key?: string;
  display_name?: string;
}): Promise<MiogamesChatMessage> {
  const response = await apiFetch("/api/miogames/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось отправить сообщение");
  }
  return response.json();
}

export async function likeMiogamesChat(
  messageId: number,
  sessionKey?: string,
): Promise<MiogamesChatMessage> {
  const response = await apiFetch(`/api/miogames/chat/${messageId}/like`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ session_key: sessionKey }),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось поставить лайк");
  }
  return response.json();
}

export interface MiogamesPartner {
  id: number;
  name: string;
  slug: string;
  description: string;
  theme?: string;
  logo_url?: string | null;
  pool_size: number;
  guaranteed_amount: number;
  guaranteed_unlocked?: boolean;
  entry_fee?: number;
  pool_value: number;
  status: string;
  ends_at: string;
  settled_at: string | null;
  created_at: string;
  url: string;
  owner_user_id: number;
  referral_bonus_credits?: number;
}

export interface MiogamesPartnerPayout {
  user_id: number;
  display_name: string;
  payout_credits: number;
  is_me: boolean;
}

export interface MiogamesPartnerLive {
  partner: MiogamesPartner;
  pool_value: number;
  pool_size: number;
  guaranteed_amount: number;
  guaranteed_unlocked?: boolean;
  entry_fee?: number;
  pressers_count: number;
  pressers: MiogamesPresser[];
  participants_count?: number;
  participants?: MiogamesParticipant[];
  grow_per_presser_per_sec: number;
  deflate_per_sec: number;
  ends_at: string;
  min_hold_ms_for_payout: number;
  my_hold_ms: number;
  total_hold_ms?: number;
  total_estimated_share?: number;
  fund_mode?: string;
  drain_per_hold_sec?: number;
  eligible_for_payout: boolean;
  estimated_share?: number | null;
  contribution_pct?: number | null;
  my_entered?: boolean;
  notify_enabled?: boolean;
  sos_available_in_sec?: number;
  status: string;
  payouts?: MiogamesPartnerPayout[];
}

export interface MiogamesPartnerNotifyStatus {
  enabled: boolean;
  sos_available_in_sec: number;
}

export interface MiogamesPartnerSosResult {
  ok: boolean;
  notified: number;
  sos_available_in_sec: number;
  notify_enabled: boolean;
  chat?: MiogamesChatMessage | null;
  bots_invited?: number;
}

export interface MiogamesPartnerPlayer {
  user_id: number;
  display_name: string;
  photo_url?: string | null;
  hold_ms: number;
  contribution_pct?: number | null;
  estimated_share?: number | null;
  is_me?: boolean;
  is_bot?: boolean;
  profile_path: string;
}

export interface MiogamesPartnerPlayers {
  partner_slug: string;
  partner_name: string;
  status: string;
  players: MiogamesPartnerPlayer[];
  players_count: number;
}

export async function fetchMiogamesPartnerPlayers(slug: string): Promise<MiogamesPartnerPlayers> {
  const response = await apiFetch(`/api/miogames/partners/${encodeURIComponent(slug)}/players`);
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить участников");
  }
  return response.json();
}


export type MiogamesQuizQuestionInput = {
  id: string;
  text: string;
  options: string[];
  correct_index: number;
  hint?: string;
  reward_credits: number;
};

export type MiogamesQuizQuestionState = {
  id: string;
  text: string;
  options: string[];
  hint: string;
  reward_credits: number;
  attempts_used: number;
  attempts_left: number;
  solved: boolean;
  locked: boolean;
  earned_credits: number;
};

export type MiogamesQuizState = {
  partner_slug: string;
  partner_name: string;
  status: string;
  attempts_per_question: number;
  questions: MiogamesQuizQuestionState[];
  earned_total: number;
  solved_count: number;
  questions_count: number;
  pool_remaining: number;
  ends_at?: string | null;
};

export async function createMiogamesPartner(payload: {
  name: string;
  description: string;
  theme?: string;
  pool_size: number;
  guaranteed_amount: number;
  entry_fee?: number;
  duration_days?: number;
  duration_minutes?: number;
  logo_url?: string | null;
  ref_code?: string | null;
  quiz?: {
    attempts_per_question: number;
    questions: MiogamesQuizQuestionInput[];
  } | null;
}): Promise<MiogamesPartner> {
  const response = await apiFetch("/api/miogames/partners", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось создать состязание");
  }
  return response.json();
}

export async function fetchMiogamesQuiz(slug: string): Promise<MiogamesQuizState> {
  const response = await apiFetch(`/api/miogames/partners/${encodeURIComponent(slug)}/quiz`);
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить квиз");
  }
  return response.json();
}

export async function answerMiogamesQuiz(
  slug: string,
  questionId: string,
  optionIndex: number,
): Promise<{
  question_id: string;
  correct: boolean;
  credits_awarded: number;
  attempts_used: number;
  attempts_left: number;
  solved: boolean;
  locked: boolean;
  balance: number | null;
  pool_remaining: number;
  message: string;
}> {
  const response = await apiFetch(`/api/miogames/partners/${encodeURIComponent(slug)}/quiz/answer`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question_id: questionId, option_index: optionIndex }),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось отправить ответ");
  }
  return response.json();
}

export async function checkMiogamesPartnerSlug(
  name: string,
): Promise<{ slug: string; available: boolean }> {
  const params = new URLSearchParams();
  params.set("name", name);
  const response = await apiFetch(`/api/miogames/partners/slug-check?${params}`);
  if (!response.ok) {
    throw await parseError(response, "Не удалось проверить ссылку");
  }
  return response.json();
}

export async function updateMiogamesPartner(
  slug: string,
  payload: {
    name?: string;
    description?: string;
    duration_days?: number;
    entry_fee?: number;
  },
): Promise<MiogamesPartner> {
  const response = await apiFetch(`/api/miogames/partners/${encodeURIComponent(slug)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось сохранить изменения");
  }
  return response.json();
}

export async function enterMiogamesPartner(slug: string): Promise<{
  entered: boolean;
  entry_fee: number;
  charged: number;
  balance: number | null;
  pool_value: number;
}> {
  const response = await apiFetch(`/api/miogames/partners/${encodeURIComponent(slug)}/enter`, {
    method: "POST",
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось войти в состязание");
  }
  return response.json();
}

export async function uploadMiogamesPartnerLogo(slug: string, file: File): Promise<MiogamesPartner> {
  const body = new FormData();
  body.append("file", file);
  const response = await apiFetch(`/api/miogames/partners/${encodeURIComponent(slug)}/logo`, {
    method: "POST",
    body,
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить логотип");
  }
  return response.json();
}

export interface MiogamesMyGame {
  id: number;
  name: string;
  slug: string;
  logo_url?: string | null;
  theme?: string;
  status: string;
  pool_size: number;
  pool_value: number;
  ends_at: string;
  settled_at: string | null;
  my_hold_ms: number;
  my_payout_credits: number;
  my_estimated_share?: number | null;
  my_entered: boolean;
}

export interface MiogamesMyGames {
  active: MiogamesMyGame[];
  past: MiogamesMyGame[];
}

export async function fetchMyMiogamesGames(): Promise<MiogamesMyGames> {
  const response = await apiFetch("/api/miogames/my-games");
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить ваши игры");
  }
  return response.json();
}

export async function listMiogamesPartners(mine = false): Promise<MiogamesPartner[]> {
  const response = await apiFetch(`/api/miogames/partners${mine ? "?mine=true" : ""}`);
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить состязания");
  }
  return response.json();
}

export async function fetchMiogamesPartner(slug: string): Promise<MiogamesPartner> {
  const response = await apiFetch(`/api/miogames/partners/${encodeURIComponent(slug)}`);
  if (!response.ok) {
    throw await parseError(response, "Состязание не найдено");
  }
  return response.json();
}

export async function fetchMiogamesPartnerLive(
  slug: string,
  sessionKey?: string,
): Promise<MiogamesPartnerLive> {
  const qs = sessionKey ? `?session_key=${encodeURIComponent(sessionKey)}` : "";
  const response = await apiFetch(`/api/miogames/partners/${encodeURIComponent(slug)}/live${qs}`);
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить пул состязания");
  }
  return response.json();
}

export async function pulseMiogamesPartner(
  slug: string,
  payload: {
    session_key: string;
    pressing: boolean;
    hold_delta_ms?: number;
    display_name?: string;
    pointer_x?: number | null;
    pointer_y?: number | null;
  },
): Promise<MiogamesPartnerLive> {
  const response = await apiFetch(`/api/miogames/partners/${encodeURIComponent(slug)}/pulse`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось обновить присутствие");
  }
  return response.json();
}

export async function fetchMiogamesPartnerChat(
  slug: string,
  afterId = 0,
  sessionKey?: string,
): Promise<MiogamesChatMessage[]> {
  const params = new URLSearchParams();
  if (afterId > 0) params.set("after_id", String(afterId));
  if (sessionKey) params.set("session_key", sessionKey);
  const qs = params.toString() ? `?${params}` : "";
  const response = await apiFetch(`/api/miogames/partners/${encodeURIComponent(slug)}/chat${qs}`);
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить чат");
  }
  return response.json();
}

export async function postMiogamesPartnerChat(
  slug: string,
  payload: { text: string; session_key?: string; display_name?: string },
): Promise<MiogamesChatMessage> {
  const response = await apiFetch(`/api/miogames/partners/${encodeURIComponent(slug)}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось отправить сообщение");
  }
  return response.json();
}

export async function likeMiogamesPartnerChat(
  slug: string,
  messageId: number,
  sessionKey?: string,
): Promise<MiogamesChatMessage> {
  const response = await apiFetch(
    `/api/miogames/partners/${encodeURIComponent(slug)}/chat/${messageId}/like`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_key: sessionKey }),
    },
  );
  if (!response.ok) {
    throw await parseError(response, "Не удалось поставить лайк");
  }
  return response.json();
}

export async function settleMiogamesPartner(slug: string): Promise<MiogamesPartner> {
  const response = await apiFetch(`/api/miogames/partners/${encodeURIComponent(slug)}/settle`, {
    method: "POST",
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось завершить пул");
  }
  return response.json();
}

export async function fetchMiogamesPartnerNotify(slug: string): Promise<MiogamesPartnerNotifyStatus> {
  const response = await apiFetch(`/api/miogames/partners/${encodeURIComponent(slug)}/notify`);
  if (!response.ok) {
    throw await parseError(response, "Не удалось загрузить уведомления");
  }
  return response.json();
}

export async function setMiogamesPartnerNotify(
  slug: string,
  enabled: boolean,
): Promise<MiogamesPartnerNotifyStatus> {
  const response = await apiFetch(`/api/miogames/partners/${encodeURIComponent(slug)}/notify`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ enabled }),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось сохранить уведомления");
  }
  return response.json();
}

export async function postMiogamesPartnerSos(
  slug: string,
  sessionKey?: string,
): Promise<MiogamesPartnerSosResult> {
  const response = await apiFetch(`/api/miogames/partners/${encodeURIComponent(slug)}/sos`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ session_key: sessionKey || "" }),
  });
  if (!response.ok) {
    throw await parseError(response, "Не удалось отправить сигнал");
  }
  return response.json();
}
