import { describe, expect, it } from "vitest";
import { ROUTE_PATHS, parseRoute } from "./route";

describe("parseRoute", () => {
  it("shows the home page without a fragment", () => {
    expect(parseRoute("")).toBe("home");
    expect(parseRoute("#")).toBe("home");
    expect(parseRoute("#/")).toBe("home");
  });

  it("finds the intervals page, with or without a trailing slash", () => {
    expect(parseRoute("#/intervals")).toBe("intervals");
    expect(parseRoute("#/intervals/")).toBe("intervals");
  });

  it("finds the page on how the app is built", () => {
    expect(parseRoute("#/about")).toBe("about");
    expect(parseRoute("#/about/")).toBe("about");
  });

  it("finds the page of changes", () => {
    expect(parseRoute("#/changes")).toBe("changes");
  });

  it("finds the chord-progressions page", () => {
    expect(parseRoute("#/progressions")).toBe("progressions");
  });

  it("falls back to the home page for anything unknown", () => {
    expect(parseRoute("#/rhythm")).toBe("home");
    expect(parseRoute("#/Intervals")).toBe("home");
    expect(parseRoute("#intervals")).toBe("home");
  });

  it("reads back every link it hands out", () => {
    for (const [route, path] of Object.entries(ROUTE_PATHS)) {
      expect(parseRoute(path)).toBe(route);
      expect(parseRoute(`#${path}`)).toBe(route);
    }
  });
});
