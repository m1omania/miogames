import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PartnerRichText } from "../components/PartnerRichText";
import {
  MIOGAMES_CREDIT_EVERY_MS,
  TG_MINIAPP_URL,
  computeDrainMetrics,
  computeMiogamesScore,
  encodeMiogamesStartapp,
  formatCampaignDuration,
  formatCampaignDurationShort,
  formatCreditsAmount,
  formatCreditsExact,
  formatCreditsHeader,
  formatCreditsScore,
  formatCreditsTugPair,
  formatDrainDurationHours,
  formatDrainFlowLabel,
  formatDrainFlowHourly,
  formatWalletDelta,
  isEarlyScoreAccrual,
  parseServerDateMs,
  tugBarFundLayout,
  tugBarVisualPct,
  miogamesCreditRemainMs,
  miogamesCreditsFromHold,
  miogamesGameShareUrl,
  parseMiogamesStartapp,
  resolveMiogamesStatus,
  walletHistoryTitle,
} from "../lib/miogames";

describe("miogames status", () => {
  it("computes score from presses and hold", () => {
    expect(computeMiogamesScore(10, 20_000)).toBe(20);
  });

  it("resolves status tiers", () => {
    expect(resolveMiogamesStatus(0).id).toBe("tadpole");
    expect(resolveMiogamesStatus(50).title).toBe("Давилка");
    expect(resolveMiogamesStatus(5000).id).toBe("overlord");
    expect(resolveMiogamesStatus(5000).next_id).toBeNull();
  });
});

describe("miogames credits from hold", () => {
  it("awards 1 credit per 5 minutes of total hold", () => {
    expect(MIOGAMES_CREDIT_EVERY_MS).toBe(5 * 60 * 1000);
    expect(miogamesCreditsFromHold(0)).toBe(0);
    expect(miogamesCreditsFromHold(60_000)).toBe(0); // 1 minute
    expect(miogamesCreditsFromHold(4 * 60_000)).toBe(0); // 4 minutes
    expect(miogamesCreditsFromHold(5 * 60_000)).toBe(1); // 5 minutes
    expect(miogamesCreditsFromHold(5 * 60_000 + 1)).toBe(1);
    expect(miogamesCreditsFromHold(12 * 60_000)).toBe(2); // split sessions still count
  });

  it("formats campaign duration and credits", () => {
    expect(formatCampaignDuration(2 * 60_000)).toBe("2 минуты");
    expect(formatCampaignDuration(4 * 3600_000)).toBe("4 часа");
    expect(formatCampaignDurationShort((4 * 24 + 8) * 3600_000)).toBe("4д 8ч");
    expect(formatCampaignDurationShort(5 * 3600_000 + 20 * 60_000)).toBe("5ч 20м");
    expect(formatCampaignDurationShort(12 * 60_000)).toBe("12м");
    expect(formatCreditsAmount(7500)).toBe("7\u00a0500");
    expect(formatCreditsHeader(3.71)).toBe("3.7");
    expect(formatCreditsHeader(96.3)).toBe("96");
    expect(formatCreditsHeader(120.4)).toBe("120");
    expect(formatCreditsScore(0.08)).toBe("0.08");
    expect(formatCreditsScore(1.83)).toBe("1.83");
    expect(formatCreditsScore(12.34)).toBe("12.3");
    expect(formatCreditsScore(150.2)).toBe("150");
    expect(isEarlyScoreAccrual(1.8, 30_000)).toBe(true);
    expect(isEarlyScoreAccrual(12, 120_000)).toBe(false);
    expect(formatCreditsExact(3.71)).toBe("3.71");
    // Naive ISO must be treated as UTC (Moscow would otherwise shift −3h).
    const naive = parseServerDateMs("2026-09-13T18:27:57.078139");
    const aware = parseServerDateMs("2026-09-13T18:27:57.078139Z");
    expect(naive).toBe(aware);
    expect(formatCreditsTugPair(99.8, 0.2)).toEqual(["99.8", "00.2"]);
    expect(formatCreditsTugPair(100, 0)).toEqual(["100", "000"]);
    expect(formatCreditsTugPair(100, 0, { decimals: true })).toEqual(["100.0", "000.0"]);
    expect(formatCreditsTugPair(100, 0, { decimals: false })).toEqual(["100", "000"]);
    expect(tugBarVisualPct(0.2)).toBe(0.2);
    expect(tugBarVisualPct(5)).toBe(5);
    expect(tugBarVisualPct(4.9)).toBe(4.9);
    expect(tugBarVisualPct(100)).toBe(100);
    const fund50 = tugBarFundLayout({ contribution: 10, fund: 100, floor: 50 });
    expect(fund50.floorMarkPct).toBe(50);
    expect(fund50.fillPct).toBe(10); // 10 of 50 pumpable → 20% of pumpable span → 10% of full bar
    const fund0 = tugBarFundLayout({ contribution: 4.9, fund: 100, floor: 0 });
    expect(fund0.floorMarkPct).toBeNull();
    expect(fund0.fillPct).toBe(4.9);
  });

  it("estimates drain time for N simultaneous pressers", () => {
    const one = computeDrainMetrics({
      poolSize: 100,
      guaranteed: 0,
      durationSec: 7 * 86_400,
      pressers: 1,
    });
    // H=0.2 → one player empties in 20% of campaign = 1.4 days = 33.6h
    expect(one.holdHoursToEmpty).toBeCloseTo(33.6, 5);
    expect(one.wallHoursToEmpty).toBeCloseTo(33.6, 5);
    const five = computeDrainMetrics({
      poolSize: 100,
      guaranteed: 0,
      durationSec: 7 * 86_400,
      pressers: 5,
    });
    expect(five.wallHoursToEmpty).toBeCloseTo(33.6 / 5, 5);
    expect(five.equalShareCredits).toBe(20);
    expect(five.equalSharePct).toBe(20);
    expect(formatDrainDurationHours(33.6)).toMatch(/час/);
    expect(formatDrainDurationHours(0.5)).toMatch(/минут/);
  });

  it("formats tiny drain rates without collapsing to 0", () => {
    expect(formatDrainFlowLabel(0)).toBe("0/s");
    expect(formatDrainFlowLabel(1.25)).toBe("1.25/s");
    expect(formatDrainFlowLabel(0.05)).toMatch(/\/m$/);
    expect(formatDrainFlowLabel(0.0029)).toBe("0.17/m");
    expect(formatDrainFlowLabel(0.0002)).toMatch(/\/h$/);
    expect(formatDrainFlowLabel(0.0002)).not.toMatch(/^0\//);
  });

  it("formats tug coin rates as credits per hour", () => {
    expect(formatDrainFlowHourly(0)).toBe("0/ч");
    expect(formatDrainFlowHourly(0.023148 * 5)).toMatch(/\/ч$/);
    expect(formatDrainFlowHourly(0.023148 * 5)).not.toBe("0/ч");
  });

  it("reports remaining time until next credit", () => {
    expect(miogamesCreditRemainMs(0)).toBe(5 * 60_000);
    expect(miogamesCreditRemainMs(60_000)).toBe(4 * 60_000);
    expect(miogamesCreditRemainMs(5 * 60_000)).toBe(5 * 60_000);
  });

  it("shows campaign in wallet history and ruble delta", () => {
    expect(
      walletHistoryTitle({
        reason: "miogames_partner_squeeze",
        reason_label: "Состязание",
        note: "Состязание «Ozon»: +1 кр.",
      }),
    ).toBe("Состязание «Ozon»");
    expect(
      walletHistoryTitle({
        reason: "miogames_partner_pool",
        note: "Состязание «Пиво»: награда +12 кр.",
      }),
    ).toBe("Состязание «Пиво»");
    expect(formatWalletDelta(1)).toBe("+1\u00a0кр.");
    expect(formatWalletDelta(-10)).toBe("−10\u00a0кр.");
  });
});

describe("partner rich text", () => {
  it("keeps newlines and linkifies urls and @handles", () => {
    const html = renderToStaticMarkup(
      createElement(PartnerRichText, {
        text: "@miogames_bot 🐸 line\nhttps://miogames.ru more",
      }),
    );
    expect(html).toContain("<br/>");
    expect(html).toContain('href="https://t.me/miogames_bot"');
    expect(html).toContain('href="https://miogames.ru"');
    expect(html).toContain("@miogames_bot");
  });
});

describe("miogames telegram startapp", () => {
  it("encodes and parses slug + ref", () => {
    expect(encodeMiogamesStartapp("Ozon-Game", "AbC123")).toBe("ozon-game__abc123");
    expect(parseMiogamesStartapp("ozon-game__abc123")).toEqual({
      slug: "ozon-game",
      ref: "abc123",
    });
    expect(parseMiogamesStartapp("r__abc123")).toEqual({ slug: null, ref: "abc123" });
    expect(miogamesGameShareUrl("ozon", "ref1")).toBe(`${TG_MINIAPP_URL}?startapp=ozon__ref1`);
  });
});
