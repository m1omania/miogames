import { isSolarHost } from "./solarHost";

/** Canonical partner game (global /frog removed). */
export const MIOGAMES_GAME_SLUG = "skacooha";
export const MIOGAMES_GAME_PATH = `/${MIOGAMES_GAME_SLUG}`;

/**
 * Guaranteed floor G (несгораемая) — kept for another game mode.
 * Off for the current tug contest: create/UI/drain treat G as 0.
 */
export const MIOGAMES_GUARANTEED_FLOOR_ENABLED = false;

/** Effective partner floor for the current game (0 while floor mode is off). */
export function miogamesEffectiveGuaranteed(
  raw: number | null | undefined,
): number {
  if (!MIOGAMES_GUARANTEED_FLOOR_ENABLED) return 0;
  return Math.max(0, Math.floor(Number(raw) || 0));
}

/** Partner game themes — squeeze frames, Pixi boards, or quiz hunt. */
export type PartnerTheme = "frog" | "whale" | "airship" | "tappy" | "quiz";
/** Squeeze creature skins — frame-pack mechanic. */
export type SqueezeTheme = "frog" | "whale";

export const MIOGAMES_PARTNER_THEMES: ReadonlyArray<{
  id: PartnerTheme;
  title: string;
  preview: string;
  hint: string;
}> = [
  {
    id: "frog",
    title: "Лягушка",
    preview: "/frog/frame-001.webp",
    hint: "Жми и держи",
  },
  {
    id: "whale",
    title: "Кит",
    preview: "/whale/frame-001.webp",
    hint: "Жми и держи",
  },
  {
    id: "airship",
    title: "Дирижабль",
    preview: "/airship/theme-preview.svg",
    hint: "Веди курс",
  },
  {
    id: "tappy",
    title: "Тапалка",
    preview: "/tappy/theme-preview.svg",
    hint: "Тап — взлёт",
  },
  {
    id: "quiz",
    title: "Квиз",
    preview: "/solar/nav/promo.svg",
    hint: "Ищи ответы на сайте",
  },
];

/** Games shown / creatable in Solar «Промоакции → Игры». */
export const SOLAR_PROMO_GAME_THEMES: ReadonlyArray<PartnerTheme> = ["airship", "tappy", "quiz"];

/** @deprecated use MIOGAMES_PARTNER_THEMES — kept for squeeze-only UIs */
export const MIOGAMES_SQUEEZE_THEMES: ReadonlyArray<{
  id: SqueezeTheme;
  title: string;
  preview: string;
}> = [
  { id: "frog", title: "Лягушка", preview: "/frog/frame-001.webp" },
  { id: "whale", title: "Кит", preview: "/whale/frame-001.webp" },
];

export interface SqueezeThemePack {
  id: SqueezeTheme;
  frameCount: number;
  framePad: number;
  dir: string;
  /** Spring while held (higher = snappier squash / inflate). */
  pressStiffness: number;
  pressDamping: number;
  pressBoost: number;
  /** Pressure units / sec while expanding after release. */
  releaseSpeed: number;
}

export const MIOGAMES_SQUEEZE_THEME_PACKS: Record<SqueezeTheme, SqueezeThemePack> = {
  frog: {
    id: "frog",
    frameCount: 45,
    framePad: 3,
    dir: "/frog",
    pressStiffness: 220,
    pressDamping: 20,
    pressBoost: 1.65,
    releaseSpeed: 0.58,
  },
  // Whale video ~2.5s inflate; keep release feel, slow the press spring.
  whale: {
    id: "whale",
    frameCount: 61,
    framePad: 3,
    dir: "/whale",
    pressStiffness: 18,
    pressDamping: 10,
    pressBoost: 1,
    releaseSpeed: 0.58,
  },
};

export function normalizePartnerTheme(raw: string | null | undefined): PartnerTheme {
  if (raw === "whale" || raw === "airship" || raw === "tappy" || raw === "quiz") return raw;
  return "frog";
}

export function isQuizTheme(raw: string | null | undefined): boolean {
  return normalizePartnerTheme(raw) === "quiz";
}

/** Hero art for entry/info curtain (protrudes above the sheet). */
export function partnerThemeHeroUrl(theme: PartnerTheme): string {
  switch (theme) {
    case "airship":
      return "/airship/airship.png?v=3";
    case "tappy":
      return "/tappy/theme-preview.svg";
    case "quiz":
      return "/solar/nav/promo.svg";
    case "whale":
      return "/whale/frame-001.webp";
    default:
      return "/frog/frame-001.webp";
  }
}

/** Short centered blurb when the contest has no custom description. */
export function partnerThemeBlurb(theme: PartnerTheme): string {
  switch (theme) {
    case "airship":
      return "Удерживай дирижабль в потоке, чтобы получить вознаграждение";
    case "tappy":
      return "Тапай и держись в воздухе, чтобы получить вознаграждение";
    case "quiz":
      return "Найди ответы в материалах сайта и получи бонусы";
    case "whale":
      return "Жми и держи, чтобы получить вознаграждение";
    default:
      return "Жми и держи, чтобы получить вознаграждение";
  }
}

export function isAirshipTheme(raw: string | null | undefined): boolean {
  return normalizePartnerTheme(raw) === "airship";
}

export function isTappyTheme(raw: string | null | undefined): boolean {
  return normalizePartnerTheme(raw) === "tappy";
}

/** Pixi boards that drive press via onCourseChange (not squeeze frames). */
export function isPixiPlayTheme(raw: string | null | undefined): boolean {
  const t = normalizePartnerTheme(raw);
  return t === "airship" || t === "tappy";
}

export function isSqueezeTheme(raw: string | null | undefined): raw is SqueezeTheme {
  const t = normalizePartnerTheme(raw);
  return t === "frog" || t === "whale";
}

export function normalizeSqueezeTheme(raw: string | null | undefined): SqueezeTheme {
  return raw === "whale" ? "whale" : "frog";
}

export function squeezeFrameUrl(theme: SqueezeTheme, index: number): string {
  const pack = MIOGAMES_SQUEEZE_THEME_PACKS[theme];
  const n = String(Math.max(0, Math.min(pack.frameCount - 1, index)) + 1).padStart(
    pack.framePad,
    "0",
  );
  return `${pack.dir}/frame-${n}.webp`;
}

/** Miogames status, rewards, gifts — keep status tiers in sync with backend. */

export interface MiogamesStatus {
  id: string;
  title: string;
  description: string;
  min_score: number;
  next_id: string | null;
  next_title: string | null;
  next_min_score: number | null;
  progress: number;
}

export interface MiogamesScore {
  press_count: number;
  hold_ms: number;
  score: number;
  rank: number | null;
  status: MiogamesStatus;
  referral_code?: string | null;
  miogames_credits_earned?: number;
  credits_balance?: number | null;
}

export interface MiogamesLeaderboardEntry {
  rank: number;
  user_id: number;
  display_name: string;
  photo_url?: string | null;
  press_count: number;
  hold_ms: number;
  score: number;
  status: MiogamesStatus;
  is_me: boolean;
  contribution_pct?: number | null;
  estimated_share?: number | null;
}

export interface MiogamesLeaderboard {
  sort: string;
  entries: MiogamesLeaderboardEntry[];
  me: MiogamesScore | null;
  global_press_count: number;
  global_hold_ms: number;
}

export interface MiogamesGift {
  id?: number | null;
  client_id: string;
  title: string;
  partner: string;
  promo_code: string;
  kind: string;
  created_at?: string | null;
}

export interface MiogamesFriends {
  referral_code: string;
  referral_percent: number;
  partner_referral_percent?: number;
  friends: Array<{
    user_id: number;
    display_name: string;
    press_count: number;
    hold_ms: number;
    miogames_credits_earned: number;
    score: number;
    status: MiogamesStatus;
  }>;
  total_referral_credits: number;
}

/** Tunables for client-side farming (backend caps still apply). */
/** Classic MioGames: 1 credit = 5 minutes of total hold (can be split across sessions). */
export const MIOGAMES_CREDIT_EVERY_MS = 5 * 60 * 1000;
/** Solar promo: 1 credit (~$0.01) every 12s of hold so the bonus account moves while playing. */
export const SOLAR_CREDIT_EVERY_MS = 12_000;

/** Active hold→credit interval for the current host. */
export function miogamesCreditEveryMs(): number {
  return isSolarHost() ? SOLAR_CREDIT_EVERY_MS : MIOGAMES_CREDIT_EVERY_MS;
}

export const MIOGAMES_GIFT_EVERY_MS = 7000;
export const MIOGAMES_SUPPORT_EVERY_MS = 2200;
export const MIOGAMES_SIGNIFICANT_HOLD_MS = 1800;
export const MIOGAMES_REF_STORAGE_KEY = "miogames-ref-v1";

const LIFETIME_KEY = "miogames-lifetime-v1";
const REWARDS_KEY = "miogames-rewards-v1";

type StoredLifetime = { press_count: number; hold_ms: number };
export type StoredRewards = {
  pending_credits: number;
  /** How many hold-based credits already minted (pending + previously synced). */
  credits_issued: number;
  credit_rate_ms: number;
  gifts: MiogamesGift[];
};

export const MIOGAMES_SUPPORT_MESSAGES = [
  "Дыши — ты справляешься",
  "Ещё чуть-чуть, молодец",
  "Стресс уходит вместе с воздухом",
  "Ты на верном пути",
  "Мягко, ровно, спокойно",
  "Ты делаешь это отлично",
  "Отпусти напряжение",
  "Ещё секунда — и легче",
  "Так держать",
  "Держи ритм, ты в потоке",
];

/** Quick replies for contest chat. */
export const MIOGAMES_CHAT_QUICK_REPLIES = [
  "Держим! 💪",
  "Не отпускай",
  "Ещё чуть-чуть",
  "Мы с тобой",
  "Красавчик",
  "Держись",
  "Давай вместе",
  "Ты справляешься",
];

const GIFT_POOL: Array<Omit<MiogamesGift, "client_id">> = [
  {
    title: "Скидка 5% на заказ",
    partner: "Ozon",
    promo_code: "FROG5",
    kind: "promo",
  },
  {
    title: "Бесплатная доставка",
    partner: "Wildberries",
    promo_code: "SQUISHWB",
    kind: "promo",
  },
  {
    title: "−300 ₽ на первую покупку",
    partner: "Lamoda",
    promo_code: "HOP300",
    kind: "promo",
  },
  {
    title: "Промо на кроссовки",
    partner: "Poizon",
    promo_code: "JUMP15",
    kind: "promo",
  },
  {
    title: "Бонус партнёра",
    partner: "VIP Avenue",
    promo_code: "RIBBIT",
    kind: "promo",
  },
];

export function computeMiogamesScore(pressCount: number, holdMs: number): number {
  const presses = Math.max(0, Math.floor(pressCount));
  const holdSeconds = Math.max(0, Math.floor(holdMs)) / 1000;
  return presses + Math.floor(holdSeconds / 2);
}

const TIERS: Array<{ id: string; title: string; description: string; min_score: number }> = [
  { id: "tadpole", title: "Новичок", description: "Только начал", min_score: 0 },
  { id: "softie", title: "Мякушка", description: "Мягко и робко играешь", min_score: 15 },
  { id: "squeezer", title: "Игрок", description: "Уже в теме", min_score: 50 },
  { id: "bugeye", title: "В потоке", description: "Глаза горят", min_score: 150 },
  { id: "antistress", title: "Антистресс", description: "Официальный терапевт дня", min_score: 400 },
  { id: "legend", title: "Легенда", description: "О тебе шепчут в чатах", min_score: 1000 },
  { id: "overlord", title: "Верховный игрок", description: "Все игры знают тебя", min_score: 5000 },
];

export function resolveMiogamesStatus(score: number): MiogamesStatus {
  const s = Math.max(0, Math.floor(score));
  let current = TIERS[0];
  let next: (typeof TIERS)[number] | null = null;
  for (let i = 0; i < TIERS.length; i++) {
    if (s >= TIERS[i].min_score) {
      current = TIERS[i];
      next = TIERS[i + 1] ?? null;
    } else break;
  }
  const progress =
    next == null
      ? 1
      : Math.min(1, Math.max(0, (s - current.min_score) / Math.max(1, next.min_score - current.min_score)));
  return {
    id: current.id,
    title: current.title,
    description: current.description,
    min_score: current.min_score,
    next_id: next?.id ?? null,
    next_title: next?.title ?? null,
    next_min_score: next?.min_score ?? null,
    progress,
  };
}

export function loadMiogamesLifetime(): StoredLifetime {
  try {
    const raw = localStorage.getItem(LIFETIME_KEY);
    if (!raw) return { press_count: 0, hold_ms: 0 };
    const parsed = JSON.parse(raw) as Partial<StoredLifetime>;
    return {
      press_count: Math.max(0, Math.floor(Number(parsed.press_count) || 0)),
      hold_ms: Math.max(0, Math.floor(Number(parsed.hold_ms) || 0)),
    };
  } catch {
    return { press_count: 0, hold_ms: 0 };
  }
}

export function saveMiogamesLifetime(pressCount: number, holdMs: number): void {
  try {
    localStorage.setItem(
      LIFETIME_KEY,
      JSON.stringify({
        press_count: Math.max(0, Math.floor(pressCount)),
        hold_ms: Math.max(0, Math.floor(holdMs)),
      }),
    );
  } catch {
    /* ignore */
  }
}

export function loadMiogamesRewards(holdMs = 0): StoredRewards {
  const every = miogamesCreditEveryMs();
  try {
    const raw = localStorage.getItem(REWARDS_KEY);
    if (!raw) {
      const baseline = Math.floor(Math.max(0, holdMs) / every);
      return {
        pending_credits: 0,
        credits_issued: baseline,
        credit_rate_ms: every,
        gifts: [],
      };
    }
    const parsed = JSON.parse(raw) as Partial<StoredRewards>;
    const gifts = Array.isArray(parsed.gifts) ? parsed.gifts : [];
    const normalizedGifts = gifts
      .filter((g) => g && typeof g.client_id === "string")
      .map((g) => ({
        client_id: String(g.client_id),
        title: String(g.title || "Подарок"),
        partner: String(g.partner || ""),
        promo_code: String(g.promo_code || ""),
        kind: String(g.kind || "promo"),
        created_at: g.created_at ?? null,
        id: g.id ?? null,
      }));

    const pending = Math.max(0, Math.floor(Number(parsed.pending_credits) || 0));
    const rate = Number(parsed.credit_rate_ms) || 0;
    let issued = Math.max(0, Math.floor(Number(parsed.credits_issued) || 0));

    // Rate changed (e.g. classic ↔ Solar): rebaseline so old hold doesn't dump credits.
    if (rate !== every) {
      issued = Math.floor(Math.max(0, holdMs) / every);
    }

    return {
      pending_credits: pending,
      credits_issued: issued,
      credit_rate_ms: every,
      gifts: normalizedGifts,
    };
  } catch {
    return {
      pending_credits: 0,
      credits_issued: Math.floor(Math.max(0, holdMs) / every),
      credit_rate_ms: every,
      gifts: [],
    };
  }
}

export function saveMiogamesRewards(rewards: StoredRewards): void {
  try {
    const every = miogamesCreditEveryMs();
    localStorage.setItem(
      REWARDS_KEY,
      JSON.stringify({
        pending_credits: Math.max(0, Math.floor(rewards.pending_credits)),
        credits_issued: Math.max(0, Math.floor(rewards.credits_issued)),
        credit_rate_ms: every,
        gifts: rewards.gifts.slice(0, 100),
      }),
    );
  } catch {
    /* ignore */
  }
}

/** Credits earned from total hold time (interval depends on host). */
export function miogamesCreditsFromHold(holdMs: number): number {
  return Math.floor(Math.max(0, holdMs) / miogamesCreditEveryMs());
}

export function miogamesCreditRemainMs(holdMs: number): number {
  const every = miogamesCreditEveryMs();
  const into = Math.max(0, Math.floor(holdMs)) % every;
  return every - into;
}

export function rememberMiogamesRef(code: string | null | undefined): void {
  const cleaned = (code || "").trim().toLowerCase();
  if (!cleaned) return;
  try {
    sessionStorage.setItem(MIOGAMES_REF_STORAGE_KEY, cleaned);
  } catch {
    /* ignore */
  }
}

export function readMiogamesRef(): string | null {
  try {
    const fromSession = sessionStorage.getItem(MIOGAMES_REF_STORAGE_KEY);
    if (fromSession) return fromSession;
  } catch {
    /* ignore */
  }
  try {
    const fromUrl = new URLSearchParams(window.location.search).get("ref");
    if (fromUrl) {
      rememberMiogamesRef(fromUrl);
      return fromUrl.trim().toLowerCase();
    }
  } catch {
    /* ignore */
  }
  return null;
}

export function makeGiftClientId(): string {
  return `g_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function rollMiogamesGift(): MiogamesGift {
  const template = GIFT_POOL[Math.floor(Math.random() * GIFT_POOL.length)];
  return {
    client_id: makeGiftClientId(),
    title: template.title,
    partner: template.partner,
    promo_code: `${template.promo_code}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    kind: template.kind,
    created_at: new Date().toISOString(),
  };
}

export function formatHold(ms: number): string {
  const totalSec = ms / 1000;
  if (totalSec < 60) {
    return `${totalSec.toFixed(totalSec < 10 && totalSec > 0 ? 1 : 0)} с`;
  }
  if (totalSec < 3600) {
    const minutes = Math.floor(totalSec / 60);
    const seconds = Math.floor(totalSec % 60);
    return `${minutes}:${String(seconds).padStart(2, "0")}`;
  }
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  return `${hours}ч ${minutes}м`;
}

/** G1 drain_only: R = (F−G) / (D_sec × H). H default 0.2. */
export const DEFAULT_DRAIN_DENSITY = 0.2;

export type MiogamesDrainMetrics = {
  pumpable: number;
  drainPerHoldSec: number;
  drainPerHoldMin: number;
  drainPerHoldHour: number;
  /** Hours of *one* presser's continuous hold to empty pumpable. */
  holdHoursToEmpty: number;
  pressers: number;
  /** Wall-clock hours until empty if `pressers` press non-stop together. */
  wallHoursToEmpty: number;
  /** Combined drain кр./час for the presser group. */
  teamDrainPerHour: number;
  /** Equal split if all press equally until empty. */
  equalShareCredits: number;
  equalSharePct: number;
};

/** Compact duration for drain calculator (hours → мин / ч / д). */
export function formatDrainDurationHours(hours: number): string {
  const h = Math.max(0, Number(hours) || 0);
  if (h <= 0) return "—";
  if (h < 1 / 60) return "<\u00a01\u00a0мин";
  if (h < 1) {
    const m = Math.max(1, Math.round(h * 60));
    return `${m}\u00a0${pluralRu(m, "минута", "минуты", "минут")}`;
  }
  if (h < 48) {
    const rounded = h < 10 ? Math.round(h * 10) / 10 : Math.round(h);
    const label = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
    return `${label}\u00a0${pluralRu(Math.round(rounded), "час", "часа", "часов")}`;
  }
  const days = h / 24;
  const rounded = days < 10 ? Math.round(days * 10) / 10 : Math.round(days);
  const label = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return `${label}\u00a0${pluralRu(Math.round(rounded), "день", "дня", "дней")}`;
}

export function computeDrainMetrics(opts: {
  poolSize: number;
  guaranteed: number;
  durationSec: number;
  density?: number;
  /** Simultaneous non-stop pressers for wall-clock / share preview. */
  pressers?: number;
}): MiogamesDrainMetrics {
  const fund = Math.max(0, Math.floor(opts.poolSize));
  const floor = Math.max(0, Math.min(fund, Math.floor(opts.guaranteed)));
  const pumpable = Math.max(0, fund - floor);
  const dur = Math.max(1, opts.durationSec);
  const h = Math.max(0.01, opts.density ?? DEFAULT_DRAIN_DENSITY);
  const pressers = Math.max(1, Math.min(10_000, Math.floor(opts.pressers ?? 1) || 1));
  const rate = pumpable > 0 ? pumpable / (dur * h) : 0;
  const holdHoursToEmpty = rate > 0 ? pumpable / rate / 3600 : 0;
  return {
    pumpable,
    drainPerHoldSec: rate,
    drainPerHoldMin: rate * 60,
    drainPerHoldHour: rate * 3600,
    holdHoursToEmpty,
    pressers,
    wallHoursToEmpty: holdHoursToEmpty / pressers,
    teamDrainPerHour: rate * 3600 * pressers,
    equalShareCredits: pressers > 0 ? pumpable / pressers : 0,
    equalSharePct: pressers > 0 ? 100 / pressers : 0,
  };
}

function pluralRu(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

/** Human duration for campaign copy: «2 минуты», «4 часа». */
export function formatCampaignDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  if (totalSec < 60) {
    const s = Math.max(1, totalSec || 1);
    return `${s} ${pluralRu(s, "секунда", "секунды", "секунд")}`;
  }
  const totalMin = Math.floor(totalSec / 60);
  if (totalMin < 60) {
    return `${totalMin} ${pluralRu(totalMin, "минута", "минуты", "минут")}`;
  }
  const hours = Math.floor(totalMin / 60);
  const minutes = totalMin % 60;
  if (hours < 24 && minutes > 0) {
    return `${hours} ${pluralRu(hours, "час", "часа", "часов")} ${minutes} ${pluralRu(minutes, "минута", "минуты", "минут")}`;
  }
  if (hours < 48) {
    return `${hours} ${pluralRu(hours, "час", "часа", "часов")}`;
  }
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  if (remHours > 0) {
    return `${days} ${pluralRu(days, "день", "дня", "дней")} ${remHours} ${pluralRu(remHours, "час", "часа", "часов")}`;
  }
  return `${days} ${pluralRu(days, "день", "дня", "дней")}`;
}

/** Compact timer chip: «4д 8ч», «5ч 20м», «12м». */
export function formatCampaignDurationShort(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  if (totalSec < 60) {
    const s = Math.max(1, totalSec || 1);
    return `${s}с`;
  }
  const totalMin = Math.floor(totalSec / 60);
  if (totalMin < 60) {
    return `${totalMin}м`;
  }
  const hours = Math.floor(totalMin / 60);
  const minutes = totalMin % 60;
  if (hours < 24) {
    return minutes > 0 ? `${hours}ч ${minutes}м` : `${hours}ч`;
  }
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `${days}д ${remHours}ч` : `${days}д`;
}

export function formatCreditsAmount(n: number): string {
  const v = Math.max(0, Math.floor(n));
  return v.toString().replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
}

/**
 * Parse API datetimes. Naive ISO (no Z/offset) is UTC wall-clock from the server —
 * browsers otherwise treat it as local and shift Moscow by −3h (3h campaigns look finished).
 */
export function parseServerDateMs(iso: string | null | undefined): number {
  if (!iso) return NaN;
  const raw = String(iso).trim();
  if (!raw) return NaN;
  if (/[zZ]$/.test(raw) || /[+-]\d{2}:\d{2}$/.test(raw)) {
    return new Date(raw).getTime();
  }
  return new Date(`${raw}Z`).getTime();
}

/** Credits with up to 2 decimals — for live shares / contribution (not wallet integers). */
export function formatCreditsExact(n: number): string {
  const v = Math.max(0, Number(n) || 0);
  if (v >= 100) {
    return formatCreditsAmount(v);
  }
  const fixed = v.toFixed(2).replace(/\.?0+$/, "");
  const [whole, frac] = fixed.split(".");
  const wholeFmt = (whole || "0").replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
  return frac ? `${wholeFmt}.${frac}` : wholeFmt;
}

/**
 * Compact header amounts: fewer digits, less layout jump.
 * <10 → one decimal («3.7»), otherwise whole («96», «120»).
 */
export function formatCreditsHeader(n: number): string {
  const v = Math.max(0, Number(n) || 0);
  if (v < 10) {
    return (Math.round(v * 10) / 10).toFixed(1);
  }
  return Math.round(v)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
}

/**
 * Personal score: hundredths while small so accrual is obvious,
 * then one decimal, then whole.
 */
export function formatCreditsScore(n: number): string {
  const v = Math.max(0, Number(n) || 0);
  if (v < 10) return v.toFixed(2);
  if (v < 100) return (Math.round(v * 10) / 10).toFixed(1);
  return Math.round(v)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
}

/** Early game: show lively accrual (decimals + «растёт»). */
export function isEarlyScoreAccrual(score: number, holdMs: number): boolean {
  return score < 5 || holdMs < 90_000;
}

/**
 * Live drain rate inside the tug coin pill.
 * Slow campaigns are ≪0.01 кр/с — formatCreditsExact would show «0».
 * Compact: «0.23/m», «1.2/s», «10/h» (no arrow, no «кр.»).
 */
export function formatDrainFlowLabel(perSec: number): string {
  const v = Math.max(0, Number(perSec) || 0);
  if (v <= 0) return "0/s";
  if (v >= 0.1) return `${formatCreditsExact(v)}/s`;
  const perMin = v * 60;
  if (perMin >= 0.1) return `${formatCreditsExact(perMin)}/m`;
  const perHour = v * 3600;
  return `${formatCreditsExact(perHour)}/h`;
}

/** Always кр/час for the tug coin — matches create-flow «вместе ≈ кр./час». */
export function formatDrainFlowHourly(perSec: number): string {
  const v = Math.max(0, Number(perSec) || 0);
  const perHour = v * 3600;
  if (perHour <= 0) return "0/ч";
  if (perHour >= 100) return `${Math.round(perHour)}/ч`;
  if (perHour >= 10) return `${(Math.round(perHour * 10) / 10).toFixed(1).replace(/\.0$/, "")}/ч`;
  return `${(Math.round(perHour * 10) / 10).toFixed(1)}/ч`;
}

/**
 * Map linear pumpable progress (0–100) to bar fill width.
 * Kept 1:1 so «взяли 5 из 100» читается как ~5%, not half the bar.
 */
export function tugBarVisualPct(linearPct: number): number {
  return Math.round(Math.min(100, Math.max(0, Number(linearPct) || 0)) * 10) / 10;
}

/**
 * Full-fund bar layout: fill grows through the pumpable zone; 🛡️ sits at F−G
 * (e.g. F=100, G=50 → mark at 50% — center).
 */
export function tugBarFundLayout(opts: {
  contribution: number;
  fund: number;
  floor: number;
}): { fillPct: number; floorMarkPct: number | null; linearPumpablePct: number } {
  const fund = Math.max(1, Number(opts.fund) || 1);
  const floor = Math.max(0, Math.min(fund, Number(opts.floor) || 0));
  const pumpable = Math.max(0, fund - floor);
  const c = Math.max(0, Math.min(pumpable, Number(opts.contribution) || 0));
  const floorMarkPct =
    floor > 0 && floor < fund ? Math.round((pumpable / fund) * 1000) / 10 : null;
  const span = floorMarkPct ?? 100;
  const linearPumpablePct = pumpable > 0 ? Math.min(100, (c / pumpable) * 100) : 0;
  const zoomed = tugBarVisualPct(linearPumpablePct);
  const fillPct = Math.round((zoomed / 100) * span * 10) / 10;
  return { fillPct, floorMarkPct, linearPumpablePct };
}

/**
 * Pair of tug-board amounts with matching digit width (e.g. 99.8 / 00.2).
 * Before drain starts (`decimals: false`) — integers only: 100 / 000.
 */
export function formatCreditsTugPair(
  a: number,
  b: number,
  opts?: { decimals?: boolean },
): [string, string] {
  const left = Math.max(0, Number(a) || 0);
  const right = Math.max(0, Number(b) || 0);
  const useDecimals =
    opts?.decimals ??
    (Math.abs(left - Math.round(left)) >= 0.05 ||
      Math.abs(right - Math.round(right)) >= 0.05);
  const intDigits = Math.max(
    1,
    String(Math.floor((useDecimals ? left : Math.round(left)) + 1e-9)).length,
    String(Math.floor((useDecimals ? right : Math.round(right)) + 1e-9)).length,
  );
  if (!useDecimals) {
    const fmt = (n: number): string => String(Math.round(n)).padStart(intDigits, "0");
    return [fmt(left), fmt(right)];
  }
  const fmt = (n: number): string => {
    const [whole, frac = "0"] = (Math.round(n * 10) / 10).toFixed(1).split(".");
    return `${(whole || "0").padStart(intDigits, "0")}.${frac}`;
  };
  return [fmt(left), fmt(right)];
}

/** Title for wallet history: campaign from note when present. */
export function walletHistoryTitle(tx: {
  reason: string;
  reason_label?: string;
  note?: string | null;
}): string {
  const note = (tx.note || "").trim();
  if (note) {
    return note
      .replace(/:\s*(награда\s+)?[+\-]?\d+(\s*\([^)]*\))?\s*(кр\.?)?\s*$/i, "")
      .replace(/\s*кр\.?\s*$/i, "")
      .trim() || note;
  }
  return (tx.reason_label || tx.reason || "").trim();
}

export function formatWalletDelta(amount: number): string {
  const n = Math.trunc(amount);
  const body = formatCreditsAmount(Math.abs(n));
  if (n > 0) return `+${body}\u00a0кр.`;
  if (n < 0) return `−${body}\u00a0кр.`;
  return `${body}\u00a0кр.`;
}

/** Telegram bot username (without @). */
export const TG_BOT_USERNAME = "miogames_bot";
/** BotFather Direct Link short_name (legacy); prefer Main Mini App links below. */
export const TG_MINIAPP_SHORT_NAME = "MioGames";
/**
 * Main Mini App launch URL — same as bot list «Open» (fullscreen).
 * Format: https://t.me/<bot>?startapp=<param>
 * Avoid t.me/<bot>/MioGames — that Direct Link opens a sheet with «mini app» chrome.
 */
export const TG_MINIAPP_URL = `https://t.me/${TG_BOT_USERNAME}`;
/** HTTPS URL of the Mini App itself — Menu Button / web_app buttons. */
export const TG_MINIAPP_HTTPS_URL = "https://miogames.ru/";

/** Pack slug (+ optional ref) into Telegram startapp (A–Z a–z 0–9 _ -, ≤64). */
export function encodeMiogamesStartapp(
  slug?: string | null,
  referralCode?: string | null,
): string {
  const s = (slug || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 48);
  const r = (referralCode || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 16);
  if (s && r) return `${s}__${r}`.slice(0, 64);
  if (s) return s.slice(0, 64);
  if (r) return `r__${r}`.slice(0, 64);
  return "";
}

export function parseMiogamesStartapp(param: string | null | undefined): {
  slug: string | null;
  ref: string | null;
} {
  const raw = (param || "").trim();
  if (!raw) return { slug: null, ref: null };
  if (raw.startsWith("r__")) {
    const ref = raw.slice(3).replace(/[^a-z0-9]/gi, "") || null;
    return { slug: null, ref };
  }
  const idx = raw.indexOf("__");
  if (idx >= 0) {
    const slug = raw.slice(0, idx).replace(/[^a-z0-9_-]/gi, "") || null;
    const ref = raw.slice(idx + 2).replace(/[^a-z0-9]/gi, "") || null;
    return { slug, ref };
  }
  const slug = raw.replace(/[^a-z0-9_-]/gi, "") || null;
  return { slug, ref: null };
}

/** Read Telegram Direct Link start_param from WebApp / launch hash / query. */
export function readTelegramMiogamesStartParam(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const fromWa = window.Telegram?.WebApp?.initDataUnsafe?.start_param?.trim();
    if (fromWa) return fromWa;
  } catch {
    /* ignore */
  }
  try {
    const q = new URLSearchParams(window.location.search).get("tgWebAppStartParam");
    if (q?.trim()) return q.trim();
  } catch {
    /* ignore */
  }
  try {
    const hash = window.location.hash.replace(/^#/, "");
    if (hash) {
      const fromHash = new URLSearchParams(hash).get("tgWebAppStartParam");
      if (fromHash?.trim()) return fromHash.trim();
    }
  } catch {
    /* ignore */
  }
  return null;
}

/**
 * Apply Direct Link startapp once: remember ref, rewrite `/` → `/{slug}`.
 * Returns the slug to open, if any.
 * Skips history rewrite while Telegram launch hash is present — mutating the
 * pathname during Mini App open can restart the splash screen.
 */
export function applyTelegramMiogamesStartParam(): string | null {
  const { slug, ref } = parseMiogamesStartapp(readTelegramMiogamesStartParam());
  if (ref) rememberMiogamesRef(ref);
  if (!slug || typeof window === "undefined") return slug;
  try {
    const launch =
      window.location.hash.includes("tgWebAppData") ||
      window.location.hash.includes("tgWebApp");
    if (launch) return slug;
    const path = normalizePathForStartapp(window.location.pathname);
    if (path === "/" || path === MIOGAMES_GAME_PATH) {
      const next = `/${encodeURIComponent(slug)}`;
      window.history.replaceState({}, "", `${next}${window.location.search}${window.location.hash}`);
    }
  } catch {
    /* ignore */
  }
  return slug;
}

function normalizePathForStartapp(pathname: string): string {
  if (!pathname || pathname === "/") return "/";
  return pathname.replace(/\/+$/, "") || "/";
}

export function miogamesShareUrl(
  referralCode: string | null | undefined,
  userId?: number | null,
): string {
  const id = typeof userId === "number" && userId > 0 ? userId : null;
  // Profile card stays on the site; game invites use Main Mini App (?startapp=).
  if (id != null) {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const code = (referralCode || "").trim();
    return code
      ? `${origin}/u/${id}?ref=${encodeURIComponent(code)}`
      : `${origin}/u/${id}`;
  }
  const startapp = encodeMiogamesStartapp(MIOGAMES_GAME_SLUG, referralCode);
  return startapp ? `${TG_MINIAPP_URL}?startapp=${startapp}` : TG_MINIAPP_URL;
}

/** Invite link to a specific contest (Main Mini App, fullscreen like list «Open»). */
export function miogamesGameShareUrl(
  slug: string | null | undefined,
  referralCode?: string | null,
): string {
  const startapp = encodeMiogamesStartapp(slug || MIOGAMES_GAME_SLUG, referralCode);
  return startapp ? `${TG_MINIAPP_URL}?startapp=${startapp}` : TG_MINIAPP_URL;
}

const SESSION_KEY = "miogames-session-v1";
const ENTRY_SEEN_PREFIX = "miogames-entry-seen-v1:";

export function getMiogamesSessionKey(): string {
  try {
    const existing = localStorage.getItem(SESSION_KEY);
    if (existing && existing.length >= 8) return existing;
    const next = `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(SESSION_KEY, next);
    return next;
  } catch {
    return `s_${Date.now().toString(36)}`;
  }
}

export function hasSeenMiogamesEntry(slug: string): boolean {
  const key = (slug || "").trim().toLowerCase();
  if (!key) return false;
  try {
    return localStorage.getItem(`${ENTRY_SEEN_PREFIX}${key}`) === "1";
  } catch {
    return false;
  }
}

export function markMiogamesEntrySeen(slug: string): void {
  const key = (slug || "").trim().toLowerCase();
  if (!key) return;
  try {
    localStorage.setItem(`${ENTRY_SEEN_PREFIX}${key}`, "1");
  } catch {
    /* ignore */
  }
}
