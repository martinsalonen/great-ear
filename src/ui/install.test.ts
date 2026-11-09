import { describe, expect, it } from "vitest";
import { installTip, isIOS } from "./install";

describe("installTip", () => {
  const none = {
    installed: false,
    dismissed: false,
    canPrompt: false,
    ios: false,
  };

  it("offers the browser's install button where there is one", () => {
    expect(installTip({ ...none, canPrompt: true })).toBe("prompt");
    // Even on an iPad, a real prompt beats instructions.
    expect(installTip({ ...none, canPrompt: true, ios: true })).toBe("prompt");
  });

  it("explains the Share menu on iPhones and iPads", () => {
    expect(installTip({ ...none, ios: true })).toBe("ios");
  });

  it("shows nothing once installed or dismissed, or with no way to install", () => {
    expect(installTip({ ...none, ios: true, installed: true })).toBeNull();
    expect(
      installTip({ ...none, canPrompt: true, dismissed: true }),
    ).toBeNull();
    expect(installTip(none)).toBeNull();
  });
});

describe("isIOS", () => {
  it("knows iPhones, and iPads asking for desktop sites", () => {
    const iPhone =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15";
    const iPad =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15";
    expect(isIOS(iPhone, 5)).toBe(true);
    expect(isIOS(iPad, 5)).toBe(true);
    // The same text on a real Mac, without a touch screen.
    expect(isIOS(iPad, 0)).toBe(false);
    expect(isIOS("Mozilla/5.0 (X11; Linux x86_64) Chrome/140", 0)).toBe(false);
  });
});
