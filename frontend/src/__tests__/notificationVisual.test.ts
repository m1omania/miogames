import { describe, expect, it } from "vitest";
import { resolveNotificationVisual } from "../components/NotificationEventIcon";

describe("resolveNotificationVisual", () => {
  it("detects price drop vs rise", () => {
    expect(
      resolveNotificationVisual({
        kind: "price_change",
        title: "Цена снизилась на 1 080 рублей",
      }).tone,
    ).toBe("down");
    expect(
      resolveNotificationVisual({
        kind: "price_change",
        title: "Цена выросла на 404 рубля",
      }).tone,
    ).toBe("up");
  });

  it("maps frog notify kinds", () => {
    expect(resolveNotificationVisual({ kind: "frog_sos", title: "Нужна помощь" }).label).toBe(
      "Лягушка",
    );
    expect(
      resolveNotificationVisual({ kind: "frog_guaranteed", title: "Несгораемая" }).tone,
    ).toBe("system");
  });
});
