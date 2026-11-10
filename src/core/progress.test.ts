import { describe, expect, it } from "vitest";
import { ALL_INTERVALS, SCALES, SCALE_INTERVALS } from "./intervals";
import {
  LADDER_ORDER,
  NEWEST_ANSWERS,
  TO_MOVE_UP,
  WINDOW,
  COURSE,
  STAGES,
  finalStep,
  masteredIntervals,
  newIn,
  nextInCourse,
  startingStep,
  stepNewest,
  goToStep,
  ladder,
  lastStep,
  newestInterval,
  newestToMoveUp,
  progressFor,
  readyToMoveUp,
  recentRight,
  recordAnswer,
  rightToMoveUp,
  rotationAt,
  stageOf,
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
    // Past Major's 6 interval steps come its 3 stages, then complete: 10.
    expect(goToStep("major", 99)).toEqual({ step: 10, recent: [], newest: 0 });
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

  it("stops once the group is complete", () => {
    // Since #119 the top interval step leads on to the stages; the end is
    // complete, after the last stage.
    const top: StepProgress = {
      step: finalStep("major"),
      recent: answers(ladder("major"), WINDOW),
      newest: NEWEST_ANSWERS,
    };
    expect(readyToMoveUp(top, "major")).toBe(false);
    expect(
      recordAnswer(top, "major", { interval: "7M", correct: true }),
    ).toEqual({
      progress: {
        step: finalStep("major"),
        recent: [...top.recent.slice(1), { interval: "7M", correct: true }],
        newest: NEWEST_ANSWERS,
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

describe("what's still needed to move up (#129)", () => {
  const step2Intervals = stepIntervals("major", 2);
  const step2 = (
    recent: RecentAnswer[],
    newest = NEWEST_ANSWERS,
  ): StepProgress => ({ step: 2, recent, newest });
  /** 16 right, then 4 wrong: "16 of the last 20 right". */
  const lateMistakes = [
    ...answers(step2Intervals, 16),
    ...answers(step2Intervals, 4, 4),
  ];

  it("waits for late mistakes to drop off", () => {
    // Each right answer pushes out an older right one until the 16 have
    // gone; the 17th and 18th push out wrong ones.
    expect(recentRight(step2(lateMistakes))).toBe(16);
    expect(rightToMoveUp(step2(lateMistakes), "major")).toBe(18);
  });

  it("needs only a few after early mistakes", () => {
    // 4 wrong, then 16 right: two more push out two wrong ones.
    const early = step2(answers(step2Intervals, WINDOW, 4));
    expect(rightToMoveUp(early, "major")).toBe(2);
  });

  it(`needs ${WINDOW} at a fresh step, and fills the window first`, () => {
    expect(rightToMoveUp(goToStep("major", 2), "major")).toBe(WINDOW);
    // 15 of 17 right so far: 3 more make 18 of 20.
    expect(rightToMoveUp(step2(answers(step2Intervals, 17, 2)), "major")).toBe(
      3,
    );
    expect(rightToMoveUp(step2(answers(step2Intervals, 10)), "major")).toBe(10);
  });

  it("counts down by one with every right answer, then moves up", () => {
    let progress = step2(lateMistakes);
    for (let more = 18; more > 1; more--) {
      expect(rightToMoveUp(progress, "major")).toBe(more);
      const result = recordAnswer(progress, "major", {
        interval: "5P",
        correct: true,
      });
      expect(result.added).toBeNull();
      progress = result.progress;
    }
    expect(recentRight(progress)).toBe(17);
    expect(rightToMoveUp(progress, "major")).toBe(1);
    expect(
      recordAnswer(progress, "major", { interval: "5P", correct: true }).added,
    ).toBe("4P");
  });

  it(`counts the newest interval's answers up to ${NEWEST_ANSWERS}`, () => {
    const allRight = answers(step2Intervals, WINDOW);
    expect(newestToMoveUp(step2(allRight, 3), "major")).toBe(2);
    expect(rightToMoveUp(step2(allRight, 3), "major")).toBe(0);
    expect(newestToMoveUp(step2(allRight, NEWEST_ANSWERS), "major")).toBe(0);
    expect(newestToMoveUp(step2(allRight, NEWEST_ANSWERS + 4), "major")).toBe(
      0,
    );
    expect(newestToMoveUp(goToStep("major", 2), "major")).toBe(NEWEST_ANSWERS);
  });

  it("asks nothing of a newest interval at a stage", () => {
    const stage: StepProgress = {
      step: lastStep("major") + 1,
      recent: [],
      newest: 0,
    };
    expect(newestToMoveUp(stage, "major")).toBe(0);
    expect(rightToMoveUp(stage, "major")).toBe(WINDOW);
  });

  it("needs nothing once the group is complete", () => {
    const complete: StepProgress = {
      step: finalStep("major"),
      recent: lateMistakes,
      newest: 0,
    };
    expect(rightToMoveUp(complete, "major")).toBe(0);
    expect(newestToMoveUp(complete, "major")).toBe(0);
  });
});

describe("variety stages", () => {
  it("follow a group's interval steps, then the group is complete", () => {
    expect(finalStep("major")).toBe(6 + STAGES.length + 1);
    expect(finalStep("chromatic")).toBe(11 + STAGES.length + 1);
    expect([1, 6, 7, 9, 10].map((step) => stageOf("major", step))).toEqual([
      0, 0, 1, 3, 4,
    ]);
  });

  it("change the root every 5 questions at the steps, then every question, then the octave too", () => {
    // At every interval step (#125): no fixed root to learn the notes from.
    for (const step of [1, 6]) {
      expect(rotationAt("major", step)).toEqual({ root: 5, octave: "manual" });
    }
    expect([7, 8, 9, 10].map((step) => rotationAt("major", step))).toEqual([
      { root: 1, octave: "manual" },
      { root: 1, octave: 10 },
      { root: 1, octave: 1 },
      // Complete keeps the last stage's.
      { root: 1, octave: 1 },
    ]);
  });

  it("ask the whole group, and add no interval", () => {
    for (const step of [7, 9, 10]) {
      expect(stepIntervals("major", step)).toEqual(ladder("major"));
      expect(newestInterval("major", step)).toBeNull();
    }
  });

  it(`are passed with ${TO_MOVE_UP} of the last ${WINDOW} right`, () => {
    // From the top interval step into the first stage, and from the last
    // stage to complete. No newest interval to wait for.
    for (const step of [6, 9]) {
      const ready: StepProgress = {
        step,
        recent: answers(ladder("major"), WINDOW - 1),
        newest: step === 6 ? NEWEST_ANSWERS : 0,
      };
      expect(
        recordAnswer(ready, "major", { interval: "5P", correct: true }),
      ).toEqual({ progress: goToStep("major", step + 1), added: null });
    }
    const stage: StepProgress = {
      step: 8,
      recent: answers(ladder("major"), WINDOW, 3),
      newest: 0,
    };
    expect(readyToMoveUp(stage, "major")).toBe(false);
  });
});

describe("the course", () => {
  /** Progress with these groups complete, ascending. */
  const completed = (...scales: (typeof COURSE)[number][]) =>
    scales.reduce(
      (progress, scale) =>
        withProgress(progress, scale, "ascending", goToStep(scale, 99)),
      {} as Parameters<typeof masteredIntervals>[0],
    );

  it("goes from Major to Chromatic, and no further", () => {
    expect(COURSE).toEqual([
      "major",
      "minor",
      "mixolydian",
      "dorian",
      "harmonic-minor",
      "chromatic",
    ]);
    expect(nextInCourse("major")).toBe("minor");
    expect(nextInCourse("harmonic-minor")).toBe("chromatic");
    expect(nextInCourse("chromatic")).toBeNull();
    // Groups outside the course don't lead anywhere.
    expect(nextInCourse("blues")).toBeNull();
  });

  it("counts a group's intervals as mastered once it's complete", () => {
    expect(masteredIntervals({}, "ascending")).toEqual([]);
    const major = completed("major");
    expect(masteredIntervals(major, "ascending").sort()).toEqual(
      ladder("major").sort(),
    );
    // Practising another way, nothing is mastered yet.
    expect(masteredIntervals(major, "descending")).toEqual([]);
    // Not yet complete: the stages aren't done.
    const atTop = withProgress({}, "major", "ascending", goToStep("major", 9));
    expect(masteredIntervals(atTop, "ascending")).toEqual([]);
  });

  it("starts a group with at most one interval you don't know", () => {
    const major = masteredIntervals(completed("major"), "ascending");
    // P5, P8, m3, P4, M2: only the minor 3rd is new.
    expect(startingStep("minor", major)).toBe(4);
    expect(newIn("minor", major)).toEqual(["3m", "6m", "7m"]);
    const both = masteredIntervals(completed("major", "minor"), "ascending");
    // Nothing new in these: straight to the top interval step.
    for (const scale of ["mixolydian", "dorian", "harmonic-minor"] as const) {
      expect(newIn(scale, both)).toEqual([]);
      expect(startingStep(scale, both)).toBe(lastStep(scale));
    }
    // Chromatic adds the minor 2nd at step 10, then the tritone.
    expect(startingStep("chromatic", both)).toBe(10);
    expect(newIn("chromatic", both)).toEqual(["2m", "4A"]);
    // Knowing nothing: the first step, as for anyone.
    expect(startingStep("major", [])).toBe(1);
  });

  it("practises a step's focus, not its last interval, when it has one", () => {
    // Minor's step 4 ends with the major 2nd, but the minor 3rd is new.
    const step4: StepProgress = { ...goToStep("minor", 4), focus: "3m" };
    expect(stepNewest(step4, "minor")).toBe("3m");
    expect(stepNewest(goToStep("minor", 4), "minor")).toBe("2M");
    let progress = step4;
    for (const interval of ["2M", "3m", "3m"] as const) {
      progress = recordAnswer(progress, "minor", {
        interval,
        correct: true,
      }).progress;
    }
    // Only the minor 3rd's answers count, and the focus stays.
    expect(progress.newest).toBe(2);
    expect(progress.focus).toBe("3m");
    // Nothing new at a step: no answers needed on a newest interval.
    const nothingNew: StepProgress = {
      step: 6,
      recent: answers(ladder("dorian"), WINDOW),
      newest: 0,
      focus: null,
    };
    expect(readyToMoveUp(nothingNew, "dorian")).toBe(true);
  });
});
