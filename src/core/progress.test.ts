import { describe, expect, it } from "vitest";
import {
  SIMPLE_INTERVALS,
  SCALES,
  SCALE_INTERVALS,
  type Scale,
} from "./intervals";
import {
  LADDER_ORDER,
  NEWEST_ANSWERS,
  TO_MOVE_UP,
  RIGHT_POINTS,
  WRONG_POINTS,
  scored,
  DRILLS,
  atPlace,
  drillOf,
  finalPlace,
  placeOf,
  courseFor,
  finalStep,
  knownIntervals,
  levelOf,
  masteredGroups,
  masteredIntervals,
  newIn,
  nextLevel,
  previousLevel,
  startOf,
  startingStep,
  stepNewest,
  towardsMoveUp,
  goToStep,
  ladder,
  lastStep,
  newestInterval,
  newestToMoveUp,
  progressFor,
  readyToMoveUp,
  recordAnswer,
  rightToMoveUp,
  rotationAt,
  stepIntervals,
  drillsFor,
  withProgress,
  type Progress,
  type RecentAnswer,
  type StepProgress,
  type Track,
} from "./progress";

describe("ladder", () => {
  it("orders every simple interval once and leaves out 9ths", () => {
    expect([...LADDER_ORDER].sort()).toEqual(
      SIMPLE_INTERVALS.map(({ name }) => name).sort(),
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
    // Past Major's 6 interval steps, each with its drills, comes complete:
    // 7 (#137).
    expect(goToStep("major", 99, "harmonic")).toEqual({
      step: 7,
      drill: 0,
      points: 0,
      newest: 0,
    });
    expect(goToStep("major", -3, "harmonic")).toEqual({
      step: 1,
      drill: 0,
      points: 0,
      newest: 0,
    });
  });
});

describe("progress for each group and way", () => {
  it("starts at step 1, and keeps each group and way apart", () => {
    expect(progressFor({}, "major", "ascending")).toEqual({
      step: 1,
      drill: 0,
      points: 0,
      newest: 0,
    });
    const progress = withProgress(
      {},
      "major",
      "ascending",
      goToStep("major", 3, "harmonic"),
    );
    expect(progressFor(progress, "major", "ascending").step).toBe(3);
    expect(progressFor(progress, "major", "descending").step).toBe(1);
    expect(progressFor(progress, "minor", "ascending").step).toBe(1);
  });

  it("keeps the active melodic course apart from the old directions", () => {
    const progress = withProgress({}, "major", "melodic", {
      step: 3,
      drill: 4,
      points: 2,
      newest: 1,
    });
    expect(progressFor(progress, "major", "melodic").drill).toBe(4);
    expect(progressFor(progress, "major", "ascending").step).toBe(1);
    expect(progressFor(progress, "major", "harmonic").step).toBe(1);
  });
});

describe("moving up", () => {
  /** Step 2 of Major, at this drill, with these points, and enough on the 3rd. */
  const step2 = (
    points: number,
    newest = NEWEST_ANSWERS,
    drill = 0,
  ): StepProgress => ({ step: 2, drill, points, newest });
  const record = (
    progress: StepProgress,
    interval: RecentAnswer["interval"],
    correct = true,
  ) => recordAnswer(progress, "major", { interval, correct }, "harmonic");

  it(`scores ${RIGHT_POINTS} for a right answer and -${WRONG_POINTS} for a wrong one, from 0 to ${TO_MOVE_UP} (#137)`, () => {
    expect(scored(3, true)).toBe(4);
    expect(scored(7, false)).toBe(4);
    // Never below 0, so a bad patch can't dig a hole.
    expect(scored(2, false)).toBe(0);
    expect(scored(TO_MOVE_UP, true)).toBe(TO_MOVE_UP);
  });

  it(`takes ${TO_MOVE_UP} points`, () => {
    expect(readyToMoveUp(step2(TO_MOVE_UP), "major")).toBe(true);
    expect(readyToMoveUp(step2(TO_MOVE_UP - 1), "major")).toBe(false);
  });

  it(`needs ${NEWEST_ANSWERS} right answers on the newest interval`, () => {
    expect(readyToMoveUp(step2(TO_MOVE_UP, NEWEST_ANSWERS - 1), "major")).toBe(
      false,
    );
    expect(readyToMoveUp(step2(TO_MOVE_UP, NEWEST_ANSWERS), "major")).toBe(
      true,
    );
  });

  it("counts the newest interval's answers from the start of the drill", () => {
    // Major's 3rd, the newest at step 2, three times among the first
    // answers, then twice more much later: 5 since the drill began.
    let progress = goToStep("major", 2, "harmonic");
    for (const interval of ["3M", "3M", "3M"] as const) {
      progress = record(progress, interval).progress;
    }
    for (let i = 0; i < TO_MOVE_UP; i++) {
      progress = record(progress, i % 2 ? "5P" : "8P").progress;
    }
    expect(progress).toMatchObject({ points: TO_MOVE_UP, newest: 3 });
    progress = record(progress, "3M").progress;
    // On to the step's next drill (#137), which adds no interval.
    const last = record(progress, "3M");
    expect(last.added).toBeNull();
    expect(last.progress).toMatchObject({ step: 2, drill: 1, newest: 0 });
  });

  it("counts only right answers on the newest interval (#137)", () => {
    let progress = goToStep("major", 2, "harmonic");
    for (const correct of [true, false, true]) {
      progress = record(progress, "3M", correct).progress;
    }
    expect(progress.newest).toBe(2);
  });

  it("stops once the group is complete", () => {
    // The end is complete, after the top interval step's last drill (#137).
    const top: StepProgress = {
      step: finalStep("major"),
      drill: 0,
      points: TO_MOVE_UP,
      newest: NEWEST_ANSWERS,
    };
    expect(readyToMoveUp(top, "major")).toBe(false);
    expect(record(top, "7M")).toEqual({ progress: top, added: null });
  });

  it("moves up with the answer that earns it, from no points", () => {
    // To the step's next drill (#137), then from its last to the next step.
    const almost = step2(TO_MOVE_UP - 1, 4);
    expect(record(almost, "3M")).toEqual({
      progress: { step: 2, drill: 1, points: 0, newest: 0 },
      added: null,
    });
    const lastDrill = step2(TO_MOVE_UP - 1, 4, 3);
    expect(record(lastDrill, "3M")).toEqual({
      progress: { step: 3, drill: 0, points: 0, newest: 0 },
      added: "4P",
    });
  });

  it("doesn't move up on a wrong answer, which takes points away", () => {
    const full = step2(TO_MOVE_UP, NEWEST_ANSWERS - 1, 3);
    const wrong = record(full, "8P", false);
    expect(wrong.added).toBeNull();
    expect(wrong.progress).toMatchObject({
      step: 2,
      drill: 3,
      points: TO_MOVE_UP - WRONG_POINTS,
    });
  });
});

describe("what's still needed to move up (#129)", () => {
  const step2 = (points: number, newest = NEWEST_ANSWERS): StepProgress => ({
    step: 2,
    drill: 0,
    points,
    newest,
  });

  it(`needs ${TO_MOVE_UP} at a fresh drill`, () => {
    expect(rightToMoveUp(goToStep("major", 2, "harmonic"), "major")).toBe(
      TO_MOVE_UP,
    );
  });

  it("counts down by one with every right answer, and a mistake puts some back (#137)", () => {
    let progress = step2(0);
    for (let more = TO_MOVE_UP; more > 1; more--) {
      expect(rightToMoveUp(progress, "major")).toBe(more);
      progress = recordAnswer(
        progress,
        "major",
        {
          interval: "5P",
          correct: true,
        },
        "harmonic",
      ).progress;
    }
    expect(rightToMoveUp(progress, "major")).toBe(1);
    progress = recordAnswer(
      progress,
      "major",
      {
        interval: "5P",
        correct: false,
      },
      "harmonic",
    ).progress;
    expect(rightToMoveUp(progress, "major")).toBe(1 + WRONG_POINTS);
  });

  it(`counts the newest interval's answers up to ${NEWEST_ANSWERS}`, () => {
    expect(newestToMoveUp(step2(TO_MOVE_UP, 3), "major")).toBe(2);
    expect(rightToMoveUp(step2(TO_MOVE_UP, 3), "major")).toBe(0);
    expect(newestToMoveUp(step2(TO_MOVE_UP, NEWEST_ANSWERS), "major")).toBe(0);
    expect(newestToMoveUp(step2(TO_MOVE_UP, NEWEST_ANSWERS + 4), "major")).toBe(
      0,
    );
    expect(newestToMoveUp(goToStep("major", 2, "harmonic"), "major")).toBe(
      NEWEST_ANSWERS,
    );
  });

  it("asks nothing of a newest interval when nothing at the step is new", () => {
    // As at Mixolydian's top step after Major and Minor (#120).
    const nothingNew: StepProgress = {
      step: lastStep("major"),
      drill: 0,
      points: 0,
      newest: 0,
      focus: null,
    };
    expect(newestToMoveUp(nothingNew, "major")).toBe(0);
    expect(rightToMoveUp(nothingNew, "major")).toBe(TO_MOVE_UP);
  });

  it("needs nothing once the group is complete", () => {
    const complete: StepProgress = {
      step: finalStep("major"),
      drill: 0,
      points: 3,
      newest: 0,
    };
    expect(rightToMoveUp(complete, "major")).toBe(0);
    expect(newestToMoveUp(complete, "major")).toBe(0);
  });
});

describe("the bar's fill towards moving up (#137)", () => {
  const at = (points: number, newest: number): StepProgress => ({
    step: 2,
    drill: 0,
    points,
    newest,
  });

  it("starts empty, and fills with the points", () => {
    expect(towardsMoveUp(goToStep("major", 2, "harmonic"), "major")).toBe(0);
    expect(towardsMoveUp(at(6, NEWEST_ANSWERS), "major")).toBe(0.5);
  });

  it("moves with every right answer, and back with a mistake", () => {
    let progress = at(6, NEWEST_ANSWERS);
    progress = recordAnswer(
      progress,
      "major",
      {
        interval: "5P",
        correct: true,
      },
      "harmonic",
    ).progress;
    expect(towardsMoveUp(progress, "major")).toBeCloseTo(7 / TO_MOVE_UP, 10);
    progress = recordAnswer(
      progress,
      "major",
      {
        interval: "5P",
        correct: false,
      },
      "harmonic",
    ).progress;
    expect(towardsMoveUp(progress, "major")).toBeCloseTo(4 / TO_MOVE_UP, 10);
  });

  it("moves only with the newest interval once it's all that's missing", () => {
    let progress = at(TO_MOVE_UP, 2);
    expect(towardsMoveUp(progress, "major")).toBe(1 - 3 / TO_MOVE_UP);
    progress = recordAnswer(
      progress,
      "major",
      {
        interval: "5P",
        correct: true,
      },
      "harmonic",
    ).progress;
    expect(towardsMoveUp(progress, "major")).toBe(1 - 3 / TO_MOVE_UP);
    progress = recordAnswer(
      progress,
      "major",
      {
        interval: "3M",
        correct: true,
      },
      "harmonic",
    ).progress;
    expect(towardsMoveUp(progress, "major")).toBe(1 - 2 / TO_MOVE_UP);
  });

  it("is full once the group is complete", () => {
    expect(towardsMoveUp(goToStep("major", 99, "harmonic"), "major")).toBe(1);
  });
});

describe("melodic drills (#5)", () => {
  it("uses both directions in the middle before changing octave", () => {
    const rounds = [
      { mode: "ascending", root: 5, octave: "manual", register: 3 },
      { mode: "descending", root: 5, octave: "manual", register: 3 },
      { mode: "both", root: 5, octave: "manual", register: 3 },
      { mode: "both", root: 1, octave: "manual", register: 2 },
      { mode: "both", root: 1, octave: "manual", register: 4 },
      { mode: "both", root: 1, octave: 1, register: null },
    ];
    expect(drillsFor("melodic", 1)).toEqual([...rounds.slice(0, 3), rounds[5]]);
    expect(drillsFor("melodic", 2)).toEqual(rounds);
    expect(
      rotationAt("major", goToStep("major", 99, "melodic"), "melodic"),
    ).toEqual(rounds[5]);
  });

  it("visits every drill exactly once, including across the shorter opening", () => {
    for (const scale of SCALES) {
      let place = 1;
      for (let step = 1; step <= lastStep(scale); step++) {
        for (let drill = 0; drill < (step === 1 ? 4 : 6); drill++) {
          const at = goToStep(scale, step, "melodic", drill);
          expect(placeOf(at, scale, "melodic")).toBe(place);
          expect(atPlace(scale, place, "melodic")).toEqual({ step, drill });
          const { progress, added } = recordAnswer(
            { ...at, points: 11, newest: 5 },
            scale,
            { interval: "5P", correct: true },
            "melodic",
          );
          expect(placeOf(progress, scale, "melodic")).toBe(++place);
          expect(added).toBe(
            progress.step === step ? null : newestInterval(scale, step + 1),
          );
        }
      }
      expect(finalPlace(scale, "melodic")).toBe(place);
      expect(atPlace(scale, place, "melodic")).toEqual({
        step: finalStep(scale),
        drill: 0,
      });
    }
  });
});

describe("octave drills (#137)", () => {
  it("come one after another in every step, then the next step", () => {
    expect(finalStep("major")).toBe(6 + 1);
    expect(finalPlace("major", "harmonic")).toBe(6 * DRILLS.length + 1);
    // Step 1's four drills, step 2's first, then complete.
    expect(
      [1, 2, 3, 4, 5, 25].map((place) => atPlace("major", place, "harmonic")),
    ).toEqual([
      { step: 1, drill: 0 },
      { step: 1, drill: 1 },
      { step: 1, drill: 2 },
      { step: 1, drill: 3 },
      { step: 2, drill: 0 },
      { step: 7, drill: 0 },
    ]);
    expect(
      placeOf({ ...goToStep("major", 2, "harmonic", 3) }, "major", "harmonic"),
    ).toBe(8);
    expect(
      placeOf(goToStep("major", 99, "harmonic"), "major", "harmonic"),
    ).toBe(25);
    // A drill is kept within the step's, and complete has none.
    expect(goToStep("major", 2, "harmonic", 9).drill).toBe(3);
    expect(
      drillOf({ step: 7, drill: 2, points: 0, newest: 0 }, "major", "harmonic"),
    ).toBe(0);
  });

  it("are the middle octave with the root every 5 questions, the low and high octaves with it every question, then every octave", () => {
    expect(
      [0, 1, 2, 3].map((drill) =>
        rotationAt(
          "major",
          goToStep("major", 3, "harmonic", drill),
          "harmonic",
        ),
      ),
    ).toEqual([
      { root: 5, octave: "manual", register: 3 },
      { root: 1, octave: "manual", register: 2 },
      { root: 1, octave: "manual", register: 4 },
      { root: 1, octave: 1, register: null },
    ]);
    // Complete keeps the last drill's.
    expect(
      rotationAt("major", goToStep("major", 99, "harmonic"), "harmonic"),
    ).toEqual({
      root: 1,
      octave: 1,
      register: null,
    });
  });

  it(`are passed with ${TO_MOVE_UP} points, keeping a focus`, () => {
    const ready: StepProgress = {
      ...goToStep("minor", 4, "harmonic", 1),
      points: TO_MOVE_UP - 1,
      newest: NEWEST_ANSWERS,
      focus: "3m",
    };
    const { progress, added } = recordAnswer(
      ready,
      "minor",
      {
        interval: "5P",
        correct: true,
      },
      "harmonic",
    );
    expect(added).toBeNull();
    expect(progress).toEqual({
      step: 4,
      drill: 2,
      points: 0,
      newest: 0,
      focus: "3m",
    });
  });

  it("complete the group from the top step's last drill", () => {
    const ready: StepProgress = {
      ...goToStep("major", 6, "harmonic", 3),
      points: TO_MOVE_UP - 1,
      newest: NEWEST_ANSWERS,
    };
    expect(
      recordAnswer(
        ready,
        "major",
        { interval: "5P", correct: true },
        "harmonic",
      ),
    ).toEqual({ progress: goToStep("major", 7, "harmonic"), added: null });
    expect(stepIntervals("major", 7)).toEqual(ladder("major"));
    expect(newestInterval("major", 7)).toBeNull();
  });
});

/** Progress with these groups complete, practising one way. */
function completed(track: Track, ...scales: readonly Scale[]): Progress {
  return scales.reduce(
    (progress, scale) =>
      withProgress(progress, scale, track, goToStep(scale, 99, "harmonic")),
    {} as Progress,
  );
}

describe("the course", () => {
  it.each(["melodic", "harmonic"] as const)(
    "moves through the three groups in order for %s",
    (track) => {
      const levels = ["major", "minor", "chromatic"].map((scale) => ({
        scale,
        track,
      }));
      expect(courseFor(track)).toEqual(levels);
      expect(nextLevel("major", track)).toEqual(levels[1]);
      expect(nextLevel("minor", track)).toEqual(levels[2]);
      expect(nextLevel("chromatic", track)).toBeNull();
      expect(previousLevel("chromatic", track)).toEqual(levels[1]);
      expect(previousLevel("minor", track)).toEqual(levels[0]);
      expect(previousLevel("major", track)).toBeNull();
      expect(nextLevel("mixolydian", track)).toBeNull();
      expect(nextLevel("blues", track)).toBeNull();
      expect(previousLevel("dorian", track)).toBeNull();
    },
  );

  it("numbers the melodic levels only", () => {
    expect(levelOf("major", "melodic")).toEqual({ number: 1, of: 3 });
    expect(levelOf("minor", "melodic")).toEqual({ number: 2, of: 3 });
    expect(levelOf("chromatic", "melodic")).toEqual({ number: 3, of: 3 });
    expect(levelOf("dorian", "melodic")).toBeNull();
    expect(levelOf("major", "harmonic")).toBeNull();
  });

  it("counts a group's intervals as mastered once it's complete", () => {
    expect(masteredIntervals({}, "ascending")).toEqual([]);
    const major = completed("ascending", "major");
    expect(masteredIntervals(major, "ascending").sort()).toEqual(
      ladder("major").sort(),
    );
    // Practising another way, nothing is mastered yet.
    expect(masteredIntervals(major, "descending")).toEqual([]);
    // Not yet complete: ascending's top step isn't passed, and both
    // mixed's stages aren't done.
    const atTop = withProgress(
      {},
      "major",
      "ascending",
      goToStep("major", 6, "harmonic"),
    );
    expect(masteredIntervals(atTop, "ascending")).toEqual([]);
    const atStage = withProgress(
      {},
      "major",
      "both",
      goToStep("major", 6, "harmonic", 3),
    );
    expect(masteredIntervals(atStage, "both")).toEqual([]);
  });

  it("starts a group as far up as one mastered group takes it (#137)", () => {
    const up = completed("ascending", "major", "minor");
    expect(masteredGroups(up, "ascending")).toEqual([
      ladder("major"),
      ladder("minor"),
    ]);
    // Not 10, with the major and minor 3rds, 6ths and 7ths all mixed at
    // once: Major's first six and the minor 3rd, which is new.
    expect(startOf("chromatic", masteredGroups(up, "ascending"))).toEqual({
      step: 6,
      focus: "3m",
    });
    // Minor after Major, as before: its minor 3rd is new.
    expect(startOf("minor", [ladder("major")])).toEqual({
      step: 4,
      focus: "3m",
    });
    // Nothing mastered: step 1, with both its intervals new, so no focus.
    expect(startOf("major", [])).toEqual({ step: 1 });
  });

  it("masters a group for both mixed once it's complete up and down", () => {
    const up = completed("ascending", "major");
    expect(masteredGroups(up, "both")).toEqual([]);
    const upAndDown = {
      ...up,
      major: { ...up.major, descending: goToStep("major", 99, "harmonic") },
    };
    expect(masteredGroups(upAndDown, "both")).toEqual([ladder("major")]);
    // So both mixed starts at the top step, with nothing new.
    expect(startOf("major", masteredGroups(upAndDown, "both"))).toEqual({
      step: lastStep("major"),
      focus: null,
    });
  });

  it("knows an interval for both mixed once it's mastered up and down", () => {
    const up = completed("ascending", "major");
    // Only going up: mixing them isn't a step up from what you know.
    expect(knownIntervals(up, "both")).toEqual([]);
    const upAndDown = {
      ...up,
      major: {
        ...up.major,
        descending: goToStep("major", 99, "harmonic"),
      },
    };
    expect(knownIntervals(upAndDown, "both").sort()).toEqual(
      ladder("major").sort(),
    );
    // So both mixed starts at the top step, with nothing new.
    expect(startingStep("major", knownIntervals(upAndDown, "both"))).toBe(
      lastStep("major"),
    );
    // Other ways know only what they've mastered themselves.
    expect(knownIntervals(upAndDown, "descending").sort()).toEqual(
      ladder("major").sort(),
    );
    expect(knownIntervals(up, "descending")).toEqual([]);
  });

  it("starts a group with at most one interval you don't know", () => {
    const major = masteredIntervals(
      completed("ascending", "major"),
      "ascending",
    );
    // P5, P8, m3, P4, M2: only the minor 3rd is new.
    expect(startingStep("minor", major)).toBe(4);
    expect(newIn("minor", major)).toEqual(["3m", "6m", "7m"]);
    const both = masteredIntervals(
      completed("ascending", "major", "minor"),
      "ascending",
    );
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
    const step4: StepProgress = {
      ...goToStep("minor", 4, "harmonic"),
      focus: "3m",
    };
    expect(stepNewest(step4, "minor")).toBe("3m");
    expect(stepNewest(goToStep("minor", 4, "harmonic"), "minor")).toBe("2M");
    let progress = step4;
    for (const interval of ["2M", "3m", "3m"] as const) {
      progress = recordAnswer(
        progress,
        "minor",
        {
          interval,
          correct: true,
        },
        "harmonic",
      ).progress;
    }
    // Only the minor 3rd's answers count, and the focus stays.
    expect(progress.newest).toBe(2);
    expect(progress.focus).toBe("3m");
    // Nothing new at a step: no answers needed on a newest interval.
    const nothingNew: StepProgress = {
      step: 6,
      points: TO_MOVE_UP,
      newest: 0,
      focus: null,
    };
    expect(readyToMoveUp(nothingNew, "dorian")).toBe(true);
  });
});
