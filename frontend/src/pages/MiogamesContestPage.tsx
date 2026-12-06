import {
  useEffect,
  useRef,
  useState,
  type AnimationEvent,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import {
  MiogamesCursorCanvas,
  type MiogamesCursorCanvasHandle,
} from "../components/MiogamesCursorCanvas";
import { MiogamesUserFace } from "../components/MiogamesUserFace";
import { miogamesAvatarColor, miogamesAvatarInitials } from "../lib/miogamesAvatar";
import { UserAvatar } from "../components/UserAvatar";
import {
  listMiogamesPartners,
  fetchMiogamesChat,
  fetchMiogamesFriends,
  fetchMiogamesGifts,
  fetchMiogamesLeaderboard,
  fetchMiogamesPartner,
  fetchMiogamesPartnerChat,
  fetchMiogamesPartnerLeaderboard,
  fetchMiogamesPartnerPlayers,
  fetchMiogamesWeekLeaderboard,
  fetchMyMiogamesScore,
  getCredits,
  getCreditsHistory,
  purchaseCredits,
  donateCredits,
  requestCreditsWithdraw,
  likeMiogamesChat,
  likeMiogamesPartnerChat,
  postMiogamesChat,
  postMiogamesPartnerChat,
  pulseMiogames,
  pulseMiogamesPartner,
  syncMiogamesScore,
  updateMiogamesPartner,
  enterMiogamesPartner,
  setMiogamesPartnerNotify,
  postMiogamesPartnerSos,
  ApiError,
  type MiogamesChatMessage,
  type MiogamesFriends,
  type MiogamesGift,
  type MiogamesLeaderboard,
  type MiogamesLive,
  type MiogamesPartner,
  type MiogamesPartnerPlayer,
  type MiogamesPartnerPlayers,
  type CreditPack,
  type CreditTransaction,
  type MiogamesParticipant,
  type MiogamesPartnerLive,
  type MiogamesPartnerPayout,
  type MiogamesPresser,
} from "../api/client";
import { PartnerRichText } from "../components/PartnerRichText";
import { MiogamesContestTerms } from "../components/MiogamesContestTerms";
import { MiogamesCoinFountain } from "../components/MiogamesCoinFountain";
import { MiogamesFloatPops } from "../components/MiogamesFloatPops";
import { MiogamesRewardFlyToChip } from "../components/MiogamesRewardFlyToChip";
import { MiogamesTelegramDebug } from "../components/MiogamesTelegramDebug";
import { MiogamesBubble } from "../components/MiogamesBubble";
import { MiogamesProfilePanel } from "../components/MiogamesProfilePanel";
import { MiogamesMoneyOdometer } from "../components/MiogamesMoneyOdometer";
import { MiogamesWalletCoinBurst } from "../components/MiogamesWalletCoinBurst";
import type { AuthUser } from "../lib/auth";
import { useAuthGate } from "../lib/authGate";
import { formatLocalDateTime } from "../lib/datetime";
import { resetMobileViewport } from "../lib/mobileViewport";
import {
  playMiogamesCompress,
  playMiogamesRelease,
  stopMiogamesRelease,
  unlockMiogamesAudio,
} from "../lib/miogamesAudio";
import {
  miogamesHapticCombo,
  miogamesHapticPress,
  miogamesHapticRelease,
  miogamesHapticSuccess,
  miogamesHapticTap,
} from "../lib/miogamesHaptics";
import {
  MIOGAMES_GIFT_EVERY_MS,
  MIOGAMES_SIGNIFICANT_HOLD_MS,
  MIOGAMES_CHAT_QUICK_REPLIES,
  MIOGAMES_SQUEEZE_THEME_PACKS,
  computeMiogamesScore,
  formatCampaignDuration,
  formatCampaignDurationShort,
  formatCreditsAmount,
  formatCreditsExact,
  formatDrainFlowHourly,
  formatHold,
  miogamesEffectiveGuaranteed,
  isAirshipTheme,
  isPixiPlayTheme,
  isQuizTheme,
  isTappyTheme,
  isEarlyScoreAccrual,
  parseServerDateMs,
  tugBarFundLayout,
  formatWalletDelta,
  miogamesCreditEveryMs,
  miogamesCreditsFromHold,
  miogamesGameShareUrl,
  miogamesShareUrl,
  squeezeFrameUrl,
  getMiogamesSessionKey,
  hasSeenMiogamesEntry,
  loadMiogamesLifetime,
  loadMiogamesRewards,
  markMiogamesEntrySeen,
  normalizePartnerTheme,
  normalizeSqueezeTheme,
  partnerThemeBlurb,
  partnerThemeHeroUrl,
  readMiogamesRef,
  rememberMiogamesRef,
  resolveMiogamesStatus,
  rollMiogamesGift,
  saveMiogamesLifetime,
  saveMiogamesRewards,
  walletHistoryTitle,
  type PartnerTheme,
  type SqueezeTheme,
} from "../lib/miogames";
import { MiogamesAirshipBoard } from "../components/MiogamesAirshipBoard";
import { MiogamesTappyBoard } from "../components/MiogamesTappyBoard";
import { SolarQuizPage } from "./SolarQuizPage";
import { preloadMiogamesPixiAssets } from "../lib/miogamesPixiPreload";
import { formatSolarUsd, isSolarHost, solarCreditsToUsd } from "../lib/solarHost";
import { isMiogamesWebBrowser, isTelegramClientLikely } from "../lib/telegramAuth";
import {
  miogamesResultShareText,
  shareFrogResultCard,
  snapshotFrogResultCard,
} from "../lib/miogamesResultShare";

/** Solar shows bonus $; MioGames keeps credits. */
function formatPlayAmount(
  n: number,
  opts?: { exact?: boolean; signed?: boolean; bare?: boolean },
): string {
  if (isSolarHost()) {
    if (opts?.bare) {
      const usd = solarCreditsToUsd(n);
      const digits = !opts?.exact && usd >= 10 ? 0 : 2;
      return usd.toLocaleString("ru-RU", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      });
    }
    return formatSolarUsd(n, {
      signed: opts?.signed,
      plus: opts?.signed,
      compact: !opts?.exact,
    });
  }
  const body = opts?.exact ? formatCreditsExact(n) : formatCreditsAmount(Math.floor(n));
  if (opts?.bare) return body;
  if (opts?.signed) {
    if (n > 0) return `+${body}\u00a0кр.`;
    if (n < 0) return `−${body}\u00a0кр.`;
  }
  return `${body}\u00a0кр.`;
}

function playCurrencyShort(): string {
  return isSolarHost() ? "$" : "кр.";
}

/** Rewrite tip / status copy for Solar bonus dollars. */
function solarizePlayCopy(text: string): string {
  if (!isSolarHost()) return text;
  return text
    .replace(/кредиты/gi, "доллары")
    .replace(/кредитов/gi, "долларов")
    .replace(/кредит/gi, "доллар")
    .replace(/баллы/gi, "доллары")
    .replace(/баллов/gi, "долларов")
    .replace(/балл/gi, "доллар")
    .replace(/\bкр\./g, "$");
}

gsap.registerPlugin(useGSAP);

/**
 * Lite HUD experiment (feature/lite-hud): hide fund + common contribution on the
 * contest surface. Personal score + timer stay. Mechanics unchanged.
 */
const MIOGAMES_LITE_HUD = true;

/** Must match backend `SOS_COOLDOWN` (5 minutes). */
const MIOGAMES_SOS_COOLDOWN_SEC = 300;

function formatSosWait(sec: number): string {
  if (sec >= 60) {
    const m = Math.ceil(sec / 60);
    return `${m} мин.`;
  }
  return `${sec} сек.`;
}

type LiveView = {
  pool_value: number;
  pressers_count: number;
  pressers: MiogamesPresser[];
  participants_count?: number;
  participants?: MiogamesParticipant[];
  grow_per_presser_per_sec: number;
  deflate_per_sec: number;
  ends_label: string;
  my_hold_ms: number;
  total_hold_ms?: number;
  total_estimated_share?: number;
  eligible_for_payout: boolean;
  title: string;
  subtitle: string;
  description?: string;
  logo_url?: string | null;
  pool_cap?: number;
  guaranteed?: number;
  guaranteed_unlocked?: boolean;
  estimated_share?: number | null;
  contribution_pct?: number | null;
  drain_per_hold_sec?: number;
  min_hold_ms_for_payout?: number;
  ends_at?: string | null;
  status?: string;
  payouts?: MiogamesPartnerPayout[];
  entry_fee?: number;
  my_entered?: boolean;
  notify_enabled?: boolean;
  sos_available_in_sec?: number;
};

function fromGlobalLive(data: MiogamesLive): LiveView {
  return {
    pool_value: data.pool_value,
    pressers_count: data.pressers_count,
    pressers: data.pressers,
    grow_per_presser_per_sec: data.grow_per_presser_per_sec,
    deflate_per_sec: data.deflate_per_sec,
    ends_label: data.week_key,
    my_hold_ms: data.my_week_hold_ms,
    eligible_for_payout: data.eligible_for_payout,
    min_hold_ms_for_payout: data.min_hold_ms_for_payout,
    title: "Общий счёт",
    subtitle: "Кредиты набираются, пока кто-то в игре",
  };
}

function fromPartnerLive(data: MiogamesPartnerLive): LiveView {
  const guaranteed = miogamesEffectiveGuaranteed(data.guaranteed_amount);
  return {
    pool_value: data.pool_value,
    pressers_count: data.pressers_count,
    pressers: data.pressers,
    participants_count: Math.max(
      0,
      Number(data.participants_count) || (data.participants?.length ?? 0),
    ),
    participants: data.participants ?? [],
    grow_per_presser_per_sec: data.grow_per_presser_per_sec,
    deflate_per_sec: data.deflate_per_sec,
    ends_label: data.partner.name,
    my_hold_ms: data.my_hold_ms,
    total_hold_ms: Math.max(0, Number(data.total_hold_ms) || 0),
    total_estimated_share: Math.max(0, Number(data.total_estimated_share) || 0),
    eligible_for_payout: data.eligible_for_payout,
    title: data.partner.name,
    subtitle:
      guaranteed > 0
        ? `Играйте — фонд тает до несгораемой ${formatPlayAmount(guaranteed)}, общий вклад растёт`
        : `Играйте — фонд тает, общий вклад растёт`,
    description: data.partner.description || "",
    logo_url: data.partner.logo_url || null,
    pool_cap: data.pool_size,
    guaranteed,
    guaranteed_unlocked: Boolean(data.guaranteed_unlocked),
    estimated_share: data.estimated_share ?? null,
    contribution_pct:
      typeof data.contribution_pct === "number" ? data.contribution_pct : null,
    drain_per_hold_sec:
      typeof data.drain_per_hold_sec === "number" ? data.drain_per_hold_sec : undefined,
    min_hold_ms_for_payout: data.min_hold_ms_for_payout,
    ends_at: data.ends_at,
    status: data.status,
    payouts: data.payouts ?? [],
    entry_fee: data.entry_fee ?? data.partner.entry_fee ?? 0,
    my_entered: Boolean(data.my_entered),
    notify_enabled: Boolean(data.notify_enabled),
    sos_available_in_sec: Math.max(0, Number(data.sos_available_in_sec) || 0),
  };
}

/** Short remaining time for the in-chip timer. */
function formatRemainSeconds(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  return `${sec}\u00a0с`;
}

type HoldCoachPhase = "early" | "half" | "last10" | "unlocked";

function holdCoachPhase(remainMs: number, thresholdMs: number): HoldCoachPhase {
  if (thresholdMs <= 0 || remainMs <= 0) return "unlocked";
  if (remainMs <= 10_000) return "last10";
  if (remainMs <= thresholdMs / 2) return "half";
  return "early";
}

function peopleCountLabel(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} человек`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} человека`;
  return `${n} человек`;
}

function playersCountLabel(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} игрок`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} игрока`;
  return `${n} игроков`;
}

/** Countdown as MM:SS for the last hour. */
function formatUrgentCountdown(leftSec: number): string {
  const sec = Math.max(0, Math.floor(leftSec));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/** Campaign timer chip: compact «4д 8ч», «5ч 20м». */
function formatCountdownClock(endsAt: string | null | undefined, nowMs: number): string | null {
  if (!endsAt) return null;
  const end = parseServerDateMs(endsAt);
  if (!Number.isFinite(end)) return null;
  const leftMs = Math.max(0, end - nowMs);
  if (leftMs <= 0) return "готово";
  return formatCampaignDurationShort(leftMs);
}

const MIOGAMES_TIMER_URGENT_SEC = 3600;

type MiogamesCampaignTimer = {
  mode: "active" | "urgent" | "over";
  label: string;
};

function resolveCampaignTimer(
  live: { status?: string; ends_at?: string | null } | null | undefined,
  nowMs: number,
): MiogamesCampaignTimer | null {
  if (!live) return null;
  if (live.status === "settled") {
    return { mode: "over", label: "Стоп" };
  }
  if (!live.ends_at) return null;
  const end = parseServerDateMs(live.ends_at);
  if (!Number.isFinite(end)) return null;
  const leftSec = Math.floor((end - nowMs) / 1000);
  if (leftSec <= 0) {
    return { mode: "over", label: "Стоп" };
  }
  if (leftSec < MIOGAMES_TIMER_URGENT_SEC) {
    return { mode: "urgent", label: formatUrgentCountdown(leftSec) };
  }
  const label = formatCountdownClock(live.ends_at, nowMs);
  if (!label) return null;
  return { mode: "active", label };
}

function partnerInitial(name: string | null | undefined): string {
  const ch = (name || "?").trim().charAt(0);
  return ch ? ch.toUpperCase() : "?";
}

/** Nudge nearby scene props toward the finger while holding. */
function updateSceneMagnet(
  scene: HTMLElement,
  finger: { x: number; y: number } | null,
): void {
  const nodes = scene.querySelectorAll<HTMLElement>("[data-miogames-magnet]");
  if (!finger) {
    nodes.forEach((el) => {
      el.style.setProperty("--miogames-magnet-x", "0px");
      el.style.setProperty("--miogames-magnet-y", "0px");
    });
    return;
  }
  if (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    return;
  }
  const sceneRect = scene.getBoundingClientRect();
  if (sceneRect.width < 8 || sceneRect.height < 8) return;
  const maxPull = 14;
  const radius = 0.55;
  const fx = finger.x * sceneRect.width;
  const fy = finger.y * sceneRect.height;
  const norm = Math.min(sceneRect.width, sceneRect.height);

  nodes.forEach((el) => {
    const r = el.getBoundingClientRect();
    const curMx = parseFloat(el.style.getPropertyValue("--miogames-magnet-x")) || 0;
    const curMy = parseFloat(el.style.getPropertyValue("--miogames-magnet-y")) || 0;
    const restX = r.left + r.width / 2 - sceneRect.left - curMx;
    const restY = r.top + r.height / 2 - sceneRect.top - curMy;
    const dx = fx - restX;
    const dy = fy - restY;
    const distPx = Math.hypot(dx, dy);
    const distN = distPx / norm;
    if (distN < 0.035 || distN > radius || distPx < 1) {
      el.style.setProperty("--miogames-magnet-x", "0px");
      el.style.setProperty("--miogames-magnet-y", "0px");
      return;
    }
    const t = 1 - distN / radius;
    const ease = t * t * (3 - 2 * t);
    const pull = maxPull * ease;
    el.style.setProperty("--miogames-magnet-x", `${((dx / distPx) * pull).toFixed(2)}px`);
    el.style.setProperty("--miogames-magnet-y", `${((dy / distPx) * pull).toFixed(2)}px`);
  });
}

function MiogamesBoardAvatar({
  name,
  photoUrl,
  userId,
}: {
  name: string;
  photoUrl?: string | null;
  userId: number;
}) {
  return (
    <MiogamesUserFace
      className="miogames-board-avatar"
      name={name}
      photoUrl={photoUrl}
      userId={userId}
    />
  );
}

function miogamesPresserPoint(p: MiogamesPresser): { x: number; y: number } | null {
  if (typeof p.pointer_x !== "number" || typeof p.pointer_y !== "number") return null;
  return { x: clamp01(p.pointer_x), y: clamp01(p.pointer_y) };
}

/** Peers for the canvas cursor layer (excludes me). */
function liveCursorPeers(
  view: LiveView,
): Array<{
  key: string;
  name: string;
  photoUrl?: string | null;
  share: number;
  holdMs: number;
  x: number;
  y: number;
}> {
  return view.pressers
    .filter((p) => !p.is_me && Boolean(p.session_key))
    .map((p) => {
      const pt = miogamesPresserPoint(p);
      return {
        key: p.session_key,
        name: (p.display_name || "Игрок").trim() || "Игрок",
        photoUrl: p.photo_url,
        share: Math.max(0, Number(p.estimated_share) || 0),
        holdMs: Math.max(0, p.hold_ms ?? 0),
        x: pt?.x ?? 0.5,
        y: pt?.y ?? 0.52,
      };
    });
}

/** Draft tone-of-voice lines — swap later without touching layout. */
type LiveStatusTone =
  | "you"
  | "up"
  | "down"
  | "floor"
  | "empty"
  | "full"
  | "settled"
  | "idle"
  | "credit"
  | "gift"
  | "chat"
  | "join"
  | "sos"
  | "system";

type LiveStatusPayload = {
  emoji?: string;
  text: string;
  tone: LiveStatusTone;
  photoUrl?: string | null;
  avatarName?: string;
};

function settledMyReward(live: LiveView): number {
  const mine = (live.payouts ?? []).find((row) => row.is_me);
  return Math.max(0, Math.floor(mine?.payout_credits ?? 0));
}

function miogamesSettleSeenKey(slug: string, userId: number | string): string {
  return `miogames-settle-seen:${slug}:${userId}`;
}

function readFrogSettleSeen(slug: string, userId: number | string): boolean {
  try {
    return window.localStorage.getItem(miogamesSettleSeenKey(slug, userId)) === "1";
  } catch {
    return false;
  }
}

function writeFrogSettleSeen(slug: string, userId: number | string): void {
  try {
    window.localStorage.setItem(miogamesSettleSeenKey(slug, userId), "1");
  } catch {
    /* ignore */
  }
}

type SettleCeremony = {
  key: number;
  reward: number;
  phase: "announce" | "fly" | "done";
};

function settledTotalWin(live: LiveView): number {
  const fromPayouts = (live.payouts ?? []).reduce(
    (sum, row) => sum + Math.max(0, row.payout_credits || 0),
    0,
  );
  if (fromPayouts > 0) return fromPayouts;
  return Math.max(0, Math.floor(live.pool_value ?? 0));
}

function miogamesSettledStatusPayload(live: LiveView, tick: number): LiveStatusPayload {
  const total = settledTotalWin(live);
  const mine = settledMyReward(live);
  const phase = tick % 2;
  if (phase === 0) {
    return {
      emoji: "✅",
      text: `Состязание окончено — общий выигрыш ${formatCreditsAmount(total)}`,
      tone: "settled",
    };
  }
  if (mine > 0) {
    return {
      emoji: "🏆",
      text: `Раздача завершена. Ваша награда ${formatCreditsAmount(mine)}`,
      tone: "settled",
    };
  }
  return {
    emoji: "🏁",
    text: "Раздача завершена. Вы не в раздаче",
    tone: "settled",
  };
}

function pickStatusPayload(lines: LiveStatusPayload[], tick: number, salt: string): LiveStatusPayload {
  if (!lines.length) return { emoji: "🐸", text: "", tone: "idle" };
  let h = tick * 17;
  for (let i = 0; i < salt.length; i += 1) h = (h * 31 + salt.charCodeAt(i)) >>> 0;
  return lines[h % lines.length]!;
}

/** Base game-status lines (idle / growing / deflating / …). */
const MIOGAMES_STATUS_YOU: LiveStatusPayload[] = [
  { emoji: "💪", text: "Ты в игре — супер!", tone: "you" },
  { emoji: "✊", text: "Так держать!", tone: "you" },
  { emoji: "🔥", text: "Держи крепче!", tone: "you" },
  { emoji: "🐸", text: "Не отпускай!", tone: "you" },
  { emoji: "⏱️", text: "Чем дольше в игре, тем больше бонусов начисляется", tone: "you" },
];
const MIOGAMES_STATUS_GROWING: LiveStatusPayload[] = [
  { emoji: "📈", text: "Фонд тает — общий вклад растёт!", tone: "up" },
  { emoji: "🔄", text: "Бонусы перетекают в общий вклад", tone: "up" },
  { emoji: "✨", text: "Есть контакт — вклад копится!", tone: "up" },
  { emoji: "🚀", text: "Играйте — вынимайте фонд!", tone: "up" },
  { emoji: "⏱️", text: "% — твоя доля времени среди всех; кр. = % × пирог", tone: "up" },
];
const MIOGAMES_STATUS_DEFLATING: LiveStatusPayload[] = [
  { emoji: "💤", text: "Никого в игре — фонд не тает", tone: "down" },
  { emoji: "👆", text: "Давай играть — копите общий вклад!", tone: "down" },
  { emoji: "⚠️", text: "Играй — перекачивай бонусы из фонда!", tone: "down" },
  { emoji: "⏱️", text: "% — доля времени; кр. = % × пирог", tone: "down" },
];
const MIOGAMES_STATUS_DEFLATING_TO_FLOOR: LiveStatusPayload[] = [
  { emoji: "🛡️", text: "Почти у несгораемой — щит уже близко", tone: "down" },
  { emoji: "⬇️", text: "Ниже несгораемой фонд не уйдёт", tone: "down" },
  { emoji: "👆", text: "Играй — успейте вынуть до конца срока", tone: "down" },
];
const MIOGAMES_STATUS_FLOOR_UNLOCK: LiveStatusPayload[] = [
  {
    emoji: "🛡️",
    text: "Несгораемая! Фонд дальше не тает — копите доли",
    tone: "floor",
  },
  {
    emoji: "✨",
    text: "Щит активирован — весь вынутый вклад уже ваш пирог",
    tone: "floor",
  },
  {
    emoji: "🎉",
    text: "Дошли до несгораемой — играйте дальше за долю",
    tone: "floor",
  },
];
const MIOGAMES_STATUS_FLOOR: LiveStatusPayload[] = [
  { emoji: "🛡️", text: "Несгораемая держит — фонд больше не тает", tone: "floor" },
  { emoji: "🏁", text: "Пирог полный — играй, копи свою долю %", tone: "floor" },
  { emoji: "👆", text: "Играй — общий вклад уже max, растёт твоя доля", tone: "floor" },
];
const MIOGAMES_STATUS_IDLE: LiveStatusPayload[] = [
  { emoji: "😴", text: "Играй — перекачивай фонд в общий вклад", tone: "idle" },
  { emoji: "👀", text: "Пока все отдыхают", tone: "idle" },
  { emoji: "👆", text: "Давай играть!", tone: "idle" },
  { emoji: "⏱️", text: "% — доля времени; кр. = % × пирог", tone: "idle" },
];
const MIOGAMES_STATUS_EMPTY: LiveStatusPayload[] = [
  { emoji: "🫙", text: "Фонд полный — начните жать", tone: "empty" },
  { emoji: "⏰", text: "Разбуди игру", tone: "empty" },
  { emoji: "👆", text: "Играй — общий вклад пойдёт вверх", tone: "empty" },
];
const MIOGAMES_STATUS_FULL: LiveStatusPayload[] = [
  { emoji: "🛡️", text: "Вынули всё до несгораемой — щит держит", tone: "floor" },
  { emoji: "✊", text: "Держи — копи долю в общем вкладе", tone: "floor" },
  { emoji: "⏱️", text: "Дольше в игре — больше кр. при раздаче", tone: "floor" },
];
const MIOGAMES_STATUS_FULL_PRESSING: LiveStatusPayload[] = [
  { emoji: "🛡️", text: "Щит! Пирог полный — копишь % в нём", tone: "floor" },
  { emoji: "💪", text: "Так держать — растёт твоя доля, не сумма пирога", tone: "floor" },
  { emoji: "⏱️", text: "Дольше в игре — больше кр. при раздаче", tone: "floor" },
];

/** First-minute reward unlock coaching (timer in metrics). */
const MIOGAMES_HOLD_EARLY: LiveStatusPayload[] = [
  { emoji: "✊", text: "Держи крепче! Минута — и пойдёт награда", tone: "you" },
  { emoji: "💪", text: "Ты в игре — супер!", tone: "you" },
  { emoji: "🔥", text: "Так держать!", tone: "you" },
  { emoji: "🐸", text: "Не отпускай!", tone: "you" },
  { emoji: "⏱️", text: "Чем дольше в игре, тем больше бонусов начисляется", tone: "you" },
];

const MIOGAMES_HOLD_HALF: LiveStatusPayload[] = [
  { emoji: "💪", text: "Половина позади — так держать!", tone: "you" },
  { emoji: "✨", text: "Уже середина — не отпускай!", tone: "you" },
  { emoji: "🔥", text: "Отлично! Вторая половина — твоя", tone: "you" },
  { emoji: "🐸", text: "Ещё немного — и пойдёт награда", tone: "you" },
];

const MIOGAMES_HOLD_UNLOCKED: LiveStatusPayload = {
  emoji: "🎉",
  text: "Ура! Доля в фонде копится — держи дальше",
  tone: "credit",
};

function holdUnlockCoachPayload(
  remainMs: number,
  thresholdMs: number,
  tick: number,
): LiveStatusPayload {
  const phase = holdCoachPhase(remainMs, thresholdMs);
  const remainSec = Math.max(0, Math.ceil(remainMs / 1000));
  switch (phase) {
    case "unlocked":
      return MIOGAMES_HOLD_UNLOCKED;
    case "last10":
      return {
        emoji: "🔥",
        text:
          remainSec <= 1
            ? "Последняя секунда — не отпускай!"
            : `Осталось ${remainSec} сек — держи крепче!`,
        tone: "you",
      };
    case "half":
      return pickStatusPayload(MIOGAMES_HOLD_HALF, tick, "hold-half");
    default:
      return pickStatusPayload(MIOGAMES_HOLD_EARLY, tick, "hold-early");
  }
}

/** Legacy grow-pool helpers — floor mark still used for guaranteed label math. */
function miogamesLiveFloor(live: LiveView): number {
  if (!live.guaranteed_unlocked) return 0;
  return miogamesEffectiveGuaranteed(live.guaranteed);
}

function miogamesLiveStatusTone(opts: {
  live: LiveView;
  pressing: boolean;
}): Exclude<LiveStatusTone, "credit" | "gift" | "chat" | "join" | "sos" | "system"> {
  const { live, pressing } = opts;
  if (live.status === "settled") return "settled";
  const floor = miogamesEffectiveGuaranteed(live.guaranteed);
  const remaining = Number(live.pool_value ?? live.pool_cap ?? 0);
  const atFloor = floor > 0 && remaining <= floor + 0.05;
  if (atFloor) return "floor";
  const pressers = live.pressers_count ?? 0;
  if (floor > 0 && pressers > 0) {
    const cap = Math.max(remaining, Number(live.pool_cap ?? remaining));
    const pumpable = Math.max(0, cap - floor);
    const left = Math.max(0, remaining - floor);
    if (pumpable > 0 && left / pumpable <= 0.18) return "down";
  }
  if (pressing) return "you";
  if (pressers > 0) return "up";
  return "idle";
}

function miogamesLiveStatusPayload(opts: {
  live: LiveView;
  pressing: boolean;
  tick: number;
}): LiveStatusPayload {
  const { live, pressing, tick } = opts;
  const tone = miogamesLiveStatusTone({ live, pressing });
  switch (tone) {
    case "settled":
      return miogamesSettledStatusPayload(live, tick);
    case "full":
      return pickStatusPayload(
        pressing ? MIOGAMES_STATUS_FULL_PRESSING : MIOGAMES_STATUS_FULL,
        tick,
        pressing ? "full-press" : "full",
      );
    case "you":
      return pickStatusPayload(MIOGAMES_STATUS_YOU, tick, "you");
    case "up":
      return pickStatusPayload(MIOGAMES_STATUS_GROWING, tick, "grow");
    case "empty":
      return pickStatusPayload(MIOGAMES_STATUS_EMPTY, tick, "empty");
    case "floor":
      return pickStatusPayload(
        pressing ? MIOGAMES_STATUS_FULL_PRESSING : MIOGAMES_STATUS_FLOOR,
        tick,
        pressing ? "floor-press" : "floor",
      );
    case "down":
      return pickStatusPayload(
        miogamesLiveFloor(live) > 0 ? MIOGAMES_STATUS_DEFLATING_TO_FLOOR : MIOGAMES_STATUS_DEFLATING,
        tick,
        miogamesLiveFloor(live) > 0 ? "deflate-floor" : "deflate",
      );
    default:
      return pickStatusPayload(MIOGAMES_STATUS_IDLE, tick, "idle");
  }
}

function rewardStatusPayload(type: "credit" | "gift", amountOrTitle: string): LiveStatusPayload {
  if (type === "credit") {
    return {
      emoji: "🪙",
      text: `${amountOrTitle} — заработал!`,
      tone: "credit",
    };
  }
  const title = amountOrTitle.replace(/^Подарок:\s*/i, "").trim();
  return {
    emoji: "🎁",
    text: title ? `Подарок: ${title}` : "Лови подарок!",
    tone: "gift",
  };
}

function chatStatusPayload(
  name: string,
  text: string,
  photoUrl?: string | null,
): LiveStatusPayload {
  const who = name.trim() || "Гость";
  const raw = text.trim();
  const isSos = /^🆘/.test(raw) || /зовёт жать/i.test(raw);
  if (isSos) {
    const cleaned = raw.replace(/^🆘\s*/, "").trim();
    return {
      photoUrl: photoUrl || null,
      avatarName: who,
      text: cleaned || `${who} зовёт в игру!`,
      tone: "sos",
    };
  }
  return {
    photoUrl: photoUrl || null,
    avatarName: who,
    text: raw,
    tone: "chat",
  };
}

function joinStatusPayload(name: string, photoUrl?: string | null): LiveStatusPayload {
  const who = name.trim() || "Игрок";
  return {
    photoUrl: photoUrl || null,
    avatarName: who,
    text: `${who} присоединяется`,
    tone: "join",
  };
}

function systemStatusPayload(text: string): LiveStatusPayload {
  const raw = text.trim();
  if (/уведомлен/i.test(raw)) {
    return { emoji: "🔔", text: raw, tone: "system" };
  }
  if (/sos|сигнал|бот/i.test(raw)) {
    return { emoji: "🆘", text: raw, tone: "system" };
  }
  if (/подождите|не удалось|ошиб/i.test(raw)) {
    return { emoji: "⚠️", text: raw, tone: "system" };
  }
  if (/скопир/i.test(raw)) {
    return { emoji: "📋", text: raw, tone: "system" };
  }
  if (/статус/i.test(raw)) {
    return { emoji: "⭐", text: raw, tone: "system" };
  }
  return { emoji: "ℹ️", text: raw, tone: "system" };
}

function poolActivityText(live: LiveView): string {
  if (live.status === "settled") {
    return "Раздача закончилась — бонусы уже у участников";
  }
  if (live.status === "cancelled") {
    return "Игра не состоялась — фонд возвращён";
  }
  const n = live.pressers_count;
  if (n > 0) {
    if (n === 1) return "Кто-то в игре — копится вклад";
    return `${peopleCountLabel(n)} в игре — копится вклад`;
  }
  return "Пока никого в игре — время участия не растёт. Войдите в игру, чтобы копить долю";
}

function poolHoldText(live: LiveView): string {
  const held = formatHold(live.my_hold_ms);
  if (live.my_hold_ms <= 0) {
    return "Вы ещё не участвовали — войдите в игру";
  }
  if (live.eligible_for_payout) {
    return `Вы держали ${held} — участвуете в раздаче`;
  }
  if (live.my_hold_ms > 0) {
    return `Вы держали ${held} — участвуете в раздаче`;
  }
  return `Войдите в игру — время копится сразу`;
}

function campaignPoolLines(live: LiveView, nowMs: number): string[] {
  if (live.status === "settled") {
    return [];
  }
  const holdLine =
    live.my_hold_ms > 0
      ? `Ты держишь: ${formatCampaignDuration(live.my_hold_ms)}.`
      : "Ты в игре: пока ничего — начни участвовать.";
  let shareLine: string;
  if (live.estimated_share != null && live.estimated_share > 0) {
    const pct =
      typeof live.contribution_pct === "number" && live.contribution_pct > 0
        ? ` (${live.contribution_pct.toFixed(1).replace(/\.0$/, "")}% времени)`
        : "";
    shareLine = `Твой ориентир: ${formatPlayAmount(live.estimated_share, { exact: true })}${pct} — % × общий вклад.`;
  } else if (live.my_hold_ms > 0) {
    shareLine = "Твой ориентир: пока ≈0 — общий вклад ещё маленький или мало времени относительно других.";
  } else {
    shareLine = "Твой ориентир: войди в игру — копится твоё время в общем вкладе.";
  }
  let endsLine = "До конца кампании: скоро.";
  if (live.ends_at) {
    const left = parseServerDateMs(live.ends_at) - nowMs;
    if (left <= 0) endsLine = "До конца кампании: завершается.";
    else endsLine = `До конца кампании: ${formatCampaignDuration(left)}.`;
  }
  const floor = miogamesEffectiveGuaranteed(live.guaranteed);
  const remaining = Number(live.pool_value ?? live.pool_cap ?? 0);
  const atFloor = floor > 0 && remaining <= floor + 0.05;
  let guaranteeLine: string;
  if (floor <= 0) {
    guaranteeLine = "Фонд может сдуться до нуля — весь вынутый вклад делится по времени.";
  } else if (atFloor) {
    guaranteeLine = `Щит! Несгораемая ${formatPlayAmount(floor)} достигнута — фонд дальше не тает, копите доли.`;
  } else if (live.guaranteed_unlocked) {
    guaranteeLine = `Несгораемая ${formatPlayAmount(floor)} на шкале — до неё фонд тает в общий вклад.`;
  } else {
    guaranteeLine = `Несгораемая ${formatPlayAmount(floor)} на шкале — щит; левее можно вынуть в общий вклад.`;
  }
  return [holdLine, shareLine, endsLine, guaranteeLine];
}

/** Fallback release speed if pack missing (~1.7s from full squeeze). */
const MIOGAMES_RELEASE_SPEED = 0.58;

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

type Panel = "board" | "gifts" | "friends" | null;
type MiogamesSheet =
  | "info"
  | "wallet"
  | "gifts"
  | "chat"
  | "board"
  | "friends"
  | "partners"
  | "players"
  | "player"
  | "profile"
  | null;

export function MiogamesContestPage({
  user,
  partnerSlug,
  onBack,
  onOpenPartners,
  onOpenPartner,
  onOpenUserProfile,
  onLogout,
  onUserChange,
  initialSheet,
}: {
  user?: AuthUser | null;
  partnerSlug?: string | null;
  onBack?: () => void;
  onOpenPartners?: () => void;
  onOpenPartner?: (slug: string) => void;
  onOpenUserProfile?: (userId: number) => void;
  onLogout?: () => void;
  onUserChange?: (user: AuthUser) => void;
  initialSheet?: Extract<MiogamesSheet, "players" | "profile"> | null;
}) {
  const { openAuth, requireAuth } = useAuthGate();
  const webAuthUi = isMiogamesWebBrowser();
  const requestLogin = (reason?: string) => {
    const msg = reason?.trim() || "Войдите, чтобы сохранить прогресс и награды";
    if (webAuthUi) {
      openAuth(msg);
      return;
    }
    requireAuth({ reason: msg });
  };
  const [ready, setReady] = useState(false);
  const [loadProgress, setLoadProgress] = useState(0);
  const [frameIndex, setFrameIndex] = useState(0);
  const [pressCount, setPressCount] = useState(0);
  const [holdMs, setHoldMs] = useState(0);
  const [panel, setPanel] = useState<Panel>(null);
  const [board, setBoard] = useState<MiogamesLeaderboard | null>(null);
  const [boardTab, setBoardTab] = useState<"global" | "game">("game");
  const [gamePlayersCount, setGamePlayersCount] = useState<number | null>(null);
  const [partnerPlayers, setPartnerPlayers] = useState<MiogamesPartnerPlayers | null>(null);
  const [selectedPlayer, setSelectedPlayer] = useState<MiogamesPartnerPlayer | null>(null);
  const [friends, setFriends] = useState<MiogamesFriends | null>(null);
  const [gifts, setGifts] = useState<MiogamesGift[]>([]);
  const [panelLoading, setPanelLoading] = useState(false);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [rewardFly, setRewardFly] = useState<{
    key: number;
    type: "credit" | "gift";
    count: number;
  } | null>(null);
  const [settleCeremony, setSettleCeremony] = useState<SettleCeremony | null>(null);
  const [pendingCredits, setPendingCredits] = useState(0);
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [referralCode, setReferralCode] = useState<string | null>(null);
  const [shareNudge, setShareNudge] = useState(false);
  const [copied, setCopied] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [resultOpen, setResultOpen] = useState(false);
  const [resultShareBusy, setResultShareBusy] = useState(false);
  const [resultClosing, setResultClosing] = useState(false);
  const [inviteShareOpen, setInviteShareOpen] = useState(false);
  const [inviteShareClosing, setInviteShareClosing] = useState(false);
  const [inviteShareBusy, setInviteShareBusy] = useState(false);
  const [inviteShareText, setInviteShareText] = useState("");
  const [inviteLinkCopied, setInviteLinkCopied] = useState(false);
  const resultCardRef = useRef<HTMLDivElement | null>(null);
  const inviteCardRef = useRef<HTMLDivElement | null>(null);
  const [live, setLive] = useState<LiveView | null>(null);
  const [partnerMeta, setPartnerMeta] = useState<MiogamesPartner | null>(null);
  const [partnerMissing, setPartnerMissing] = useState(false);
  const [pressingUi, setPressingUi] = useState(false);
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);
  const [sessionHoldUi, setSessionHoldUi] = useState(0);
  const [chatMessages, setChatMessages] = useState<MiogamesChatMessage[]>([]);
  const [chatText, setChatText] = useState("");
  const [chatSending, setChatSending] = useState(false);
  const [brandExpanded, setBrandExpanded] = useState(false);
  const [sheet, setSheet] = useState<MiogamesSheet>(null);
  const [sheetClosing, setSheetClosing] = useState(false);
  const [catalogPartners, setCatalogPartners] = useState<MiogamesPartner[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [catalogTab, setCatalogTab] = useState<"current" | "past">("current");
  const [infoEditing, setInfoEditing] = useState(false);
  const [infoEditName, setInfoEditName] = useState("");
  const [infoEditDescription, setInfoEditDescription] = useState("");
  const [infoEditEntryFee, setInfoEditEntryFee] = useState(0);
  const [infoSaving, setInfoSaving] = useState(false);
  const [infoError, setInfoError] = useState<string | null>(null);
  const [guestEntered, setGuestEntered] = useState(false);
  const [entryBusy, setEntryBusy] = useState(false);
  const [entryError, setEntryError] = useState<string | null>(null);
  const [entryBurst, setEntryBurst] = useState(false);
  const [swipePartners, setSwipePartners] = useState<MiogamesPartner[]>([]);
  const [swipeX, setSwipeX] = useState(0);
  const [swipeBusy, setSwipeBusy] = useState(false);
  /** Soft transition between campaigns: freeze board, skip settle show, no counter spin. */
  const [campaignTransit, setCampaignTransit] = useState(false);
  const [scoreInstant, setScoreInstant] = useState(false);
  const [frozenBoard, setFrozenBoard] = useState<{
    partner: number;
    players: number;
    me: number;
    prelim: number;
  } | null>(null);
  const campaignTransitRef = useRef(false);
  const [notifyBusy, setNotifyBusy] = useState(false);
  const [sosBusy, setSosBusy] = useState(false);
  const [sosReadyAt, setSosReadyAt] = useState(0);
  const [sosTick, setSosTick] = useState(() => Date.now());
  const [walletPanel, setWalletPanel] = useState<"main" | "deposit" | "withdraw" | "donate">("main");
  const [walletPacks, setWalletPacks] = useState<CreditPack[]>([]);
  const [walletTxs, setWalletTxs] = useState<CreditTransaction[]>([]);
  const [walletLifetime, setWalletLifetime] = useState(0);
  const [walletLoading, setWalletLoading] = useState(false);
  const [walletBusy, setWalletBusy] = useState(false);
  const [walletAmount, setWalletAmount] = useState("10");
  const [walletMsg, setWalletMsg] = useState<string | null>(null);
  const swipeGestureRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startY: number;
    dx: number;
    axis: null | "h" | "v";
    moved: boolean;
  }>({ active: false, pointerId: null, startX: 0, startY: 0, dx: 0, axis: null, moved: false });
  const [likingIds, setLikingIds] = useState<Set<number>>(() => new Set());
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [liveStatusTick, setLiveStatusTick] = useState(0);
  const [statusSpotlight, setStatusSpotlight] = useState<LiveStatusPayload & { key: number } | null>(
    null,
  );
  const [floorHitKey, setFloorHitKey] = useState(0);
  const [comboPopKey, setComboPopKey] = useState(0);
  const chatLogRef = useRef<HTMLDivElement | null>(null);
  const statusSpotlightKeyRef = useRef(0);
  const lastStatusChatIdRef = useRef(0);
  const lastComboSigRef = useRef("");
  const floorCelebrateSlugRef = useRef<string | null>(null);
  const wasAboveFloorRef = useRef(false);
  const floorHitTimerRef = useRef(0);
  const publishChatToStatusRef = useRef<(msg: MiogamesChatMessage) => void>(() => undefined);
  const tugCoinRef = useRef<HTMLDivElement | null>(null);
  const tugMeRef = useRef<HTMLDivElement | null>(null);
  const prelimScoreRef = useRef<HTMLSpanElement | null>(null);
  const cursorChipRef = useRef<HTMLDivElement | null>(null);
  const walletBtnRef = useRef<HTMLButtonElement | null>(null);
  const giftsBtnRef = useRef<HTMLButtonElement | null>(null);
  const entryPlayBtnRef = useRef<HTMLButtonElement | null>(null);
  const liveStatusRef = useRef<HTMLButtonElement | null>(null);
  const entryBlockedRef = useRef(false);
  const settleCeremonyRef = useRef<SettleCeremony | null>(null);
  const settleStartedRef = useRef<string | null>(null);
  const swipeViewportRef = useRef<HTMLDivElement | null>(null);
  const pageRef = useRef<HTMLDivElement | null>(null);

  const targetRef = useRef(0);
  const pressureRef = useRef(0);
  const velocityRef = useRef(0);
  const pressedRef = useRef(false);
  const beginPressRef = useRef<(opts?: { combo?: boolean }) => void>(() => undefined);
  const endPressRef = useRef<() => void>(() => undefined);
  const frameIndexRef = useRef(0);
  const squeezePackRef = useRef(MIOGAMES_SQUEEZE_THEME_PACKS.frog);
  const holdMsRef = useRef(0);
  const pressCountRef = useRef(0);
  const holdUiTsRef = useRef(0);
  const pendingPressRef = useRef(0);
  const pendingHoldRef = useRef(0);
  const pendingCreditsRef = useRef(0);
  const creditsIssuedRef = useRef(0);
  const pendingGiftsRef = useRef<MiogamesGift[]>([]);
  const sessionHoldRef = useRef(0);
  const giftAccRef = useRef(0);
  const syncedPressRef = useRef(0);
  const syncedHoldRef = useRef(0);
  const syncingRef = useRef(false);
  const statusIdRef = useRef("tadpole");
  const giftsStateRef = useRef<MiogamesGift[]>([]);
  const sessionKeyRef = useRef(getMiogamesSessionKey());
  const liveRef = useRef(live);
  const userRef = useRef(user);
  const flushSyncRef = useRef<() => Promise<void>>(async () => {});
  liveRef.current = live;
  userRef.current = user;
  const pulseHoldBucketRef = useRef(0);
  const chatAfterIdRef = useRef(0);
  const knownPressersRef = useRef<Set<string>>(new Set());
  const pressersSeededRef = useRef(false);
  const liveViewRef = useRef<LiveView | null>(null);
  const livePressersRef = useRef<MiogamesPresser[]>([]);
  const cursorCanvasRef = useRef<MiogamesCursorCanvasHandle | null>(null);
  const lastLiveStructRef = useRef("");
  const liveFlushTimerRef = useRef(0);
  const comboUiRef = useRef({ sig: "", mult: 1 });
  const [comboUi, setComboUi] = useState({ sig: "", mult: 1 });
  /** Server hold_ms at the start of the current press — for live share preview. */
  const pressStartHoldRef = useRef(0);
  const pointerRef = useRef<{ x: number; y: number } | null>(null);
  const pointerRafRef = useRef(0);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const sceneRef = useRef<HTMLElement | null>(null);
  const rafRef = useRef(0);
  const lastTsRef = useRef(0);

  const score = computeMiogamesScore(pressCount, holdMs);
  const status = resolveMiogamesStatus(score);
  const settleHold =
    settleCeremony &&
    (settleCeremony.phase === "announce" || settleCeremony.phase === "fly") &&
    settleCeremony.reward > 0
      ? settleCeremony.reward
      : 0;
  const displayCredits =
    user == null
      ? pendingCredits
      : walletBalance == null
        ? pendingCredits || "…"
        : Math.max(0, walletBalance - settleHold) + pendingCredits;
  const displayCreditsNum =
    typeof displayCredits === "number" ? displayCredits : Number(displayCredits) || 0;
  /** Full label with currency — for aria / plain text. */
  const displayCreditsLabel =
    displayCredits === "…" ? "…" : formatPlayAmount(displayCreditsNum, { exact: true });
  /** Chip body next to a leading `$` / 🪙 icon — bare on Solar so `$` is not doubled. */
  const displayCreditsChip =
    displayCredits === "…"
      ? "…"
      : formatPlayAmount(displayCreditsNum, { exact: true, bare: isSolarHost() });
  settleCeremonyRef.current = settleCeremony;
  const shareUrl = partnerSlug
    ? miogamesGameShareUrl(partnerSlug, referralCode)
    : miogamesShareUrl(referralCode, user?.id);
  const referralPercent = friends?.referral_percent ?? 10;
  const partnerReferralPercent = friends?.partner_referral_percent ?? 5;
  const partnerName = partnerMeta?.name || (partnerSlug ? live?.title : null) || null;
  const partnerDescription =
    partnerMeta?.description || (partnerSlug ? live?.description : "") || "";
  const partnerLogo = partnerMeta?.logo_url || live?.logo_url || null;
  const partnerTheme: PartnerTheme = normalizePartnerTheme(partnerMeta?.theme);
  const airshipMode = isAirshipTheme(partnerTheme);
  const tappyMode = isTappyTheme(partnerTheme);
  const pixiPlayMode = isPixiPlayTheme(partnerTheme);
  /** Solar white-label: no partner gifts / gift panel. */
  const giftsEnabled = !isSolarHost();
  const giftsEnabledRef = useRef(giftsEnabled);
  giftsEnabledRef.current = giftsEnabled;
  const squeezeTheme: SqueezeTheme = normalizeSqueezeTheme(partnerMeta?.theme);
  const squeezePack = MIOGAMES_SQUEEZE_THEME_PACKS[squeezeTheme];
  squeezePackRef.current = squeezePack;
  const isContestOwner =
    !!user &&
    !!partnerMeta &&
    partnerMeta.owner_user_id === user.id &&
    partnerMeta.status === "active";
  const entryFee = Math.max(
    0,
    Math.floor(live?.entry_fee ?? partnerMeta?.entry_fee ?? 0),
  );
  const contestDurationLabel = (() => {
    const created = partnerMeta?.created_at;
    const ends = partnerMeta?.ends_at || live?.ends_at;
    if (!created || !ends) return null;
    const ms = parseServerDateMs(ends) - parseServerDateMs(created);
    if (!Number.isFinite(ms) || ms <= 0) return null;
    return formatCampaignDuration(ms);
  })();
  const contestTerms = (
    <MiogamesContestTerms
      entryFee={entryFee}
      poolSize={live?.pool_cap ?? partnerMeta?.pool_size}
      guaranteed={live?.guaranteed ?? partnerMeta?.guaranteed_amount}
      minHoldMs={live?.min_hold_ms_for_payout ?? 0}
      durationLabel={contestDurationLabel}
    />
  );
  const hasEntered = !partnerSlug
    ? true
    : user
      ? Boolean(live?.my_entered) || isContestOwner
      : entryFee > 0
        ? false
        : guestEntered;
  const contestSettled = live?.status === "settled" || live?.status === "cancelled";
  const showEntryGate = Boolean(
    partnerSlug &&
      ready &&
      live &&
      !contestSettled &&
      (!hasEntered || entryBurst),
  );
  entryBlockedRef.current = Boolean(
    partnerSlug && ready && live && !contestSettled && !hasEntered,
  );
  const campaignCap = Math.max(1, live?.pool_cap ?? (Math.floor(live?.pool_value ?? 0) || 1));
  const campaignFloor = Math.max(
    0,
    Math.min(campaignCap, miogamesEffectiveGuaranteed(live?.guaranteed)),
  );
  // G1 drain: left = remaining R (pool_value), right = contribution C = F − R.
  const tugPartner = Math.max(
    0,
    live ? Math.round(Number(live.pool_value ?? campaignCap) * 100) / 100 : campaignCap,
  );
  const tugContribution = Math.max(
    0,
    Math.round(
      Math.max(
        Number(live?.total_estimated_share) || 0,
        campaignCap - tugPartner,
      ) * 100,
    ) / 100,
  );
  // Bar = full fund F. Fill = contribution C (linear inside pumpable). 🛡️ at F−G.
  const tugBar = tugBarFundLayout({
    contribution: tugContribution,
    fund: campaignCap,
    floor: campaignFloor,
  });
  const visualTugPct = tugBar.fillPct;
  const pressersLive = live?.pressers_count ?? 0;
  const canDrainFund = tugPartner > campaignFloor + 0.05;
  const atFloorNow = campaignFloor > 0 && !canDrainFund;
  // Animate melt only while fund can still fall; rate label stays while anyone presses.
  const tugFlowing = Boolean(partnerSlug) && pressersLive > 0 && canDrainFund;
  const drainPerPresserSec = (() => {
    const drain = Number(live?.drain_per_hold_sec);
    if (Number.isFinite(drain) && drain > 0) return drain;
    const grow = Number(live?.grow_per_presser_per_sec);
    if (Number.isFinite(grow) && grow > 0) return grow;
    return 0;
  })();
  const tugFlowPerSec =
    pressersLive > 0 && drainPerPresserSec > 0 && canDrainFund
      ? drainPerPresserSec * pressersLive
      : 0;
  const tugFlowLabel =
    pressersLive > 0 && drainPerPresserSec > 0
      ? formatDrainFlowHourly(canDrainFund ? tugFlowPerSec : 0)
      : "";
  const tugThumbEmoji =
    live?.status === "settled" ? "🏁" : atFloorNow && pressersLive > 0 ? "🛡️" : "🪙";
  const tugMarks = (() => {
    if (!live || !partnerSlug) return [] as Array<{ key: string; pct: number; emoji: string; title: string }>;
    const marks: Array<{ key: string; pct: number; emoji: string; title: string }> = [];
    if (tugBar.floorMarkPct != null) {
      marks.push({
        key: "floor",
        pct: tugBar.floorMarkPct,
        emoji: "🛡️",
        title: `Несгораемая ${formatPlayAmount(campaignFloor)} — дальше фонд не тает`,
      });
    }
    return marks;
  })();
  const floorHitActive = floorHitKey > 0;

  const rewardThresholdMs = live?.min_hold_ms_for_payout ?? 0;
  const rewardHoldMs = Math.max(sessionHoldUi, live?.my_hold_ms ?? 0);
  const rewardRemainMs = Math.max(0, rewardThresholdMs - rewardHoldMs);
  const unlockingReward = pressingUi && rewardRemainMs > 0;
  const holdCoachPhaseNow = pressingUi
    ? holdCoachPhase(rewardRemainMs, rewardThresholdMs)
    : null;
  /**
   * Live share preview: at the floor the pie C is fixed, but your slice still moves
   * with hold time. Predict from local press session so digits stay green/alive.
   */
  const cursorReward = (() => {
    if (!live || live.status === "settled" || live.status === "cancelled") {
      return live?.estimated_share != null && live.estimated_share > 0
        ? live.estimated_share
        : 0;
    }
    const serverShare =
      live.estimated_share != null && live.estimated_share > 0 ? live.estimated_share : 0;
    const contrib = tugContribution;
    if (contrib <= 0) return serverShare;
    const serverMy = Math.max(0, live.my_hold_ms ?? 0);
    const totalServer = Math.max(0, live.total_hold_ms ?? 0);
    const others = Math.max(0, totalServer - serverMy);
    const my = pressingUi
      ? Math.max(serverMy, pressStartHoldRef.current + sessionHoldUi)
      : serverMy;
    if (my <= 0) return serverShare;
    const predicted = (my / (others + my)) * contrib;
    if (pressingUi) return Math.max(0, predicted);
    return Math.max(serverShare, predicted);
  })();
  const tugTrends = (() => {
    if (!live || live.status === "settled" || live.status === "cancelled") {
      return { partner: "flat" as const, players: "flat" as const, me: "flat" as const };
    }
    const draining = pressersLive > 0 && canDrainFund;
    return {
      // Fund / pie only move while melting toward the floor.
      partner: draining ? ("down" as const) : ("flat" as const),
      players: draining ? ("up" as const) : ("flat" as const),
      // Your slice keeps moving with hold even after the floor.
      me: pressingUi ? ("up" as const) : ("flat" as const),
    };
  })();
  const tugMeAmount =
    live?.status === "settled" ? settledMyReward(live) : Math.max(0, cursorReward);
  const settleUid = user?.id ?? "guest";
  const settleAlreadySeen = Boolean(
    partnerSlug && contestSettled && readFrogSettleSeen(partnerSlug, settleUid),
  );
  const tugMeCashed =
    (settleCeremony?.phase === "done" && settleCeremony.reward > 0) ||
    (settleAlreadySeen && settleCeremony?.phase !== "announce" && settleCeremony?.phase !== "fly");
  const tugMeVisual =
    settleCeremony?.phase === "announce" || settleCeremony?.phase === "fly"
      ? settleCeremony.reward
      : tugMeAmount;

  const meBoardEntry = board?.entries.find((entry) => entry.is_me) ?? null;
  const liveContributionPct =
    typeof live?.contribution_pct === "number" && live.contribution_pct >= 0
      ? live.contribution_pct
      : typeof meBoardEntry?.contribution_pct === "number" && meBoardEntry.contribution_pct >= 0
        ? meBoardEntry.contribution_pct
        : null;

  // Orientative / final bonus from fixed fund share (hold time). No fake hold+shield math.
  const gameBonusAmount = Math.max(0, tugMeVisual);

  const displayPartnerAmount =
    campaignTransit && frozenBoard ? frozenBoard.partner : tugPartner;
  const displayContributionAmount =
    campaignTransit && frozenBoard ? frozenBoard.players : tugContribution;
  const displayBonusAmount =
    campaignTransit && frozenBoard ? frozenBoard.me : gameBonusAmount;
  const prelimAmount = displayBonusAmount;
  const prelimPrevRef = useRef(prelimAmount);
  const [prelimTone, setPrelimTone] = useState<"up" | "down" | "flat">("flat");
  useEffect(() => {
    if (campaignTransit || scoreInstant) {
      prelimPrevRef.current = prelimAmount;
      setPrelimTone("flat");
      return;
    }
    if (pressingUi) {
      setPrelimTone("up");
      prelimPrevRef.current = prelimAmount;
      return;
    }
    const prev = prelimPrevRef.current;
    if (Math.abs(prelimAmount - prev) < 0.0005) return;
    setPrelimTone(prelimAmount > prev ? "up" : "flat");
    prelimPrevRef.current = prelimAmount;
  }, [prelimAmount, campaignTransit, scoreInstant, pressingUi]);
  useEffect(() => {
    if (pressingUi) return;
    if (prelimTone !== "up") return;
    const t = window.setTimeout(() => setPrelimTone("flat"), 900);
    return () => window.clearTimeout(t);
  }, [prelimTone, prelimAmount, pressingUi]);
  const tugMeName = user?.display_name?.trim() || "Вы";
  const comboActive = comboUi.sig.length > 0;
  const comboMult = comboUi.mult;
  const comboSig = comboUi.sig;
  const resultContributionLabel =
    liveContributionPct != null
      ? `${liveContributionPct.toFixed(1).replace(/\.0$/, "")}%`
      : rewardHoldMs > 0
        ? formatHold(rewardHoldMs)
        : "—";
  const resultRewardLabel =
    displayBonusAmount > 0 ? formatPlayAmount(displayBonusAmount, { exact: true }) : formatPlayAmount(0, { exact: true });
  const resultHoldLabel =
    rewardHoldMs > 0 ? formatHold(rewardHoldMs) : "—";
  const resultBankLabel =
    displayPartnerAmount > 0
      ? formatPlayAmount(displayPartnerAmount, { exact: true })
      : formatPlayAmount(0, { exact: true });
  const resultRankEntries = (board?.entries ?? [])
    .slice()
    .sort((a, b) => {
      const sa = Number(a.estimated_share) || 0;
      const sb = Number(b.estimated_share) || 0;
      if (sb !== sa) return sb - sa;
      return (b.hold_ms || 0) - (a.hold_ms || 0);
    })
    .map((entry, idx) => ({ ...entry, rank: idx + 1 }));
  const scoreIdleCta =
    !contestSettled &&
    !pressingUi &&
    displayBonusAmount < 0.005 &&
    rewardHoldMs < 500;
  const scoreIdleCtaText = "Играй и копи вклад";
  const scoreEarly =
    !contestSettled && isEarlyScoreAccrual(displayBonusAmount, rewardHoldMs);
  const campaignCountdown = formatCountdownClock(
    live?.status === "settled" ? null : live?.ends_at,
    nowTick,
  );
  const campaignTimer = resolveCampaignTimer(live, nowTick);
  const holdCoachStatus =
    partnerSlug && live && pressingUi && !contestSettled && rewardThresholdMs > 0
      ? holdUnlockCoachPayload(rewardRemainMs, rewardThresholdMs, liveStatusTick)
      : null;
  const liveStatusBase =
    partnerSlug && live
      ? miogamesLiveStatusPayload({ live, pressing: pressingUi, tick: liveStatusTick })
      : null;
  // Priority: temporary spotlight (chat/gift/system/…) → hold-unlock coach → base game status.
  const liveStatusRaw = statusSpotlight ?? holdCoachStatus ?? liveStatusBase;
  const liveStatus = liveStatusRaw
    ? { ...liveStatusRaw, text: solarizePlayCopy(liveStatusRaw.text) }
    : null;
  const liveStatusAnimKey = statusSpotlight
    ? `spot-${statusSpotlight.key}`
    : holdCoachStatus
      ? `hold:${holdCoachPhaseNow}:${holdCoachStatus.text}`
      : liveStatusBase
        ? `${liveStatusBase.tone}:${liveStatusBase.text}`
        : "";
  const pressRingTone = (() => {
    if (floorHitActive) return "floor";
    if (!pressingUi) return atFloorNow ? "floor" : "idle";
    if (comboActive) return "combo";
    if (holdCoachPhaseNow === "last10") return "urgent";
    if (holdCoachPhaseNow === "half") return "half";
    if (holdCoachPhaseNow === "unlocked") return "credit";
    if (atFloorNow || liveStatus?.tone === "floor") return "floor";
    return liveStatus?.tone || "you";
  })();

  useGSAP(
    () => {
      const el = liveStatusRef.current;
      if (!el || !liveStatusAnimKey) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

      const reward = liveStatus?.tone === "credit" || liveStatus?.tone === "gift";
      gsap.fromTo(
        el,
        { y: reward ? 18 : 10, scale: reward ? 0.62 : 0.78, opacity: 0.1, rotate: reward ? -10 : -6 },
        {
          y: 0,
          scale: 1,
          opacity: 1,
          rotate: reward ? 2 : -2,
          duration: reward ? 0.58 : 0.42,
          ease: reward ? "back.out(2.2)" : "back.out(1.7)",
        },
      );
      const emoji = el.querySelector(".miogames-live-status-emoji");
      if (emoji) {
        gsap.fromTo(
          emoji,
          { scale: 0.35, rotation: reward ? -24 : -12, y: reward ? -6 : 0 },
          {
            scale: 1,
            rotation: 0,
            y: 0,
            duration: reward ? 0.7 : 0.45,
            ease: "elastic.out(1, 0.45)",
          },
        );
      }
    },
    { dependencies: [liveStatusAnimKey] },
  );

  useEffect(() => {
    if (!comboSig) {
      lastComboSigRef.current = "";
      return;
    }
    if (comboSig === lastComboSigRef.current) return;
    lastComboSigRef.current = comboSig;
    setComboPopKey((k) => k + 1);
  }, [comboSig]);

  function persistRewards() {
    saveMiogamesRewards({
      pending_credits: pendingCreditsRef.current,
      credits_issued: creditsIssuedRef.current,
      credit_rate_ms: miogamesCreditEveryMs(),
      gifts: giftsStateRef.current,
    });
  }

  function showStatusSpotlight(payload: LiveStatusPayload, durationMs = 2800) {
    statusSpotlightKeyRef.current += 1;
    const key = statusSpotlightKeyRef.current;
    setStatusSpotlight({ ...payload, key });
    window.setTimeout(() => {
      setStatusSpotlight((cur) => (cur?.key === key ? null : cur));
    }, durationMs);
  }

  useEffect(() => {
    if (!partnerSlug || !live || live.status !== "active") {
      wasAboveFloorRef.current = false;
      floorCelebrateSlugRef.current = null;
      return;
    }
    if (campaignFloor <= 0) {
      wasAboveFloorRef.current = false;
      return;
    }
    if (floorCelebrateSlugRef.current !== partnerSlug) {
      floorCelebrateSlugRef.current = partnerSlug;
      wasAboveFloorRef.current = tugPartner > campaignFloor + 0.05;
      return;
    }
    const atFloor = tugPartner <= campaignFloor + 0.05;
    if (wasAboveFloorRef.current && atFloor) {
      wasAboveFloorRef.current = false;
      const payload = pickStatusPayload(
        MIOGAMES_STATUS_FLOOR_UNLOCK,
        Date.now(),
        `floor-unlock:${partnerSlug}`,
      );
      showStatusSpotlight(payload, 4200);
      miogamesHapticSuccess();
      setFloorHitKey((k) => k + 1);
      if (floorHitTimerRef.current) window.clearTimeout(floorHitTimerRef.current);
      floorHitTimerRef.current = window.setTimeout(() => {
        floorHitTimerRef.current = 0;
        setFloorHitKey(0);
      }, 3400);
    } else if (!atFloor) {
      wasAboveFloorRef.current = true;
    }
  }, [partnerSlug, campaignFloor, tugPartner, live?.status]);

  function resolveChatPhoto(msg: MiogamesChatMessage): string | null {
    const who = msg.display_name || "Гость";
    if (msg.photo_url) return msg.photo_url;
    if (msg.user_id != null) {
      const byId =
        live?.pressers?.find((p) => p.user_id === msg.user_id)?.photo_url ||
        live?.participants?.find((p) => p.user_id === msg.user_id)?.photo_url ||
        null;
      if (byId) return byId;
    }
    return (
      live?.pressers?.find((p) => p.display_name === who)?.photo_url ||
      live?.participants?.find((p) => p.display_name === who)?.photo_url ||
      null
    );
  }

  function publishChatToStatus(msg: MiogamesChatMessage) {
    const text = (msg.text || "").trim();
    if (!text) return;
    const id = Number(msg.id) || 0;
    if (id > 0) {
      if (id <= lastStatusChatIdRef.current) return;
      lastStatusChatIdRef.current = id;
    }
    const isSos = /^🆘/.test(text) || /зовёт жать/i.test(text);
    const who = msg.display_name || "Гость";
    showStatusSpotlight(
      chatStatusPayload(who, text, resolveChatPhoto(msg)),
      isSos ? 4200 : 3200,
    );
  }
  publishChatToStatusRef.current = publishChatToStatus;

  function floatJoinNotice(presser: MiogamesPresser) {
    const name = (presser.display_name || "Игрок").trim() || "Игрок";
    showStatusSpotlight(joinStatusPayload(name, presser.photo_url), 2600);
  }

  function syncRemotePresence(myPos: { x: number; y: number } | null, pressing: boolean) {
    const canvas = cursorCanvasRef.current;
    if (!canvas) return;
    const view = liveViewRef.current;
    if (view) canvas.setPeers(liveCursorPeers(view));
    else canvas.setPeers([]);
    canvas.setLocal(pressing ? myPos : null, pressing);
  }
  const syncRemotePresenceRef = useRef(syncRemotePresence);
  syncRemotePresenceRef.current = syncRemotePresence;

  function applyLiveUpdate(view: LiveView) {
    const nextKeys = new Set(view.pressers.map((p) => p.session_key));
    if (!pressersSeededRef.current) {
      knownPressersRef.current = nextKeys;
      pressersSeededRef.current = true;
    } else {
      const prev = knownPressersRef.current;
      const newcomers = view.pressers.filter(
        (p) => !p.is_me && Boolean(p.session_key) && !prev.has(p.session_key),
      );
      knownPressersRef.current = nextKeys;
      if (newcomers.length > 0) {
        floatJoinNotice(newcomers[newcomers.length - 1]);
      }
    }

    liveViewRef.current = view;
    livePressersRef.current = view.pressers;
    syncRemotePresence(pointerRef.current, pressedRef.current);

    // Game numbers (pool / shares / counts): throttle — never block on pointer churn.
    const statusKey = `${view.status}|${view.guaranteed_unlocked ? 1 : 0}|${view.pressers_count}`;
    const mustFlush = statusKey !== lastLiveStructRef.current;
    if (mustFlush) {
      lastLiveStructRef.current = statusKey;
      setLive(view);
      return;
    }
    if (!liveFlushTimerRef.current) {
      liveFlushTimerRef.current = window.setTimeout(() => {
        liveFlushTimerRef.current = 0;
        const latest = liveViewRef.current;
        if (latest) setLive(latest);
      }, 250);
    }
  }
  const applyLiveUpdateRef = useRef(applyLiveUpdate);
  applyLiveUpdateRef.current = applyLiveUpdate;

  function showToast(text: string, durationMs = 2800) {
    const trimmed = text.trim();
    if (!trimmed) return;
    showStatusSpotlight(systemStatusPayload(trimmed), durationMs);
  }

  function sendChatMessage(raw: string) {
    const text = raw.trim();
    if (!text || chatSending) return;
    setChatSending(true);
    const send = partnerSlug
      ? postMiogamesPartnerChat(partnerSlug, {
          text,
          session_key: sessionKeyRef.current,
          display_name: user?.display_name || undefined,
        })
      : postMiogamesChat({
          text,
          session_key: sessionKeyRef.current,
          display_name: user?.display_name || undefined,
        });
    void send
      .then((msg) => {
        setChatMessages((prev) => [...prev, msg].slice(-100));
        chatAfterIdRef.current = msg.id;
        publishChatToStatus(msg);
        setChatText("");
        requestAnimationFrame(() => {
          const el = chatLogRef.current;
          if (el) el.scrollTop = el.scrollHeight;
        });
      })
      .catch((err: unknown) => {
        showToast(err instanceof Error ? err.message : "Не отправилось");
      })
      .finally(() => setChatSending(false));
  }

  function showRewardToast(
    type: "credit" | "gift",
    text: string,
    opts?: { count?: number },
  ) {
    showStatusSpotlight(rewardStatusPayload(type, text), 2800);
    const count =
      type === "gift"
        ? Math.max(2, Math.min(5, opts?.count ?? 3))
        : Math.max(3, Math.min(8, opts?.count ?? 4));
    setRewardFly({ key: Date.now(), type, count });
  }

  function addGift(gift: MiogamesGift) {
    if (!giftsEnabledRef.current) return;
    giftsStateRef.current = [gift, ...giftsStateRef.current].slice(0, 100);
    pendingGiftsRef.current = [...pendingGiftsRef.current, gift];
    setGifts(giftsStateRef.current);
    persistRewards();
    showRewardToast("gift", `Подарок: ${gift.partner || gift.title}`, { count: 3 });
  }

  function mintHoldCredits() {
    const eligible = miogamesCreditsFromHold(holdMsRef.current);
    const delta = eligible - creditsIssuedRef.current;
    if (delta <= 0) return;
    creditsIssuedRef.current = eligible;
    pendingCreditsRef.current += delta;
    setPendingCredits(pendingCreditsRef.current);
    persistRewards();
    showRewardToast("credit", formatPlayAmount(delta, { signed: true, exact: true }), {
      count: Math.min(8, Math.max(3, delta + 2)),
    });
    // Push to bonus account immediately so the chip / wallet update mid-flight.
    if (userRef.current) void flushSyncRef.current();
  }

  useEffect(() => {
    document.title = partnerName ? `MioGames · ${partnerName}` : "MioGames";
    rememberMiogamesRef(new URLSearchParams(window.location.search).get("ref"));
    resetMobileViewport();
    return () => {
      document.title = "MioGames";
    };
  }, [partnerName]);

  useEffect(() => {
    if (!partnerSlug) {
      setGuestEntered(true);
      return;
    }
    setGuestEntered(hasSeenMiogamesEntry(partnerSlug));
    setEntryError(null);
    setEntryBurst(false);
    setStatusSpotlight(null);
    lastStatusChatIdRef.current = 0;
    setFloorHitKey(0);
    if (floorHitTimerRef.current) {
      window.clearTimeout(floorHitTimerRef.current);
      floorHitTimerRef.current = 0;
    }
    setCursorPos(null);
    setGamePlayersCount(null);
    setSettleCeremony(null);
    settleStartedRef.current = null;
  }, [partnerSlug]);

  // Guest played free → then logged in: claim real entry without showing the gate again.
  useEffect(() => {
    if (!partnerSlug || !user) return;
    if (!guestEntered) return;
    if (live?.my_entered || isContestOwner) return;
    if (entryFee > 0) return;
    if (entryBusy || entryBurst) return;
    let cancelled = false;
    void (async () => {
      try {
        const result = await enterMiogamesPartner(partnerSlug);
        if (cancelled) return;
        if (result.balance != null) setWalletBalance(result.balance);
        setLive((prev) =>
          prev
            ? {
                ...prev,
                my_entered: true,
                pool_value: result.pool_value,
                entry_fee: result.entry_fee,
              }
            : prev,
        );
      } catch {
        /* gate will show again if needed */
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partnerSlug, user?.id, guestEntered, live?.my_entered]);

  useEffect(() => {
    campaignTransitRef.current = campaignTransit;
  }, [campaignTransit]);

  useEffect(() => {
    if (!campaignTransit) return;
    if (!ready || !live) return;
    setCampaignTransit(false);
    setFrozenBoard(null);
    setSwipeBusy(false);
    setSwipeX(0);
    setScoreInstant(true);
    const t = window.setTimeout(() => setScoreInstant(false), 500);
    return () => window.clearTimeout(t);
  }, [campaignTransit, ready, live, partnerSlug]);

  useEffect(() => {
    if (!partnerSlug || !live || live.status !== "settled") return;
    const token = `${partnerSlug}:${user?.id ?? "guest"}`;
    if (settleStartedRef.current === token) return;
    settleStartedRef.current = token;

    // Switching campaigns: never replay settle ceremony / counter finales.
    if (campaignTransitRef.current || readFrogSettleSeen(partnerSlug, user?.id ?? "guest")) {
      setSettleCeremony({
        key: Date.now(),
        reward: settledMyReward(live),
        phase: "done",
      });
      return;
    }

    const reward = settledMyReward(live);
    const key = Date.now();
    setSettleCeremony({ key, reward, phase: "announce" });
    if (user) {
      void getCredits()
        .then((credits) => {
          if (typeof credits.balance === "number") setWalletBalance(credits.balance);
        })
        .catch(() => undefined);
    }
    showStatusSpotlight(
      reward > 0
        ? {
            emoji: "🏆",
            text: `Раздача завершена. Ваша награда ${formatCreditsAmount(reward)}`,
            tone: "settled",
          }
        : {
            emoji: "🏁",
            text: "Раздача завершена. Вы не в раздаче",
            tone: "settled",
          },
      3800,
    );

    const t = window.setTimeout(() => {
      setSettleCeremony((cur) => {
        if (!cur || cur.key !== key) return cur;
        if (cur.reward <= 0) {
          writeFrogSettleSeen(partnerSlug, user?.id ?? "guest");
          return { ...cur, phase: "done" };
        }
        return { ...cur, phase: "fly" };
      });
    }, 3400);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partnerSlug, live?.status, user?.id]);

  useEffect(() => {
    if (!settleCeremony || settleCeremony.phase !== "fly" || settleCeremony.reward <= 0) return;
    setRewardFly({
      key: settleCeremony.key,
      type: "credit",
      count: Math.min(14, Math.max(6, Math.ceil(settleCeremony.reward / 60))),
    });
  }, [settleCeremony?.phase, settleCeremony?.key, settleCeremony?.reward]);

  function completeSettleCeremony() {
    const cur = settleCeremonyRef.current;
    if (!cur || cur.phase === "done") return;
    if (partnerSlug) writeFrogSettleSeen(partnerSlug, user?.id ?? "guest");
    setSettleCeremony({ ...cur, phase: "done" });
    if (user) {
      void getCredits()
        .then((credits) => {
          if (typeof credits.balance === "number") setWalletBalance(credits.balance);
        })
        .catch(() => undefined);
    }
  }

  useEffect(() => {
    if (!partnerSlug) return;
    const n = live?.participants_count;
    if (typeof n === "number" && n >= 0) setGamePlayersCount(n);
  }, [partnerSlug, live?.participants_count]);

  useEffect(() => {
    resetMobileViewport();
  }, [partnerSlug]);

  useEffect(() => {
    if (!partnerSlug || !live?.ends_at || live.status === "settled") return;
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [partnerSlug, live?.ends_at, live?.status]);

  useEffect(() => {
    const sec = Number(live?.sos_available_in_sec);
    if (!partnerSlug || !Number.isFinite(sec)) {
      setSosReadyAt(0);
      return;
    }
    if (sec <= 0) {
      setSosReadyAt(0);
      return;
    }
    setSosReadyAt(Date.now() + sec * 1000);
  }, [partnerSlug, live?.sos_available_in_sec]);

  useEffect(() => {
    if (!partnerSlug || sosReadyAt <= 0) return;
    setSosTick(Date.now());
    const id = window.setInterval(() => {
      const now = Date.now();
      setSosTick(now);
      if (now >= sosReadyAt) {
        setSosReadyAt(0);
      }
    }, 200);
    return () => window.clearInterval(id);
  }, [partnerSlug, sosReadyAt]);

  const sosRemainingMs = Math.max(0, sosReadyAt - sosTick);
  const sosRemainingSec = Math.ceil(sosRemainingMs / 1000);
  const sosCooldownRatio =
    sosRemainingMs > 0 ? Math.min(1, sosRemainingMs / (MIOGAMES_SOS_COOLDOWN_SEC * 1000)) : 0;

  useEffect(() => {
    if (!partnerSlug || !ready) return;
    const id = window.setInterval(() => setLiveStatusTick((n) => n + 1), 4200);
    return () => window.clearInterval(id);
  }, [partnerSlug, ready]);

  useEffect(() => {
    if (!partnerSlug) {
      setPartnerMeta(null);
      setPartnerMissing(false);
      return;
    }
    if (window.location.pathname.startsWith("/frog/")) {
      window.history.replaceState({}, "", `/${encodeURIComponent(partnerSlug)}`);
    }
    let cancelled = false;
    setPartnerMissing(false);
    void fetchMiogamesPartner(partnerSlug)
      .then((p) => {
        if (!cancelled) {
          setPartnerMeta(p);
          setPartnerMissing(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPartnerMeta(null);
          setPartnerMissing(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [partnerSlug]);

  useEffect(() => {
    const local = loadMiogamesLifetime();
    const rewards = loadMiogamesRewards(local.hold_ms);
    pressCountRef.current = local.press_count;
    holdMsRef.current = local.hold_ms;
    setPressCount(local.press_count);
    setHoldMs(local.hold_ms);
    pendingCreditsRef.current = rewards.pending_credits;
    creditsIssuedRef.current = rewards.credits_issued;
    giftsStateRef.current = rewards.gifts;
    setPendingCredits(rewards.pending_credits);
    setGifts(rewards.gifts);
    persistRewards();
    statusIdRef.current = resolveMiogamesStatus(computeMiogamesScore(local.press_count, local.hold_ms)).id;

    if (!user) {
      syncedPressRef.current = local.press_count;
      syncedHoldRef.current = local.hold_ms;
      setWalletBalance(null);
      return;
    }

    let cancelled = false;
    void Promise.all([fetchMyMiogamesScore(), getCredits().catch(() => null)])
      .then(([me, credits]) => {
        if (cancelled) return;
        const presses = Math.max(local.press_count, me.press_count);
        const hold = Math.max(local.hold_ms, me.hold_ms);
        pressCountRef.current = presses;
        holdMsRef.current = hold;
        setPressCount(presses);
        setHoldMs(hold);
        saveMiogamesLifetime(presses, hold);
        syncedPressRef.current = me.press_count;
        syncedHoldRef.current = me.hold_ms;
        pendingPressRef.current = Math.max(0, presses - me.press_count);
        pendingHoldRef.current = Math.max(0, hold - me.hold_ms);
        statusIdRef.current = me.status.id;
        setReferralCode(me.referral_code || null);
        if (typeof me.credits_balance === "number") setWalletBalance(me.credits_balance);
        else if (credits) setWalletBalance(credits.balance);
      })
      .catch(() => {
        syncedPressRef.current = local.press_count;
        syncedHoldRef.current = local.hold_ms;
      });

    if (giftsEnabledRef.current) {
      void fetchMiogamesGifts()
        .then((serverGifts) => {
          if (cancelled) return;
          const byId = new Map<string, MiogamesGift>();
          for (const g of [...serverGifts, ...rewards.gifts]) byId.set(g.client_id, g);
          const merged = Array.from(byId.values());
          giftsStateRef.current = merged;
          setGifts(merged);
          persistRewards();
        })
        .catch(() => undefined);
    } else {
      giftsStateRef.current = [];
      pendingGiftsRef.current = [];
      setGifts([]);
    }

    void fetchMiogamesFriends()
      .then((data) => {
        if (cancelled) return;
        setFriends(data);
        setReferralCode(data.referral_code);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  useEffect(() => {
    // Wait for partner meta so we load the correct creature pack.
    if (partnerSlug && !partnerMeta && !partnerMissing) return;
    let cancelled = false;
    const keepUi = campaignTransitRef.current;

    // Pixi boards (airship / tappy) — preload textures before revealing UI.
    if (isPixiPlayTheme(partnerMeta?.theme)) {
      if (!keepUi) {
        setReady(false);
        setLoadProgress(0);
      }
      setFrameIndex(0);
      frameIndexRef.current = 0;
      const theme = isTappyTheme(partnerMeta?.theme) ? "tappy" : "airship";
      void preloadMiogamesPixiAssets(theme, (p) => {
        if (!cancelled) setLoadProgress(p);
      }).then(() => {
        if (cancelled) return;
        setLoadProgress(1);
        setReady(true);
      });
      return () => {
        cancelled = true;
      };
    }

    const pack = MIOGAMES_SQUEEZE_THEME_PACKS[normalizeSqueezeTheme(partnerMeta?.theme)];
    squeezePackRef.current = pack;
    if (!keepUi) {
      setReady(false);
      setLoadProgress(0);
    }
    setFrameIndex(0);
    frameIndexRef.current = 0;
    const urls = Array.from({ length: pack.frameCount }, (_, i) =>
      squeezeFrameUrl(pack.id, i),
    );
    let loaded = 0;
    void Promise.all(
      urls.map(
        (url) =>
          new Promise<void>((resolve) => {
            const img = new Image();
            img.decoding = "async";
            img.onload = img.onerror = () => {
              loaded += 1;
              if (!cancelled) setLoadProgress(loaded / pack.frameCount);
              resolve();
            };
            img.src = url;
          }),
      ),
    ).then(() => {
      if (!cancelled) setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [partnerSlug, partnerMeta?.theme, partnerMissing]);

  useEffect(() => {
    if (status.id === statusIdRef.current) return;
    statusIdRef.current = status.id;
    showStatusSpotlight(
      systemStatusPayload(`Новый статус: ${status.title}`),
      2600,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status.id, status.title]);

  async function flushSync() {
    if (!userRef.current || syncingRef.current) return;
    const presses = pendingPressRef.current;
    const hold = pendingHoldRef.current;
    const credits = pendingCreditsRef.current;
    const giftsPayload = pendingGiftsRef.current.slice();
    if (presses <= 0 && hold <= 0 && credits <= 0 && giftsPayload.length === 0) return;
    syncingRef.current = true;
    pendingPressRef.current = 0;
    pendingHoldRef.current = 0;
    pendingCreditsRef.current = 0;
    pendingGiftsRef.current = [];
    setPendingCredits(0);
    persistRewards();
    try {
      const me = await syncMiogamesScore({
        presses_added: presses,
        hold_ms_added: Math.round(hold),
        credits_added: credits,
        gifts: giftsPayload.map((g) => ({
          client_id: g.client_id,
          title: g.title,
          partner: g.partner,
          promo_code: g.promo_code,
          kind: g.kind,
        })),
        ref_code: readMiogamesRef(),
        partner_slug: partnerSlug || null,
      });
      syncedPressRef.current = me.press_count;
      syncedHoldRef.current = me.hold_ms;
      const mergedPress = Math.max(pressCountRef.current, me.press_count);
      const mergedHold = Math.max(holdMsRef.current, me.hold_ms);
      pressCountRef.current = mergedPress;
      holdMsRef.current = mergedHold;
      setPressCount(mergedPress);
      setHoldMs(mergedHold);
      saveMiogamesLifetime(mergedPress, mergedHold);
      setReferralCode(me.referral_code || null);
      if (typeof me.credits_balance === "number") setWalletBalance(me.credits_balance);
      saveMiogamesRewards({
        pending_credits: 0,
        credits_issued: creditsIssuedRef.current,
        credit_rate_ms: miogamesCreditEveryMs(),
        gifts: giftsStateRef.current,
      });
    } catch {
      pendingPressRef.current += presses;
      pendingHoldRef.current += hold;
      pendingCreditsRef.current += credits;
      pendingGiftsRef.current = [...giftsPayload, ...pendingGiftsRef.current];
      setPendingCredits(pendingCreditsRef.current);
      persistRewards();
    } finally {
      syncingRef.current = false;
    }
  }
  flushSyncRef.current = flushSync;

  useEffect(() => {
    if (!user) return;
    const onHide = () => {
      void flushSync();
    };
    const interval = window.setInterval(() => {
      void flushSync();
    }, isSolarHost() ? 3_000 : 10_000);
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onHide);
      void flushSync();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, partnerSlug]);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    let timer = 0;
    knownPressersRef.current = new Set();
    pressersSeededRef.current = false;
    lastLiveStructRef.current = "";
    liveViewRef.current = null;
    livePressersRef.current = [];
    cursorCanvasRef.current?.clear();

    async function sendPulse(pressing: boolean) {
      const delta = Math.round(pulseHoldBucketRef.current);
      pulseHoldBucketRef.current = 0;
      const ptr = pointerRef.current;
      const body = {
        session_key: sessionKeyRef.current,
        pressing,
        hold_delta_ms: pressing ? delta : 0,
        display_name: user?.display_name || undefined,
        pointer_x: pressing && ptr ? ptr.x : null,
        pointer_y: pressing && ptr ? ptr.y : null,
      };
      try {
        if (partnerSlug) {
          const data = await pulseMiogamesPartner(partnerSlug, body);
          if (!cancelled) applyLiveUpdateRef.current(fromPartnerLive(data));
        } else {
          const data = await pulseMiogames(body);
          if (!cancelled) applyLiveUpdateRef.current(fromGlobalLive(data));
        }
      } catch {
        /* ignore transient */
      }
    }

    const schedule = () => {
      // Keep presence dense while others (bots/humans) are on the pad so
      // cursor prediction has fresh samples — idle 1s poll makes bots stutter.
      const hasOthers = livePressersRef.current.some((p) => !p.is_me);
      const ms = pressedRef.current || hasOthers ? 200 : 1000;
      timer = window.setTimeout(() => {
        void sendPulse(pressedRef.current).finally(() => {
          if (!cancelled) schedule();
        });
      }, ms);
    };

    void sendPulse(pressedRef.current).finally(() => {
      if (!cancelled) schedule();
    });
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (liveFlushTimerRef.current) {
        window.clearTimeout(liveFlushTimerRef.current);
        liveFlushTimerRef.current = 0;
      }
      const stopBody = {
        session_key: sessionKeyRef.current,
        pressing: false,
        hold_delta_ms: 0,
        display_name: user?.display_name || undefined,
        pointer_x: null,
        pointer_y: null,
      };
      const stop = partnerSlug
        ? pulseMiogamesPartner(partnerSlug, stopBody)
        : pulseMiogames(stopBody);
      void stop.catch(() => undefined);
    };
  }, [ready, user?.id, user?.display_name, partnerSlug]);

  useEffect(() => {
    if (!panel) return;
    let cancelled = false;
    setPanelLoading(true);
    setPanelError(null);
    const load = async () => {
      try {
        if (panel === "board") {
          const data =
            boardTab === "game"
              ? partnerSlug
                ? await fetchMiogamesPartnerLeaderboard(partnerSlug, { limit: 20 })
                : await fetchMiogamesWeekLeaderboard({ limit: 20 })
              : await fetchMiogamesLeaderboard({ limit: 20, sort: "score" });
          if (!cancelled) {
            setBoard(data);
            if (boardTab === "game") setGamePlayersCount(data.global_press_count);
          }
        } else if (panel === "friends") {
          if (!user) {
            if (!cancelled) setFriends(null);
            return;
          }
          const data = await fetchMiogamesFriends();
          if (!cancelled) {
            setFriends(data);
            setReferralCode(data.referral_code);
          }
        } else if (panel === "gifts") {
          if (user) {
            const serverGifts = await fetchMiogamesGifts();
            if (cancelled) return;
            const byId = new Map<string, MiogamesGift>();
            for (const g of [...serverGifts, ...giftsStateRef.current]) byId.set(g.client_id, g);
            const merged = Array.from(byId.values());
            giftsStateRef.current = merged;
            setGifts(merged);
            persistRewards();
          } else if (!cancelled) {
            setGifts(giftsStateRef.current);
          }
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setPanelError(err instanceof Error ? err.message : "Ошибка загрузки");
        }
      } finally {
        if (!cancelled) setPanelLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [panel, user?.id, partnerSlug, boardTab]);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    const loadChat = async () => {
      try {
        const sk = sessionKeyRef.current;
        const msgs = partnerSlug
          ? await fetchMiogamesPartnerChat(partnerSlug, 0, sk)
          : await fetchMiogamesChat(0, sk);
        if (cancelled) return;
        setChatMessages(msgs);
        chatAfterIdRef.current = msgs.length ? msgs[msgs.length - 1].id : 0;
        if (msgs.length) {
          lastStatusChatIdRef.current = Math.max(
            lastStatusChatIdRef.current,
            msgs[msgs.length - 1].id,
          );
        }
      } catch {
        /* ignore initial chat errors */
      }
    };
    void loadChat();
    const id = window.setInterval(() => {
      const sk = sessionKeyRef.current;
      const load = partnerSlug
        ? fetchMiogamesPartnerChat(partnerSlug, chatAfterIdRef.current, sk)
        : fetchMiogamesChat(chatAfterIdRef.current, sk);
      void load
        .then((msgs) => {
          if (!msgs.length) return;
          setChatMessages((prev) => {
            const byId = new Map(prev.map((m) => [m.id, m]));
            for (const m of msgs) byId.set(m.id, m);
            const next = Array.from(byId.values()).sort((a, b) => a.id - b.id);
            chatAfterIdRef.current = next[next.length - 1]?.id ?? chatAfterIdRef.current;
            return next.slice(-100);
          });
          const sorted = [...msgs].sort((a, b) => a.id - b.id);
          for (const m of sorted) publishChatToStatusRef.current(m);
        })
        .catch(() => undefined);
    }, 1500);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [ready, partnerSlug]);

  useEffect(() => {
    if (!ready) return;
    // Fast squash while held; slow unwind on release (per-theme pack).
    // Airship still uses this loop for hold accrual / gifts — only skip frame spring.

    const tick = (ts: number) => {
      const last = lastTsRef.current || ts;
      const dt = Math.min(0.048, (ts - last) / 1000);
      lastTsRef.current = ts;
      const pack = squeezePackRef.current;
      const pixiPlay = isPixiPlayTheme(partnerMeta?.theme);

      let pressure = pressureRef.current;
      let velocity = velocityRef.current;
      if (!pixiPlay) {
        if (pressedRef.current) {
          const accel =
            (1 - pressure) * pack.pressStiffness - velocity * pack.pressDamping;
          velocity += accel * dt * pack.pressBoost;
          pressure = clamp01(pressure + velocity * dt);
        } else if (pressure > 0) {
          pressure = Math.max(0, pressure - pack.releaseSpeed * dt);
          velocity = 0;
        } else {
          pressure = 0;
          velocity = 0;
        }
        pressureRef.current = pressure;
        velocityRef.current = velocity;
      } else if (pressedRef.current) {
        // Keep pressure "full" while on course so release audio duration stays sane.
        pressureRef.current = 1;
        velocityRef.current = 0;
      } else {
        pressureRef.current = 0;
        velocityRef.current = 0;
      }

      if (pressedRef.current && dt > 0) {
        const mult = Math.max(1, comboUiRef.current.mult || 1);
        const addMs = dt * 1000 * mult;
        holdMsRef.current += addMs;
        pendingHoldRef.current += addMs;
        sessionHoldRef.current += addMs;
        pulseHoldBucketRef.current += addMs;
        if (giftsEnabledRef.current) {
          giftAccRef.current += addMs;
        }

        mintHoldCredits();

        if (giftsEnabledRef.current) {
          while (giftAccRef.current >= MIOGAMES_GIFT_EVERY_MS) {
            giftAccRef.current -= MIOGAMES_GIFT_EVERY_MS;
            if (Math.random() < 0.72) addGift(rollMiogamesGift());
          }
        }

        if (ts - holdUiTsRef.current > 80) {
          holdUiTsRef.current = ts;
          setHoldMs(holdMsRef.current);
          setSessionHoldUi(sessionHoldRef.current);
          saveMiogamesLifetime(pressCountRef.current, holdMsRef.current);
        }
      }

      if (!pixiPlay) {
        const nextIndex = Math.round(pressure * (pack.frameCount - 1));
        if (nextIndex !== frameIndexRef.current) {
          frameIndexRef.current = nextIndex;
          setFrameIndex(nextIndex);
          const img = imgRef.current;
          if (img) img.src = squeezeFrameUrl(pack.id, nextIndex);
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafRef.current);
      lastTsRef.current = 0;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, partnerMeta?.theme]);

  useEffect(() => {
    const root = pageRef.current;
    if (!root) return;

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0 && event.pointerType === "mouse") return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const control = target.closest(
        "button, a, [role='button'], .miogames-menu-btn, .miogames-menu-campaign, .miogames-top-chip, .miogames-dock-btn, .miogames-actions-btn, .miogames-sheet-primary, .miogames-sheet-secondary, .miogames-sheet-ghost, .miogames-sheet-close, .miogames-sheet-edit, .miogames-entry-play, .miogames-auth-cta-btn, .miogames-invite-btn, .miogames-campaign-card, .miogames-tug-profile, .miogames-tug-col--me, .miogames-me-center",
      );
      if (!(control instanceof HTMLElement)) return;
      if (control.closest("[disabled], [aria-disabled='true']")) return;
      if ((control as HTMLButtonElement).disabled) return;
      miogamesHapticTap();
    };

    root.addEventListener("pointerdown", onPointerDown);
    return () => root.removeEventListener("pointerdown", onPointerDown);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const scene = sceneRef.current;
    if (!scene) return;
    const magnetRoot = pageRef.current ?? scene;
    const pixiPlay = isPixiPlayTheme(partnerMeta?.theme);

    const press = (opts?: { combo?: boolean }) => {
      if (entryBlockedRef.current) return;
      if (liveRef.current?.status === "settled") return;
      if (pressedRef.current) return;
      pressedRef.current = true;
      targetRef.current = 1;
      // Kill unwind momentum so re-press mid-release snaps into compression.
      velocityRef.current = Math.max(0, velocityRef.current);
      unlockMiogamesAudio();
      stopMiogamesRelease();
      if (!pixiPlay) playMiogamesCompress();
      if (opts?.combo) miogamesHapticCombo();
      else miogamesHapticPress();
      pressStartHoldRef.current = Math.max(0, liveRef.current?.my_hold_ms ?? 0);
      setPressingUi(true);
      setSessionHoldUi(0);
      setShareNudge(false);
      sessionHoldRef.current = 0;
      giftAccRef.current = 0;
      pressCountRef.current += 1;
      pendingPressRef.current += 1;
      setPressCount(pressCountRef.current);
      saveMiogamesLifetime(pressCountRef.current, holdMsRef.current);
      if (pointerRef.current) setCursorPos({ ...pointerRef.current });
      updateSceneMagnet(magnetRoot, pointerRef.current);
    };

    const release = () => {
      if (!pressedRef.current) return;
      pressedRef.current = false;
      targetRef.current = 0;
      velocityRef.current = 0;
      cursorCanvasRef.current?.clearComboLatch();
      if (!pixiPlay) {
        const releaseSpeed = squeezePackRef.current.releaseSpeed || MIOGAMES_RELEASE_SPEED;
        const remainSec = pressureRef.current / releaseSpeed;
        playMiogamesRelease(Math.max(0.45, Math.min(2.2, remainSec)));
      }
      miogamesHapticRelease();
      setPressingUi(false);
      setSessionHoldUi(0);
      setHoldMs(holdMsRef.current);
      updateSceneMagnet(magnetRoot, null);
      syncRemotePresenceRef.current(pointerRef.current, false);
      saveMiogamesLifetime(pressCountRef.current, holdMsRef.current);
      if (sessionHoldRef.current >= MIOGAMES_SIGNIFICANT_HOLD_MS) {
        setShareNudge(true);
      }
      void flushSync();
    };

    beginPressRef.current = press;
    endPressRef.current = release;

    if (pixiPlay) {
      return () => {
        beginPressRef.current = () => undefined;
        endPressRef.current = () => undefined;
      };
    }

    const flushPointerUi = () => {
      pointerRafRef.current = 0;
      if (pointerRef.current && pressedRef.current) {
        setCursorPos({ ...pointerRef.current });
        syncRemotePresenceRef.current(pointerRef.current, true);
        updateSceneMagnet(magnetRoot, pointerRef.current);
      }
    };

    const updatePointer = (event: PointerEvent) => {
      const rect = scene.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
      const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
      pointerRef.current = { x, y };
      if (pressedRef.current && !pointerRafRef.current) {
        pointerRafRef.current = requestAnimationFrame(flushPointerUi);
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0 && event.pointerType === "mouse") return;
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest(
          ".miogames-bottom-chrome, .miogames-menu-bar, .miogames-menu-btn, .miogames-menu-campaign, .miogames-tug-profile, button, a, input, textarea, [role='button']",
        )
      ) {
        return;
      }
      if (entryBlockedRef.current) return;
      if (liveRef.current?.status === "settled") return;
      if (pressedRef.current) return;
      event.preventDefault();
      window.getSelection()?.removeAllRanges();
      updatePointer(event);
      let comboLatched = false;
      const canvas = cursorCanvasRef.current;
      if (canvas && pointerRef.current) {
        // Mark pressing before latch so the rAF tick keeps the link.
        canvas.setLocal(pointerRef.current, true);
        comboLatched = canvas.tryLatchCombo(pointerRef.current.x, pointerRef.current.y);
      }
      scene.setPointerCapture(event.pointerId);
      press({ combo: comboLatched });
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!pressedRef.current && !scene.hasPointerCapture(event.pointerId)) return;
      updatePointer(event);
    };
    const onPointerUp = (event: PointerEvent) => {
      if (scene.hasPointerCapture(event.pointerId)) {
        scene.releasePointerCapture(event.pointerId);
      }
      release();
    };
    const onBlur = () => release();
    const onContextMenu = (event: Event) => event.preventDefault();
    const onSelectStart = (event: Event) => {
      if (pressedRef.current || event.target === scene || scene.contains(event.target as Node)) {
        event.preventDefault();
      }
    };

    scene.addEventListener("pointerdown", onPointerDown);
    scene.addEventListener("pointermove", onPointerMove);
    scene.addEventListener("pointerup", onPointerUp);
    scene.addEventListener("pointercancel", onPointerUp);
    scene.addEventListener("lostpointercapture", release);
    scene.addEventListener("contextmenu", onContextMenu);
    scene.addEventListener("selectstart", onSelectStart);
    document.addEventListener("selectstart", onSelectStart);
    window.addEventListener("blur", onBlur);
    return () => {
      if (pointerRafRef.current) cancelAnimationFrame(pointerRafRef.current);
      updateSceneMagnet(magnetRoot, null);
      beginPressRef.current = () => undefined;
      endPressRef.current = () => undefined;
      scene.removeEventListener("pointerdown", onPointerDown);
      scene.removeEventListener("pointermove", onPointerMove);
      scene.removeEventListener("pointerup", onPointerUp);
      scene.removeEventListener("pointercancel", onPointerUp);
      scene.removeEventListener("lostpointercapture", release);
      scene.removeEventListener("contextmenu", onContextMenu);
      scene.removeEventListener("selectstart", onSelectStart);
      document.removeEventListener("selectstart", onSelectStart);
      window.removeEventListener("blur", onBlur);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, user?.id, partnerMeta?.theme]);

  async function copyShareLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast(shareUrl);
    }
  }

  async function onNativeShare() {
    const text = partnerName
      ? `Играю в «${partnerName}» на MioGames — залетай!`
      : giftsEnabled
        ? "Играй на MioGames — фарми кредиты и подарки"
        : "Играй и зарабатывай бонусные $";
    try {
      if (navigator.share) {
        await navigator.share({
          title: partnerName || "Miogames",
          text,
          url: shareUrl,
        });
      } else {
        await copyShareLink();
      }
    } catch {
      /* cancelled */
    }
  }

  function openShareModal() {
    if (partnerSlug) {
      openInviteShare();
      return;
    }
    setShareOpen(true);
  }

  function closeResultModal() {
    if (!resultOpen || resultClosing) return;
    setResultClosing(true);
  }

  function onResultSheetAnimEnd(event: AnimationEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return;
    if (!resultClosing) return;
    setResultOpen(false);
    setResultClosing(false);
    setResultShareBusy(false);
  }

  function openResultModal() {
    setResultClosing(false);
    setResultShareBusy(false);
    setResultOpen(true);
    if (partnerSlug) {
      void fetchMiogamesPartnerLeaderboard(partnerSlug, { limit: 20 })
        .then((data) => setBoard(data))
        .catch(() => undefined);
    }
  }

  async function shareResultNow() {
    const card = resultCardRef.current;
    if (!card || resultShareBusy) return;
    setResultShareBusy(true);
    try {
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
      const snap = await snapshotFrogResultCard(card);
      const inviteUrl = miogamesGameShareUrl(partnerSlug, referralCode);
      const gameTitle = partnerName || live?.title || "Состязание";
      const text = miogamesResultShareText(gameTitle, inviteUrl);
      const outcome = await shareFrogResultCard({
        blob: snap.blob,
        text,
        title: gameTitle,
      });
      if (outcome === "copied") {
        showToast("Текст скопирован — приложите снимок вручную");
      } else if (outcome === "shared") {
        closeResultModal();
      }
    } catch {
      showToast("Не удалось поделиться");
    } finally {
      setResultShareBusy(false);
    }
  }

  function openInviteShare() {
    const gameTitle = partnerName || live?.title || "Состязание";
    const inviteUrl = miogamesGameShareUrl(partnerSlug, referralCode);
    setInviteShareText(miogamesResultShareText(gameTitle, inviteUrl));
    setInviteLinkCopied(false);
    setInviteShareBusy(false);
    setInviteShareClosing(false);
    setInviteShareOpen(true);
  }

  function closeInviteShare() {
    if (!inviteShareOpen || inviteShareClosing) return;
    setInviteShareClosing(true);
  }

  function onInviteShareAnimEnd(event: AnimationEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return;
    if (!inviteShareClosing) return;
    setInviteShareOpen(false);
    setInviteShareClosing(false);
    setInviteShareBusy(false);
  }

  async function copyInviteLink() {
    const url = miogamesGameShareUrl(partnerSlug, referralCode);
    try {
      await navigator.clipboard.writeText(url);
      setInviteLinkCopied(true);
      window.setTimeout(() => setInviteLinkCopied(false), 1600);
    } catch {
      showToast(url);
    }
  }

  async function shareInviteNow() {
    const card = inviteCardRef.current;
    if (!card || inviteShareBusy) return;
    setInviteShareBusy(true);
    try {
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
      const snap = await snapshotFrogResultCard(card);
      const gameTitle = partnerName || live?.title || "Состязание";
      const text = inviteShareText.trim() || miogamesResultShareText(gameTitle, miogamesGameShareUrl(partnerSlug, referralCode));
      const outcome = await shareFrogResultCard({
        blob: snap.blob,
        text,
        title: gameTitle,
      });
      if (outcome === "copied") {
        showToast("Текст скопирован — приложите снимок вручную");
      } else if (outcome === "shared") {
        closeInviteShare();
      }
    } catch {
      showToast("Не удалось поделиться");
    } finally {
      setInviteShareBusy(false);
    }
  }

  function openSheet(next: Exclude<MiogamesSheet, null>) {
    if (next === "gifts" && !giftsEnabled) return;
    setSheetClosing(false);
    setInfoEditing(false);
    setInfoError(null);
    if (next !== "player") setSelectedPlayer(null);
    if (next === "info" && partnerMeta) {
      setInfoEditName(partnerMeta.name || "");
      setInfoEditDescription(partnerMeta.description || "");
      setInfoEditEntryFee(Math.max(0, Math.floor(partnerMeta.entry_fee ?? 0)));
    }
    setSheet(next);
  }

  function openPlayerSheet(player: MiogamesPartnerPlayer) {
    setSelectedPlayer(player);
    setSheetClosing(false);
    setInfoEditing(false);
    setInfoError(null);
    setSheet("player");
  }

  function closeSheet() {
    if (!sheet || sheetClosing) return;
    setInfoEditing(false);
    setInfoError(null);
    setSheetClosing(true);
  }

  function startInfoEdit() {
    setInfoEditName(partnerMeta?.name || partnerName || "");
    setInfoEditDescription(partnerMeta?.description || partnerDescription || "");
    setInfoEditEntryFee(
      Math.max(0, Math.floor(partnerMeta?.entry_fee ?? live?.entry_fee ?? 0)),
    );
    setInfoError(null);
    setInfoEditing(true);
  }

  async function saveInfoEdit() {
    if (!partnerSlug || !isContestOwner) return;
    const nextName = infoEditName.trim();
    if (nextName.length < 2) {
      setInfoError("Название — минимум 2 символа");
      return;
    }
    setInfoSaving(true);
    setInfoError(null);
    try {
      const updated = await updateMiogamesPartner(partnerSlug, {
        name: nextName,
        description: infoEditDescription.replace(/\r\n/g, "\n").trim(),
        entry_fee: Math.max(0, Math.min(100_000, Math.floor(infoEditEntryFee) || 0)),
      });
      setPartnerMeta(updated);
      setLive((prev) =>
        prev
          ? {
              ...prev,
              title: updated.name,
              description: updated.description || "",
              logo_url: updated.logo_url ?? prev.logo_url,
              entry_fee: updated.entry_fee ?? 0,
            }
          : prev,
      );
      setInfoEditing(false);
    } catch (err) {
      setInfoError(err instanceof ApiError ? err.message : "Не удалось сохранить");
    } finally {
      setInfoSaving(false);
    }
  }

  async function confirmEntry() {
    if (!partnerSlug || entryBusy || entryBurst) return;
    setEntryError(null);

    if (!user) {
      // Paid entry needs an account. Free games: play as guest first;
      // auth is offered later to save credits / join the pool for real.
      if (entryFee > 0) {
        requireAuth({
          reason: "Войдите, чтобы оплатить вход и сыграть",
          then: () => {
            void confirmEntry();
          },
          onFail: () => {
            setEntryError(
              isTelegramClientLikely()
                ? "Не удалось войти через Telegram. Перезапустите игру из бота."
                : "Войдите, чтобы продолжить",
            );
          },
        });
        return;
      }
      markMiogamesEntrySeen(partnerSlug);
      setGuestEntered(true);
      return;
    }

    setEntryBusy(true);
    try {
      const result = await enterMiogamesPartner(partnerSlug);
      if (result.balance != null) setWalletBalance(result.balance);
      setLive((prev) => {
        if (!prev || !user) {
          return prev
            ? {
                ...prev,
                my_entered: true,
                pool_value: result.pool_value,
                entry_fee: result.entry_fee,
              }
            : prev;
        }
        const mePart: MiogamesParticipant = {
          user_id: user.id,
          display_name: (user.display_name || user.email || "Вы").trim().slice(0, 80) || "Вы",
          photo_url: user.telegram_photo_url || null,
          is_me: true,
        };
        const others = (prev.participants ?? []).filter((p) => p.user_id !== user.id);
        return {
          ...prev,
          my_entered: true,
          pool_value: result.pool_value,
          entry_fee: result.entry_fee,
          participants: [mePart, ...others],
          participants_count: Math.max(
            prev.participants_count ?? 0,
            others.length + 1,
          ),
        };
      });
      markMiogamesEntrySeen(partnerSlug);
      setGuestEntered(true);
      if (result.charged > 0) {
        setEntryBurst(true);
      }
    } catch (err) {
      setEntryError(err instanceof ApiError ? err.message : "Не удалось войти");
    } finally {
      setEntryBusy(false);
    }
  }

  function onSheetAnimEnd(event: AnimationEvent<HTMLDivElement>) {
    if (!sheetClosing) return;
    if (event.target !== event.currentTarget) return;
    setSheet(null);
    setSheetClosing(false);
  }

  useEffect(() => {
    if (!sheet) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeSheet();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheet, sheetClosing]);

  useEffect(() => {
    if (sheet !== "wallet") {
      setWalletPanel("main");
      setWalletMsg(null);
      return;
    }
    if (!user) {
      setWalletPacks([]);
      setWalletTxs([]);
      setWalletLifetime(0);
      return;
    }
    let cancelled = false;
    setWalletLoading(true);
    setWalletMsg(null);
    void Promise.all([getCredits(), getCreditsHistory()])
      .then(([credits, history]) => {
        if (cancelled) return;
        setWalletPacks(credits.packs || []);
        setWalletLifetime(Math.max(0, Number(credits.lifetime_credited) || 0));
        setWalletTxs(history.transactions || []);
        if (typeof credits.balance === "number") {
          setWalletBalance(credits.balance);
        }
      })
      .catch(() => {
        if (!cancelled) setWalletMsg("Не удалось загрузить кошелёк");
      })
      .finally(() => {
        if (!cancelled) setWalletLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sheet, user?.id]);

  useEffect(() => {
    if (sheet !== "partners") return;
    let cancelled = false;
    setCatalogLoading(true);
    setCatalogError(null);
    setCatalogTab("current");
    void listMiogamesPartners(false)
      .then((rows) => {
        if (!cancelled) {
          setCatalogPartners(rows);
          setSwipePartners(rows);
        }
      })
      .catch(() => {
        if (!cancelled) setCatalogError("Не удалось загрузить состязания");
      })
      .finally(() => {
        if (!cancelled) setCatalogLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sheet]);

  useEffect(() => {
    if (!partnerSlug) return;
    let cancelled = false;
    void listMiogamesPartners(false)
      .then((rows) => {
        if (!cancelled) setSwipePartners(rows);
      })
      .catch(() => {
        /* keep empty — swipe disabled */
      });
    return () => {
      cancelled = true;
    };
  }, [partnerSlug]);

  useEffect(() => {
    setSwipeX(0);
    setSwipeBusy(false);
    swipeGestureRef.current = {
      active: false,
      pointerId: null,
      startX: 0,
      startY: 0,
      dx: 0,
      axis: null,
      moved: false,
    };
  }, [partnerSlug]);

  useEffect(() => {
    if (sheet !== "gifts" && sheet !== "board" && sheet !== "friends" && sheet !== "players") return;
    let cancelled = false;
    const load = async () => {
      try {
        if (sheet === "gifts") {
          if (user) {
            const serverGifts = await fetchMiogamesGifts();
            if (cancelled) return;
            const byId = new Map<string, MiogamesGift>();
            for (const g of [...serverGifts, ...giftsStateRef.current]) byId.set(g.client_id, g);
            const merged = Array.from(byId.values());
            giftsStateRef.current = merged;
            setGifts(merged);
            persistRewards();
          } else {
            setGifts(giftsStateRef.current);
          }
        } else if (sheet === "board") {
          setPanelLoading(true);
          setPanelError(null);
          const data =
            boardTab === "game"
              ? partnerSlug
                ? await fetchMiogamesPartnerLeaderboard(partnerSlug, { limit: 20 })
                : await fetchMiogamesWeekLeaderboard({ limit: 20 })
              : await fetchMiogamesLeaderboard({ limit: 20, sort: "score" });
          if (!cancelled) {
            setBoard(data);
            if (boardTab === "game") setGamePlayersCount(data.global_press_count);
          }
        } else if (sheet === "players") {
          if (!partnerSlug) {
            if (!cancelled) {
              setPartnerPlayers(null);
              setPanelError("Нет состязания");
            }
            return;
          }
          setPanelLoading(true);
          setPanelError(null);
          const data = await fetchMiogamesPartnerPlayers(partnerSlug);
          if (!cancelled) setPartnerPlayers(data);
        } else if (sheet === "friends") {
          if (!user) {
            if (!cancelled) setFriends(null);
            return;
          }
          setPanelLoading(true);
          setPanelError(null);
          const data = await fetchMiogamesFriends();
          if (!cancelled) {
            setFriends(data);
            setReferralCode(data.referral_code);
          }
        }
      } catch (err: unknown) {
        if (!cancelled && (sheet === "board" || sheet === "friends" || sheet === "players")) {
          setPanelError(err instanceof Error ? err.message : "Ошибка загрузки");
        }
      } finally {
        if (!cancelled && (sheet === "board" || sheet === "friends" || sheet === "players")) {
          setPanelLoading(false);
        }
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet, user?.id, boardTab, partnerSlug]);

  useEffect(() => {
    if (initialSheet !== "players" && initialSheet !== "profile") return;
    if (initialSheet === "players" && !partnerSlug) return;
    openSheet(initialSheet);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSheet, partnerSlug]);

  function sheetTitle(kind: Exclude<MiogamesSheet, null>): string {
    switch (kind) {
      case "wallet":
        return "Кошелёк";
      case "gifts":
        return "Подарки";
      case "chat":
        return "Чат";
      case "board":
        return "Топ";
      case "friends":
        return "Друзья";
      case "partners":
        return "Состязания";
      case "players":
        return partnerPlayers
          ? `Участники · ${partnerPlayers.players_count}`
          : "Участники";
      case "player":
        return selectedPlayer?.display_name || "Участник";
      case "profile":
        return "Профиль";
      case "info":
      default:
        return partnerName || "Состязание";
    }
  }

  function togglePanel(next: Panel) {
    if (next === "gifts" && !giftsEnabled) return;
    setPanel((cur) => (cur === next ? null : next));
  }

  const swipeIndex = partnerSlug
    ? swipePartners.findIndex((p) => p.slug === partnerSlug)
    : -1;
  // List is newest-first: lower index = newer, higher index = older.
  // UI: older on the left, newer on the right.
  const swipeNewer = swipeIndex > 0 ? swipePartners[swipeIndex - 1] : null;
  const swipeOlder =
    swipeIndex >= 0 && swipeIndex < swipePartners.length - 1 ? swipePartners[swipeIndex + 1] : null;
  const swipeEnabled = Boolean(partnerSlug && onOpenPartner && swipePartners.length > 1);

  function clampSwipeDx(dx: number): number {
    // Swipe left → newer (right); swipe right → older (left).
    if (dx < 0 && !swipeNewer) return dx * 0.28;
    if (dx > 0 && !swipeOlder) return dx * 0.28;
    return dx;
  }

  function openSwipeNeighbor(side: "older" | "newer") {
    if (swipeBusy || !onOpenPartner) return;
    const target = side === "older" ? swipeOlder : swipeNewer;
    if (!target) return;
    const width = swipeViewportRef.current?.clientWidth || window.innerWidth || 360;
    setFrozenBoard({
      partner: tugPartner,
      players: tugContribution,
      me: gameBonusAmount,
      prelim: tugMeVisual,
    });
    campaignTransitRef.current = true;
    setCampaignTransit(true);
    setScoreInstant(true);
    setSwipeBusy(true);
    // older is on the left → slide content right; newer on the right → slide left
    setSwipeX(side === "older" ? width : -width);
    window.setTimeout(() => {
      onOpenPartner(target.slug);
    }, 200);
  }

  function commitSwipe(dx: number) {
    const width = swipeViewportRef.current?.clientWidth || window.innerWidth || 360;
    const threshold = Math.min(110, Math.max(64, width * 0.2));
    if (swipeBusy) return;
    if (dx <= -threshold && swipeNewer && onOpenPartner) {
      openSwipeNeighbor("newer");
      return;
    }
    if (dx >= threshold && swipeOlder && onOpenPartner) {
      openSwipeNeighbor("older");
      return;
    }
    setSwipeBusy(true);
    setSwipeX(0);
    window.setTimeout(() => setSwipeBusy(false), 240);
  }

  function onBannerSwipePointerDown(e: ReactPointerEvent<HTMLElement>) {
    if (!swipeEnabled || swipeBusy || e.button !== 0) return;
    // Don't steal clicks from Play / other controls (pointer capture on the sheet
    // otherwise eats the button click on some browsers).
    const hit = e.target;
    if (
      hit instanceof Element &&
      hit.closest(
        "button, a, input, textarea, select, [role='button'], .miogames-entry-play",
      )
    ) {
      return;
    }
    const g = swipeGestureRef.current;
    g.active = true;
    g.pointerId = e.pointerId;
    g.startX = e.clientX;
    g.startY = e.clientY;
    g.dx = 0;
    g.axis = null;
    g.moved = false;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  }

  function onBannerSwipePointerMove(e: ReactPointerEvent<HTMLElement>) {
    const g = swipeGestureRef.current;
    if (!g.active || g.pointerId !== e.pointerId) return;
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    if (g.axis == null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      g.axis = Math.abs(dx) >= Math.abs(dy) * 1.15 ? "h" : "v";
      if (g.axis === "v") {
        g.active = false;
        setSwipeX(0);
        return;
      }
    }
    if (g.axis !== "h") return;
    e.preventDefault();
    g.moved = Math.abs(dx) > 12;
    g.dx = dx;
    setSwipeX(clampSwipeDx(dx));
  }

  function onBannerSwipePointerUp(e: ReactPointerEvent<HTMLElement>) {
    const g = swipeGestureRef.current;
    if (!g.active || (g.pointerId != null && g.pointerId !== e.pointerId)) return;
    g.active = false;
    const dx = g.dx;
    g.pointerId = null;
    g.axis = null;
    commitSwipe(dx);
  }



  async function refreshWalletData() {
    if (!user) return;
    const [credits, history] = await Promise.all([getCredits(), getCreditsHistory()]);
    setWalletPacks(credits.packs || []);
    setWalletLifetime(Math.max(0, Number(credits.lifetime_credited) || 0));
    setWalletTxs(history.transactions || []);
    if (typeof credits.balance === "number") setWalletBalance(credits.balance);
  }

  async function onWalletBuy(packId: string) {
    if (!user || walletBusy) return;
    setWalletBusy(true);
    setWalletMsg(null);
    try {
      const result = await purchaseCredits(packId);
      setWalletBalance(result.balance);
      setWalletMsg(`Зачислено ${formatPlayAmount(result.credited, { exact: true })}`);
      await refreshWalletData();
      setWalletPanel("main");
    } catch (err) {
      setWalletMsg(err instanceof Error ? err.message : "Ошибка пополнения");
    } finally {
      setWalletBusy(false);
    }
  }

  async function onWalletDonate() {
    if (!user || walletBusy) return;
    const amount = Math.floor(Number(walletAmount));
    if (!Number.isFinite(amount) || amount < 1) {
      setWalletMsg("Укажите сумму");
      return;
    }
    setWalletBusy(true);
    setWalletMsg(null);
    try {
      const result = await donateCredits(amount);
      setWalletBalance(result.balance);
      setWalletMsg(`Спасибо! Отправлено ${formatPlayAmount(result.donated, { exact: true })}`);
      await refreshWalletData();
      setWalletPanel("main");
    } catch (err) {
      setWalletMsg(err instanceof Error ? err.message : "Не удалось отправить");
    } finally {
      setWalletBusy(false);
    }
  }

  async function onWalletWithdraw() {
    if (!user || walletBusy) return;
    const amount = Math.floor(Number(walletAmount));
    if (!Number.isFinite(amount) || amount < 1) {
      setWalletMsg("Укажите сумму");
      return;
    }
    setWalletBusy(true);
    setWalletMsg(null);
    try {
      const result = await requestCreditsWithdraw(amount);
      setWalletMsg(result.message);
      await refreshWalletData();
      setWalletPanel("main");
    } catch (err) {
      setWalletMsg(err instanceof Error ? err.message : "Не удалось создать заявку");
    } finally {
      setWalletBusy(false);
    }
  }

  async function togglePartnerNotify() {
    if (!partnerSlug || !user || notifyBusy) {
      if (!user) requestLogin("Войдите, чтобы включить уведомления");
      return;
    }
    const next = !Boolean(live?.notify_enabled);
    setNotifyBusy(true);
    try {
      const res = await setMiogamesPartnerNotify(partnerSlug, next);
      setLive((cur) =>
        cur
          ? {
              ...cur,
              notify_enabled: res.enabled,
              sos_available_in_sec: res.sos_available_in_sec,
            }
          : cur,
      );
      showToast(res.enabled ? "Уведомления включены" : "Уведомления выключены");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Не удалось сохранить");
    } finally {
      setNotifyBusy(false);
    }
  }

  async function sendPartnerSos() {
    if (!partnerSlug || !user || sosBusy) {
      if (!user) requestLogin("Войдите, чтобы отправить SOS");
      return;
    }
    const wait = Math.max(
      sosRemainingSec,
      Math.max(0, Number(live?.sos_available_in_sec) || 0),
    );
    if (wait > 0) {
      showToast(`Подождите ещё ${formatSosWait(wait)}`);
      return;
    }
    setSosBusy(true);
    try {
      const res = await postMiogamesPartnerSos(partnerSlug, sessionKeyRef.current);
      setLive((cur) =>
        cur
          ? {
              ...cur,
              notify_enabled: res.notify_enabled,
              sos_available_in_sec: res.sos_available_in_sec,
            }
          : cur,
      );
      if (res.sos_available_in_sec > 0) {
        setSosReadyAt(Date.now() + res.sos_available_in_sec * 1000);
      }
      if (res.chat) {
        setChatMessages((prev) => {
          if (prev.some((m) => m.id === res.chat!.id)) return prev;
          return [...prev, res.chat!].slice(-80);
        });
        chatAfterIdRef.current = Math.max(chatAfterIdRef.current, res.chat.id);
        publishChatToStatus(res.chat);
      }
      showToast(
        res.bots_invited && res.bots_invited > 0
          ? `SOS: боты уже бегут жать (${res.bots_invited})`
          : res.notified > 0
            ? `Сигнал ушёл ${res.notified}`
            : "Сигнал отправлен — пока нет подписчиков",
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Не удалось отправить сигнал");
    } finally {
      setSosBusy(false);
    }
  }

  const showAuthCta = webAuthUi && !user && (pendingCredits > 0 || gifts.length > 0);


  if (partnerSlug && partnerMissing) {
    return (
      <div className="miogames-page" data-testid="miogames-page-missing">
        <div className="miogames-missing">
          <h1>Состязание не найдено</h1>
          <p>Проверьте ссылку или выберите состязание в списке.</p>
          {onBack ? (
            <button type="button" className="miogames-auth-cta-btn" onClick={onBack}>
              К состязаниям
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  if (partnerSlug && partnerMeta && isQuizTheme(partnerMeta.theme)) {
    const go = (to: string) => {
      const url = new URL(to, window.location.origin);
      const full = `${url.pathname}${url.search}${url.hash}`;
      window.history.pushState({}, "", full);
      window.dispatchEvent(new PopStateEvent("popstate"));
    };
    return (
      <SolarQuizPage
        user={user}
        partnerSlug={partnerSlug}
        onNavigate={go}
        onLogin={() => requestLogin("Войдите, чтобы пройти квиз")}
        onLogout={onLogout}
        onUserChange={(next) => {
          if (next) onUserChange?.(next);
        }}
        onBack={onBack}
      />
    );
  }

  return (
    <div
      ref={pageRef}
      className={`miogames-page${partnerSlug ? " miogames-page--partner" : ""}${
        showEntryGate ? " miogames-page--entry-gate" : ""
      }${contestSettled ? " miogames-page--settled" : ""}${
        settleCeremony?.phase === "announce" || settleCeremony?.phase === "fly"
          ? " miogames-page--settle-ceremony"
          : ""
      } miogames-page--ui-hidden${pixiPlayMode ? " miogames-page--pixi-play" : ""}${MIOGAMES_LITE_HUD ? " miogames-page--lite-hud" : ""}${
        !ready || campaignTransit ? " miogames-page--loading" : ""
      }${swipeBusy ? " is-swipe-settling" : ""}${
        partnerSlug && swipeX !== 0 ? " is-swiping" : ""
      }`}
      style={partnerSlug ? ({ ["--miogames-swipe-x"]: `${swipeX}px` } as CSSProperties) : undefined}
      data-testid="miogames-page"
    >
      <MiogamesTelegramDebug />
      {ready && partnerSlug && live ? (
        <>
          <div className="miogames-campaign-header">
            <div className="miogames-campaign-header-slot miogames-campaign-header-slot--start">
              {MIOGAMES_LITE_HUD ? (
                <button
                  type="button"
                  className="miogames-creator-chip miogames-creator-chip--footer"
                  aria-label={`${partnerName || "Состязание"}. Открыть описание и условия`}
                  onClick={() => (sheet === "info" ? closeSheet() : openSheet("info"))}
                >
                  <div
                    className={`miogames-tug-face miogames-tug-face--logo${partnerLogo ? " has-image" : ""}`}
                    aria-hidden
                  >
                    {partnerLogo ? (
                      <img src={partnerLogo} alt="" />
                    ) : (
                      <span>{partnerInitial(partnerName)}</span>
                    )}
                  </div>
                  <span className="miogames-creator-chip-name" title={partnerName || undefined}>
                    {partnerName || "Состязание"}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  className={`miogames-brand-logo-btn${isSolarHost() ? " is-solar" : ""}`}
                  aria-label={
                    isSolarHost() ? "К играм" : user ? "Мои игры" : "На главную"
                  }
                  onClick={() => {
                    if (onBack) {
                      onBack();
                      return;
                    }
                    if (!user) requestLogin("Войдите, чтобы увидеть свои игры");
                  }}
                >
                  <img
                    className={`miogames-brand-logo${isSolarHost() ? " is-solar" : ""}`}
                    src={isSolarHost() ? "/solar/nav/logo.svg" : "/mio-games-logo.png"}
                    alt=""
                    width={isSolarHost() ? 112 : 48}
                    height={isSolarHost() ? 24 : 42}
                    draggable={false}
                  />
                </button>
              )}
            </div>
            <div className="miogames-campaign-header-slot miogames-campaign-header-slot--center">
              <div
                className="miogames-top-chips"
                aria-label={giftsEnabled ? "Кошелёк, друзья и подарки" : "Кошелёк и друзья"}
              >
                <div className="miogames-top-chip-wrap">
                  <button
                    ref={walletBtnRef}
                    type="button"
                    className={`miogames-top-chip${sheet === "wallet" ? " is-open" : ""}`}
                    aria-label={`Кошелёк, ${displayCreditsLabel}`}
                    onClick={() => (sheet === "wallet" ? closeSheet() : openSheet("wallet"))}
                  >
                    <span className="miogames-top-chip-emoji" aria-hidden>
                      {isSolarHost() ? "$" : "🪙"}
                    </span>
                    <span>{displayCreditsChip}</span>
                  </button>
                </div>
                <div className="miogames-top-chip-wrap">
                  <button
                    type="button"
                    className={`miogames-top-chip miogames-top-chip--friends${sheet === "friends" ? " is-open" : ""}`}
                    aria-label={`Друзья, ${friends?.friends.length ?? 0}`}
                    onClick={() => (sheet === "friends" ? closeSheet() : openSheet("friends"))}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                      <circle cx="9" cy="8" r="3.55" />
                      <ellipse cx="9" cy="17.15" rx="6.15" ry="3.55" />
                      <circle cx="16.55" cy="8.55" r="2.85" />
                      <path d="M16.55 12.5c2.5 0 4.55 1.3 4.55 3.35 0 .7-.55 1.25-1.25 1.25h-3.6a5.6 5.6 0 0 0 .3-4.6Z" />
                    </svg>
                    <span>{friends?.friends.length ?? 0}</span>
                  </button>
                </div>
                {giftsEnabled ? (
                  <div className="miogames-top-chip-wrap">
                    <button
                      ref={giftsBtnRef}
                      type="button"
                      className={`miogames-top-chip${sheet === "gifts" ? " is-open" : ""}`}
                      aria-label={`Подарки, ${gifts.length}`}
                      onClick={() => (sheet === "gifts" ? closeSheet() : openSheet("gifts"))}
                    >
                      <span className="miogames-top-chip-emoji" aria-hidden>
                        🎁
                      </span>
                      <span>{gifts.length}</span>
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
            <div className="miogames-campaign-header-slot miogames-campaign-header-slot--end">
              <button
                type="button"
                className={`miogames-tug-profile${sheet === "profile" ? " is-open" : ""}`}
                aria-label="Профиль"
                onClick={() => (sheet === "profile" ? closeSheet() : openSheet("profile"))}
              >
                {user ? (
                  <UserAvatar user={user} className="miogames-tug-profile-avatar" size={28} />
                ) : (
                  <UserAvatar
                    user={{
                      id: 0,
                      email: "",
                      display_name: "Гость",
                      created_at: "",
                    }}
                    className="miogames-tug-profile-avatar miogames-tug-profile-avatar--guest"
                    size={28}
                  />
                )}
              </button>
            </div>
          </div>

          <div
            ref={swipeViewportRef}
            className={`miogames-tug miogames-swipe-layer${(live.pressers_count ?? 0) > 0 ? " is-pulling" : ""}${
              atFloorNow ? " is-bar-flat is-at-floor" : ""
            }${floorHitActive ? " is-floor-hit" : ""}${MIOGAMES_LITE_HUD ? " is-lite-hud" : ""}`}
            aria-label={`Вы ${displayBonusAmount}${
              campaignCountdown ? `, осталось ${campaignCountdown}` : ""
            }`}
          >
            <div className={`miogames-tug-board${MIOGAMES_LITE_HUD ? " is-lite-hud" : ""}`}>
              {MIOGAMES_LITE_HUD ? null : (
              <button
                type="button"
                className="miogames-tug-col miogames-tug-col--partner"
                aria-label={`${partnerName || "Состязание"}, остаток фонда ${formatPlayAmount(displayPartnerAmount, { exact: true })}`}
                onClick={() => (sheet === "info" ? closeSheet() : openSheet("info"))}
              >
                <div
                  className={`miogames-tug-face miogames-tug-face--logo${partnerLogo ? " has-image" : ""}`}
                  aria-hidden
                >
                  {partnerLogo ? (
                    <img src={partnerLogo} alt="" />
                  ) : (
                    <span>{partnerInitial(partnerName)}</span>
                  )}
                </div>
                <div className="miogames-tug-partner-copy">
                  <div className="miogames-tug-col-name" title={partnerName || undefined}>
                    {partnerName || "Состязание"}
                  </div>
                  <MiogamesMoneyOdometer
                    value={displayPartnerAmount}
                    trend={tugTrends.partner}
                    instant={campaignTransit}
                    mode="bidirectional"
                    signStyle="none"
                    format="header"
                    suffix=""
                    className="miogames-tug-amount--bank"
                  />
                </div>
              </button>
              )}

              {MIOGAMES_LITE_HUD ? (
                <button
                  type="button"
                  className={`miogames-brand-logo-btn miogames-brand-logo-btn--top${
                    isSolarHost() ? " is-solar" : ""
                  }`}
                  aria-label={
                    isSolarHost() ? "К играм" : user ? "Мои игры" : "На главную"
                  }
                  onClick={() => {
                    if (onBack) {
                      onBack();
                      return;
                    }
                    if (!user) requestLogin("Войдите, чтобы увидеть свои игры");
                  }}
                >
                  <img
                    className={`miogames-brand-logo${isSolarHost() ? " is-solar" : ""}`}
                    src={isSolarHost() ? "/solar/nav/logo.svg" : "/mio-games-logo.png"}
                    alt=""
                    width={isSolarHost() ? 112 : 48}
                    height={isSolarHost() ? 24 : 42}
                    draggable={false}
                  />
                </button>
              ) : campaignTimer ? (
                <div
                  className={`miogames-tug-timer is-${campaignTimer.mode}`}
                  role="timer"
                  aria-label={
                    campaignTimer.mode === "over"
                      ? "Стоп"
                      : `Осталось ${campaignTimer.label}`
                  }
                >
                  <span className="miogames-tug-timer-flag" aria-hidden>
                    {campaignTimer.mode === "over" ? "🏁" : "⏰"}
                  </span>
                  <span className="miogames-tug-timer-label">{campaignTimer.label}</span>
                </div>
              ) : (
                <div className="miogames-tug-timer is-spacer" aria-hidden />
              )}

              {MIOGAMES_LITE_HUD ? null : (
              <button
                type="button"
                className="miogames-tug-col miogames-tug-col--players"
                aria-label={`Общий вклад ${formatPlayAmount(displayContributionAmount, { exact: true })} Открыть список`}
                onClick={() => {
                  if (sheet === "players") {
                    closeSheet();
                  } else if (partnerSlug) {
                    openSheet("players");
                  } else if (sheet === "board") {
                    closeSheet();
                  } else {
                    openSheet("board");
                  }
                }}
              >
                {(() => {
                  // Roster of who entered the contest — not who is pressing right now.
                  const roster = [...(live.participants ?? [])];
                  if (
                    hasEntered &&
                    user?.id != null &&
                    !roster.some((p) => p.user_id === user.id || p.is_me)
                  ) {
                    roster.unshift({
                      user_id: user.id,
                      display_name:
                        (user.display_name || user.email || "Вы").trim().slice(0, 80) || "Вы",
                      photo_url: user.telegram_photo_url || null,
                      is_me: true,
                    });
                  }
                  const count = Math.max(
                    live.participants_count ?? 0,
                    roster.length,
                    hasEntered && user ? 1 : 0,
                  );
                  const limit = Math.min(6, Math.max(count, roster.length));
                  const me =
                    roster.find((p) => p.is_me) ??
                    (user?.id != null ? roster.find((p) => p.user_id === user.id) : undefined);
                  // Me last in DOM → paints above others; CSS .is-me also boosts z-index.
                  let shown = roster.slice(0, limit);
                  if (me) {
                    shown = [
                      ...shown
                        .filter((p) => p.user_id !== me.user_id)
                        .slice(0, Math.max(0, limit - 1)),
                      me,
                    ];
                  }
                  if (count <= 0 || shown.length === 0) {
                    return (
                      <>
                        <div className="miogames-tug-players-copy">
                          <div className="miogames-tug-col-name">Общий вклад</div>
                          <MiogamesMoneyOdometer
                            value={displayContributionAmount}
                            trend={tugTrends.players}
                            instant={campaignTransit}
                            mode="bidirectional"
                            signStyle="none"
                            format="header"
                            suffix=""
                          />
                        </div>
                        <div className="miogames-tug-face miogames-tug-face--empty" aria-hidden>
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                            <path
                              d="M16 11c1.66 0 3-1.57 3-3.5S17.66 4 16 4s-3 1.57-3 3.5 1.34 3.5 3 3.5ZM8 11c1.66 0 3-1.57 3-3.5S9.66 4 8 4 5 5.57 5 7.5 6.34 11 8 11Zm0 2c-2.33 0-7 1.17-7 3.5V20h14v-3.5C15 14.17 10.33 13 8 13Zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V20h6v-3.5c0-2.33-4.67-3.5-7-3.5Z"
                              fill="currentColor"
                            />
                          </svg>
                        </div>
                      </>
                    );
                  }
                  const n = Math.min(6, shown.length);
                  return (
                    <>
                      <div className="miogames-tug-players-copy">
                        <div className="miogames-tug-col-name">Общий вклад</div>
                        <MiogamesMoneyOdometer
                          value={displayContributionAmount}
                          trend={tugTrends.players}
                          instant={campaignTransit}
                          mode="bidirectional"
                          signStyle="none"
                          format="header"
                          suffix=""
                        />
                      </div>
                      <div className={`miogames-tug-cluster is-n${n}`} aria-hidden>
                        {shown.slice(0, n).map((p) => {
                          const isMe = Boolean(
                            p.is_me || (user?.id != null && p.user_id === user.id),
                          );
                          return (
                          <MiogamesUserFace
                            key={p.user_id}
                            className={`miogames-tug-face miogames-tug-face--user${isMe ? " is-me" : ""}`}
                            name={p.display_name}
                            photoUrl={p.photo_url}
                            userId={p.user_id}
                          />
                          );
                        })}
                      </div>
                    </>
                  );
                })()}
              </button>
              )}
            </div>

            {MIOGAMES_LITE_HUD ? null : (
            <div
              className={`miogames-tug-bar${tugFlowing ? " is-flowing" : ""}`}
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={campaignCap}
              aria-valuenow={Math.min(campaignCap, Math.floor(displayContributionAmount))}
              aria-label={`Бонусный фонд ${formatPlayAmount(campaignCap)}, общий вклад ${formatPlayAmount(displayContributionAmount, { exact: true })}${
                tugFlowPerSec > 0 ? `, течёт ${tugFlowLabel}` : ""
              }`}
            >
              <div
                className={`miogames-tug-bar-track${tugFlowing ? " is-flowing" : ""}${
                  tugBar.floorMarkPct != null ? " has-floor" : ""
                }${atFloorNow ? " is-at-floor" : ""}${floorHitActive ? " is-floor-hit" : ""}`}
                style={
                  tugBar.floorMarkPct != null
                    ? ({ ["--floor-pct" as string]: `${tugBar.floorMarkPct}%` } as CSSProperties)
                    : undefined
                }
                aria-hidden
              >
                <div className="miogames-tug-bar-fill" style={{ width: `${visualTugPct}%` }} />
                {tugFlowing ? (
                  <div className="miogames-tug-bar-flow">
                    <span />
                    <span />
                    <span />
                  </div>
                ) : null}
              </div>
              {tugMarks.map((mark) => (
                <span
                  key={mark.key}
                  className={`miogames-tug-mark${
                    mark.key === "floor" && atFloorNow ? " is-at-floor" : ""
                  }${mark.key === "floor" && floorHitActive ? " is-floor-hit" : ""}`}
                  style={{ left: `${mark.pct}%` }}
                  title={mark.title}
                  aria-hidden
                >
                  {mark.emoji}
                </span>
              ))}
              <div
                ref={tugCoinRef}
                className={`miogames-tug-coin${tugFlowing ? " is-flowing" : ""}${
                  tugFlowLabel ? " has-rate" : ""
                }${atFloorNow ? " is-at-floor" : ""}`}
                style={{
                  left: `${Math.min(
                    tugBar.floorMarkPct != null ? tugBar.floorMarkPct : 96,
                    Math.max(4, visualTugPct),
                  )}%`,
                }}
                aria-hidden
              >
                <span className="miogames-tug-coin-emoji">{tugThumbEmoji}</span>
                {tugFlowLabel ? (
                  <span className="miogames-tug-flow-rate">{tugFlowLabel}</span>
                ) : null}
              </div>
            </div>
            )}
          </div>
        </>
      ) : null}

      {showEntryGate ? (
        <div className="miogames-sheet-root miogames-sheet-root--entry" role="presentation">
          <div className="miogames-sheet-backdrop miogames-sheet-backdrop--entry" aria-hidden />
          <div
            className="miogames-sheet miogames-sheet--entry miogames-sheet--intro miogames-swipe-layer"
            role="dialog"
            aria-modal="true"
            aria-label="Правила и вход. Свайп влево или вправо — другое состязание"
            onPointerDown={onBannerSwipePointerDown}
            onPointerMove={onBannerSwipePointerMove}
            onPointerUp={onBannerSwipePointerUp}
            onPointerCancel={onBannerSwipePointerUp}
          >
            <div className="miogames-sheet-handle" aria-hidden />
            <div className="miogames-sheet-body miogames-entry-body">
              <div className="miogames-entry-scroll">
                <div className="miogames-game-intro">
                  <div className="miogames-game-intro-hero" aria-hidden>
                    <img
                      src={partnerThemeHeroUrl(partnerTheme)}
                      alt=""
                      draggable={false}
                    />
                  </div>
                  <h2 className="miogames-game-intro-title">
                    {partnerName || "Состязание"}
                  </h2>
                  {partnerDescription.trim() ? (
                    <div className="miogames-game-intro-desc">
                      <PartnerRichText text={partnerDescription} />
                    </div>
                  ) : (
                    <p className="miogames-game-intro-desc">
                      {partnerThemeBlurb(partnerTheme)}
                    </p>
                  )}
                  {contestTerms}
                </div>
                {entryError ? <p className="error-message">{entryError}</p> : null}
              </div>
              <div className="miogames-entry-footer">
                <button
                  ref={entryPlayBtnRef}
                  type="button"
                  className="primary-button miogames-entry-play"
                  disabled={entryBusy || entryBurst}
                  onClick={() => void confirmEntry()}
                >
                  {entryBurst
                    ? "Входим…"
                    : entryBusy
                      ? "…"
                      : !user && entryFee > 0
                        ? `Войти и играть · ${formatPlayAmount(entryFee, { exact: true })}`
                        : entryFee > 0
                          ? `Играть · ${formatPlayAmount(entryFee, { exact: true })}`
                          : "Играть"}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <MiogamesWalletCoinBurst
        active={entryBurst}
        sourceRef={walletBtnRef}
        targetRef={entryPlayBtnRef}
        count={Math.min(12, Math.max(6, entryFee > 0 ? Math.ceil(entryFee / 2) : 8))}
        onDone={() => setEntryBurst(false)}
      />

      <MiogamesRewardFlyToChip
        burst={rewardFly}
        targetRef={rewardFly?.type === "gift" ? giftsBtnRef : walletBtnRef}
        sourceRef={
          settleCeremony?.phase === "fly" ? tugMeRef : sceneRef
        }
        onDone={() => {
          setRewardFly(null);
          if (settleCeremonyRef.current?.phase === "fly") {
            completeSettleCeremony();
          }
        }}
      />

      {sheet ? (
        <div
          className={`miogames-sheet-root${sheetClosing ? " is-closing" : ""}`}
          role="presentation"
        >
          <button
            type="button"
            className="miogames-sheet-backdrop"
            aria-label="Закрыть"
            onClick={closeSheet}
          />
          <div
            id="miogames-sheet"
            className={`miogames-sheet${
              sheet === "chat" || sheet === "partners" || sheet === "profile"
                ? " miogames-sheet--tall"
                : ""
            }${sheet === "chat" ? " miogames-sheet--chat" : ""}${
              sheet === "info" && !infoEditing ? " miogames-sheet--intro" : ""
            }`}
            role="dialog"
            aria-modal="true"
            aria-label={sheetTitle(sheet)}
            onAnimationEnd={onSheetAnimEnd}
          >
            <div className="miogames-sheet-handle" aria-hidden />
            {sheet === "chat" ? null : (
            <div
              className={`miogames-sheet-head${
                sheet === "info" && !infoEditing ? " is-minimal" : ""
              }`}
            >
              {sheet === "info" && !infoEditing ? null : <h2>{sheetTitle(sheet)}</h2>}
              <div className="miogames-sheet-head-actions">
                {sheet === "info" && isContestOwner && !infoEditing ? (
                  <button
                    type="button"
                    className="miogames-sheet-edit"
                    aria-label="Редактировать"
                    title="Редактировать"
                    onClick={startInfoEdit}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
                      <path
                        d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>
                ) : null}
                <button
                  type="button"
                  className="miogames-sheet-close"
                  aria-label="Закрыть"
                  onClick={closeSheet}
                >
                  ✕
                </button>
              </div>
            </div>
            )}
            <div className="miogames-sheet-body">
              {sheet === "info" ? (
                infoEditing ? (
                  <form
                    className="miogames-info-edit"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void saveInfoEdit();
                    }}
                  >
                    <label>
                      Название
                      <input
                        value={infoEditName}
                        onChange={(e) => setInfoEditName(e.target.value)}
                        required
                        minLength={2}
                        maxLength={120}
                        autoFocus
                      />
                    </label>
                    <label>
                      Описание
                      <textarea
                        value={infoEditDescription}
                        onChange={(e) => setInfoEditDescription(e.target.value)}
                        maxLength={1000}
                        rows={7}
                        placeholder="Текст, ссылки и @username"
                      />
                    </label>
                    <label>
                      {isSolarHost()
                        ? "Вход в игру (бонусные $, 0 = бесплатно)"
                        : "Вход в игру (кредиты, 0 = бесплатно)"}
                      <input
                        type="number"
                        min={0}
                        max={100_000}
                        value={infoEditEntryFee}
                        onChange={(e) =>
                          setInfoEditEntryFee(Math.max(0, Number(e.target.value) || 0))
                        }
                      />
                    </label>
                    {infoError ? <p className="error-message">{infoError}</p> : null}
                    <div className="miogames-info-edit-actions">
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={infoSaving}
                        onClick={() => {
                          setInfoEditing(false);
                          setInfoError(null);
                        }}
                      >
                        Отмена
                      </button>
                      <button
                        type="submit"
                        className="primary-button"
                        disabled={infoSaving || infoEditName.trim().length < 2}
                      >
                        {infoSaving ? "Сохраняем…" : "Сохранить"}
                      </button>
                    </div>
                    <MiogamesContestTerms
                      entryFee={infoEditEntryFee}
                      poolSize={live?.pool_cap ?? partnerMeta?.pool_size}
                      guaranteed={live?.guaranteed ?? partnerMeta?.guaranteed_amount}
                      minHoldMs={live?.min_hold_ms_for_payout ?? 0}
                      durationLabel={contestDurationLabel}
                    />
                  </form>
                ) : (
                  <div className="miogames-game-intro">
                    <div className="miogames-game-intro-hero" aria-hidden>
                      <img
                        src={partnerThemeHeroUrl(partnerTheme)}
                        alt=""
                        draggable={false}
                      />
                    </div>
                    <h2 className="miogames-game-intro-title">
                      {partnerName || "Состязание"}
                    </h2>
                    {partnerDescription.trim() ? (
                      <div className="miogames-game-intro-desc">
                        <PartnerRichText text={partnerDescription} />
                      </div>
                    ) : (
                      <p className="miogames-game-intro-desc">
                        {partnerThemeBlurb(partnerTheme)}
                      </p>
                    )}
                    {contestTerms}
                  </div>
                )
              ) : null}
              {sheet === "wallet" ? (
                <div className="miogames-wallet-sheet">
                  <div className="miogames-wallet-summary">
                    <span className="miogames-wallet-summary-label">
                      {isSolarHost() ? "Бонусный счёт" : "Общая сумма"}
                    </span>
                    <div className="miogames-wallet-balance">
                      <span className="credit-coin-icon is-emoji" aria-hidden>
                        {isSolarHost() ? "$" : "🪙"}
                      </span>
                      <strong>{displayCreditsChip}</strong>
                    </div>
                    {user && walletLifetime > 0 ? (
                      <p className="miogames-wallet-meta">
                        Всего получено: {formatPlayAmount(walletLifetime, { exact: true })}
                      </p>
                    ) : null}
                  </div>
                  {walletMsg ? (
                    <p className="miogames-wallet-msg">{solarizePlayCopy(walletMsg)}</p>
                  ) : null}
                  {!user ? (
                    <>
                      {pendingCredits > 0 && webAuthUi ? (
                        <p className="miogames-wallet-note">
                          {isSolarHost()
                            ? "У вас есть незарегистрированные бонусные $ — "
                            : "У вас есть незарегистрированные кредиты — "}
                          <button
                            type="button"
                            className="miogames-board-link"
                            onClick={() =>
                              requestLogin(
                                isSolarHost()
                                  ? "Войдите, чтобы сохранить бонусные $"
                                  : "Войдите, чтобы сохранить кредиты",
                              )
                            }
                          >
                            войдите
                          </button>
                          , чтобы сохранить их.
                        </p>
                      ) : null}
                      {webAuthUi ? (
                        <button
                          type="button"
                          className="miogames-sheet-primary"
                          onClick={() => requestLogin()}
                        >
                          Войти
                        </button>
                      ) : (
                        <p className="miogames-wallet-note">
                          В Telegram вход автоматический.
                        </p>
                      )}
                    </>
                  ) : walletPanel === "deposit" ? (
                    <div className="miogames-wallet-panel">
                      <button
                        type="button"
                        className="miogames-wallet-back"
                        onClick={() => {
                          setWalletPanel("main");
                          setWalletMsg(null);
                        }}
                      >
                        ← Назад
                      </button>
                      <p className="miogames-wallet-note">
                        {isSolarHost()
                          ? "Пополнение (демо) — бонусные $ зачисляются сразу."
                          : "Пополнение (демо) — кредиты зачисляются сразу."}
                      </p>
                      <div className="miogames-wallet-packs">
                        {walletPacks.map((pack) => (
                          <button
                            key={pack.id}
                            type="button"
                            className="miogames-wallet-pack"
                            disabled={walletBusy}
                            onClick={() => void onWalletBuy(pack.id)}
                          >
                            <strong>{pack.label}</strong>
                            <span>{formatPlayAmount(pack.credits, { exact: true })}</span>
                            <span>{walletBusy ? "…" : `${pack.price_rub} ₽`}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : walletPanel === "withdraw" ? (
                    <div className="miogames-wallet-panel">
                      <button
                        type="button"
                        className="miogames-wallet-back"
                        onClick={() => {
                          setWalletPanel("main");
                          setWalletMsg(null);
                        }}
                      >
                        ← Назад
                      </button>
                      <p className="miogames-wallet-note">
                        {isSolarHost()
                          ? "Вывод пока обрабатывается вручную. Бонусные $ останутся на балансе до выплаты."
                          : "Вывод пока обрабатывается вручную. Кредиты останутся на балансе до выплаты."}
                      </p>
                      <label className="miogames-wallet-field">
                        <span>{isSolarHost() ? "Сумма, $" : "Сумма, кр."}</span>
                        <input
                          type="number"
                          min={1}
                          inputMode="numeric"
                          value={walletAmount}
                          onChange={(e) => setWalletAmount(e.target.value)}
                        />
                      </label>
                      <button
                        type="button"
                        className="miogames-sheet-primary"
                        disabled={walletBusy}
                        onClick={() => void onWalletWithdraw()}
                      >
                        {walletBusy ? "…" : "Оставить заявку"}
                      </button>
                    </div>
                  ) : walletPanel === "donate" ? (
                    <div className="miogames-wallet-panel">
                      <button
                        type="button"
                        className="miogames-wallet-back"
                        onClick={() => {
                          setWalletPanel("main");
                          setWalletMsg(null);
                        }}
                      >
                        ← Назад
                      </button>
                      <p className="miogames-wallet-note">
                        {isSolarHost()
                          ? "Бонусные $ спишутся с баланса и пойдут в фонд состязания."
                          : "Кредиты спишутся с баланса и пойдут в фонд состязания."}
                      </p>
                      <label className="miogames-wallet-field">
                        <span>{isSolarHost() ? "Сумма, $" : "Сумма, кр."}</span>
                        <input
                          type="number"
                          min={1}
                          inputMode="numeric"
                          value={walletAmount}
                          onChange={(e) => setWalletAmount(e.target.value)}
                        />
                      </label>
                      <div className="miogames-wallet-quick-amounts">
                        {[5, 10, 25, 50].map((n) => (
                          <button
                            key={n}
                            type="button"
                            className="miogames-wallet-chip"
                            onClick={() => setWalletAmount(String(n))}
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        className="miogames-sheet-primary"
                        disabled={walletBusy}
                        onClick={() => void onWalletDonate()}
                      >
                        {walletBusy ? "…" : "Отправить"}
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="miogames-wallet-actions">
                        <button
                          type="button"
                          className="miogames-sheet-primary"
                          onClick={() => {
                            setWalletMsg(null);
                            setWalletPanel("deposit");
                          }}
                        >
                          Внести
                        </button>
                        <button
                          type="button"
                          className="miogames-sheet-secondary"
                          onClick={() => {
                            setWalletMsg(null);
                            setWalletAmount("10");
                            setWalletPanel("withdraw");
                          }}
                        >
                          Вывести
                        </button>
                      </div>
                      <button
                        type="button"
                        className="miogames-sheet-ghost"
                        onClick={() => {
                          setWalletMsg(null);
                          setWalletAmount("10");
                          setWalletPanel("donate");
                        }}
                      >
                        На развитие сервиса
                      </button>
                      <div className="miogames-wallet-history">
                        <h3>История</h3>
                        {walletLoading ? (
                          <p className="miogames-wallet-note">Загружаем…</p>
                        ) : walletTxs.length === 0 ? (
                          <p className="miogames-wallet-note">Пока нет операций.</p>
                        ) : (
                          <ul className="miogames-wallet-tx-list">
                            {walletTxs.slice(0, 12).map((tx) => (
                              <li key={tx.id}>
                                <div>
                                  <strong>{walletHistoryTitle(tx)}</strong>
                                  <span>
                                    {formatLocalDateTime(tx.created_at, { year: "numeric" }) ??
                                      tx.created_at}
                                  </span>
                                </div>
                                <em className={tx.amount < 0 ? "is-out" : "is-in"}>
                                  {isSolarHost()
                                    ? formatPlayAmount(tx.amount, { signed: true, exact: true })
                                    : formatWalletDelta(tx.amount)}
                                </em>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </>
                  )}
                </div>
              ) : null}
              {sheet === "gifts" ? (
                gifts.length === 0 ? (
                  <p>Пока пусто — поучаствуйте подольше.</p>
                ) : (
                  <ul className="miogames-gift-list">
                    {gifts.map((gift) => (
                      <li key={gift.client_id}>
                        <strong>
                          {gift.partner ? `${gift.partner}: ` : ""}
                          {gift.title}
                        </strong>
                        <code>{gift.promo_code}</code>
                      </li>
                    ))}
                  </ul>
                )
              ) : null}
              {sheet === "chat" ? (
                <div className="miogames-sheet-chat">
                  <div className="miogames-chat-log" ref={chatLogRef}>
                    {chatMessages.length === 0 ? (
                      <p className="miogames-board-note">Пока тихо — напишите первым.</p>
                    ) : (
                      chatMessages.map((m) => {
                        const mine = user?.id != null && m.user_id === user.id;
                        return (
                          <div
                            key={m.id}
                            className={`miogames-chat-row${mine ? " is-mine" : ""}`}
                          >
                            {!mine ? (
                              <MiogamesUserFace
                                className="miogames-chat-avatar"
                                name={m.display_name}
                                photoUrl={resolveChatPhoto(m)}
                                userId={m.user_id ?? m.display_name}
                              />
                            ) : null}
                            <div className="miogames-chat-col">
                              {!mine ? (
                                <div className="miogames-chat-name">{m.display_name}</div>
                              ) : null}
                              <MiogamesBubble
                                text={solarizePlayCopy(m.text)}
                                side={mine ? "right" : "left"}
                                compact
                                plain
                                label={solarizePlayCopy(m.text)}
                              />
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                  <div className="miogames-chat-quick" aria-label="Быстрые ответы">
                    {MIOGAMES_CHAT_QUICK_REPLIES.map((reply) => (
                      <button
                        key={reply}
                        type="button"
                        className="miogames-chat-quick-chip"
                        disabled={chatSending}
                        onClick={() => sendChatMessage(reply)}
                      >
                        {reply}
                      </button>
                    ))}
                  </div>
                  <form
                    className="miogames-chat-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      sendChatMessage(chatText);
                    }}
                  >
                    <div
                      className={`miogames-chat-field${
                        chatText.trim() ? " has-send" : ""
                      }`}
                    >
                      <input
                        value={chatText}
                        onChange={(e) => setChatText(e.target.value)}
                        maxLength={400}
                        placeholder="Сообщение"
                        aria-label="Сообщение чата"
                      />
                      {chatText.trim() ? (
                        <button type="submit" disabled={chatSending} aria-label="Отправить">
                          →
                        </button>
                      ) : null}
                    </div>
                  </form>
                </div>
              ) : null}
              {sheet === "board" ? (
                <>
                  <div className="miogames-partners-tabs" role="tablist" aria-label="Топ">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={boardTab === "game"}
                      className={`miogames-partners-tab${boardTab === "game" ? " is-active" : ""}`}
                      onClick={() => {
                        if (boardTab === "game") return;
                        setBoard(null);
                        setBoardTab("game");
                      }}
                    >
                      Игра
                      {gamePlayersCount != null ? ` · ${gamePlayersCount}` : ""}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={boardTab === "global"}
                      className={`miogames-partners-tab${boardTab === "global" ? " is-active" : ""}`}
                      onClick={() => {
                        if (boardTab === "global") return;
                        setBoard(null);
                        setBoardTab("global");
                      }}
                    >
                      Общий
                    </button>
                  </div>
                  {panelLoading ? <p className="miogames-board-note">Загружаем…</p> : null}
                  {panelError ? <p className="miogames-board-error">{panelError}</p> : null}
                  {!user ? (
                    <p className="miogames-board-note">
                      {webAuthUi ? (
                        <>
                          Войдите, чтобы попасть в рейтинг.{" "}
                          <button type="button" className="miogames-board-link" onClick={() => requestLogin()}>
                            Войти
                          </button>
                        </>
                      ) : (
                        "Рейтинг доступен после автоматического входа через Telegram."
                      )}
                    </p>
                  ) : null}
                  {board ? (
                    <>
                      {boardTab === "global" ? (
                        <p className="miogames-board-global">
                          Всего: {board.global_press_count} действий ·{" "}
                          {formatHold(board.global_hold_ms)}
                        </p>
                      ) : null}
                      {board.entries.length === 0 ? (
                        <p className="miogames-board-note">
                          {boardTab === "game"
                            ? "Пока никто не играл в этой игре"
                            : "Пока пусто"}
                        </p>
                      ) : (
                        <ol className="miogames-board-list">
                          {board.entries.map((entry) => (
                            <li
                              key={entry.user_id}
                              className={entry.is_me ? "is-me" : undefined}
                            >
                              <span className="miogames-board-rank">{entry.rank}</span>
                              <MiogamesBoardAvatar
                                name={entry.display_name}
                                photoUrl={entry.photo_url}
                                userId={entry.user_id}
                              />
                              <span className="miogames-board-name">
                                {entry.display_name}
                                <small>{entry.status.title}</small>
                              </span>
                              {board.sort === "hold" ? (
                                <span className="miogames-board-metrics">
                                  <span className="miogames-board-score">
                                    {formatHold(entry.hold_ms)}
                                    {typeof entry.contribution_pct === "number" ? (
                                      <small>
                                        вклад {entry.contribution_pct.toFixed(1).replace(/\.0$/, "")}%
                                      </small>
                                    ) : (
                                      <small>вклад</small>
                                    )}
                                  </span>
                                  <span className="miogames-board-score miogames-board-score--reward">
                                    {typeof entry.estimated_share === "number" &&
                                    entry.estimated_share > 0
                                      ? `${formatPlayAmount(entry.estimated_share, { exact: true })}`
                                      : "—"}
                                    <small>награда</small>
                                  </span>
                                </span>
                              ) : (
                                <span className="miogames-board-score">
                                  {entry.score}
                                  <small>
                                    {entry.press_count} · {formatHold(entry.hold_ms)}
                                  </small>
                                </span>
                              )}
                            </li>
                          ))}
                        </ol>
                      )}
                    </>
                  ) : null}
                </>
              ) : null}
              {sheet === "players" ? (
                <div className="miogames-players-sheet">
                  <button type="button" className="miogames-invite-btn" onClick={openShareModal}>
                    Пригласить
                  </button>
                  {panelLoading ? <p className="miogames-board-note">Загружаем…</p> : null}
                  {panelError ? <p className="miogames-board-error">{panelError}</p> : null}
                  {!panelLoading && partnerPlayers && partnerPlayers.players.length === 0 ? (
                    <p className="miogames-board-note">Пока никто не вошёл в состязание.</p>
                  ) : null}
                  {partnerPlayers && partnerPlayers.players.length > 0 ? (
                    <ol className="miogames-players-list">
                      {partnerPlayers.players.map((p, idx) => (
                        <li key={p.user_id} className={p.is_me ? "is-me" : undefined}>
                          <button
                            type="button"
                            className="miogames-players-row"
                            onClick={() => openPlayerSheet(p)}
                          >
                            <span className="miogames-players-rank">{idx + 1}</span>
                            <MiogamesUserFace
                              className="miogames-players-avatar"
                              name={p.display_name}
                              photoUrl={p.photo_url}
                              userId={p.user_id}
                            />
                            <span className="miogames-players-meta">
                              <strong>
                                {p.display_name}
                                {p.is_bot ? <em className="miogames-players-bot">бот</em> : null}
                                {p.is_me ? <em className="miogames-players-you">вы</em> : null}
                              </strong>
                              <small>
                                {formatHold(p.hold_ms)}
                                {typeof p.contribution_pct === "number"
                                  ? ` · вклад ${p.contribution_pct.toFixed(1).replace(/\.0$/, "")}%`
                                  : ""}
                              </small>
                            </span>
                            <span className="miogames-players-reward">
                              {typeof p.estimated_share === "number" && p.estimated_share > 0
                                ? `${formatPlayAmount(p.estimated_share, { exact: true })}`
                                : "—"}
                              <small>награда</small>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ol>
                  ) : null}
                </div>
              ) : null}
              {sheet === "friends" ? (
                <>
                  {!user ? (
                    <p className="miogames-board-note">
                      {webAuthUi ? (
                        <>
                          После регистрации здесь появятся ваши рефералы.{" "}
                          <button type="button" className="miogames-board-link" onClick={() => requestLogin()}>
                            Войти
                          </button>
                        </>
                      ) : (
                        "Рефералы появятся после автоматического входа через Telegram."
                      )}
                    </p>
                  ) : null}
                  {panelLoading ? <p className="miogames-board-note">Загружаем…</p> : null}
                  {panelError ? <p className="miogames-board-error">{panelError}</p> : null}
                  {user && friends ? (
                    <>
                      <p className="miogames-board-global">
                        Ваша ссылка · {friends.referral_percent}% с заработков друзей
                        {friends.partner_referral_percent
                          ? ` · ${friends.partner_referral_percent}% с пула состязания`
                          : ""}{" "}
                        · всего {formatPlayAmount(friends.total_referral_credits, { exact: true })}
                      </p>
                      <button
                        type="button"
                        className="miogames-invite-btn"
                        onClick={() => (partnerSlug ? openInviteShare() : openShareModal())}
                      >
                        Пригласить друга
                      </button>
                      {friends.friends.length === 0 ? (
                        <p className="miogames-board-note">Пока никого — поделитесь ссылкой.</p>
                      ) : (
                        <ol className="miogames-board-list">
                          {friends.friends.map((friend, idx) => (
                            <li key={friend.user_id}>
                              <span className="miogames-board-rank">{idx + 1}</span>
                              <span className="miogames-board-name">
                                {friend.display_name}
                                <small>{friend.status.title}</small>
                              </span>
                              <span className="miogames-board-score">
                                {friend.score}
                                <small>
                                  {friend.press_count} · {formatHold(friend.hold_ms)}
                                </small>
                              </span>
                            </li>
                          ))}
                        </ol>
                      )}
                    </>
                  ) : null}
                </>
              ) : null}
              {sheet === "partners" ? (
                <div className="miogames-partners-sheet">
                  {catalogLoading ? <p className="miogames-wallet-note">Загружаем…</p> : null}
                  {catalogError ? <p className="miogames-wallet-note">{catalogError}</p> : null}
                  {!catalogLoading && !catalogError ? (
                    <>
                      <div className="miogames-partners-tabs" role="tablist" aria-label="Состязания">
                        <button
                          type="button"
                          role="tab"
                          aria-selected={catalogTab === "current"}
                          className={`miogames-partners-tab${catalogTab === "current" ? " is-active" : ""}`}
                          onClick={() => setCatalogTab("current")}
                        >
                          Текущие
                          <span className="miogames-partners-tab-count">
                            {catalogPartners.filter((p) => p.status === "active").length}
                          </span>
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={catalogTab === "past"}
                          className={`miogames-partners-tab${catalogTab === "past" ? " is-active" : ""}`}
                          onClick={() => setCatalogTab("past")}
                        >
                          Прошедшие
                          <span className="miogames-partners-tab-count">
                            {catalogPartners.filter((p) => p.status !== "active").length}
                          </span>
                        </button>
                      </div>
                      {(() => {
                        const rows =
                          catalogTab === "current"
                            ? catalogPartners.filter((p) => p.status === "active")
                            : catalogPartners.filter((p) => p.status !== "active");
                        if (rows.length === 0) {
                          return (
                            <p className="miogames-wallet-note">
                              {catalogTab === "current"
                                ? "Сейчас нет активных состязаний"
                                : "Пока нет завершённых состязаний"}
                            </p>
                          );
                        }
                        return (
                          <ul className="miogames-partners-sheet-list" role="tabpanel">
                            {rows.map((p) => (
                              <li key={p.id}>
                                <button
                                  type="button"
                                  className={`miogames-partners-sheet-item${
                                    catalogTab === "past" ? " is-past" : ""
                                  }`}
                                  onClick={() => {
                                    closeSheet();
                                    if (onOpenPartner) onOpenPartner(p.slug);
                                    else if (onOpenPartners) onOpenPartners();
                                  }}
                                >
                                  <span className="miogames-partners-sheet-logo" aria-hidden>
                                    {p.logo_url ? (
                                      <img src={p.logo_url} alt="" />
                                    ) : (
                                      partnerInitial(p.name)
                                    )}
                                  </span>
                                  <span className="miogames-partners-sheet-meta">
                                    <strong>{p.name}</strong>
                                    <span>
                                      {catalogTab === "current" ? (
                                        <>
                                          {formatCreditsAmount(Math.floor(p.pool_value))} /{" "}
                                          {formatPlayAmount(p.pool_size)}
                                        </>
                                      ) : (
                                        <>
                                          {formatPlayAmount(Math.floor(p.pool_value))} ·
                                          завершена
                                        </>
                                      )}
                                    </span>
                                  </span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        );
                      })()}
                      {onOpenPartners ? (
                        <button
                          type="button"
                          className="miogames-sheet-secondary"
                          onClick={() => {
                            closeSheet();
                            onOpenPartners();
                          }}
                        >
                          Создать состязание
                        </button>
                      ) : null}
                    </>
                  ) : null}
                </div>
              ) : null}
              {sheet === "player" && selectedPlayer ? (
                <div className="miogames-player-sheet">
                  <div className="miogames-profile-sheet-row">
                    <span
                      className="miogames-players-avatar miogames-players-avatar--lg"
                      style={selectedPlayer.photo_url ? undefined : { background: "#ff7a18" }}
                    >
                      {selectedPlayer.photo_url ? (
                        <img
                          src={selectedPlayer.photo_url}
                          alt=""
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        (selectedPlayer.display_name || "?").slice(0, 2).toUpperCase()
                      )}
                    </span>
                    <div>
                      <strong>
                        {selectedPlayer.display_name}
                        {selectedPlayer.is_bot ? (
                          <em className="miogames-players-bot">бот</em>
                        ) : null}
                        {selectedPlayer.is_me ? (
                          <em className="miogames-players-you">вы</em>
                        ) : null}
                      </strong>
                      <p className="miogames-wallet-note">В этом состязании</p>
                    </div>
                  </div>
                  <dl className="miogames-player-stats">
                    <div>
                      <dt>Удержание</dt>
                      <dd>{formatHold(selectedPlayer.hold_ms)}</dd>
                    </div>
                    <div>
                      <dt>Вклад</dt>
                      <dd>
                        {typeof selectedPlayer.contribution_pct === "number"
                          ? `${selectedPlayer.contribution_pct.toFixed(1).replace(/\.0$/, "")}%`
                          : "—"}
                      </dd>
                    </div>
                    <div>
                      <dt>Награда</dt>
                      <dd>
                        {typeof selectedPlayer.estimated_share === "number" &&
                        selectedPlayer.estimated_share > 0
                          ? `${formatPlayAmount(selectedPlayer.estimated_share, { exact: true })}`
                          : "—"}
                      </dd>
                    </div>
                  </dl>
                  <button
                    type="button"
                    className="miogames-sheet-secondary"
                    onClick={() => openSheet("players")}
                  >
                    ← К участникам
                  </button>
                  {!selectedPlayer.is_bot && onOpenUserProfile ? (
                    <button
                      type="button"
                      className="miogames-board-link miogames-player-site-link"
                      onClick={() => {
                        closeSheet();
                        onOpenUserProfile(selectedPlayer.user_id);
                      }}
                    >
                      Профиль MioGames
                    </button>
                  ) : null}
                </div>
              ) : null}
              {sheet === "profile" ? (
                <MiogamesProfilePanel
                  user={user ?? null}
                  onClose={closeSheet}
                  onPlay={closeSheet}
                  onLogout={onLogout}
                  onUserChange={onUserChange}
                  onRequestLogin={() => {
                    closeSheet();
                    requestLogin("Войдите, чтобы открыть профиль");
                  }}
                />
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {ready && !partnerSlug ? (
        <nav className="miogames-actions-bar" aria-label={giftsEnabled ? "Кошелёк и подарки" : "Кошелёк"}>
          <div className="miogames-actions-slot">
            <button
              ref={walletBtnRef}
              type="button"
              className={`miogames-actions-btn${sheet === "wallet" ? " is-open" : ""}`}
              aria-label={`Кошелёк, ${displayCreditsLabel}`}
              onClick={() => (sheet === "wallet" ? closeSheet() : openSheet("wallet"))}
            >
              <span className="miogames-actions-icon" aria-hidden>
                {isSolarHost() ? "$" : "🪙"}
              </span>
              <span className="miogames-actions-label">{displayCreditsChip}</span>
            </button>
          </div>
          {giftsEnabled ? (
            <div className="miogames-actions-slot">
              <button
                ref={giftsBtnRef}
                type="button"
                className={`miogames-actions-btn${sheet === "gifts" ? " is-open" : ""}`}
                aria-label={`Подарки, ${gifts.length}`}
                onClick={() => (sheet === "gifts" ? closeSheet() : openSheet("gifts"))}
              >
                <span className="miogames-actions-icon" aria-hidden>
                  🎁
                </span>
                <span className="miogames-actions-label">{gifts.length}</span>
              </button>
            </div>
          ) : null}
        </nav>
      ) : null}

      {ready ? (
        <>
          <header className="miogames-zone-header">
            <div className="miogames-zone-header-row">
              <div className="miogames-zone-header-brand">
                {partnerSlug && partnerLogo ? (
                  <img
                    className="miogames-partner-logo-corner"
                    src={partnerLogo}
                    alt=""
                    width={40}
                    height={40}
                  />
                ) : null}
                {partnerSlug && partnerName ? (
                  <h1 className="miogames-partner-brand-name miogames-partner-brand-name--compact">
                    {partnerName}
                  </h1>
                ) : null}
              </div>
              <div className="miogames-topbar">
                <button
                  type="button"
                  className="miogames-credits-chip header-balance"
                  data-testid="miogames-credits-chip"
                  title={
                    isSolarHost()
                      ? user
                        ? "Бонусный счёт"
                        : "Нафармленные бонусные $"
                      : user
                        ? "Баланс кредитов"
                        : "Нафармленные кредиты"
                  }
                  onClick={() =>
                    user ? openSheet("profile") : requestLogin()
                  }
                >
                  <span className="credit-coin-icon is-emoji" aria-hidden>
                    {isSolarHost() ? "$" : "🪙"}
                  </span>
                  <span>{displayCreditsChip}</span>
                </button>
                {user ? (
                  <button
                    type="button"
                    className="miogames-topbar-profile site-header-profile"
                    data-testid="miogames-user-avatar"
                    title={user.display_name || user.email}
                    aria-label="Профиль"
                    onClick={() => openSheet("profile")}
                  >
                    <UserAvatar user={user} className="site-header-avatar" size={36} />
                  </button>
                ) : null}
              </div>
            </div>

            <div className="miogames-stats" aria-live="polite">
              <div className="miogames-stat">
                <span className="miogames-stat-value">{pressCount}</span>
                <span className="miogames-stat-label">действий</span>
              </div>
              <div className="miogames-stat">
                <span className="miogames-stat-value">{formatHold(holdMs)}</span>
                <span className="miogames-stat-label">удержание</span>
              </div>
            </div>

            {partnerSlug && partnerName ? (
              <div
                className={`miogames-partner-brand${brandExpanded ? " is-expanded" : ""}`}
                onPointerDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
              >
                <div className="miogames-partner-brand-text">
                  <h1 className="miogames-partner-brand-name miogames-partner-brand-name--overlay">
                    {partnerName}
                  </h1>
                  {partnerDescription ? (
                    <>
                      <div className="miogames-partner-brand-desc">
                        <PartnerRichText text={partnerDescription} />
                      </div>
                      {partnerDescription.trim().length > 90 ? (
                        <button
                          type="button"
                          className="miogames-partner-brand-more"
                          onClick={() => setBrandExpanded((v) => !v)}
                        >
                          {brandExpanded ? "Свернуть" : "Ещё"}
                        </button>
                      ) : null}
                    </>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="miogames-status-card">
                <div className="miogames-status-title">{status.title}</div>
                <div className="miogames-status-desc">{status.description}</div>
                {status.next_title ? (
                  <div className="miogames-status-bar" aria-hidden>
                    <span style={{ width: `${Math.round(status.progress * 100)}%` }} />
                  </div>
                ) : null}
                {status.next_title ? (
                  <div className="miogames-status-next">
                    до «{status.next_title}»: {Math.max(0, (status.next_min_score ?? 0) - score)}
                  </div>
                ) : (
                  <div className="miogames-status-next">максимум достигнут</div>
                )}
              </div>
            )}

            <div className="miogames-dock">
              {shareNudge ? <p className="miogames-share-nudge">Рассказать друзьям</p> : null}
              <div className="miogames-dock-row">
                <button type="button" className="miogames-dock-btn" onClick={() => togglePanel("board")}>
                  Топ
                </button>
                {giftsEnabled ? (
                  <button type="button" className="miogames-dock-btn" onClick={() => togglePanel("gifts")}>
                    Подарки{gifts.length ? ` · ${gifts.length}` : ""}
                  </button>
                ) : null}
                <button type="button" className="miogames-dock-btn" onClick={() => togglePanel("friends")}>
                  Друзья
                </button>
                {onOpenPartners ? (
                  <button type="button" className="miogames-dock-btn" onClick={onOpenPartners}>
                    Состязания
                  </button>
                ) : null}
                <button
                  type="button"
                  className="miogames-dock-btn miogames-dock-btn--share"
                  onClick={openShareModal}
                >
                  Поделиться
                </button>
              </div>
            </div>
          </header>

          <section className="miogames-zone-panels">
          <aside
            className="miogames-side-stack"
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
          >
            {live ? (
              <div className="miogames-live-rank" aria-label="Сейчас в игре">
                <div className="miogames-live-rank-head">
                  <strong>Сейчас в игре</strong>
                  <span>
                    {live.pressers_count > 0
                      ? peopleCountLabel(live.pressers_count)
                      : "пока никого"}
                  </span>
                </div>
                {live.pressers.length > 0 ? (
                  <ol className="miogames-live-rank-list">
                    {live.pressers.map((p, idx) => (
                      <li key={p.session_key} className={p.is_me ? "is-me" : undefined}>
                        <span className="miogames-live-rank-pos">{idx + 1}</span>
                        <span className="miogames-live-rank-name">
                          {p.display_name}
                          {p.is_me ? " · вы" : ""}
                        </span>
                        <span className="miogames-live-rank-hold">{formatHold(p.hold_ms ?? 0)}</span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="miogames-live-rank-empty">Войдите в игру — попадёте в список</p>
                )}
              </div>
            ) : null}

            <div className="miogames-chat-block" aria-label="Чат пруда">
              <div className="miogames-chat-block-head">Чат</div>
              <div className="miogames-chat-log" ref={chatLogRef}>
                {chatMessages.length === 0 ? (
                  <p className="miogames-board-note">Пока тихо — напишите первым.</p>
                ) : (
                  chatMessages.map((m) => {
                    const mine =
                      (user?.id != null && m.user_id === user.id) ||
                      false;
                    const liked = Boolean(m.liked_by_me);
                    const likes = m.likes_count ?? 0;
                    return (
                      <div
                        key={m.id}
                        className={`miogames-chat-row${mine ? " is-mine" : ""}`}
                      >
                        {!mine ? (
                          <MiogamesUserFace
                            className="miogames-chat-avatar"
                            name={m.display_name}
                            photoUrl={resolveChatPhoto(m)}
                            userId={m.user_id ?? m.display_name}
                          />
                        ) : null}
                        <div className="miogames-chat-col">
                          {!mine ? (
                            <div className="miogames-chat-name">{m.display_name}</div>
                          ) : null}
                          <div className="miogames-chat-bubble-row">
                            <MiogamesBubble
                              text={solarizePlayCopy(m.text)}
                              side={mine ? "right" : "left"}
                              compact
                              plain
                              label={solarizePlayCopy(m.text)}
                            />
                            <button
                              type="button"
                              className={`miogames-chat-like${liked ? " is-liked" : ""}`}
                              aria-label={liked ? "Убрать лайк" : "Лайкнуть"}
                              aria-pressed={liked}
                              disabled={likingIds.has(m.id)}
                              onClick={() => {
                                if (likingIds.has(m.id)) return;
                                setLikingIds((prev) => new Set(prev).add(m.id));
                                const sk = sessionKeyRef.current;
                                const req = partnerSlug
                                  ? likeMiogamesPartnerChat(partnerSlug, m.id, sk)
                                  : likeMiogamesChat(m.id, sk);
                                void req
                                  .then((updated) => {
                                    setChatMessages((prev) =>
                                      prev.map((row) => (row.id === updated.id ? updated : row)),
                                    );
                                  })
                                  .catch((err: unknown) => {
                                    showToast(
                                      err instanceof Error ? err.message : "Не удалось лайкнуть",
                                    );
                                  })
                                  .finally(() => {
                                    setLikingIds((prev) => {
                                      const next = new Set(prev);
                                      next.delete(m.id);
                                      return next;
                                    });
                                  });
                              }}
                            >
                              <span aria-hidden>♥</span>
                              {likes > 0 ? <em>{likes}</em> : null}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
              <form
                className="miogames-chat-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  const text = chatText.trim();
                  if (!text || chatSending) return;
                  setChatSending(true);
                  const send = partnerSlug
                    ? postMiogamesPartnerChat(partnerSlug, {
                        text,
                        session_key: sessionKeyRef.current,
                        display_name: user?.display_name || undefined,
                      })
                    : postMiogamesChat({
                        text,
                        session_key: sessionKeyRef.current,
                        display_name: user?.display_name || undefined,
                      });
                  void send
                    .then((msg) => {
                      setChatMessages((prev) => [...prev, msg].slice(-100));
                      chatAfterIdRef.current = msg.id;
                      publishChatToStatus(msg);
                      setChatText("");
                      requestAnimationFrame(() => {
                        const el = chatLogRef.current;
                        if (el) el.scrollTop = el.scrollHeight;
                      });
                    })
                    .catch((err: unknown) => {
                      showToast(err instanceof Error ? err.message : "Не отправилось");
                    })
                    .finally(() => setChatSending(false));
                }}
              >
                <div
                  className={`miogames-chat-field${chatText.trim() ? " has-send" : ""}`}
                >
                  <input
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                    maxLength={400}
                    placeholder="Сообщение"
                    aria-label="Сообщение чата"
                  />
                  {chatText.trim() ? (
                    <button type="submit" disabled={chatSending} aria-label="Отправить">
                      →
                    </button>
                  ) : null}
                </div>
              </form>
            </div>
          </aside>

          {live ? (
            <div className={`miogames-pool${partnerSlug ? " miogames-pool--partner" : ""}`}>
              {partnerSlug ? (
                <>
                  <div className="miogames-pool-label">
                    {live.status === "settled"
                      ? `Бонусный фонд ${partnerName || live.title || ""}`.trim()
                      : live.status === "cancelled"
                        ? `Отменено · ${partnerName || live.title || ""}`.trim()
                        : `Бонусный фонд ${partnerName || live.title || "состязания"}`}
                  </div>
                  {(() => {
                    const cap = Math.max(1, live.pool_cap ?? (Math.floor(live.pool_value) || 1));
                    const value = cap;
                    const pct = 100;
                    const floor = miogamesEffectiveGuaranteed(live.guaranteed);
                    const floorPct =
                      floor > 0 ? Math.min(100, Math.round((floor / cap) * 1000) / 10) : null;
                    return (
                      <>
                      <div
                        className="miogames-pool-meter"
                        role="progressbar"
                        aria-valuemin={0}
                        aria-valuemax={cap}
                        aria-valuenow={value}
                        aria-label={`Бонусный фонд ${formatPlayAmount(cap)}`}
                      >
                        <div className="miogames-pool-meter-track">
                          <div className="miogames-pool-meter-fill" style={{ width: `${pct}%` }} />
                          {floorPct != null ? (
                            <span
                              className="miogames-pool-meter-floor"
                              style={{ left: `${floorPct}%` }}
                              title={`Из них ${formatPlayAmount(floor)} — несгораемая часть`}
                            />
                          ) : null}
                        </div>
                        <div className="miogames-pool-meter-readout">
                          <span className="credit-coin-icon is-emoji" aria-hidden>
                            {isSolarHost() ? "$" : "🪙"}
                          </span>
                          <strong>{formatPlayAmount(value, { bare: true })}</strong>
                          {isSolarHost() ? null : (
                            <span className="miogames-pool-meter-cap">{playCurrencyShort()}</span>
                          )}
                        </div>
                      </div>
                      {floor > 0 ? (
                        <div className="miogames-pool-meta miogames-pool-campaign-line">
                          Из них {formatPlayAmount(floor)} — несгораемая часть
                        </div>
                      ) : null}
                      </>
                    );
                  })()}
                  {live.status === "settled" ? (
                    <div className="miogames-pool-meta miogames-pool-campaign-line">
                      Распределено: {formatPlayAmount(Math.floor(live.pool_value))}
                    </div>
                  ) : null}
                  {live.status === "cancelled" ? (
                    <div className="miogames-pool-meta miogames-pool-campaign-line">
                      Игра не состоялась — фонд возвращён владельцу.
                    </div>
                  ) : null}
                  {campaignPoolLines(live, Date.now()).map((line) => (
                    <div key={line} className="miogames-pool-meta miogames-pool-campaign-line">
                      {line}
                    </div>
                  ))}
                  {live.status === "settled" ? (
                    <div className="miogames-pool-payouts">
                      {(live.payouts?.length ?? 0) > 0 ? (
                        live.payouts!.map((row) => (
                          <div
                            key={row.user_id}
                            className={`miogames-pool-payout${row.is_me ? " is-me" : ""}`}
                          >
                            <span className="miogames-pool-payout-name">{row.display_name}</span>
                            <span className="miogames-pool-payout-amount">
                              {formatPlayAmount(row.payout_credits, { signed: true })}
                            </span>
                          </div>
                        ))
                      ) : (
                        <div className="miogames-pool-meta miogames-pool-campaign-line">
                          Начисление завершено — бонусы уже у участников.
                        </div>
                      )}
                      <div className="miogames-pool-legal">
                        Бонусы нельзя вывести деньгами. Их можно использовать только для
                        покупок у партнёров платформы.
                      </div>
                      <a className="miogames-pool-spend-cta" href="/partners">
                        Потратить бонусы у партнёров
                      </a>
                    </div>
                  ) : null}
                </>
              ) : (
                <>
                  <div className="miogames-pool-value">
                    {Math.floor(live.pool_value)}
                    {live.pool_cap != null ? (
                      <span className="miogames-pool-cap">/{live.pool_cap}</span>
                    ) : null}
                  </div>
                  <div className="miogames-pool-label">{live.title}</div>
                  <div className="miogames-pool-meta">{live.subtitle}</div>
                  <div className="miogames-pool-meta">{poolActivityText(live)}</div>
                  <div className="miogames-pool-week">{poolHoldText(live)}</div>
                </>
              )}
            </div>
            ) : null}
          </section>
        </>
      ) : null}


      {showAuthCta ? (
        <div className="miogames-auth-cta">
          <p>
            {giftsEnabled
              ? `У вас уже ${pendingCredits} кр. и ${gifts.length} подарков — сохраните их в аккаунте.`
              : `У вас уже ${formatPlayAmount(pendingCredits, { exact: true })} — сохраните на бонусном счёте.`}
          </p>
          <button
            type="button"
            className="miogames-auth-cta-btn"
            onClick={() => requestLogin("Зарегистрируйтесь, чтобы сохранить награды")}
          >
            Зарегистрироваться
          </button>
        </div>
      ) : null}

      {!ready || campaignTransit ? (
        <div
          className="miogames-page-loader miogames-page-loader--boot"
          role="status"
          aria-live="polite"
          aria-busy="true"
        >
          <div className="miogames-page-loader-card">
            <p className="miogames-page-loader-title">
              {campaignTransit
                ? "Смена состязания…"
                : partnerSlug
                  ? "Загружаем игру…"
                  : "Загружаем игру…"}
            </p>
            <div className="miogames-page-loader-track" aria-hidden>
              <div
                className="miogames-page-loader-bar"
                style={{ width: `${Math.round(Math.min(1, loadProgress) * 100)}%` }}
              />
            </div>
            <p className="miogames-page-loader-pct">
              {Math.round(Math.min(1, loadProgress) * 100)}%
            </p>
          </div>
        </div>
      ) : null}

      <section
        ref={sceneRef}
        className={`miogames-scene miogames-scene--${partnerTheme}${ready ? " miogames-scene--ready" : ""}${partnerSlug ? " miogames-swipe-layer" : ""}`}
        tabIndex={0}
        role="application"
        aria-label={
          tappyMode
            ? "Игровая зона. Тапай, чтобы дирижабль взлетал между скалами."
            : airshipMode
              ? "Игровая зона. Веди дирижабль пальцем, чтобы держать курс."
              : "Игровая зона. Удерживайте, чтобы участвовать."
        }
      >
        {pressingUi ? (
          <MiogamesCoinFountain
            targetRef={scoreIdleCta ? tugMeRef : prelimScoreRef}
            sceneRef={sceneRef}
            fingerPoint={cursorPos}
          />
        ) : null}
        {pressingUi ? (
          <MiogamesFloatPops
            sceneRef={sceneRef}
            point={cursorPos ?? { x: 0.5, y: 0.52 }}
            rewardLabel={cursorReward > 0 ? `+${cursorReward.toFixed(2)}` : ""}
            pctLabel={
              unlockingReward
                ? formatRemainSeconds(rewardRemainMs)
                : liveContributionPct != null
                  ? `${liveContributionPct.toFixed(1).replace(/\.0$/, "")}%`
                  : ""
            }
            burstEmoji={floorHitActive || atFloorNow ? "🛡️" : ""}
          />
        ) : null}
        <img
          ref={imgRef}
          className="miogames-frame"
          src={pixiPlayMode ? undefined : squeezeFrameUrl(squeezeTheme, frameIndex)}
          alt=""
          draggable={false}
          decoding="sync"
          hidden={pixiPlayMode}
        />
        {ready && airshipMode ? (
          <MiogamesAirshipBoard
            progress={Math.min(1, Math.max(0, tugContribution / campaignCap))}
            pressersCount={pressersLive}
            enabled={Boolean(hasEntered && !contestSettled && !showEntryGate)}
            desaturated={contestSettled}
            onCourseChange={(onCourse) => {
              if (onCourse) beginPressRef.current();
              else endPressRef.current();
            }}
            onPointerNorm={(point) => {
              pointerRef.current = point;
              if (point) setCursorPos({ ...point });
              else if (!pressedRef.current) setCursorPos(null);
            }}
          />
        ) : null}
        {ready && tappyMode ? (
          <MiogamesTappyBoard
            progress={Math.min(1, Math.max(0, tugContribution / campaignCap))}
            enabled={Boolean(hasEntered && !contestSettled && !showEntryGate)}
            desaturated={contestSettled}
            onCourseChange={(onCourse) => {
              if (onCourse) beginPressRef.current();
              else endPressRef.current();
            }}
            onPointerNorm={(point) => {
              pointerRef.current = point;
              if (point) setCursorPos({ ...point });
              else if (!pressedRef.current) setCursorPos(null);
            }}
          />
        ) : null}
        {contestSettled ? (
          <div className="miogames-settled-cross" aria-hidden>
            <span className="miogames-settled-cross-flag">🏁</span>
          </div>
        ) : null}
        {live ? (
          <MiogamesCursorCanvas
            ref={cursorCanvasRef}
            onComboChange={(next) => {
              if (next.sig === comboUiRef.current.sig) return;
              comboUiRef.current = next;
              setComboUi(next);
            }}
          />
        ) : null}
        {pressingUi && cursorPos ? (
          <div
            className={`miogames-press-ring is-${pressRingTone}`}
            style={{ left: `${cursorPos.x * 100}%`, top: `${cursorPos.y * 100}%` }}
            aria-hidden
          />
        ) : null}
      </section>
      {/* Keeps chrome layout when the Pixi scene is full-bleed absolute behind UI. */}
      {pixiPlayMode ? <div className="miogames-pixi-play-spacer" aria-hidden /> : null}

      {ready ? (
            <div className={`miogames-bottom-chrome${partnerSlug ? " miogames-swipe-layer" : ""}`}>
          {partnerSlug && live ? (
            <div className="miogames-status-dock" aria-live="polite">
              <div className="miogames-cursor-stack is-dock">
                <div
                  ref={cursorChipRef}
                  className={`miogames-cursor-chip${liveStatus ? ` is-${liveStatus.tone}` : ""}${
                    pressingUi ? " is-pressing" : ""
                  }${comboActive ? " is-combo" : ""}${
                    holdCoachPhaseNow === "half" || holdCoachPhaseNow === "last10"
                      ? " is-hold-milestone"
                      : ""
                  }${holdCoachPhaseNow === "unlocked" ? " is-hold-unlocked" : ""}`}
                >
                  {comboActive ? (
                    <div className="miogames-combo-badge miogames-combo-badge--chip" key={comboPopKey} aria-hidden>
                      <strong>×{comboMult}</strong>
                      <span>буст</span>
                    </div>
                  ) : null}
                  {liveStatus ? (
                    <button
                      type="button"
                      ref={liveStatusRef}
                      className={`miogames-cursor-chip-status${
                        liveStatus.photoUrl || liveStatus.avatarName
                          ? " has-avatar"
                          : ""
                      }`}
                      data-tone={liveStatus.tone}
                      aria-label="Открыть сообщения"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (sheet === "chat") closeSheet();
                        else openSheet("chat");
                      }}
                      onPointerDown={(e) => e.stopPropagation()}
                    >
                      {liveStatus.photoUrl || liveStatus.avatarName ? (
                        <span
                          className="miogames-live-status-avatar"
                          style={
                            liveStatus.photoUrl
                              ? undefined
                              : {
                                  background: miogamesAvatarColor(
                                    liveStatus.avatarName || liveStatus.text,
                                  ),
                                }
                          }
                          aria-hidden
                        >
                          {liveStatus.photoUrl ? (
                            <img
                              src={liveStatus.photoUrl}
                              alt=""
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            miogamesAvatarInitials(liveStatus.avatarName || "Гость")
                          )}
                        </span>
                      ) : null}
                      <MiogamesBubble
                        text={liveStatus.text}
                        tone={liveStatus.tone}
                        side="left"
                        emoji={
                          liveStatus.photoUrl || liveStatus.avatarName
                            ? null
                            : liveStatus.emoji
                        }
                        label={liveStatus.text}
                      />
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}
            <nav className="miogames-menu-bar" aria-label="Меню">
              <button
                type="button"
                className={`miogames-menu-btn miogames-menu-btn--chat${sheet === "chat" ? " is-open" : ""}`}
                aria-label="Чат"
                onClick={() => {
                  if (sheet === "chat") closeSheet();
                  else openSheet("chat");
                }}
              >
                <span className="miogames-menu-icon miogames-menu-icon--asset" aria-hidden>
                  <img src="/ui/chat.png?v=3" alt="" width={56} height={56} draggable={false} />
                </span>
              </button>
              {partnerSlug ? (
                <button
                  type="button"
                  className={`miogames-menu-btn miogames-menu-btn--sos${sosBusy ? " is-busy" : ""}${
                    sosCooldownRatio > 0 ? " is-cooling" : ""
                  }`}
                  aria-label={
                    sosRemainingSec > 0
                      ? `Позвать в игру — через ${formatSosWait(sosRemainingSec)}`
                      : "Позвать в игру"
                  }
                  disabled={sosBusy}
                  onClick={() => void sendPartnerSos()}
                >
                  <span className="miogames-menu-icon miogames-menu-icon--asset miogames-menu-icon--sos" aria-hidden>
                    {sosCooldownRatio > 0 ? (
                      <>
                        <span
                          className="miogames-sos-bar"
                          aria-hidden
                        >
                          <span
                            className="miogames-sos-bar-fill"
                            style={{
                              width: `${((1 - sosCooldownRatio) * 100).toFixed(2)}%`,
                            }}
                          />
                        </span>
                        <img
                          className="miogames-sos-layer miogames-sos-layer--off"
                          src="/ui/sos-off.png?v=4"
                          alt=""
                          width={64}
                          height={64}
                          draggable={false}
                        />
                        <img
                          className="miogames-sos-layer miogames-sos-layer--on"
                          src="/ui/sos.png?v=4"
                          alt=""
                          width={64}
                          height={64}
                          draggable={false}
                          style={{
                            clipPath: `inset(0 0 ${(sosCooldownRatio * 100).toFixed(2)}% 0)`,
                          }}
                        />
                      </>
                    ) : (
                      <img
                        src={sosBusy ? "/ui/sos-off.png?v=4" : "/ui/sos.png?v=4"}
                        alt=""
                        width={64}
                        height={64}
                        draggable={false}
                      />
                    )}
                  </span>
                </button>
              ) : null}
              {partnerSlug ? (
                <button
                  type="button"
                  className={`miogames-menu-btn miogames-menu-btn--notify${
                    live?.notify_enabled ? " is-on" : " is-off"
                  }${notifyBusy ? " is-busy" : ""}`}
                  aria-label={
                    live?.notify_enabled ? "Уведомления включены" : "Уведомления выключены"
                  }
                  aria-pressed={Boolean(live?.notify_enabled)}
                  disabled={notifyBusy}
                  onClick={() => void togglePartnerNotify()}
                >
                  <span className="miogames-menu-icon miogames-menu-icon--asset" aria-hidden>
                    <img
                      src={
                        live?.notify_enabled
                          ? "/ui/notify.png?v=4"
                          : "/ui/notify-off.png?v=4"
                      }
                      alt=""
                      width={56}
                      height={56}
                      draggable={false}
                    />
                  </span>
                </button>
              ) : null}
            </nav>
          </div>
        ) : null}

      {/* Score overlay — status sits in bottom-chrome above buttons. */}
      <div className="miogames-play-hud" aria-live="off">
          {ready && partnerSlug && live ? (
            <div
              ref={tugMeRef}
              className={`miogames-me-center-wrap${
                settleCeremony?.phase === "fly" ? " is-draining" : ""
              }${tugMeCashed ? " is-cashed" : ""}`}
              data-miogames-magnet
            >
            <button
              type="button"
              className={`miogames-me-center${
                settleCeremony?.phase === "fly" ? " is-draining" : ""
              }${tugMeCashed ? " is-cashed" : ""}`}
              aria-label={scoreIdleCta ? scoreIdleCtaText : `Счёт ${resultRewardLabel}`}
              onClick={(e) => {
                e.stopPropagation();
                if (scoreIdleCta) return;
                openResultModal();
              }}
              onPointerDown={(e) => e.stopPropagation()}
            >
              {scoreIdleCta ? (
                <span className="miogames-me-center-cta">{scoreIdleCtaText}</span>
              ) : (
                <>
              <span ref={prelimScoreRef} className="miogames-me-center-score">
                <MiogamesMoneyOdometer
                  value={
                    isSolarHost() ? solarCreditsToUsd(displayBonusAmount) : displayBonusAmount
                  }
                  trend={prelimTone}
                  instant={campaignTransit || scoreInstant}
                  mode="upOnly"
                  signStyle={scoreEarly ? "reward" : "none"}
                  format="score"
                  suffix={playCurrencyShort()}
                  className={`miogames-odometer--fixed${tugMeCashed ? " is-cashed-amount" : ""}`}
                />
              </span>
              {MIOGAMES_LITE_HUD ? (
                (() => {
                  const playersN = Math.max(
                    gamePlayersCount ?? 0,
                    live.participants_count ?? 0,
                  );
                  return (
                    <div
                      className={`miogames-lite-plaque${
                        campaignTimer ? ` is-${campaignTimer.mode}` : ""
                      }`}
                    >
                      {campaignTimer ? (
                        <span
                          className="miogames-lite-plaque-item"
                          role="timer"
                          aria-label={
                            campaignTimer.mode === "over"
                              ? "Стоп"
                              : `Осталось ${campaignTimer.label}`
                          }
                        >
                          <span className="miogames-lite-plaque-icon" aria-hidden>
                            {campaignTimer.mode === "over" ? "🏁" : "⏰"}
                          </span>
                          <span className="miogames-lite-plaque-value">
                            {campaignTimer.label}
                          </span>
                        </span>
                      ) : null}
                      <span
                        className="miogames-lite-plaque-item"
                        aria-label={`Бюджет игры ${formatPlayAmount(displayPartnerAmount, { exact: true })}`}
                      >
                        <span className="miogames-lite-plaque-icon" aria-hidden>🏦</span>
                        <span className="miogames-lite-plaque-value">
                          {formatPlayAmount(displayPartnerAmount, { exact: true })}
                        </span>
                      </span>
                      {playersN > 0 ? (
                        <span
                          className="miogames-lite-plaque-item"
                          aria-label={playersCountLabel(playersN)}
                        >
                          <span className="miogames-lite-plaque-icon" aria-hidden>👥</span>
                          <span className="miogames-lite-plaque-value">{playersN}</span>
                        </span>
                      ) : null}
                    </div>
                  );
                })()
              ) : null}
                </>
              )}
            </button>
            </div>
          ) : null}
      </div>

      {panel ? (
        <aside className="miogames-board" aria-label="Панель игры">
          <div className="miogames-board-head">
            <h2>
              {panel === "board"
                ? "Топ игроков"
                : panel === "gifts"
                  ? "Мои подарки"
                  : "Мои друзья"}
            </h2>
            <button type="button" className="miogames-board-close" onClick={() => setPanel(null)}>
              ✕
            </button>
          </div>

          {panel !== "gifts" && !user ? (
            <p className="miogames-board-note">
              {webAuthUi ? (
                <>
                  Войдите, чтобы сохранить прогресс и попасть в рейтинг.{" "}
                  <button type="button" className="miogames-board-link" onClick={() => requestLogin()}>
                    Войти
                  </button>
                </>
              ) : (
                "В Telegram вход автоматический — прогресс сохранится после синка."
              )}
            </p>
          ) : null}

          {panelLoading ? <p className="miogames-board-note">Загружаем…</p> : null}
          {panelError ? <p className="miogames-board-error">{panelError}</p> : null}

          {panel === "board" && board ? (
            <>
              <p className="miogames-board-global">
                Всего: {board.global_press_count} действий · {formatHold(board.global_hold_ms)}
              </p>
              <ol className="miogames-board-list">
                {board.entries.map((entry) => (
                  <li key={entry.user_id} className={entry.is_me ? "is-me" : undefined}>
                    <span className="miogames-board-rank">{entry.rank}</span>
                    <MiogamesBoardAvatar
                      name={entry.display_name}
                      photoUrl={entry.photo_url}
                      userId={entry.user_id}
                    />
                    <span className="miogames-board-name">
                      {entry.display_name}
                      <small>{entry.status.title}</small>
                    </span>
                    <span className="miogames-board-score">
                      {entry.score}
                      <small>
                        {entry.press_count} · {formatHold(entry.hold_ms)}
                      </small>
                    </span>
                  </li>
                ))}
              </ol>
            </>
          ) : null}

          {panel === "gifts" ? (
            gifts.length === 0 ? (
              <p className="miogames-board-note">Пока пусто — поучаствуйте подольше.</p>
            ) : (
              <ul className="miogames-gift-list">
                {gifts.map((gift) => (
                  <li key={gift.client_id}>
                    <strong>
                      {gift.partner ? `${gift.partner}: ` : ""}
                      {gift.title}
                    </strong>
                    <code>{gift.promo_code}</code>
                  </li>
                ))}
              </ul>
            )
          ) : null}

          {panel === "friends" && user && friends ? (
            <>
              <p className="miogames-board-global">
                Ваша ссылка · {friends.referral_percent}% с заработков друзей
                {friends.partner_referral_percent
                  ? ` · ${friends.partner_referral_percent}% с пула состязания`
                  : ""}{" "}
                · всего {formatPlayAmount(friends.total_referral_credits, { exact: true })}
              </p>
              <button type="button" className="miogames-invite-btn" onClick={openShareModal}>
                Пригласить друга
              </button>
              {friends.friends.length === 0 ? (
                <p className="miogames-board-note">Пока никого — поделитесь ссылкой.</p>
              ) : (
                <ol className="miogames-board-list">
                  {friends.friends.map((friend, idx) => (
                    <li key={friend.user_id}>
                      <span className="miogames-board-rank">{idx + 1}</span>
                      <span className="miogames-board-name">
                        {friend.display_name}
                        <small>{friend.status.title}</small>
                      </span>
                      <span className="miogames-board-score">
                        {formatPlayAmount(friend.miogames_credits_earned, { exact: true })}
                        <small>
                          {friend.press_count} · {formatHold(friend.hold_ms)}
                        </small>
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </>
          ) : null}

          {panel === "friends" && !user ? (
            <p className="miogames-board-note">После регистрации здесь появятся ваши рефералы.</p>
          ) : null}
        </aside>
      ) : null}

      {shareOpen ? (
        <div
          className="miogames-share-modal-root"
          role="dialog"
          aria-modal="true"
          aria-labelledby="miogames-share-title"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="miogames-share-modal-backdrop"
            aria-label="Закрыть"
            onClick={() => setShareOpen(false)}
          />
          <div className="miogames-share-modal">
            <div className="miogames-share-modal-head">
              <h2 id="miogames-share-title">Поделиться</h2>
              <button
                type="button"
                className="miogames-share-modal-close"
                aria-label="Закрыть"
                onClick={() => setShareOpen(false)}
              >
                ✕
              </button>
            </div>
            <p className="miogames-share-modal-lead">
              {partnerSlug
                ? "Отправьте ссылку на это состязание — друг откроет его сразу в Mini App."
                : "Отправьте ссылку другу. Если откроет её и зарегистрируется — станет вашим рефералом."}
            </p>
            <div className="miogames-share-link-box">
              <code className="miogames-share-link">{shareUrl}</code>
              <button type="button" className="miogames-share-copy" onClick={() => void copyShareLink()}>
                {copied ? "Скопировано" : "Копировать"}
              </button>
            </div>
            {!referralCode && user ? (
              <p className="miogames-share-note">Ссылка без кода — зайдите в «Друзья», код появится после синка.</p>
            ) : null}
            {!user && webAuthUi ? (
              <p className="miogames-share-note">
                Чтобы получать бонусы с рефералов,{" "}
                <button type="button" className="link-button" onClick={() => requestLogin()}>
                  войдите
                </button>
                .
              </p>
            ) : null}
            <div className="miogames-share-rules">
              <h3>Что вы получаете</h3>
              <ul>
                <li>
                  <strong>{referralPercent}%</strong>{" "}
                  {isSolarHost()
                    ? "от бонусных $, которые друг заработает участием в игре."
                    : "от кредитов, которые друг заработает участием в игре."}
                </li>
                <li>
                  <strong>{partnerReferralPercent}%</strong> от раздачи пула, если друг создаст
                  состязание и пул будет выплачен.
                </li>
              </ul>
              <h3>Условия</h3>
              <ul>
                <li>Друг должен перейти именно по вашей ссылке (в ней код <code>ref</code>).</li>
                <li>Реферал закрепляется один раз — при первой привязке к аккаунту.</li>
                <li>Бонус с пула состязания начисляется после завершения, от фактически выплаченной суммы.</li>
                <li>Свои действия сами себе рефералом не считаются.</li>
              </ul>
            </div>
            <div className="miogames-share-modal-actions">
              {typeof navigator !== "undefined" && typeof navigator.share === "function" ? (
                <button type="button" className="miogames-share-primary" onClick={() => void onNativeShare()}>
                  Отправить…
                </button>
              ) : null}
              <button type="button" className="miogames-share-secondary" onClick={() => setShareOpen(false)}>
                Закрыть
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {resultOpen ? (
        <div
          className={`miogames-sheet-root miogames-result-sheet-root${resultClosing ? " is-closing" : ""}`}
          role="presentation"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="miogames-sheet-backdrop"
            aria-label="Закрыть"
            onClick={closeResultModal}
          />
          <div
            className="miogames-sheet miogames-result-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Результат"
            onAnimationEnd={onResultSheetAnimEnd}
          >
            <div className="miogames-sheet-handle" aria-hidden />
            <div className="miogames-sheet-body miogames-result-sheet-body">
              <div ref={resultCardRef} className="miogames-result-card">
                <div className="miogames-result-card-brand">
                  {partnerName || live?.title || "Состязание"}
                </div>
                <div
                  className="miogames-result-card-avatar"
                  style={{ background: miogamesAvatarColor(String(user?.id ?? "guest")) }}
                >
                  {user?.telegram_photo_url ? (
                    <img
                      src={user.telegram_photo_url}
                      alt=""
                      referrerPolicy="no-referrer"
                    />
                  ) : null}
                  <span className="miogames-result-card-avatar-fallback" aria-hidden>
                    {miogamesAvatarInitials(tugMeName)}
                  </span>
                </div>
                <div className="miogames-result-card-name">{tugMeName}</div>
                <div className="miogames-result-card-stats">
                  <div className="miogames-result-card-stat">
                    <span className="miogames-result-card-stat-label">🏦 Бюджет игры</span>
                    <strong className="miogames-result-card-stat-value">{resultBankLabel}</strong>
                  </div>
                  <div className="miogames-result-card-stat">
                    <span className="miogames-result-card-stat-label">
                      {contestSettled ? "Начисление" : "Ваша награда"}
                    </span>
                    <strong className="miogames-result-card-stat-value">{resultRewardLabel}</strong>
                  </div>
                  <div className="miogames-result-card-stat">
                    <span className="miogames-result-card-stat-label">Ваше время</span>
                    <strong className="miogames-result-card-stat-value">{resultHoldLabel}</strong>
                  </div>
                  <div className="miogames-result-card-stat">
                    <span className="miogames-result-card-stat-label">Вклад</span>
                    <strong className="miogames-result-card-stat-value">{resultContributionLabel}</strong>
                  </div>
                </div>
                {contestSettled ? (
                  <a className="miogames-result-spend-cta" href="/partners">
                    Потратить бонусы у партнёров
                  </a>
                ) : null}
              </div>
              <button
                type="button"
                className="miogames-result-share-btn"
                disabled={resultShareBusy}
                onClick={() => void shareResultNow()}
              >
                {resultShareBusy ? "Готовим…" : "Поделиться"}
              </button>
              {resultRankEntries.length > 0 ? (
                <div className="miogames-result-rank">
                  <ol className="miogames-result-rank-list">
                    {resultRankEntries.map((entry) => (
                      <li
                        key={entry.user_id}
                        className={entry.is_me ? "is-me" : undefined}
                      >
                        <span className="miogames-result-rank-pos">{entry.rank}</span>
                        <MiogamesBoardAvatar
                          name={entry.display_name}
                          photoUrl={entry.photo_url}
                          userId={entry.user_id}
                        />
                        <span className="miogames-result-rank-name">
                          {entry.display_name}
                          {entry.is_me ? <em>вы</em> : null}
                          <small>{formatHold(entry.hold_ms)}</small>
                        </span>
                        <span className="miogames-result-rank-reward">
                          {typeof entry.estimated_share === "number" &&
                          entry.estimated_share > 0
                            ? `${formatPlayAmount(entry.estimated_share, { exact: true })}`
                            : "—"}
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {inviteShareOpen ? (
        <div
          className={`miogames-sheet-root miogames-result-sheet-root${inviteShareClosing ? " is-closing" : ""}`}
          role="presentation"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="miogames-sheet-backdrop"
            aria-label="Закрыть"
            onClick={closeInviteShare}
          />
          <div
            className="miogames-sheet miogames-invite-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="miogames-invite-title"
            onAnimationEnd={onInviteShareAnimEnd}
          >
            <div className="miogames-sheet-handle" aria-hidden />
            <div className="miogames-sheet-head">
              <h2 id="miogames-invite-title">Поделиться</h2>
            </div>
            <div className="miogames-sheet-body miogames-invite-sheet-body">
              <div ref={inviteCardRef} className="miogames-invite-card">
                <div
                  className={`miogames-invite-card-logo${partnerLogo ? " has-image" : ""}`}
                  style={partnerLogo ? undefined : { background: "#ff7a18" }}
                >
                  {partnerLogo ? (
                    <img src={partnerLogo} alt="" referrerPolicy="no-referrer" />
                  ) : null}
                  <span className="miogames-invite-card-logo-fallback" aria-hidden>
                    {partnerInitial(partnerName || live?.title || "С")}
                  </span>
                </div>
                <div className="miogames-invite-card-name">
                  {partnerName || live?.title || "Состязание"}
                </div>
              </div>

              <label className="miogames-invite-field">
                <span>Сообщение</span>
                <textarea
                  value={inviteShareText}
                  onChange={(e) => setInviteShareText(e.target.value)}
                  rows={4}
                  maxLength={500}
                />
              </label>

              <div className="miogames-invite-link-box">
                <code className="miogames-invite-link">{miogamesGameShareUrl(partnerSlug, referralCode)}</code>
                <button type="button" className="miogames-invite-copy" onClick={() => void copyInviteLink()}>
                  {inviteLinkCopied ? "Скопировано" : "Копировать ссылку"}
                </button>
              </div>

              <button
                type="button"
                className="miogames-result-share-btn"
                disabled={inviteShareBusy}
                onClick={() => void shareInviteNow()}
              >
                {inviteShareBusy ? "Готовим…" : "Отправить"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
