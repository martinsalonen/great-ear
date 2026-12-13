import { describe, expect, it } from "vitest";
import { CHECK_EVERY_MS, checkDue } from "./offline";
import { OFFLINE, offlineOn } from "./switch";

describe("checkDue", () => {
  it("looks for a new version at most once an hour", () => {
    const last = Date.UTC(2026, 11, 13, 10);
    expect(checkDue(last + CHECK_EVERY_MS - 1, last)).toBe(false);
    expect(checkDue(last + CHECK_EVERY_MS, last)).toBe(true);
  });

  it("isn't stopped by a clock that was set back", () => {
    const last = Date.UTC(2026, 11, 13, 10);
    expect(checkDue(last - 1, last)).toBe(true);
  });
});

describe("the offline switch", () => {
  it("can be set either way by the tests, and by nothing else", () => {
    expect(offlineOn("on")).toBe(true);
    expect(offlineOn("off")).toBe(false);
    expect(offlineOn("")).toBe(OFFLINE);
    expect(offlineOn("true")).toBe(OFFLINE);
  });
});
