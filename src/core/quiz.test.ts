import { describe, expect, it } from "vitest";
import { DEFAULT_KEY } from "./intervals";
import {
  answerQuestion,
  changeKey,
  changeMode,
  changeScale,
  emptyTally,
  intervalAccuracy,
  nextQuestion,
  startQuiz,
  totals,
} from "./quiz";

const fixed = (value: number) => () => value;

/** Returns the given values in turn, one per call. */
const sequence = (...values: number[]) => {
  let i = 0;
  return () => {
    const value = values[i++];
    if (value === undefined) throw new Error("sequence ran out");
    return value;
  };
};

describe("startQuiz", () => {
  it("starts with a question, an empty tally and no answer", () => {
    const state = startQuiz(fixed(1 / 7)); // 3M
    expect(state.mode).toBe("ascending");
    expect(state.question).toEqual({
      root: "C4",
      top: "E4",
      interval: "3M",
      direction: "ascending",
    });
    expect(state.tally).toEqual(emptyTally());
    expect(state.lastResult).toBeNull();
    expect(totals(state.tally)).toEqual({ answered: 0, correct: 0 });
  });
});

describe("answerQuestion", () => {
  it("counts a right answer for the interval that was asked", () => {
    const state = answerQuestion(startQuiz(fixed(1 / 7)), "3M");
    expect(state.lastResult).toEqual({ chosen: "3M", correct: true });
    expect(state.tally.ascending["3M"]).toEqual({ answered: 1, correct: 1 });
    expect(totals(state.tally)).toEqual({ answered: 1, correct: 1 });
  });

  it("counts a wrong answer against the interval that was asked", () => {
    const state = answerQuestion(startQuiz(fixed(1 / 7)), "5P");
    expect(state.lastResult).toEqual({ chosen: "5P", correct: false });
    expect(state.tally.ascending["3M"]).toEqual({ answered: 1, correct: 0 });
    expect(state.tally.ascending["5P"]).toEqual({ answered: 0, correct: 0 });
  });

  it("ignores a second answer to the same question", () => {
    const once = answerQuestion(startQuiz(fixed(1 / 7)), "5P");
    const twice = answerQuestion(once, "3M");
    expect(twice).toBe(once);
    expect(totals(twice.tally)).toEqual({ answered: 1, correct: 0 });
  });

  it("leaves the previous state unchanged", () => {
    const start = startQuiz(fixed(1 / 7));
    answerQuestion(start, "3M");
    expect(start.lastResult).toBeNull();
    expect(start.tally.ascending["3M"]).toEqual({ answered: 0, correct: 0 });
  });
});

describe("nextQuestion", () => {
  it("asks a different interval and clears the answer, keeping the tally", () => {
    const answered = answerQuestion(startQuiz(fixed(1 / 7)), "3M");
    // 0 would pick 2M; with 3M excluded, 2M is still the first choice.
    const next = nextQuestion(answered, fixed(0));
    expect(next.question.interval).toBe("2M");
    expect(next.lastResult).toBeNull();
    expect(next.tally).toEqual(answered.tally);
  });

  it("never repeats the interval just asked", () => {
    const start = startQuiz(fixed(0)); // 2M
    expect(nextQuestion(start, fixed(0)).question.interval).not.toBe("2M");
  });
});

describe("intervalAccuracy", () => {
  it("is a whole percentage per interval, and 0 before any answer", () => {
    let state = startQuiz(fixed(1 / 7)); // 3M
    expect(intervalAccuracy(state.tally.ascending, "3M")).toBe(0);

    state = answerQuestion(state, "3M"); // right
    state = nextQuestion(state, fixed(0)); // 2M
    state = answerQuestion(state, "2M"); // right
    state = nextQuestion(state, fixed(0)); // 3M (2M excluded)
    expect(state.question.interval).toBe("3M");
    state = answerQuestion(state, "4P"); // wrong

    expect(state.tally.ascending["3M"]).toEqual({ answered: 2, correct: 1 });
    expect(intervalAccuracy(state.tally.ascending, "3M")).toBe(50);
    expect(intervalAccuracy(state.tally.ascending, "2M")).toBe(100);
    expect(intervalAccuracy(state.tally.ascending, "8P")).toBe(0);
    expect(totals(state.tally)).toEqual({ answered: 3, correct: 2 });
  });
});

describe("descending questions", () => {
  it("starts in the mode it's given", () => {
    const state = startQuiz(fixed(1 / 7), "descending");
    expect(state.mode).toBe("descending");
    expect(state.question).toEqual({
      root: "C4",
      top: "E4",
      interval: "3M",
      direction: "descending",
    });
  });

  it("counts descending answers apart from ascending ones", () => {
    const state = answerQuestion(startQuiz(fixed(1 / 7), "descending"), "3M");
    expect(state.tally.descending["3M"]).toEqual({ answered: 1, correct: 1 });
    expect(state.tally.ascending["3M"]).toEqual({ answered: 0, correct: 0 });
    expect(intervalAccuracy(state.tally.descending, "3M")).toBe(100);
    expect(intervalAccuracy(state.tally.ascending, "3M")).toBe(0);
  });

  it("keeps asking in the chosen direction", () => {
    let state = startQuiz(fixed(0), "descending");
    for (let i = 0; i < 5; i++) {
      state = nextQuestion(state, fixed(i / 5));
      expect(state.question.direction).toBe("descending");
    }
  });
});

describe("both directions", () => {
  it("picks the direction first, then the interval", () => {
    // 0.2 → ascending, then 1/7 → 3M.
    expect(startQuiz(sequence(0.2, 1 / 7), "both").question).toMatchObject({
      interval: "3M",
      direction: "ascending",
    });
    // 0.7 → descending, then 0 → 2M.
    expect(startQuiz(sequence(0.7, 0), "both").question).toMatchObject({
      interval: "2M",
      direction: "descending",
    });
  });

  it("never repeats the interval just asked, even in the other direction", () => {
    const start = startQuiz(sequence(0.2, 0), "both"); // 2M ascending
    const next = nextQuestion(start, sequence(0.7, 0));
    expect(next.question).toMatchObject({
      interval: "3M",
      direction: "descending",
    });
  });

  it("totals both directions together", () => {
    let state = startQuiz(sequence(0.2, 0), "both"); // 2M ascending
    state = answerQuestion(state, "2M"); // right
    state = nextQuestion(state, sequence(0.7, 0)); // 3M descending
    state = answerQuestion(state, "4P"); // wrong
    expect(state.tally.ascending["2M"]).toEqual({ answered: 1, correct: 1 });
    expect(state.tally.descending["3M"]).toEqual({ answered: 1, correct: 0 });
    expect(totals(state.tally)).toEqual({ answered: 2, correct: 1 });
  });
});

describe("changeMode", () => {
  it("returns the same state when the mode doesn't change", () => {
    const start = startQuiz(fixed(0));
    expect(changeMode(start, "ascending")).toBe(start);
  });

  it("keeps the question when the new mode still asks its direction", () => {
    const answered = answerQuestion(startQuiz(fixed(1 / 7)), "3M");
    const both = changeMode(answered, "both");
    expect(both.mode).toBe("both");
    expect(both.question).toBe(answered.question);
    expect(both.lastResult).toBe(answered.lastResult);

    const back = changeMode(both, "ascending");
    expect(back.question).toBe(answered.question);
  });

  it("replaces a question the new mode doesn't ask, keeping the tally", () => {
    const answered = answerQuestion(startQuiz(fixed(1 / 7)), "3M");
    const changed = changeMode(answered, "descending", fixed(0));
    expect(changed.mode).toBe("descending");
    // 3M was just asked, so the first choice is 2M.
    expect(changed.question).toEqual({
      root: "C4",
      top: "D4",
      interval: "2M",
      direction: "descending",
    });
    expect(changed.lastResult).toBeNull();
    expect(changed.tally).toEqual(answered.tally);
  });

  it("leaves the previous state unchanged", () => {
    const start = startQuiz(fixed(0));
    changeMode(start, "descending", fixed(0));
    expect(start.mode).toBe("ascending");
    expect(start.question.direction).toBe("ascending");
  });
});

describe("keys", () => {
  it("starts in C major from middle C unless told otherwise", () => {
    expect(startQuiz(fixed(0)).key).toEqual({ tonic: "C", octave: 4 });
    const state = startQuiz(fixed(1 / 7), "ascending", {
      tonic: "G",
      octave: 3,
    });
    expect(state.question).toEqual({
      root: "G3",
      top: "B3",
      interval: "3M",
      direction: "ascending",
    });
  });

  it("keeps asking in the chosen key", () => {
    let state = startQuiz(fixed(0), "both", { tonic: "Eb", octave: 2 });
    for (let i = 0; i < 6; i++) {
      state = nextQuestion(state, fixed(i / 6));
      expect(state.question.root).toBe("Eb2");
    }
  });
});

describe("changeKey", () => {
  it("returns the same state when the key doesn't change", () => {
    const start = startQuiz(fixed(0));
    expect(changeKey(start, { tonic: "C", octave: 4 })).toBe(start);
  });

  it("replaces even an answered question, keeping the tally and mode", () => {
    const answered = answerQuestion(
      startQuiz(fixed(1 / 7), "descending"),
      "3M",
    );
    const changed = changeKey(answered, { tonic: "A", octave: 2 }, fixed(0));
    expect(changed.key).toEqual({ tonic: "A", octave: 2 });
    expect(changed.mode).toBe("descending");
    // 3M was just asked, so the first choice is 2M.
    expect(changed.question).toEqual({
      root: "A2",
      top: "B2",
      interval: "2M",
      direction: "descending",
    });
    expect(changed.lastResult).toBeNull();
    expect(changed.tally).toEqual(answered.tally);
  });

  it("treats a new octave as a new key", () => {
    const start = startQuiz(fixed(0));
    const lower = changeKey(start, { tonic: "C", octave: 3 }, fixed(0));
    expect(lower.question.root).toBe("C3");
  });

  it("counts an interval the same in every key", () => {
    let state = startQuiz(fixed(1 / 7)); // 3M from C4
    state = answerQuestion(state, "3M");
    state = changeKey(state, { tonic: "F#", octave: 2 }, fixed(0)); // 2M
    state = nextQuestion(state, fixed(0)); // 3M from F#2
    expect(state.question).toMatchObject({ root: "F#2", interval: "3M" });
    state = answerQuestion(state, "3M");
    expect(state.tally.ascending["3M"]).toEqual({ answered: 2, correct: 2 });
  });
});

describe("minor", () => {
  it("starts in major unless told otherwise", () => {
    expect(startQuiz(fixed(0)).scale).toBe("major");
    const state = startQuiz(
      fixed(1 / 7),
      "ascending",
      { tonic: "A", octave: 3 },
      "minor",
    );
    expect(state.scale).toBe("minor");
    expect(state.question).toEqual({
      root: "A3",
      top: "C4",
      interval: "3m",
      direction: "ascending",
    });
  });

  it("spells a starting tonic for the scale", () => {
    const state = startQuiz(
      fixed(0),
      "ascending",
      { tonic: "Db", octave: 4 },
      "minor",
    );
    expect(state.key.tonic).toBe("C#");
    expect(state.question.root).toBe("C#4");
  });

  it("counts minor intervals in the tally", () => {
    let state = startQuiz(fixed(1 / 7), "descending", DEFAULT_KEY, "minor");
    state = answerQuestion(state, "3M"); // wrong: it was 3m
    expect(state.tally.descending["3m"]).toEqual({ answered: 1, correct: 0 });
    expect(state.tally.descending["3M"]).toEqual({ answered: 0, correct: 0 });
    expect(totals(state.tally)).toEqual({ answered: 1, correct: 0 });
  });
});

describe("changeScale", () => {
  it("returns the same state when the scale doesn't change", () => {
    const start = startQuiz(fixed(0));
    expect(changeScale(start, "major")).toBe(start);
  });

  it("replaces the question, keeping the key, mode and tally", () => {
    const answered = answerQuestion(
      startQuiz(fixed(1 / 7), "both", { tonic: "E", octave: 2 }),
      "3M",
    );
    const minor = changeScale(answered, "minor", fixed(0.2));
    expect(minor.scale).toBe("minor");
    expect(minor.key).toEqual({ tonic: "E", octave: 2 });
    expect(minor.mode).toBe("both");
    expect(minor.lastResult).toBeNull();
    expect(minor.tally).toEqual(answered.tally);
    // 0.2 picks ascending. The interval just asked, 3M, isn't in minor, so
    // all seven minor intervals are choices, and 0.2 picks the second: 3m.
    expect(minor.question).toEqual({
      root: "E2",
      top: "G2",
      interval: "3m",
      direction: "ascending",
    });
  });

  it("respells the tonic for the scale, both ways", () => {
    const dFlat = startQuiz(fixed(0), "ascending", { tonic: "Db", octave: 3 });
    const cSharp = changeScale(dFlat, "minor", fixed(0));
    expect(cSharp.key).toEqual({ tonic: "C#", octave: 3 });
    expect(cSharp.question.root).toBe("C#3");
    expect(changeScale(cSharp, "major", fixed(0)).key.tonic).toBe("Db");
  });
});

describe("changeKey in minor", () => {
  it("respells a major-key tonic for the minor scale", () => {
    const minor = startQuiz(fixed(0), "ascending", DEFAULT_KEY, "minor");
    const changed = changeKey(minor, { tonic: "Ab", octave: 2 }, fixed(0));
    expect(changed.key).toEqual({ tonic: "G#", octave: 2 });
    // Already G# minor: nothing to change.
    expect(changeKey(changed, { tonic: "Ab", octave: 2 })).toBe(changed);
  });
});
