import { describe, expect, it } from "vitest";
import { fromSavedChords, startChordCourse, toSavedChords } from "./chordQuiz";
import {
  fromSavedDegrees,
  startDegreeCourse,
  toSavedDegrees,
} from "./degreeQuiz";
import { DEFAULT_KEY, SCALE_INTERVALS, intervalQuestion } from "./intervals";
import { startMelodyCourse } from "./melodyQuiz";
import { fromSavedMelodies, toSavedMelodies } from "./melodySaved";
import {
  fromSavedProgressions,
  startProgressionCourse,
  toSavedProgressions,
} from "./progressionQuiz";
import {
  answerQuestion,
  changeIntervals,
  changeRotation,
  changeScale,
  changeSound,
  changeStep,
  currentProgress,
  resetTally,
  setProgressive,
  startQuiz,
  stepBy,
  totals,
} from "./quiz";
import {
  SAVED_VERSION,
  fromSaved,
  isNewerSave,
  toSaved,
  type SavedQuiz,
} from "./saved";

const fixed = (value: number) => () => value;

/** A quiz with every setting changed from its default, and one right answer. */
function practised() {
  let state = startQuiz(fixed(0), "descending", { root: "F#", octave: 2 });
  state = answerQuestion(state, state.question.interval);
  state = changeScale(state, "dorian", fixed(0));
  state = changeSound(state, "harmonic", fixed(0));
  return changeRotation(state, { root: 5, octave: 10 });
}

/** A copy that went through the browser's storage, as text. */
const throughStorage = (value: unknown) =>
  JSON.parse(JSON.stringify(value)) as unknown;

describe("toSaved and fromSaved", () => {
  it("restores melodic 9ths and their stats, but never asks them harmonically", () => {
    const quiz = changeIntervals(startQuiz(), ["9m", "9M"], fixed(0.99));
    const saved = toSaved(answerQuestion(quiz, "9M"));
    const restored = fromSaved(throughStorage(saved), fixed(0));
    expect(restored?.chosen).toEqual(["9m", "9M"]);
    expect(restored?.question.interval).toBe("9m");
    expect(restored?.tally.ascending["9M"]).toEqual({
      answered: 1,
      correct: 1,
    });
    expect(restored?.history.ascending?.["9M"]).toEqual(["9M"]);
    saved.settings.sound = "harmonic";
    expect(fromSaved(saved, fixed(0.99))?.question.interval).toBe("8P");
  });

  it("keep the settings and the stats, but not the question", () => {
    const state = practised();
    const saved = toSaved(state);
    expect(saved.version).toBe(SAVED_VERSION);
    expect(saved).not.toHaveProperty("question");

    const restored = fromSaved(throughStorage(saved), fixed(0));
    expect(restored).not.toBeNull();
    expect(restored?.sound).toBe("harmonic");
    expect(restored?.mode).toBe("descending");
    expect(restored?.scale).toBe("dorian");
    expect(restored?.key).toEqual({ root: "F#", octave: 2 });
    expect(restored?.rotation).toEqual({ root: 5, octave: 10 });
    expect(restored?.tally).toEqual(state.tally);
    expect(totals(restored?.tally ?? state.tally)).toEqual({
      answered: 1,
      correct: 1,
    });
  });

  it("start with a fresh question from the saved settings", () => {
    const restored = fromSaved(throughStorage(toSaved(practised())), fixed(0));
    if (!restored) throw new Error("the save wasn't restored");
    // One of Dorian's intervals, played together, from F♯2, its notes named
    // plainly as the quiz names them.
    const { question } = restored;
    expect(SCALE_INTERVALS.dorian.map(({ name }) => name)).toContain(
      question.interval,
    );
    expect(question).toEqual(
      intervalQuestion("F#2", question.interval, "harmonic", true),
    );
    expect(restored.lastResult).toBeNull();
    expect(restored.autoChange).toBeNull();
    expect(restored.askedInRoot).toBe(1);
  });

  it("ignore anything that isn't a save of this version", () => {
    for (const data of [
      undefined,
      null,
      "text",
      42,
      [],
      {},
      { version: 0 },
      { ...toSaved(practised()), version: SAVED_VERSION + 1 },
    ]) {
      expect(fromSaved(data)).toBeNull();
    }
  });

  it("use the default for each unknown setting, and keep the rest", () => {
    const saved = throughStorage(toSaved(practised())) as {
      settings: Record<string, unknown>;
    };
    saved.settings.scale = "klingon";
    saved.settings.key = { root: "H", octave: 9 };
    saved.settings.rotation = { root: 7 };
    const random = { root: "A", octave: 3 } as const;
    const restored = fromSaved(saved, fixed(0), random);
    expect(restored?.scale).toBe("major");
    expect(restored?.key).toEqual(random);
    expect(restored?.rotation).toEqual({ root: "manual", octave: "manual" });
    // Kept.
    expect(restored?.sound).toBe("harmonic");
    expect(restored?.mode).toBe("descending");
  });

  it("count only sensible numbers in the stats", () => {
    const restored = fromSaved({
      version: SAVED_VERSION,
      tally: {
        ascending: {
          "2M": { answered: 4, correct: 3 },
          "3M": { answered: -1, correct: 0 },
          "4P": { answered: 2, correct: 5 },
          "5P": { answered: 1.5, correct: 1 },
          "8P": "lots",
        },
        harmonic: { "2m": { answered: 2, correct: 2 } },
      },
    });
    expect(restored?.tally.ascending["2M"]).toEqual({
      answered: 4,
      correct: 3,
    });
    expect(restored?.tally.ascending["3M"]).toEqual({
      answered: 0,
      correct: 0,
    });
    expect(restored?.tally.ascending["4P"]).toEqual({
      answered: 0,
      correct: 0,
    });
    // 1.5 isn't a count, so 1 right of 0 asked: neither is kept.
    expect(restored?.tally.ascending["5P"]).toEqual({
      answered: 0,
      correct: 0,
    });
    expect(restored?.tally.ascending["8P"]).toEqual({
      answered: 0,
      correct: 0,
    });
    expect(restored?.tally.harmonic["2m"]).toEqual({ answered: 2, correct: 2 });
    expect(totals(restored?.tally ?? startQuiz().tally)).toEqual({
      answered: 6,
      correct: 5,
    });
  });

  it("keep the chosen intervals, checked against the group", () => {
    const chosen = changeIntervals(practised(), ["2M", "4P", "5P"], fixed(0));
    expect(chosen.chosen).toEqual(["2M", "4P", "5P"]);
    const saved = throughStorage(toSaved(chosen)) as {
      settings: Record<string, unknown>;
    };
    expect(fromSaved(saved, fixed(0))?.chosen).toEqual(["2M", "4P", "5P"]);
    // A new question from the chosen ones.
    expect(["2M", "4P", "5P"]).toContain(
      fromSaved(saved, fixed(0.99))?.question.interval,
    );

    // Unknown names are dropped; Dorian has no major 3rd.
    saved.settings.intervals = ["4P", "H9", "3M", "5P", 7];
    expect(fromSaved(saved)?.chosen).toEqual(["4P", "5P"]);
    // Fewer than two, not a list, or missing (an older save): all of it.
    for (const intervals of [["4P"], "4P 5P", undefined]) {
      saved.settings.intervals = intervals;
      expect(fromSaved(saved)?.chosen).toBeNull();
    }
  });

  it("fall back to middle C, or the key given, without settings", () => {
    expect(fromSaved({ version: SAVED_VERSION })?.key).toEqual(DEFAULT_KEY);
  });
});

describe("progressive practice in the save", () => {
  it("keeps the switch and each group's step and recent answers", () => {
    let state = setProgressive(startQuiz(fixed(0)), true, fixed(0));
    state = changeStep(state, 3, fixed(0));
    state = answerQuestion(state, state.question.interval);
    const restored = fromSaved(
      JSON.parse(JSON.stringify(toSaved(state))),
      fixed(0),
    );
    expect(restored?.progressive).toBe(true);
    expect(restored?.progress).toEqual(state.progress);
    expect(restored?.chosen).toEqual(["3M", "4P", "5P", "8P"]);
  });

  it("restores a drill's root and octave changes, and its octave", () => {
    // Step 3's last drill: everything changes every question (#137).
    let state = setProgressive(startQuiz(fixed(0)), true, fixed(0));
    state = changeStep(state, 3, fixed(0));
    for (let i = 0; i < 3; i++) state = stepBy(state, 1, fixed(0));
    const restored = fromSaved(
      JSON.parse(JSON.stringify(toSaved(state))),
      fixed(0),
    );
    expect(restored && currentProgress(restored)).toMatchObject({
      step: 3,
      drill: 3,
    });
    expect(restored?.rotation).toEqual({ root: 1, octave: 1 });
    // The low octave drill: the octave is set, not left to change.
    state = stepBy(stepBy(state, -1, fixed(0)), -1, fixed(0));
    const low = fromSaved(JSON.parse(JSON.stringify(toSaved(state))), fixed(0));
    expect(low?.rotation).toEqual({ root: 1, octave: "manual" });
    expect(low?.key.octave).toBe(2);
  });

  it("reads a stage saved before the drills as the top step's drill (#137)", () => {
    const at = (step: number, drill?: number) => {
      const saved = {
        ...toSaved(setProgressive(startQuiz(fixed(0)), true, fixed(0))),
        progress: {
          major: { ascending: { step, drill, recent: [], newest: 0 } },
        },
      };
      const restored = fromSaved(JSON.parse(JSON.stringify(saved)), fixed(0));
      return restored && currentProgress(restored);
    };
    // Major's stages were steps 7 to 9, and complete 10.
    expect(at(7)).toMatchObject({ step: 6, drill: 1 });
    expect(at(9)).toMatchObject({ step: 6, drill: 3 });
    expect(at(10)).toMatchObject({ step: 7, drill: 0 });
    expect(at(4)).toMatchObject({ step: 4, drill: 0 });
    // With a drill, as saved since: kept within the ladder.
    expect(at(4, 2)).toMatchObject({ step: 4, drill: 2 });
    expect(at(4, 9)).toMatchObject({ step: 4, drill: 3 });
    expect(at(7, 2)).toMatchObject({ step: 7, drill: 0 });
  });

  it("keeps a move to the next level, and a step's focus", () => {
    let state = setProgressive(startQuiz(fixed(0)), true, fixed(0));
    state = {
      ...state,
      courseNext: { scale: "minor", track: "ascending" },
      progress: {
        minor: { ascending: { step: 4, points: 0, newest: 1, focus: "3m" } },
      },
    };
    const saved = JSON.parse(JSON.stringify(toSaved(state))) as object;
    const restored = fromSaved(saved, fixed(0));
    expect(restored?.courseNext).toEqual({
      scale: "minor",
      track: "ascending",
    });
    expect(restored?.progress.minor?.ascending?.focus).toBe("3m");
    // Every direction comes back as it was saved, not as the group's first
    // level (found in review on #142).
    for (const track of ["descending", "both", "ascending"] as const) {
      const waiting = toSaved({
        ...state,
        courseNext: { scale: "major", track },
      });
      expect(
        fromSaved(JSON.parse(JSON.stringify(waiting)), fixed(0))?.courseNext,
      ).toEqual({ scale: "major", track });
    }
    // Not a level of the course, a group alone as saved before levels had
    // directions (#137), or Progressive off: nothing waiting.
    for (const courseNext of [
      "nowhere",
      "minor",
      { scale: "dorian", track: "ascending" },
      { scale: "minor", track: "sideways" },
    ]) {
      expect(fromSaved({ ...saved, courseNext })?.courseNext).toBeNull();
    }
    const free = toSaved({ ...state, progressive: false });
    expect(fromSaved(JSON.parse(JSON.stringify(free)))?.courseNext).toBeNull();
  });

  it("loads a save from before it at step 1, switched off", () => {
    const saved = toSaved(startQuiz(fixed(0))) as Partial<SavedQuiz>;
    delete saved.progress;
    const old = {
      ...saved,
      settings: { ...saved.settings, progressive: undefined },
    };
    const restored = fromSaved(JSON.parse(JSON.stringify(old)), fixed(0));
    expect(restored?.progressive).toBe(false);
    expect(restored?.progress).toEqual({});
  });

  it("keeps only sensible steps and answers", () => {
    const saved = {
      ...toSaved(startQuiz(fixed(0))),
      progress: {
        major: {
          ascending: {
            step: 99,
            newest: 3,
            recent: [
              { interval: "3M", correct: true },
              { interval: "6m", correct: true }, // not in Major
              { interval: "5P", correct: "yes" },
              "junk",
            ],
          },
          descending: { step: 0 },
          sideways: { step: 2 },
        },
        nonsense: { ascending: { step: 2 } },
      },
    };
    expect(fromSaved(saved, fixed(0))?.progress).toEqual({
      major: {
        ascending: {
          // Clamped to Major's last place: complete, after its steps.
          step: 7,
          drill: 0,
          newest: 3,
          // From before the points (#137): the one sensible answer, right.
          points: 1,
        },
      },
    });
  });

  it("keeps the points, and counts an older save's last answers through them (#137)", () => {
    const at = (saved: object) => {
      const restored = fromSaved(
        JSON.parse(
          JSON.stringify({
            ...toSaved(setProgressive(startQuiz(fixed(0)), true, fixed(0))),
            progress: {
              major: { ascending: { step: 2, newest: 0, ...saved } },
            },
          }),
        ),
        fixed(0),
      );
      return restored && currentProgress(restored).points;
    };
    expect(at({ points: 7 })).toBe(7);
    expect(at({ points: 99 })).toBe(12);
    expect(at({ points: -3 })).toBe(0);
    // 5 right, a wrong one (down to 2), then 3 right: 5.
    const recent = [
      ...Array.from({ length: 5 }, () => ({ interval: "5P", correct: true })),
      { interval: "8P", correct: false },
      ...Array.from({ length: 3 }, () => ({ interval: "5P", correct: true })),
    ];
    expect(at({ recent })).toBe(5);
  });
});

describe("resetTally", () => {
  it("clears the stats and keeps everything else", () => {
    const state = practised();
    const reset = resetTally(state);
    expect(totals(reset.tally)).toEqual({ answered: 0, correct: 0 });
    expect(reset.question).toBe(state.question);
    expect(reset.scale).toBe(state.scale);
    expect(reset.rotation).toBe(state.rotation);
  });
});

describe("isNewerSave", () => {
  const exercises: [
    name: string,
    save: { version: number },
    read: (data: unknown) => unknown,
  ][] = [
    ["intervals", toSaved(startQuiz()), fromSaved],
    ["degrees", toSavedDegrees(startDegreeCourse()), fromSavedDegrees],
    ["chords", toSavedChords(startChordCourse()), fromSavedChords],
    ["melodies", toSavedMelodies(startMelodyCourse()), fromSavedMelodies],
    [
      "progressions",
      toSavedProgressions(startProgressionCourse()),
      fromSavedProgressions,
    ],
  ];

  it.each(exercises)(
    "tells a newer save of %s from its own",
    (_, own, read) => {
      const newer = { ...own, version: own.version + 1 };
      expect(read(newer)).toBeNull();
      expect(isNewerSave(newer, own.version)).toBe(true);
      expect(read(own)).not.toBeNull();
      expect(isNewerSave(own, own.version)).toBe(false);
    },
  );

  it("is false for older, damaged and missing saves", () => {
    for (const data of [
      undefined,
      null,
      "text",
      42,
      [],
      {},
      { version: 1 },
      { version: "3" },
      { version: null },
    ]) {
      expect(isNewerSave(data, 2)).toBe(false);
    }
  });
});
