import { describe, expect, it } from "vitest";
import { NOTE_DURATION, NOTE_SPACING, melodicEvents } from "./schedule";

describe("melodicEvents", () => {
  it("plays the root, then the top note one spacing later", () => {
    expect(
      melodicEvents({
        root: "C4",
        top: "E4",
        interval: "3M",
        direction: "ascending",
      }),
    ).toEqual([
      { note: "C4", time: 0, duration: NOTE_DURATION },
      { note: "E4", time: NOTE_SPACING, duration: NOTE_DURATION },
    ]);
  });

  it("plays the top note first, then down to the root, when descending", () => {
    expect(
      melodicEvents({
        root: "C4",
        top: "E4",
        interval: "3M",
        direction: "descending",
      }),
    ).toEqual([
      { note: "E4", time: 0, duration: NOTE_DURATION },
      { note: "C4", time: NOTE_SPACING, duration: NOTE_DURATION },
    ]);
  });

  it("ends each note before the next one starts", () => {
    expect(NOTE_DURATION).toBeLessThan(NOTE_SPACING);
    expect(NOTE_DURATION).toBeGreaterThan(0);
  });
});
