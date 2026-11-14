import { describe, expect, it } from "vitest";
import {
  FINAL_PROGRESSION_STEP,
  TO_MOVE_ON,
  chordsAt,
  goToProgressionStep,
} from "./progressionProgress";
import {
  DEFAULT_PROGRESSION_SETTINGS,
  canToggle,
  canUseLength,
  changeProgressionSettings,
  enterChord,
  fromSavedProgressions,
  nextProgressionQuestion,
  progressionTotals,
  resetProgressionTally,
  setProgressionProgressive,
  slotsToAnswer,
  startProgressionCourse,
  startProgressionQuiz,
  stepProgressionBy,
  takeBack,
  toSavedProgressions,
  toggleNumeral,
  type ProgressionQuizState,
} from "./progressionQuiz";
import type { Numeral } from "./progressions";

function seeded(seed = 164): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 2 ** 32;
    return s / 2 ** 32;
  };
}

/** Enters every chord of the question rightly. */
function answerRight(state: ProgressionQuizState): ProgressionQuizState {
  return state.question.chords
    .slice(1)
    .reduce((s, numeral) => enterChord(s, numeral), state);
}

/** Enters a chord other than the right one in every slot. */
function answerWrong(state: ProgressionQuizState): ProgressionQuizState {
  return state.question.chords.slice(1).reduce((s, numeral) => {
    const other = s.settings.chosen.find((n) => n !== numeral) ?? "I";
    return enterChord(s, other);
  }, state);
}

describe("answering a progression", () => {
  it("fills the slots in turn, and answers when the last is filled", () => {
    const state = startProgressionQuiz(seeded());
    const [, first, second, third] = state.question.chords as Numeral[];
    expect(slotsToAnswer(state)).toBe(3);
    const one = enterChord(state, first ?? "I");
    expect(one.entered).toEqual([first]);
    expect(one.lastResult).toBeNull();
    const two = enterChord(one, second ?? "I");
    const done = enterChord(two, third ?? "I");
    expect(done.entered).toEqual([]);
    expect(done.lastResult).toEqual({
      chosen: [first, second, third],
      correct: [true, true, true],
    });
  });

  it("takes the last chord back with Backspace, before the answer", () => {
    const state = enterChord(startProgressionQuiz(seeded()), "IV");
    expect(takeBack(state).entered).toEqual([]);
    expect(takeBack(takeBack(state)).entered).toEqual([]);
    const answered = answerRight(startProgressionQuiz(seeded()));
    expect(takeBack(answered)).toBe(answered);
  });

  it("ignores chords not being practised, and anything after the answer", () => {
    const state = startProgressionQuiz(seeded());
    expect(enterChord(state, "vii")).toBe(state);
    const answered = answerRight(state);
    expect(enterChord(answered, "I")).toBe(answered);
  });

  it("marks each chord apart, and counts each in the stats once", () => {
    const state = startProgressionQuiz(seeded(), {
      ...DEFAULT_PROGRESSION_SETTINGS,
      length: 3,
    });
    const asked = state.question.chords.slice(1) as Numeral[];
    const [a, b] = asked;
    const wrong = state.settings.chosen.find((n) => n !== b) ?? "I";
    const done = enterChord(enterChord(state, a ?? "I"), wrong);
    expect(done.lastResult?.correct).toEqual([true, false]);
    const totals = progressionTotals(done.tally);
    expect(totals).toEqual({ answered: 2, correct: 1 });
    expect(done.tally[b ?? "I"].answered).toBeGreaterThanOrEqual(1);
    expect(done.history.major?.[b ?? "I"]).toContain(wrong);
    expect(resetProgressionTally(done).tally[b ?? "I"].answered).toBe(0);
  });
});

describe("the next question", () => {
  it("changes key every question by default", () => {
    let state = startProgressionQuiz(seeded());
    for (let i = 0; i < 5; i++) {
      const next = nextProgressionQuestion(answerRight(state), seeded(i));
      expect(next.question.tonic).not.toBe(state.question.tonic);
      expect(next.lastResult).toBeNull();
      state = next;
    }
  });

  it("keeps the key for as many questions as set", () => {
    let state = changeProgressionSettings(
      startProgressionQuiz(seeded()),
      { keyRotation: 5 },
      seeded(),
    );
    const tonic = state.question.tonic;
    for (let i = 0; i < 4; i++) {
      state = nextProgressionQuestion(answerRight(state), seeded(i));
      expect(state.question.tonic).toBe(tonic);
    }
    state = nextProgressionQuestion(answerRight(state), seeded());
    expect(state.question.tonic).not.toBe(tonic);
  });
});

describe("free practice settings", () => {
  it("keeps I, and refuses choices that can't make the length", () => {
    const state = startProgressionQuiz(seeded(), {
      ...DEFAULT_PROGRESSION_SETTINGS,
      chosen: ["I", "iii", "IV", "vi"],
      length: 5,
    });
    expect(canToggle(state.settings, "I")).toBe(false);
    // I, iii and vi can't make 5 chords with every place in doubt.
    expect(canToggle(state.settings, "IV")).toBe(false);
    expect(toggleNumeral(state, "IV")).toBe(state);
    expect(canToggle(state.settings, "V")).toBe(true);
    const shorter = changeProgressionSettings(state, { length: 4 });
    expect(canToggle(shorter.settings, "IV")).toBe(true);
    const three = toggleNumeral(shorter, "IV");
    expect(three.settings.chosen).toEqual(["I", "iii", "vi"]);
    expect(canUseLength(three.settings, 5)).toBe(false);
    expect(changeProgressionSettings(three, { length: 5 })).toBe(three);
  });

  it("replaces an unanswered question so the change is heard at once", () => {
    const state = startProgressionQuiz(seeded());
    const longer = changeProgressionSettings(state, { length: 6 }, seeded(2));
    expect(longer.question.chords).toHaveLength(6);
    expect(longer.question.tonic).toBe(state.question.tonic);
  });
});

describe("the course", () => {
  it("starts on a first visit, introducing step 1", () => {
    const state = startProgressionCourse(seeded());
    expect(state.progressive).toBe(true);
    expect(state.introduced).toBe(1);
    expect(state.settings).toEqual({
      chosen: chordsAt(1),
      length: 3,
      keyRotation: 5,
    });
    expect(state.question.chords).toHaveLength(3);
  });

  it("moves on as the drill is passed, and introduces a new step's chord", () => {
    let state = startProgressionCourse(seeded());
    const random = seeded(9);
    let reached: (number | "complete" | null)[] = [];
    for (let i = 0; i < 200 && state.progress.step === 1; i++) {
      state = answerRight(state);
      reached = [...reached, state.reached];
      if (state.progress.step === 1) {
        state = nextProgressionQuestion(state, random);
      }
    }
    expect(reached).toContain(1);
    expect(reached).toContain(2);
    expect(state.progress).toEqual(goToProgressionStep(2));
    expect(state.introduced).toBe(2);
    expect(state.settings.chosen).toEqual(chordsAt(2));
    state = nextProgressionQuestion(state, random);
    expect(state.question.chords.every((n) => chordsAt(2).includes(n))).toBe(
      true,
    );
  });

  it("loses points for wrong answers", () => {
    const state = {
      ...startProgressionCourse(seeded()),
      progress: { ...goToProgressionStep(1), points: 10 },
    };
    const wrong = answerWrong(state);
    expect(wrong.progress.points).toBeLessThan(10);
  });

  it("steps with ‹ and ›, to a new question", () => {
    const state = startProgressionCourse(seeded());
    const up = stepProgressionBy(state, 1, seeded(3));
    expect(up.progress).toEqual(goToProgressionStep(1, 1));
    expect(up.settings.keyRotation).toBe(1);
    expect(stepProgressionBy(state, -1)).toBe(state);
    let end = state;
    for (let i = 0; i < 20; i++) end = stepProgressionBy(end, 1, seeded(i));
    expect(end.progress.step).toBe(FINAL_PROGRESSION_STEP);
    expect(end.settings.length).toBe(5);
  });

  it("leaves the course when a setting is changed by hand, keeping its place", () => {
    const state = stepProgressionBy(startProgressionCourse(seeded()), 1);
    const left = changeProgressionSettings(state, { length: 4 });
    expect(left.progressive).toBe(false);
    const back = setProgressionProgressive(left, true);
    expect(back.progress).toEqual(state.progress);
    expect(back.settings.length).toBe(3);
  });
});

describe("saving", () => {
  it("restores settings, stats and the course", () => {
    let state = answerRight(startProgressionCourse(seeded()));
    state = { ...state, progress: { ...state.progress, points: 7 } };
    const saved = JSON.parse(
      JSON.stringify(toSavedProgressions(state)),
    ) as unknown;
    const restored = fromSavedProgressions(saved, seeded());
    expect(restored?.progressive).toBe(true);
    expect(restored?.progress).toEqual(state.progress);
    expect(restored?.tally).toEqual(state.tally);
    expect(restored?.history).toEqual(state.history);
    expect(restored?.settings).toEqual(state.settings);
  });

  it("checks every part, falling back where it's wrong", () => {
    const restored = fromSavedProgressions({
      version: 1,
      settings: { chosen: ["vi", "bogus"], length: 9, keyRotation: 7 },
      tally: { I: { answered: 3, correct: 5 }, V: "x" },
      progressive: "yes",
      progress: { step: 99, drill: -1, points: 1000 },
      history: { major: { I: ["I", "zz", "V"] } },
    });
    // I and vi can't make the default 4 chords, so the chords fall back too.
    expect(restored?.settings).toEqual(DEFAULT_PROGRESSION_SETTINGS);
    expect(restored?.tally.I).toEqual({ answered: 3, correct: 3 });
    expect(restored?.tally.V).toEqual({ answered: 0, correct: 0 });
    expect(restored?.progressive).toBe(false);
    expect(restored?.progress.step).toBe(FINAL_PROGRESSION_STEP);
    expect(restored?.history).toEqual({ major: { I: ["I", "V"] } });
    expect(fromSavedProgressions({ version: 2 })).toBeNull();
    expect(fromSavedProgressions(undefined)).toBeNull();
  });

  it("keeps a saved course's points within the target", () => {
    const restored = fromSavedProgressions({
      version: 1,
      progressive: true,
      progress: { step: 2, drill: 1, points: 1000, newest: { ii: 9, V: 3 } },
    });
    expect(restored?.progress).toEqual({
      ...goToProgressionStep(2, 1),
      points: TO_MOVE_ON,
      newest: { ii: 5 },
    });
  });
});
