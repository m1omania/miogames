export type Marketplace = "avito" | "wildberries" | "ozon" | "lamoda" | "yandex_market" | "mock";

export interface CheckMetrics {
  product_url: string;
  source: string;
  success: boolean;
  duration_ms: number;
  attempts: number;
  request_bytes: number;
  response_bytes: number;
  total_bytes: number;
  total_mb: number;
  content_type?: string | null;
  http_status?: number | null;
  metering?: string;
  /** Client-side stamp when the check finished (for history table). */
  checked_at?: string;
  /** Product prices at check time (stamped on success). */
  price?: number | null;
  card_price?: number | null;
  regular_price?: number | null;
  attempts_detail?: Array<{
    url: string;
    source: string;
    success: boolean;
    duration_ms: number;
    request_bytes: number;
    response_bytes: number;
    content_type?: string | null;
    http_status?: number | null;
    error?: string | null;
  }>;
}

/** Persisted catalog check history from API. */
export interface ProductCheck {
  id: number;
  product_id: number;
  price: number;
  currency: string;
  in_stock: boolean;
  card_price?: number | null;
  regular_price?: number | null;
  stock_qty?: number | null;
  sku?: string | null;
  success: boolean;
  source?: string | null;
  http_status?: number | null;
  duration_ms?: number | null;
  total_bytes?: number | null;
  raw_title?: string | null;
  error?: string | null;
  watch_id?: number | null;
  collected_at: string;
}

export interface ProductWatcher {
  id: number;
  display_name: string;
  target_price?: number | null;
}

export interface Watch {
  id: number;
  title: string;
  product_url: string;
  marketplace: Marketplace | string;
  product_id?: number | null;
  category_slug?: string | null;
  category_name?: string | null;
  target_price: number | null;
  checks_per_day?: number;
  notify_telegram: boolean;
  notify_email: boolean;
  email: string | null;
  is_active: boolean;
  image_url: string | null;
  rating: number | null;
  reviews_count: number | null;
  region: string | null;
  sku: string | null;
  return_period: string | null;
  card_price: number | null;
  regular_price: number | null;
  prev_card_price?: number | null;
    prev_regular_price?: number | null;
    stock_qty: number | null;
    in_stock?: boolean | null;
    min_card_price: number | null;
  max_card_price: number | null;
  min_regular_price: number | null;
  max_regular_price: number | null;
  last_price: number | null;
  last_checked_at: string | null;
  created_at: string;
  last_check_metrics?: CheckMetrics | null;
  /** Users watching the same catalog product. */
  watchers?: ProductWatcher[];
  /** Previously discovered cross-shop analogs from catalog. */
  known_alternatives?: KnownAlternative[];
}

export interface KnownAlternative {
  product_id: number;
  marketplace: string;
  title: string;
  url: string;
  price?: number | null;
  image_url?: string | null;
  history_path?: string | null;
}

export interface WatchCreatePayload {
  product_url: string;
  target_price?: number | null;
  checks_per_day?: number | null;
  notify_telegram?: boolean;
  notify_email?: boolean;
  email?: string | null;
}

export interface WatchUpdatePayload {
  target_price?: number | null;
  checks_per_day?: number | null;
  notify_telegram?: boolean;
  notify_email?: boolean;
  email?: string | null;
}

export interface AlternativeHit {
  marketplace: string;
  title: string;
  url: string;
  price?: number | null;
  image_url?: string | null;
  sku?: string | null;
  product_id?: number | null;
  gender?: string | null;
  condition?: string | null;
  description?: string | null;
  gtin?: string | null;
  brand_sku?: string | null;
  mpn?: string | null;
}

export interface AlternativeShop {
  marketplace: string;
  search_url: string;
  items: AlternativeHit[];
  error?: string | null;
  search_status?: "pending" | "ready" | "failed";
  status_message?: string | null;
}

export interface AlternativesResult {
  query: string;
  shops: AlternativeShop[];
}
