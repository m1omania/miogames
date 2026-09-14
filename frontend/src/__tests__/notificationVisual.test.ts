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

  it("maps miogames notify kinds", () => {
    expect(resolveNotificationVisual({ kind: "miogames_sos", title: "Нужна помощь" }).label).toBe(
      "Игра",
    );
    expect(
      resolveNotificationVisual({ kind: "miogames_guaranteed", title: "Несгораемая" }).tone,
    ).toBe("system");
  });
});
