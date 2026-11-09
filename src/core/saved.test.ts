import { describe, expect, it } from "vitest";
import { DEFAULT_KEY } from "./intervals";
import {
  answerQuestion,
  changeIntervals,
  changeRotation,
  changeScale,
  changeSound,
  changeStep,
  resetTally,
  setProgressive,
  startQuiz,
  totals,
} from "./quiz";
import { SAVED_VERSION, fromSaved, toSaved, type SavedQuiz } from "./saved";

const fixed = (value: number) => () => value;

/** A quiz with every setting changed from its default, and one answer. */
function practised() {
  let state = startQuiz(fixed(1 / 7), "descending", { root: "F#", octave: 2 });
  state = answerQuestion(state, "3M");
  state = changeScale(state, "dorian", fixed(0));
  state = changeSound(state, "harmonic", fixed(0));
  return changeRotation(state, { root: 5, octave: 10 });
}

/** A copy that went through the browser's storage, as text. */
const throughStorage = (value: unknown) =>
  JSON.parse(JSON.stringify(value)) as unknown;

describe("toSaved and fromSaved", () => {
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
    // Dorian's smallest interval, played together, from F♯2.
    expect(restored?.question).toEqual({
      root: "F#2",
      top: "G#2",
      interval: "2M",
      direction: "harmonic",
    });
    expect(restored?.lastResult).toBeNull();
    expect(restored?.autoChange).toBeNull();
    expect(restored?.askedInRoot).toBe(1);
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

  it("restores a stage's root and octave changes", () => {
    let state = setProgressive(startQuiz(fixed(0)), true, fixed(0));
    state = changeStep(state, 8, fixed(0));
    const restored = fromSaved(
      JSON.parse(JSON.stringify(toSaved(state))),
      fixed(0),
    );
    expect(restored?.rotation).toEqual({ root: 1, octave: 10 });
  });

  it("keeps a move to the next group, and a step's focus", () => {
    let state = setProgressive(startQuiz(fixed(0)), true, fixed(0));
    state = {
      ...state,
      courseNext: "minor",
      progress: {
        minor: { ascending: { step: 4, recent: [], newest: 1, focus: "3m" } },
      },
    };
    const saved = JSON.parse(JSON.stringify(toSaved(state))) as object;
    const restored = fromSaved(saved, fixed(0));
    expect(restored?.courseNext).toBe("minor");
    expect(restored?.progress.minor?.ascending?.focus).toBe("3m");
    // Not a group, or Progressive off: nothing waiting.
    expect(fromSaved({ ...saved, courseNext: "nowhere" })?.courseNext).toBe(
      null,
    );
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
          // Clamped to Major's last place: complete, after the stages.
          step: 10,
          newest: 3,
          recent: [{ interval: "3M", correct: true }],
        },
      },
    });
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
