import { describe, expect, it } from "vitest";
import { DEFAULT_KEY, SCALE_INTERVALS } from "./intervals";
import {
  answerQuestion,
  askedIntervals,
  changeMode,
  changeOctave,
  changeRotation,
  changeScale,
  changeIntervals,
  changeSound,
  emptyTally,
  intervalAccuracy,
  nextQuestion,
  randomKey,
  startQuiz,
  toggleInterval,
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
    expect(startQuiz(fixed(0)).key).toEqual({ root: "C", octave: 4 });
    const state = startQuiz(fixed(1 / 7), "ascending", {
      root: "G",
      octave: 3,
    });
    expect(state.question).toEqual({
      root: "G3",
      top: "B3",
      interval: "3M",
      direction: "ascending",
    });
  });

  it("keeps asking from the same root by default", () => {
    let state = startQuiz(fixed(0), "both", { root: "Eb", octave: 2 });
    for (let i = 0; i < 6; i++) {
      state = nextQuestion(state, fixed(i / 6));
      expect(state.question.root).toBe("Eb2");
    }
  });
});

describe("changeOctave", () => {
  it("returns the same state when the octave doesn't change", () => {
    const start = startQuiz(fixed(0));
    expect(changeOctave(start, 4)).toBe(start);
  });

  it("replaces even an answered question, keeping the root, tally and mode", () => {
    const answered = answerQuestion(
      startQuiz(fixed(1 / 7), "descending"),
      "3M",
    );
    const changed = changeOctave(answered, 2, fixed(0));
    expect(changed.key).toEqual({ root: "C", octave: 2 });
    expect(changed.mode).toBe("descending");
    // 3M was just asked, so the first choice is 2M.
    expect(changed.question).toEqual({
      root: "C2",
      top: "D2",
      interval: "2M",
      direction: "descending",
    });
    expect(changed.lastResult).toBeNull();
    expect(changed.tally).toEqual(answered.tally);
  });

  it("treats a new octave as a new start", () => {
    const start = startQuiz(fixed(0));
    const lower = changeOctave(start, 3, fixed(0));
    expect(lower.question.root).toBe("C3");
  });

  it("counts an interval the same in every octave", () => {
    let state = startQuiz(fixed(1 / 7)); // 3M from C4
    state = answerQuestion(state, "3M");
    state = changeOctave(state, 2, fixed(0)); // 2M
    state = nextQuestion(state, fixed(0)); // 3M from C2
    expect(state.question).toMatchObject({ root: "C2", interval: "3M" });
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
      { root: "A", octave: 3 },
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

  it("replaces the question, keeping the root, mode and tally", () => {
    const answered = answerQuestion(
      startQuiz(fixed(1 / 7), "both", { root: "E", octave: 2 }),
      "3M",
    );
    const minor = changeScale(answered, "minor", fixed(0.2));
    expect(minor.scale).toBe("minor");
    expect(minor.key).toEqual({ root: "E", octave: 2 });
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
});

/** Answers the current question and moves on, `count` times. */
function advance(
  state: ReturnType<typeof startQuiz>,
  count: number,
  random: () => number = fixed(0),
) {
  let next = state;
  for (let i = 0; i < count; i++) {
    next = nextQuestion(answerQuestion(next, next.question.interval), random);
  }
  return next;
}

describe("automatic root and octave changes", () => {
  it("are off by default: the root and octave stay", () => {
    const start = startQuiz(fixed(0));
    expect(start.rotation).toEqual({ root: "manual", octave: "manual" });
    expect(start.autoChange).toBeNull();
    const later = advance(start, 30);
    expect(later.key).toEqual({ root: "C", octave: 4 });
    expect(later.autoChange).toBeNull();
  });

  it("can change the root with every question, keeping octave and scale", () => {
    let state = changeRotation(startQuiz(fixed(0)), { root: 1 });
    for (let i = 0; i < 5; i++) {
      const before = state.key;
      state = advance(state, 1, fixed(i / 5));
      expect(state.key.root).not.toBe(before.root);
      expect(state.key.octave).toBe(4);
      expect(state.scale).toBe("major");
      expect(state.autoChange).toBe("root");
      expect(state.question.root).toBe(`${state.key.root}4`);
    }
  });

  it("changes the root after every 5 questions", () => {
    let state = changeRotation(startQuiz(fixed(0)), { root: 5 });
    state = advance(state, 4); // questions 2 to 5, still from C
    expect(state.key.root).toBe("C");
    expect(state.askedInRoot).toBe(5);
    state = advance(state, 1); // question 6, from a new root
    expect(state.key.root).not.toBe("C");
    expect(state.autoChange).toBe("root");
    expect(state.askedInRoot).toBe(1);
    state = advance(state, 1); // the announcement is for one question only
    expect(state.autoChange).toBeNull();
  });

  it("picks the new root, then the octave, then the question", () => {
    // 0 → the first other root (Db), 0.5 → the second other octave (3,
    // from 2 and 3 once 4 is left out), then ascending and 2M.
    let state = changeRotation(startQuiz(fixed(1 / 7)), { root: 1, octave: 1 });
    state = nextQuestion(state, sequence(0, 0.5, 0));
    expect(state.key).toEqual({ root: "Db", octave: 3 });
    expect(state.autoChange).toBe("both");
    expect(state.question).toEqual({
      root: "Db3",
      top: "Eb3",
      interval: "2M",
      direction: "ascending",
    });
  });

  it("changes only the octave when only the octave is set to change", () => {
    let state = changeRotation(startQuiz(fixed(0)), { octave: 10 });
    state = advance(state, 9);
    expect(state.key.octave).toBe(4);
    state = advance(state, 1);
    expect(state.key).toMatchObject({ root: "C" });
    expect(state.key.octave).not.toBe(4);
    expect(state.autoChange).toBe("octave");
  });

  it("starts counting again when you pick an octave yourself", () => {
    let state = changeRotation(startQuiz(fixed(0)), { root: 5, octave: 5 });
    state = advance(state, 3);
    expect(state.askedInOctave).toBe(4);
    state = changeOctave(state, 3, fixed(0));
    expect(state.askedInOctave).toBe(1);
    expect(state.askedInRoot).toBe(4); // the root didn't change
    state = advance(state, 4);
    expect(state.key.octave).toBe(3);
  });

  it("starts counting again when the setting changes", () => {
    let state = changeRotation(startQuiz(fixed(0)), { root: 5 });
    state = advance(state, 3);
    const changed = changeRotation(state, { root: 10 });
    expect(changed.rotation).toEqual({ root: 10, octave: "manual" });
    expect(changed.askedInRoot).toBe(1);
    expect(changed.askedInOctave).toBe(state.askedInOctave);
    expect(changed.question).toBe(state.question);
    expect(changeRotation(changed, { root: 10 })).toBe(changed);
  });

  it("clears the announcement when you change a setting yourself", () => {
    let state = changeRotation(startQuiz(fixed(0)), { root: 1 });
    state = advance(state, 1);
    expect(state.autoChange).toBe("root");
    expect(changeOctave(state, 2).autoChange).toBeNull();
    expect(changeScale(state, "minor").autoChange).toBeNull();
  });
});

describe("roots and scale groups", () => {
  it("picks a random first root, from all 12, in the given octave", () => {
    expect(randomKey(fixed(0))).toEqual({ root: "C", octave: 4 });
    expect(randomKey(fixed(0.999999), 2)).toEqual({ root: "B", octave: 2 });
    expect(randomKey(fixed(6 / 12), 3)).toEqual({ root: "F#", octave: 3 });
  });

  it("asks the chosen group's intervals", () => {
    const blues = startQuiz(fixed(0), "ascending", DEFAULT_KEY, "blues");
    expect(blues.question.interval).toBe("3m");
    const chromatic = changeScale(blues, "chromatic", fixed(0));
    expect(chromatic.scale).toBe("chromatic");
    expect(chromatic.question).toMatchObject({ interval: "2m", top: "Db4" });
    expect(nextQuestion(chromatic, fixed(0)).question.interval).toBe("2M");
  });

  it("spells notes plainly, as there's no key", () => {
    // F♯ up a major 7th: E♯ in a key, F here.
    const state = startQuiz(
      fixed(5 / 7),
      "ascending",
      { root: "F#", octave: 3 },
      "major",
    );
    expect(state.question).toMatchObject({ interval: "7M", top: "F4" });
  });

  it("picks new roots from the 12 plain notes, whatever the group", () => {
    let state = startQuiz(fixed(0), "ascending", DEFAULT_KEY, "minor");
    state = changeRotation(state, { root: 1 });
    // 0 → the first other root: D♭, never C♯.
    expect(advance(state, 1, fixed(0)).key.root).toBe("Db");
  });
});

describe("harmonic intervals", () => {
  it("are melodic unless asked for", () => {
    expect(startQuiz(fixed(0)).sound).toBe("melodic");
  });

  it("play both notes together, with no direction to draw", () => {
    // The only draw is the interval: 1/7 picks 3M.
    const state = startQuiz(
      sequence(1 / 7),
      "ascending",
      DEFAULT_KEY,
      "major",
      "harmonic",
    );
    expect(state.question).toEqual({
      root: "C4",
      top: "E4",
      interval: "3M",
      direction: "harmonic",
    });
    expect(nextQuestion(state, fixed(0)).question.direction).toBe("harmonic");
  });

  it("are counted apart from ascending and descending", () => {
    const state = startQuiz(
      fixed(1 / 7),
      "both",
      DEFAULT_KEY,
      "major",
      "harmonic",
    );
    const answered = answerQuestion(state, "3M");
    expect(answered.tally.harmonic["3M"]).toEqual({ answered: 1, correct: 1 });
    expect(answered.tally.ascending["3M"]).toEqual({ answered: 0, correct: 0 });
    expect(answered.tally.descending["3M"]).toEqual({
      answered: 0,
      correct: 0,
    });
    expect(totals(answered.tally)).toEqual({ answered: 1, correct: 1 });
  });

  it("switch with changeSound, keeping the tally and the direction mode", () => {
    const melodic = answerQuestion(startQuiz(fixed(0), "descending"), "2M");
    const harmonic = changeSound(melodic, "harmonic", fixed(0));
    expect(harmonic.sound).toBe("harmonic");
    expect(harmonic.question.direction).toBe("harmonic");
    expect(harmonic.lastResult).toBeNull();
    expect(harmonic.tally).toBe(melodic.tally);
    expect(harmonic.mode).toBe("descending");
    const back = changeSound(harmonic, "melodic", fixed(0));
    expect(back.question.direction).toBe("descending");
    expect(changeSound(back, "melodic")).toBe(back);
  });

  it("keep the question when the direction mode changes", () => {
    const harmonic = startQuiz(
      fixed(0),
      "ascending",
      DEFAULT_KEY,
      "major",
      "harmonic",
    );
    const changed = changeMode(harmonic, "descending", fixed(0.5));
    expect(changed.mode).toBe("descending");
    expect(changed.question).toBe(harmonic.question);
  });
});

describe("choosing intervals", () => {
  /** Major with only the 4th and 5th on. */
  const fourthAndFifth = () =>
    changeIntervals(startQuiz(fixed(2 / 7)), ["4P", "5P"], fixed(0)); // 4P

  it("asks the whole group at first", () => {
    const state = startQuiz();
    expect(state.chosen).toBeNull();
    expect(askedIntervals(state.scale, state.chosen)).toBe(
      SCALE_INTERVALS.major,
    );
  });

  it("turns an interval off and on again", () => {
    let state = startQuiz(fixed(0)); // 2M
    state = toggleInterval(state, "7M");
    expect(state.chosen).toEqual(["2M", "3M", "4P", "5P", "6M", "8P"]);
    // Back on: the whole group again.
    state = toggleInterval(state, "7M");
    expect(state.chosen).toBeNull();
  });

  it("asks only the chosen intervals", () => {
    let state = fourthAndFifth();
    expect(state.chosen).toEqual(["4P", "5P"]);
    for (let i = 0; i < 20; i++) {
      state = nextQuestion(state, fixed((i % 10) / 10));
      expect(["4P", "5P"]).toContain(state.question.interval);
    }
  });

  it("can ask the same one twice in a row when only two are on", () => {
    // With two, never repeating would make them take turns.
    const state = nextQuestion(fourthAndFifth(), fixed(0));
    expect(state.question.interval).toBe("4P");
  });

  it("keeps at least two on", () => {
    const state = fourthAndFifth();
    expect(toggleInterval(state, "4P")).toBe(state);
    expect(changeIntervals(state, ["5P"])).toBe(state);
    expect(changeIntervals(state, [])).toBe(state);
  });

  it("ignores intervals the group doesn't have", () => {
    const state = fourthAndFifth();
    expect(toggleInterval(state, "4A")).toBe(state);
    expect(changeIntervals(state, ["4P", "5P", "4A"])).toBe(state);
  });

  it("keeps the question if it's still asked, and replaces it if not", () => {
    const state = fourthAndFifth(); // asking 4P
    const answered = answerQuestion(state, "4P");
    const kept = toggleInterval(answered, "8P");
    expect(kept.question).toBe(answered.question);
    expect(kept.lastResult).toBe(answered.lastResult);

    const replaced = changeIntervals(answered, ["5P", "8P"], fixed(0));
    expect(replaced.question.interval).toBe("5P");
    expect(replaced.lastResult).toBeNull();
    // The tally stays.
    expect(totals(replaced.tally)).toEqual({ answered: 1, correct: 1 });
  });

  it("goes back to the whole group with null", () => {
    expect(changeIntervals(fourthAndFifth(), null).chosen).toBeNull();
  });

  it("carries the choice to another group where it can", () => {
    // The 4th and 5th are in minor too.
    expect(changeScale(fourthAndFifth(), "minor", fixed(0)).chosen).toEqual([
      "4P",
      "5P",
    ]);
    // Minor has no major 3rd: only the 5th would be left, so all of minor.
    const thirdAndFifth = changeIntervals(startQuiz(), ["3M", "5P"]);
    expect(changeScale(thirdAndFifth, "minor").chosen).toBeNull();
    // Nothing left out of Major: all 12 of Chromatic.
    expect(changeScale(startQuiz(), "chromatic").chosen).toBeNull();
    // A few of Chromatic: those Blues has too.
    const some = changeIntervals(changeScale(startQuiz(), "chromatic"), [
      "2m",
      "3m",
      "4A",
      "5P",
    ]);
    expect(changeScale(some, "blues").chosen).toEqual(["3m", "4A", "5P"]);
  });
});
