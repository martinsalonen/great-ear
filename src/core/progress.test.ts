import { describe, expect, it } from "vitest";
import { ALL_INTERVALS, SCALES, SCALE_INTERVALS } from "./intervals";
import {
  LADDER_ORDER,
  NEWEST_ANSWERS,
  TO_MOVE_UP,
  WINDOW,
  goToStep,
  ladder,
  lastStep,
  newestInterval,
  progressFor,
  readyToMoveUp,
  recentRight,
  recordAnswer,
  stepIntervals,
  trackOf,
  withProgress,
  type RecentAnswer,
  type StepProgress,
} from "./progress";

/** `count` answers, right unless `wrong` says otherwise, cycling `intervals`. */
function answers(
  intervals: readonly RecentAnswer["interval"][],
  count: number,
  wrong = 0,
): RecentAnswer[] {
  return Array.from({ length: count }, (_, i) => ({
    interval: intervals[i % intervals.length] ?? "5P",
    correct: i >= wrong,
  }));
}

describe("ladder", () => {
  it("orders every interval once", () => {
    expect([...LADDER_ORDER].sort()).toEqual(
      ALL_INTERVALS.map(({ name }) => name).sort(),
    );
  });

  it("keeps to the group's intervals, in the ladder's order", () => {
    expect(ladder("major")).toEqual(["5P", "8P", "3M", "4P", "2M", "6M", "7M"]);
    expect(ladder("chromatic")).toEqual(LADDER_ORDER);
  });

  it("puts a group's own 3rd, 6th and 7th where the major ones would be", () => {
    // No major 3rd, so the minor 3rd comes third, as in Major.
    expect(ladder("minor")).toEqual(["5P", "8P", "3m", "4P", "2M", "6m", "7m"]);
    expect(ladder("dorian")).toEqual([
      "5P",
      "8P",
      "3m",
      "4P",
      "2M",
      "6M",
      "7m",
    ]);
    expect(ladder("blues")).toEqual(["5P", "8P", "3m", "4P", "7m", "4A"]);
    // Locrian has no perfect 5th (its 5th is the tritone), so it starts
    // with the octave and the minor 3rd.
    expect(ladder("locrian").slice(0, 2)).toEqual(["8P", "3m"]);
  });

  it("has every group's intervals, and starts every group with two", () => {
    for (const scale of SCALES) {
      expect(ladder(scale).sort()).toEqual(
        SCALE_INTERVALS[scale].map(({ name }) => name).sort(),
      );
      expect(stepIntervals(scale, 1)).toHaveLength(2);
      // The top step asks the whole group.
      expect(stepIntervals(scale, lastStep(scale))).toHaveLength(
        SCALE_INTERVALS[scale].length,
      );
    }
  });
});

describe("steps", () => {
  it("add one interval each", () => {
    expect(stepIntervals("major", 1)).toEqual(["5P", "8P"]);
    expect(stepIntervals("major", 2)).toEqual(["5P", "8P", "3M"]);
    expect(newestInterval("major", 2)).toBe("3M");
    expect(lastStep("major")).toBe(6);
    expect(lastStep("chromatic")).toBe(11);
  });

  it("stay within the ladder", () => {
    expect(stepIntervals("major", 0)).toEqual(stepIntervals("major", 1));
    expect(stepIntervals("major", 99)).toEqual(ladder("major"));
    expect(goToStep("major", 99)).toEqual({ step: 6, recent: [], newest: 0 });
    expect(goToStep("major", -3)).toEqual({ step: 1, recent: [], newest: 0 });
  });
});

describe("progress for each group and way", () => {
  it("starts at step 1, and keeps each group and way apart", () => {
    expect(progressFor({}, "major", "ascending")).toEqual({
      step: 1,
      recent: [],
      newest: 0,
    });
    const progress = withProgress(
      {},
      "major",
      "ascending",
      goToStep("major", 3),
    );
    expect(progressFor(progress, "major", "ascending").step).toBe(3);
    expect(progressFor(progress, "major", "descending").step).toBe(1);
    expect(progressFor(progress, "minor", "ascending").step).toBe(1);
  });

  it("names the way a setting practises", () => {
    expect(trackOf("melodic", "ascending")).toBe("ascending");
    expect(trackOf("melodic", "both")).toBe("both");
    expect(trackOf("harmonic", "descending")).toBe("harmonic");
  });
});

describe("moving up", () => {
  const step2Intervals = stepIntervals("major", 2);
  /** Step 2 of Major, with these recent answers, and enough on the 3rd. */
  const step2 = (
    recent: RecentAnswer[],
    newest = NEWEST_ANSWERS,
  ): StepProgress => ({ step: 2, recent, newest });

  it(`takes ${TO_MOVE_UP} right of the last ${WINDOW}`, () => {
    const ready = step2(answers(step2Intervals, WINDOW, 2));
    expect(recentRight(ready)).toBe(TO_MOVE_UP);
    expect(readyToMoveUp(ready, "major")).toBe(true);
    const short = step2(answers(step2Intervals, WINDOW, 3));
    expect(readyToMoveUp(short, "major")).toBe(false);
  });

  it(`needs ${WINDOW} answers first, however good`, () => {
    const few = step2(answers(step2Intervals, WINDOW - 1));
    expect(readyToMoveUp(few, "major")).toBe(false);
  });

  it(`needs ${NEWEST_ANSWERS} answers on the newest interval`, () => {
    const allRight = answers(step2Intervals, WINDOW);
    expect(readyToMoveUp(step2(allRight, NEWEST_ANSWERS - 1), "major")).toBe(
      false,
    );
    expect(readyToMoveUp(step2(allRight, NEWEST_ANSWERS), "major")).toBe(true);
  });

  it("counts the newest interval's answers from the start of the step", () => {
    // Major's 3rd, the newest at step 2, three times in a first stretch of
    // answers, then twice more much later: 5 since the step began, though
    // only 2 of them are among the last 20.
    let progress = goToStep("major", 2);
    const record = (interval: RecentAnswer["interval"]) => {
      const result = recordAnswer(progress, "major", {
        interval,
        correct: true,
      });
      progress = result.progress;
      return result.added;
    };
    for (const interval of ["3M", "3M", "3M"] as const) record(interval);
    for (let i = 0; i < WINDOW; i++) record(i % 2 ? "5P" : "8P");
    expect(progress.newest).toBe(3);
    record("3M");
    expect(record("3M")).toBe("4P");
  });

  it("stops at the top", () => {
    const top: StepProgress = {
      step: 6,
      recent: answers(ladder("major"), WINDOW),
      newest: NEWEST_ANSWERS,
    };
    expect(readyToMoveUp(top, "major")).toBe(false);
    expect(
      recordAnswer(top, "major", { interval: "7M", correct: true }),
    ).toEqual({
      progress: {
        step: 6,
        recent: [...top.recent.slice(1), { interval: "7M", correct: true }],
        newest: NEWEST_ANSWERS + 1,
      },
      added: null,
    });
  });

  it("keeps only the last answers", () => {
    let progress = goToStep("major", 2);
    for (let i = 0; i < WINDOW + 5; i++) {
      progress = recordAnswer(progress, "major", {
        interval: "5P",
        correct: false,
      }).progress;
    }
    expect(progress.recent).toHaveLength(WINDOW);
    expect(progress.newest).toBe(0);
  });

  it("moves up with the answer that earns it, from no answers", () => {
    const almost = step2(answers(step2Intervals, WINDOW - 1), 4);
    expect(
      recordAnswer(almost, "major", { interval: "3M", correct: true }),
    ).toEqual({ progress: { step: 3, recent: [], newest: 0 }, added: "4P" });
  });

  it("also moves up when a wrong answer still leaves enough right", () => {
    // 20 right; a wrong one pushes a right one out: 19 of 20.
    const full = step2(answers(step2Intervals, WINDOW));
    expect(
      recordAnswer(full, "major", { interval: "8P", correct: false }).added,
    ).toBe("4P");
  });
});
