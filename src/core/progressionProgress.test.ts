import { describe, expect, it } from "vitest";
import { NEWEST_ANSWERS, scored } from "./progress";
import {
  PROGRESSION_LEVELS,
  PROGRESSION_WRONG_POINTS,
  TO_MOVE_ON,
  atProgressionPlace,
  chordsAt,
  drillsAt,
  finalProgressionPlace,
  finalProgressionStep,
  goToProgressionStep,
  introductionAt,
  lastProgressionStep,
  newestAt,
  nextProgressionLevel,
  previousProgressionLevel,
  progressionDrillRules,
  progressionPlaceOf,
  readyToMoveOn,
  recordProgressionAnswers,
  towardsMoveOn,
  type ChordAnswer,
} from "./progressionProgress";
import { canFollow, type Numeral } from "./progressions";

const right = (asked: Numeral): ChordAnswer => ({ asked, chosen: asked });

describe("the course's levels and steps", () => {
  it("has Major, Minor, then Borrowed", () => {
    expect(PROGRESSION_LEVELS).toEqual(["major", "minor", "borrowed"]);
    expect(nextProgressionLevel("major")).toBe("minor");
    expect(nextProgressionLevel("minor")).toBe("borrowed");
    expect(nextProgressionLevel("borrowed")).toBeNull();
    expect(previousProgressionLevel("borrowed")).toBe("minor");
    expect(previousProgressionLevel("minor")).toBe("major");
  });

  it("starts Major with I, IV and V and adds ii, vi, iii, vii°", () => {
    expect(chordsAt("major", 1)).toEqual(["I", "IV", "V"]);
    expect(chordsAt("major", 2)).toEqual(["I", "ii", "IV", "V"]);
    expect(chordsAt("major", 3)).toEqual(["I", "ii", "IV", "V", "vi"]);
    expect(chordsAt("major", 5)).toEqual([
      "I",
      "ii",
      "iii",
      "IV",
      "V",
      "vi",
      "vii",
    ]);
    expect(chordsAt("major", finalProgressionStep("major"))).toEqual(
      chordsAt("major", 5),
    );
  });

  it("starts Minor with i, ♭VI and ♭VII and adds ♭III, iv, v, V", () => {
    expect(chordsAt("minor", 1)).toEqual(["i", "VI", "VII"]);
    expect(chordsAt("minor", 2)).toEqual(["i", "III", "VI", "VII"]);
    expect(chordsAt("minor", 4)).toEqual(["i", "III", "iv", "v", "VI", "VII"]);
    expect(chordsAt("minor", 5)).toEqual([
      "i",
      "III",
      "iv",
      "v",
      "V",
      "VI",
      "VII",
    ]);
  });

  it("counts step 1's chords as new, then one a step, and v and V together", () => {
    expect(newestAt("major", 1)).toEqual(["I", "IV", "V"]);
    expect(newestAt("major", 3)).toEqual(["vi"]);
    expect(newestAt("minor", 1)).toEqual(["i", "VI", "VII"]);
    expect(newestAt("minor", 4)).toEqual(["v"]);
    // #167's review: the V step can't pass without telling v from V.
    expect(newestAt("minor", 5)).toEqual(["v", "V"]);
    expect(newestAt("major", finalProgressionStep("major"))).toEqual([]);
  });

  it("drills 3 chords in one key, then a new key, then 4, and 5 at the end", () => {
    for (const level of PROGRESSION_LEVELS) {
      const rules = (step: number, drill: number) =>
        progressionDrillRules(level, goToProgressionStep(level, step, drill));
      // Slow at first, faster through the drills (#170).
      expect([0, 1, 2].map((d) => rules(1, d))).toEqual([
        { length: 3, keyRotation: 5, speed: "slow" },
        { length: 3, keyRotation: 1, speed: "medium" },
        { length: 4, keyRotation: 1, speed: "fast" },
      ]);
      expect(drillsAt(level, 1)).toBe(3);
      expect(drillsAt(level, lastProgressionStep(level))).toBe(4);
      expect(rules(lastProgressionStep(level), 3)).toEqual({
        length: 5,
        keyRotation: 1,
        speed: "fast",
      });
      // A drill past a step's last is its last.
      expect(goToProgressionStep(level, 1, 3).drill).toBe(2);
    }
  });

  it("introduces each step's chords in phrases that keep the rules", () => {
    for (const level of PROGRESSION_LEVELS) {
      for (let step = 1; step <= lastProgressionStep(level); step++) {
        const intro = introductionAt(level, step);
        expect(intro, `${level} step ${step}`).toBeDefined();
        for (const phrase of intro?.phrases ?? []) {
          expect(
            phrase.every((n, i) => canFollow(level, phrase.slice(0, i), n)),
            phrase.join(" "),
          ).toBe(true);
          expect(phrase.every((n) => chordsAt(level, step).includes(n))).toBe(
            true,
          );
        }
        // The last phrase has the new chord in it.
        const last = intro?.phrases[intro.phrases.length - 1] ?? [];
        if (step > 1) {
          const added = chordsAt(level, step).filter(
            (n) => !chordsAt(level, step - 1).includes(n),
          );
          for (const numeral of added) {
            // Returning vi is the reference in the first phrase.
            if (level === "borrowed" && numeral === "vi") {
              expect(intro?.phrases[0]).toContain("vi");
            } else expect(last).toContain(numeral);
          }
        }
      }
      expect(
        introductionAt(level, finalProgressionStep(level)),
      ).toBeUndefined();
    }
  });
});

describe("places on the course", () => {
  it("numbers every drill, the last step's four included", () => {
    expect(finalProgressionPlace("major")).toBe(4 * 3 + 4 + 1);
    expect(
      progressionPlaceOf("major", goToProgressionStep("major", 2, 1)),
    ).toBe(5);
    expect(atProgressionPlace("major", 5)).toEqual(
      goToProgressionStep("major", 2, 1),
    );
    expect(atProgressionPlace("major", 16)).toEqual(
      goToProgressionStep("major", 5, 3),
    );
    expect(atProgressionPlace("major", 17).step).toBe(
      finalProgressionStep("major"),
    );
    for (const level of PROGRESSION_LEVELS) {
      for (let place = 1; place <= finalProgressionPlace(level); place++) {
        expect(
          progressionPlaceOf(level, atProgressionPlace(level, place)),
        ).toBe(place);
      }
    }
  });
});

describe("moving on", () => {
  it("needs 24 points and 5 right on each new chord", () => {
    let progress = goToProgressionStep("major", 2);
    // 24 right answers on known chords: points, but ii still needs 5.
    for (let i = 0; i < 12; i++) {
      progress = recordProgressionAnswers("major", progress, [
        right("IV"),
        right("V"),
      ]).progress;
    }
    expect(progress.points).toBe(TO_MOVE_ON);
    expect(readyToMoveOn("major", progress)).toBe(false);
    expect(towardsMoveOn("major", progress)).toBeCloseTo(1 - 5 / TO_MOVE_ON);
    for (let i = 0; i < NEWEST_ANSWERS - 1; i++) {
      progress = recordProgressionAnswers("major", progress, [
        right("ii"),
      ]).progress;
    }
    const result = recordProgressionAnswers("major", progress, [right("ii")]);
    expect(result.drillReached).toBe(1);
    expect(result.progress).toEqual(goToProgressionStep("major", 2, 1));
  });

  it("scores each chord: +1 right, −2 wrong, within 0 and 24 (#170)", () => {
    const start = goToProgressionStep("major", 1);
    const { progress } = recordProgressionAnswers("major", start, [
      right("IV"),
      right("V"),
      { asked: "I", chosen: "IV" },
    ]);
    expect(progress.points).toBe(0);
    const more = recordProgressionAnswers("major", { ...start, points: 5 }, [
      right("IV"),
      { asked: "V", chosen: "IV" },
    ]);
    expect(more.progress.points).toBe(4);
    const floor = recordProgressionAnswers("major", { ...start, points: 1 }, [
      { asked: "V", chosen: "IV" },
    ]);
    expect(floor.progress.points).toBe(0);
  });

  it("takes fewer points for a wrong chord than the other courses take for a wrong answer (#170)", () => {
    expect(PROGRESSION_WRONG_POINTS).toBe(2);
    // The other courses keep 3: from 5, one wrong answer leaves 2.
    expect(scored(5, false)).toBe(2);
  });

  it("takes one off a new chord's count when it's chosen wrongly", () => {
    const start = { ...goToProgressionStep("major", 3), newest: { vi: 3 } };
    const { progress } = recordProgressionAnswers("major", start, [
      { asked: "ii", chosen: "vi" },
    ]);
    expect(progress.newest.vi).toBe(2);
    // Never below 0, and a known chord chosen wrongly takes nothing.
    const none = recordProgressionAnswers(
      "major",
      goToProgressionStep("major", 3),
      [
        { asked: "ii", chosen: "vi" },
        { asked: "vi", chosen: "IV" },
      ],
    );
    expect(none.progress.newest.vi ?? 0).toBe(0);
  });

  it("counts v and V both ways in Minor's last step", () => {
    const start = {
      ...goToProgressionStep("minor", 5),
      newest: { v: 3, V: 3 },
    };
    const { progress } = recordProgressionAnswers("minor", start, [
      { asked: "V", chosen: "v" },
      { asked: "v", chosen: "V" },
      right("V"),
    ]);
    expect(progress.newest).toEqual({ v: 2, V: 3 });
    // Both need 5: V's alone isn't enough.
    const ready = {
      ...goToProgressionStep("minor", 5),
      points: TO_MOVE_ON,
      newest: { V: 5, v: 4 },
    };
    expect(readyToMoveOn("minor", ready)).toBe(false);
  });

  it("goes on to the next step after its last drill, naming it", () => {
    const ready = {
      ...goToProgressionStep("major", 1, 2),
      points: TO_MOVE_ON - 1,
      newest: { I: 5, IV: 5, V: 5 },
    };
    const result = recordProgressionAnswers("major", ready, [right("V")]);
    expect(result.progress).toEqual(goToProgressionStep("major", 2));
    expect(result.added).toBe(2);
  });

  it("completes a level after the last step's fourth drill", () => {
    for (const level of PROGRESSION_LEVELS) {
      const last = lastProgressionStep(level);
      const ready = {
        ...goToProgressionStep(level, last, 3),
        points: TO_MOVE_ON - 1,
        newest: Object.fromEntries(newestAt(level, last).map((n) => [n, 5])),
      };
      const home: Numeral = level === "minor" ? "i" : "I";
      const result = recordProgressionAnswers(level, ready, [right(home)]);
      expect(result.completed).toBe(true);
      expect(result.added).toBeNull();
      expect(result.progress.step).toBe(finalProgressionStep(level));
      expect(towardsMoveOn(level, result.progress)).toBe(1);
      // Complete stays complete.
      const again = recordProgressionAnswers(level, result.progress, [
        right(home),
      ]);
      expect(again.progress.step).toBe(finalProgressionStep(level));
      expect(again.completed).toBe(false);
    }
  });
});

describe("Borrowed chords in major", () => {
  it("keeps earlier choices and returns home in both examples", () => {
    expect(chordsAt("borrowed", 1)).toEqual(["I", "IV", "V", "VII"]);
    expect(chordsAt("borrowed", 2)).toEqual(["I", "IV", "iv", "V", "VII"]);
    expect(chordsAt("borrowed", 3)).toEqual([
      "I",
      "IV",
      "iv",
      "V",
      "vi",
      "VI",
      "VII",
    ]);
    expect(introductionAt("borrowed", 1)?.phrases).toEqual([
      ["I", "V", "IV", "I"],
      ["I", "VII", "IV", "I"],
    ]);
    expect(introductionAt("borrowed", 2)?.phrases).toEqual([
      ["I", "IV", "I"],
      ["I", "iv", "I"],
    ]);
    expect(introductionAt("borrowed", 3)?.phrases).toEqual([
      ["I", "vi", "I"],
      ["I", "VI", "I"],
    ]);
    expect(introductionAt("borrowed", 3)?.text).toContain(
      "vi returns. New: ♭VI",
    );
  });

  it("requires 24 points and all five net recognitions for every drill", () => {
    const targets: Numeral[][] = [["VII"], ["IV", "iv"], ["vi", "VI"]];
    targets.forEach((pair, i) => {
      const step = i + 1;
      expect(newestAt("borrowed", step)).toEqual(pair);
      for (let drill = 0; drill < drillsAt("borrowed", step); drill++) {
        const ready = {
          ...goToProgressionStep("borrowed", step, drill),
          points: 24,
          newest: Object.fromEntries(pair.map((n) => [n, 5])),
        };
        expect(readyToMoveOn("borrowed", ready)).toBe(true);
        expect(readyToMoveOn("borrowed", { ...ready, points: 23 })).toBe(false);
        for (const target of pair) {
          const other = pair.find((n) => n !== target) ?? "V";
          const miss = { asked: other, chosen: target };
          const { progress } = recordProgressionAnswers("borrowed", ready, [
            miss,
            right("I"),
            right("V"),
          ]);
          expect(progress.points).toBe(24);
          expect(progress.newest[target]).toBe(4);
          expect(readyToMoveOn("borrowed", progress)).toBe(false);
          if (pair.length < 2) continue;
          // Always call the pair "target", even when it was "other".
          // Get everything else right so that points alone would suffice.
          let guessing = goToProgressionStep("borrowed", step, drill);
          for (let round = 0; round < 24; round++) {
            for (const answers of [
              [right(target), miss],
              [right("I"), right("V")],
            ]) {
              guessing = recordProgressionAnswers(
                "borrowed",
                guessing,
                answers,
              ).progress;
            }
          }
          expect(guessing.points).toBe(24);
          expect(guessing.newest[target]).toBe(0);
          expect(guessing.drill).toBe(drill);
          expect(guessing.step).toBe(step);
        }
      }
    });
  });
});
