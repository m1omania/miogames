import { describe, expect, it } from "vitest";
import { isTelegramWebAppLaunchHash } from "../lib/telegram";

describe("isTelegramWebAppLaunchHash", () => {
  it("detects Telegram Mini App launch hash", () => {
    expect(
      isTelegramWebAppLaunchHash(
        "#tgWebAppData=user%3D%257B%2522id%2522%253A1%257D&tgWebAppVersion=8.0",
      ),
    ).toBe(true);
    expect(isTelegramWebAppLaunchHash("#tgWebAppVersion=8.0")).toBe(true);
  });

  it("ignores legacy app hash routes", () => {
    expect(isTelegramWebAppLaunchHash("#catalog")).toBe(false);
    expect(isTelegramWebAppLaunchHash("#/admin")).toBe(false);
    expect(isTelegramWebAppLaunchHash("")).toBe(false);
  });
});
