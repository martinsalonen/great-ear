import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  answerDegree,
  changeDegreeSettings,
  degreeTotals,
  emptyTallies,
  fromSavedDegrees,
  nextDegreeQuestion,
  resetDegreeTally,
  startDegreeQuiz,
  toSavedDegrees,
  toggleDegree,
  type DegreeQuizState,
} from "./degreeQuiz";
import { STARTING_DEGREES } from "./degrees";

const fixed = (value: number) => () => value;

function answerRight(state: DegreeQuizState): DegreeQuizState {
  return answerDegree(state, state.question.place.degree);
}

describe("startDegreeQuiz", () => {
  it("starts with do, mi and so, the cadence before every question", () => {
    const state = startDegreeQuiz(fixed(0.2));
    expect(state.settings).toEqual(DEFAULT_SETTINGS);
    expect(STARTING_DEGREES).toContain(state.question.place.degree);
    expect(state.withCadence).toBe(true);
    expect(state.lastResult).toBeNull();
    expect(degreeTotals(state.tally)).toEqual({ answered: 0, correct: 0 });
  });
});

describe("answerDegree", () => {
  it("counts a right answer for the degree asked", () => {
    const state = answerRight(startDegreeQuiz(fixed(0.2)));
    const asked = state.question.place.degree;
    expect(state.lastResult).toEqual({ chosen: asked, correct: true });
    expect(state.tally[asked]).toEqual({ answered: 1, correct: 1 });
  });

  it("counts a wrong answer against the degree asked, not the one chosen", () => {
    const start = startDegreeQuiz(fixed(0.2));
    const asked = start.question.place.degree;
    const wrong = asked === 1 ? 3 : 1;
    const state = answerDegree(start, wrong);
    expect(state.lastResult).toEqual({ chosen: wrong, correct: false });
    expect(state.tally[asked]).toEqual({ answered: 1, correct: 0 });
    expect(state.tally[wrong]).toEqual({ answered: 0, correct: 0 });
  });

  it("counts only the first answer", () => {
    const once = answerRight(startDegreeQuiz(fixed(0.2)));
    expect(answerDegree(once, 7)).toBe(once);
  });
});

describe("nextDegreeQuestion", () => {
  it("changes the key every question by default, with a cadence", () => {
    const start = startDegreeQuiz(fixed(0.2));
    const next = nextDegreeQuestion(answerRight(start), fixed(0.2));
    expect(next.question.tonic).not.toBe(start.question.tonic);
    expect(next.withCadence).toBe(true);
    expect(next.lastResult).toBeNull();
    expect(next.inKey).toBe(1);
  });

  it("keeps the key for as many questions as set, then changes it", () => {
    let state = changeDegreeSettings(startDegreeQuiz(fixed(0.2)), {
      keyRotation: 5,
    });
    const tonic = state.question.tonic;
    for (let asked = 2; asked <= 5; asked++) {
      state = nextDegreeQuestion(answerRight(state), fixed(0.6));
      expect(state.question.tonic).toBe(tonic);
      expect(state.inKey).toBe(asked);
    }
    state = nextDegreeQuestion(answerRight(state), fixed(0.6));
    expect(state.question.tonic).not.toBe(tonic);
  });

  it("never changes the key when set to change it by hand", () => {
    let state = changeDegreeSettings(startDegreeQuiz(fixed(0.2)), {
      keyRotation: "manual",
    });
    const tonic = state.question.tonic;
    for (let i = 0; i < 25; i++) state = nextDegreeQuestion(state, fixed(0.6));
    expect(state.question.tonic).toBe(tonic);
  });

  it("plays the cadence only in a new key, when set to", () => {
    let state = changeDegreeSettings(startDegreeQuiz(fixed(0.2)), {
      keyRotation: 5,
      cadence: "key-change",
    });
    const cadences: boolean[] = [];
    for (let i = 0; i < 10; i++) {
      state = nextDegreeQuestion(state, fixed(0.6));
      cadences.push(state.withCadence);
    }
    // Questions 2 to 11: a new key at questions 6 and 11.
    expect(cadences).toEqual([
      false,
      false,
      false,
      false,
      true,
      false,
      false,
      false,
      false,
      true,
    ]);
  });
});

describe("toggleDegree", () => {
  it("switches degrees on and off, keeping them in order", () => {
    const start = startDegreeQuiz(fixed(0.2));
    const more = toggleDegree(toggleDegree(start, 7), 2);
    expect(more.settings.degrees).toEqual([1, 2, 3, 5, 7]);
    expect(toggleDegree(more, 3).settings.degrees).toEqual([1, 2, 5, 7]);
  });

  it("keeps at least two on", () => {
    const two = toggleDegree(startDegreeQuiz(fixed(0.2)), 5);
    expect(two.settings.degrees).toEqual([1, 3]);
    expect(toggleDegree(two, 1)).toBe(two);
  });

  it("replaces an unanswered question whose degree goes", () => {
    const start = startDegreeQuiz(fixed(0.2));
    const asked = start.question.place.degree;
    const without = toggleDegree(toggleDegree(start, 7), asked, fixed(0.5));
    expect(without.question.place.degree).not.toBe(asked);
    expect(without.question.tonic).toBe(start.question.tonic);
    expect(without.withCadence).toBe(true);
  });

  it("leaves an answered question as it is", () => {
    const answered = answerRight(toggleDegree(startDegreeQuiz(fixed(0.2)), 7));
    const asked = answered.question.place.degree;
    expect(toggleDegree(answered, asked).question).toBe(answered.question);
  });
});

describe("resetDegreeTally", () => {
  it("empties the stats, keeping the settings", () => {
    const state = resetDegreeTally(
      answerRight(toggleDegree(startDegreeQuiz(fixed(0.2)), 7)),
    );
    expect(state.tally).toEqual(emptyTallies());
    expect(state.settings.degrees).toContain(7);
  });
});

describe("saving", () => {
  it("restores the settings and stats, in a new question", () => {
    let state = changeDegreeSettings(
      toggleDegree(startDegreeQuiz(fixed(0.2)), 6),
      { keyRotation: 10, cadence: "key-change", resolution: false },
    );
    state = answerRight(state);
    const restored = fromSavedDegrees(
      JSON.parse(JSON.stringify(toSavedDegrees(state))),
      fixed(0.7),
    );
    expect(restored?.settings).toEqual(state.settings);
    expect(restored?.tally).toEqual(state.tally);
    expect(restored?.lastResult).toBeNull();
  });

  it("isn't fooled by another save, or none", () => {
    expect(fromSavedDegrees(undefined)).toBeNull();
    expect(fromSavedDegrees({ version: 2 })).toBeNull();
    expect(fromSavedDegrees("hello")).toBeNull();
  });

  it("falls back to defaults for broken parts", () => {
    const restored = fromSavedDegrees({
      version: 1,
      settings: {
        degrees: [3, "x", 9],
        keyRotation: 7,
        cadence: "sometimes",
        resolution: "yes",
      },
      tally: { 1: { answered: 4, correct: 9 }, 2: { answered: -1 }, 9: {} },
    });
    expect(restored?.settings).toEqual(DEFAULT_SETTINGS);
    expect(restored?.tally[1]).toEqual({ answered: 4, correct: 4 });
    expect(restored?.tally[2]).toEqual({ answered: 0, correct: 0 });
  });
});
