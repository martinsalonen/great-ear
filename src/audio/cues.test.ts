import { describe, expect, it } from "vitest";
import { latestCues } from "./cues";

describe("latestCues (#169)", () => {
  it("runs a playback's cues at their times while it's the latest", () => {
    const ran: string[] = [];
    const cues = latestCues().latest([
      { time: 0, run: () => ran.push("la") },
      { time: 0.5, run: () => ran.push("ti") },
    ]);
    expect(cues.map((cue) => cue.time)).toEqual([0, 0.5]);
    for (const cue of cues) cue.run();
    expect(ran).toEqual(["la", "ti"]);
  });

  it("keeps an older playback's cues from running once a newer one starts", () => {
    const ran: string[] = [];
    const { latest } = latestCues();
    const path = latest([{ time: 0.75, run: () => ran.push("old do") }]);
    const intro = latest([{ time: 3, run: () => ran.push("la") }]);
    // The old cue comes due while the new playback waits for the piano.
    for (const cue of path) cue.run();
    for (const cue of intro) cue.run();
    expect(ran).toEqual(["la"]);
  });

  it("keeps each page's playbacks apart", () => {
    const ran: string[] = [];
    const degrees = latestCues().latest([
      { time: 0, run: () => ran.push("do") },
    ]);
    latestCues().latest([]);
    for (const cue of degrees) cue.run();
    expect(ran).toEqual(["do"]);
  });
});
