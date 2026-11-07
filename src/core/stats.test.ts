import { describe, expect, it } from "vitest";
import { accuracy } from "./stats";

describe("accuracy", () => {
  it("returns 0 when nothing has been answered", () => {
    expect(accuracy(0, 0)).toBe(0);
  });

  it("returns 0 when no answers are correct", () => {
    expect(accuracy(0, 5)).toBe(0);
  });

  it("returns a rounded percentage", () => {
    expect(accuracy(1, 3)).toBe(33);
    expect(accuracy(2, 3)).toBe(67);
    expect(accuracy(5, 5)).toBe(100);
  });

  it("rejects impossible counts", () => {
    expect(() => accuracy(4, 3)).toThrow(RangeError);
    expect(() => accuracy(-1, 3)).toThrow(RangeError);
    expect(() => accuracy(1.5, 3)).toThrow(RangeError);
    expect(() => accuracy(0, -1)).toThrow(RangeError);
  });
});
