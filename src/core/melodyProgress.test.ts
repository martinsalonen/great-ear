import { describe, expect, it } from "vitest";
import {
  adjacentDrill,
  melodyLength,
  melodyCourseComplete,
  scoreMelody,
  startDrill,
  towardsMoveOn,
} from "./melodyProgress";
import type { Tune } from "./melodies";

describe("Melodies advancement", () => {
  it("visits 18 drills in both directions and resets each counter", () => {
    let p = startDrill();
    expect(adjacentDrill(p, -1)).toBeNull();
    for (let i = 1; i < 18; i++) {
      const next = adjacentDrill(
        { ...p, points: 29, target: 4, streak: 1, completed: 8 },
        1,
      );
      if (!next) throw new Error("course ended early");
      expect(next).toEqual(
        startDrill(1 + Math.floor(i / 2), i % 2 ? "recall" : "practice"),
      );
      expect(adjacentDrill(next, -1)).toEqual(p);
      p = next;
    }
    const done = adjacentDrill(p, 1);
    if (!done) throw new Error("missing complete place");
    expect(melodyCourseComplete(done)).toBe(true);
    expect(adjacentDrill(done, 1)).toBeNull();
    expect(adjacentDrill(done, -1)).toEqual(p);
    expect(towardsMoveOn(done)).toBe(1);
  });
  it("only varies the length in the last Practice drill", () => {
    const lengths = [4, 4, 4, 5, 5, 5, 5, 6, 8];
    lengths.forEach((length, i) => {
      expect(melodyLength(startDrill(i + 1, "recall"))).toBe(length);
      expect(melodyLength({ ...startDrill(i + 1), completed: 3 })).toBe(length);
    });
    expect(melodyLength({ ...startDrill(9), completed: 2 })).toBe(7);
  });
  it("excludes the given note and waits for the last tap before advancing", () => {
    const tune: Tune = [1, 2, 3, 2];
    const p = { ...startDrill(), points: 29 };
    const miss = scoreMelody(p, tune, [1, 2, 3, 1]);
    expect(miss.result.correct).toEqual([null, true, true, false]);
    expect(miss.progress).toEqual({ ...p, points: 27, completed: 1 });
    expect(scoreMelody(p, tune, tune).progress).toEqual(
      startDrill(1, "recall"),
    );
    expect(scoreMelody(startDrill(), tune, [1, 1, 3, 2]).progress.points).toBe(
      2,
    );
    expect(() => scoreMelody(p, tune, [1, 2])).toThrow();
    expect(() => scoreMelody(p, tune, [3, 2, 3, 2])).toThrow();
  });
  it("credits each real leap landing, even after a wrong start, and ignores invented leaps", () => {
    const p = { ...startDrill(2), points: 10, target: 1 };
    const tune: Tune = [3, 1, 3, 2];
    const { progress } = scoreMelody(p, tune, [2, 1, 3, 1]);
    expect(progress).toMatchObject({ points: 6, target: 3 });
    const fifth = scoreMelody(startDrill(5), [1, 5, 1, 2, 3], [1, 5, 1, 5, 1]);
    expect(fifth.progress.target).toBe(2);
  });
  it("subtracts overused degrees in order, within zero to five", () => {
    const p = { ...startDrill(3), points: 12, target: 4 };
    const tune: Tune = [3, 4, 4, 3];
    expect(scoreMelody(p, tune, [3, 4, 4, 4]).progress.target).toBe(4);
    expect(scoreMelody(startDrill(3), tune, [4, 3, 3, 4]).progress.target).toBe(
      0,
    );
    const full = { ...p, points: 30 };
    expect(towardsMoveOn(full)).toBeLessThan(1);
    expect(scoreMelody(full, [1, 2, 3, 2], [1, 2, 3, 2]).progress.step).toBe(3);
    expect(scoreMelody(full, tune, tune).progress).toEqual(
      startDrill(3, "recall"),
    );
  });
  it("requires the streak, points and target together in Recall", () => {
    const tune: Tune = [1, 2, 3, 4];
    const p = {
      ...startDrill(3, "recall"),
      points: 30,
      target: 3,
      streak: 1,
      completed: 10,
    };
    const waiting = scoreMelody(p, tune, tune).progress;
    expect(waiting).toMatchObject({ points: 30, target: 4, streak: 2 });
    expect(towardsMoveOn(waiting)).toBeLessThan(1);
    const miss = scoreMelody(waiting, tune, [2, 2, 3, 4]).progress;
    expect(miss).toMatchObject({ points: 30, target: 5, streak: 0 });
    expect(towardsMoveOn(miss)).toBeLessThan(1);
    const one = scoreMelody(miss, tune, tune).progress;
    expect(one.streak).toBe(1);
    expect(scoreMelody(one, tune, tune).progress).toEqual(startDrill(4));
  });
  it("completes only on the last Recall and keeps it complete", () => {
    const tune: Tune = [1, 2, 3, 4, 5, 6, 7, 8];
    const p = {
      ...startDrill(9, "recall"),
      points: 22,
      streak: 1,
      completed: 3,
    };
    const done = scoreMelody(p, tune, tune).progress;
    expect(melodyCourseComplete(done)).toBe(true);
    expect(done).toMatchObject({ points: 30, streak: 2, completed: 4 });
    expect(towardsMoveOn(done)).toBe(1);
    expect(scoreMelody(done, tune, [8, 7, 6, 5, 4, 3, 2, 1]).progress).toEqual(
      done,
    );
  });
});
