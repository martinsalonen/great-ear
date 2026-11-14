import { describe, expect, it } from "vitest";
import { NEWEST_ANSWERS } from "./progress";
import {
  FINAL_PROGRESSION_STEP,
  INTRODUCTIONS,
  LAST_PROGRESSION_STEP,
  TO_MOVE_ON,
  atProgressionPlace,
  chordsAt,
  drillsAt,
  finalProgressionPlace,
  goToProgressionStep,
  newestAt,
  progressionDrillRules,
  progressionPlaceOf,
  readyToMoveOn,
  recordProgressionAnswers,
  towardsMoveOn,
  type ChordAnswer,
} from "./progressionProgress";
import { canFollow, type Numeral } from "./progressions";

const right = (asked: Numeral): ChordAnswer => ({ asked, chosen: asked });

describe("the course's steps", () => {
  it("starts with I, IV and V and adds ii, vi, iii, vii°", () => {
    expect(chordsAt(1)).toEqual(["I", "IV", "V"]);
    expect(chordsAt(2)).toEqual(["I", "ii", "IV", "V"]);
    expect(chordsAt(3)).toEqual(["I", "ii", "IV", "V", "vi"]);
    expect(chordsAt(5)).toEqual(["I", "ii", "iii", "IV", "V", "vi", "vii"]);
    expect(chordsAt(FINAL_PROGRESSION_STEP)).toEqual(chordsAt(5));
  });

  it("counts all three of step 1's chords as new, then one a step", () => {
    expect(newestAt(1)).toEqual(["I", "IV", "V"]);
    expect(newestAt(3)).toEqual(["vi"]);
    expect(newestAt(FINAL_PROGRESSION_STEP)).toEqual([]);
  });

  it("drills 3 chords in one key, then a new key, then 4, and 5 at the end", () => {
    const rules = (step: number, drill: number) =>
      progressionDrillRules(goToProgressionStep(step, drill));
    expect([0, 1, 2].map((d) => rules(1, d))).toEqual([
      { length: 3, keyRotation: 5 },
      { length: 3, keyRotation: 1 },
      { length: 4, keyRotation: 1 },
    ]);
    expect(drillsAt(1)).toBe(3);
    expect(drillsAt(LAST_PROGRESSION_STEP)).toBe(4);
    expect(rules(LAST_PROGRESSION_STEP, 3)).toEqual({
      length: 5,
      keyRotation: 1,
    });
    // A drill past a step's last is its last.
    expect(goToProgressionStep(1, 3).drill).toBe(2);
  });

  it("introduces each step's chords in phrases that keep the rules", () => {
    for (let step = 1; step <= LAST_PROGRESSION_STEP; step++) {
      const intro = INTRODUCTIONS[step];
      expect(intro, `step ${step}`).toBeDefined();
      for (const phrase of intro?.phrases ?? []) {
        expect(phrase.every((n, i) => canFollow(phrase.slice(0, i), n))).toBe(
          true,
        );
        expect(phrase.every((n) => chordsAt(step).includes(n))).toBe(true);
      }
      // The last phrase has the new chord in it.
      const last = intro?.phrases[intro.phrases.length - 1] ?? [];
      for (const added of step === 1 ? [] : newestAt(step)) {
        expect(last).toContain(added);
      }
    }
  });
});

describe("places on the course", () => {
  it("numbers every drill, the last step's four included", () => {
    expect(finalProgressionPlace()).toBe(4 * 3 + 4 + 1);
    expect(progressionPlaceOf(goToProgressionStep(2, 1))).toBe(5);
    expect(atProgressionPlace(5)).toEqual(goToProgressionStep(2, 1));
    expect(atProgressionPlace(16)).toEqual(goToProgressionStep(5, 3));
    expect(atProgressionPlace(17).step).toBe(FINAL_PROGRESSION_STEP);
    for (let place = 1; place <= finalProgressionPlace(); place++) {
      expect(progressionPlaceOf(atProgressionPlace(place))).toBe(place);
    }
  });
});

describe("moving on", () => {
  it("needs 24 points and 5 right on each new chord", () => {
    let progress = goToProgressionStep(2);
    // 24 right answers on known chords: points, but ii still needs 5.
    for (let i = 0; i < 12; i++) {
      progress = recordProgressionAnswers(progress, [
        right("IV"),
        right("V"),
      ]).progress;
    }
    expect(progress.points).toBe(TO_MOVE_ON);
    expect(readyToMoveOn(progress)).toBe(false);
    expect(towardsMoveOn(progress)).toBeCloseTo(1 - 5 / TO_MOVE_ON);
    for (let i = 0; i < NEWEST_ANSWERS - 1; i++) {
      progress = recordProgressionAnswers(progress, [right("ii")]).progress;
    }
    const result = recordProgressionAnswers(progress, [right("ii")]);
    expect(result.drillReached).toBe(1);
    expect(result.progress).toEqual(goToProgressionStep(2, 1));
  });

  it("scores each chord: +1 right, −3 wrong, within 0 and 24", () => {
    const start = goToProgressionStep(1);
    const { progress } = recordProgressionAnswers(start, [
      right("IV"),
      right("V"),
      { asked: "I", chosen: "IV" },
    ]);
    expect(progress.points).toBe(0);
    const more = recordProgressionAnswers({ ...start, points: 5 }, [
      right("IV"),
      { asked: "V", chosen: "IV" },
    ]);
    expect(more.progress.points).toBe(3);
  });

  it("takes one off a new chord's count when it's chosen wrongly", () => {
    const start = { ...goToProgressionStep(3), newest: { vi: 3 } };
    const { progress } = recordProgressionAnswers(start, [
      { asked: "ii", chosen: "vi" },
    ]);
    expect(progress.newest.vi).toBe(2);
    // Never below 0, and a known chord chosen wrongly takes nothing.
    const none = recordProgressionAnswers(goToProgressionStep(3), [
      { asked: "ii", chosen: "vi" },
      { asked: "vi", chosen: "IV" },
    ]);
    expect(none.progress.newest.vi ?? 0).toBe(0);
  });

  it("goes on to the next step after its last drill, naming it", () => {
    const ready = {
      ...goToProgressionStep(1, 2),
      points: TO_MOVE_ON - 1,
      newest: { I: 5, IV: 5, V: 5 },
    };
    const result = recordProgressionAnswers(ready, [right("V")]);
    expect(result.progress).toEqual(goToProgressionStep(2));
    expect(result.added).toBe(2);
  });

  it("completes the course after the last step's fourth drill", () => {
    const ready = {
      ...goToProgressionStep(LAST_PROGRESSION_STEP, 3),
      points: TO_MOVE_ON - 1,
      newest: { vii: 5 },
    };
    const result = recordProgressionAnswers(ready, [right("I")]);
    expect(result.completed).toBe(true);
    expect(result.added).toBeNull();
    expect(result.progress.step).toBe(FINAL_PROGRESSION_STEP);
    expect(towardsMoveOn(result.progress)).toBe(1);
    // Complete stays complete.
    const again = recordProgressionAnswers(result.progress, [right("I")]);
    expect(again.progress.step).toBe(FINAL_PROGRESSION_STEP);
    expect(again.completed).toBe(false);
  });
});
