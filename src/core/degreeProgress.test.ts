import { describe, expect, it } from "vitest";
import {
  DEGREE_DRILLS,
  DEGREE_LADDERS,
  DEGREE_LEVELS,
  atDegreePlace,
  degreePlaceOf,
  degreesAt,
  drillRules,
  finalDegreePlace,
  finalDegreeStep,
  goToDegreeStep,
  lastDegreeStep,
  neighbourOf,
  newestAt,
  nextDegreeLevel,
  previousDegreeLevel,
  recordDegreeAnswer,
  towardsMoveOn,
  type DegreeLevel,
  type DegreeStepProgress,
} from "./degreeProgress";
import { SCALE_DEGREES, type Degree } from "./degrees";
import { NEWEST_ANSWERS, TO_MOVE_UP } from "./progress";

describe("the ladders", () => {
  it("add each level's degrees once, pentatonic first", () => {
    for (const level of DEGREE_LEVELS) {
      const ladder = DEGREE_LADDERS[level];
      expect(new Set(ladder).size).toBe(ladder.length);
      expect([...ladder].sort()).toEqual([...SCALE_DEGREES[level]].sort());
    }
    expect(DEGREE_LADDERS.major).toEqual([1, 3, 5, 6, 2, 4, 7]);
    expect(DEGREE_LADDERS.minor).toEqual([1, "b3", 5, "b7", 4, 2, "b6"]);
  });

  it("start from the tonic chord, or Major's seven with te", () => {
    expect(degreesAt("major", 1)).toEqual([1, 3, 5]);
    expect(degreesAt("minor", 1)).toEqual([1, "b3", 5]);
    expect(degreesAt("chromatic", 1)).toEqual([1, 2, 3, 4, 5, 6, "b7", 7]);
    expect(degreesAt("major", 2)).toEqual([1, 3, 5, 6]);
    expect(degreesAt("major", 99)).toEqual([...SCALE_DEGREES.major]);
  });

  it("have five steps in each level, four drills each: 60 drills", () => {
    for (const level of DEGREE_LEVELS) {
      expect(lastDegreeStep(level)).toBe(5);
    }
    const drills = DEGREE_LEVELS.reduce(
      (sum, level) => sum + lastDegreeStep(level) * DEGREE_DRILLS.length,
      0,
    );
    expect(drills).toBe(60);
  });

  it("name the degree each step is new for", () => {
    const newest = (level: DegreeLevel) =>
      [1, 2, 3, 4, 5, 6].map((step) => newestAt(level, step));
    expect(newest("major")).toEqual([null, 6, 2, 4, 7, null]);
    expect(newest("minor")).toEqual(["b3", "b7", 4, 2, "b6", null]);
    expect(newest("chromatic")).toEqual(["b7", "b3", "b6", "b5", "b2", null]);
  });
});

describe("the drills", () => {
  it("go middle, low, high, then every octave, as for intervals", () => {
    expect(DEGREE_DRILLS).toEqual([
      { keyRotation: 5, register: "middle" },
      { keyRotation: 1, register: "low" },
      { keyRotation: 1, register: "high" },
      { keyRotation: 1, register: null },
    ]);
    const done = goToDegreeStep("major", finalDegreeStep("major"));
    expect(drillRules("major", done)).toEqual(DEGREE_DRILLS[3]);
  });
});

/** Answers right `count` times, on `degree`, from a progress. */
function rightAnswers(
  from: DegreeStepProgress,
  level: DegreeLevel,
  degree: Degree,
  count: number,
) {
  let progress = from;
  let last = recordDegreeAnswer(progress, level, { degree, correct: true });
  for (let i = 0; i < count; i++) {
    last = recordDegreeAnswer(progress, level, { degree, correct: true });
    progress = last.progress;
  }
  return last;
}

describe("recordDegreeAnswer", () => {
  const start = goToDegreeStep("major", 1);

  it("moves on a drill after 12 points, with no newest in Major's step 1", () => {
    const eleven = rightAnswers(start, "major", 1, TO_MOVE_UP - 1);
    expect(eleven.progress).toMatchObject({ step: 1, drill: 0, points: 11 });
    const twelve = rightAnswers(start, "major", 1, TO_MOVE_UP);
    expect(twelve.progress).toEqual(goToDegreeStep("major", 1, 1));
    expect(twelve.drillReached).toBe(1);
  });

  it("takes 3 points for a mistake, never below 0", () => {
    const some = rightAnswers(start, "major", 3, 5).progress;
    expect(
      recordDegreeAnswer(some, "major", { degree: 3, correct: false }).progress
        .points,
    ).toBe(2);
    expect(
      recordDegreeAnswer(start, "major", { degree: 3, correct: false }).progress
        .points,
    ).toBe(0);
  });

  it("needs 5 right on the newest degree, in Minor's step 1 too", () => {
    const minor = goToDegreeStep("minor", 1);
    const others = rightAnswers(minor, "minor", 5, 20);
    expect(others.progress).toMatchObject({ drill: 0, points: TO_MOVE_UP });
    const me = rightAnswers(others.progress, "minor", "b3", NEWEST_ANSWERS);
    expect(me.progress).toEqual(goToDegreeStep("minor", 1, 1));
  });

  it("adds the next degree after a step's last drill", () => {
    const last = goToDegreeStep("major", 1, 3);
    const moved = rightAnswers(last, "major", 5, TO_MOVE_UP);
    expect(moved.progress).toEqual(goToDegreeStep("major", 2));
    expect(moved.added).toBe(6);
    expect(moved.completed).toBe(false);
  });

  it("completes the level after the top step's last drill", () => {
    const top = { ...goToDegreeStep("major", 5, 3), newest: NEWEST_ANSWERS };
    const done = rightAnswers(top, "major", 1, TO_MOVE_UP);
    expect(done.completed).toBe(true);
    expect(done.added).toBeNull();
    expect(done.progress.step).toBe(finalDegreeStep("major"));
  });
});

describe("places on a level", () => {
  it("go a drill at a time, to complete", () => {
    expect(finalDegreePlace("major")).toBe(21);
    for (let place = 1; place <= 21; place++) {
      expect(degreePlaceOf(atDegreePlace("major", place), "major")).toBe(place);
    }
    expect(atDegreePlace("major", 6)).toEqual(goToDegreeStep("major", 2, 1));
    expect(atDegreePlace("major", 99).step).toBe(finalDegreeStep("major"));
  });

  it("fill the bar towards moving on", () => {
    expect(towardsMoveOn(start(), "major")).toBe(0);
    expect(towardsMoveOn({ ...start(), points: 6 }, "major")).toBe(0.5);
    // On a step with a newest degree, its answers can be what's missing.
    const two = { ...goToDegreeStep("major", 2), points: TO_MOVE_UP };
    expect(towardsMoveOn(two, "major")).toBeCloseTo(1 - 5 / 12);
  });

  function start() {
    return goToDegreeStep("major", 1);
  }
});

describe("levels", () => {
  it("go Major, Minor, Chromatic", () => {
    expect(nextDegreeLevel("major")).toBe("minor");
    expect(nextDegreeLevel("chromatic")).toBeNull();
    expect(previousDegreeLevel("minor")).toBe("major");
    expect(previousDegreeLevel("major")).toBeNull();
  });
});

describe("neighbourOf", () => {
  it("is the nearest degree learnt, the lower on a tie, do also above", () => {
    expect(neighbourOf(6, [1, 3, 5])).toBe(5);
    expect(neighbourOf(2, [1, 3, 5, 6])).toBe(1);
    expect(neighbourOf(4, [1, 2, 3, 5, 6])).toBe(3);
    expect(neighbourOf(7, [1, 2, 3, 4, 5, 6])).toBe(1);
    expect(neighbourOf("b7", [1, "b3", 5])).toBe(1);
    expect(neighbourOf(4, [1, "b3", 5, "b7"])).toBe("b3");
    expect(neighbourOf(2, [1, "b3", 4, 5, "b7"])).toBe("b3");
    expect(neighbourOf("b6", [1, 2, "b3", 4, 5, "b7"])).toBe(5);
    expect(neighbourOf("b7", [1, 2, 3, 4, 5, 6, 7])).toBe(6);
  });
});
