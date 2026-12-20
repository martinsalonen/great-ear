import { describe, expect, it } from "vitest";
import {
  DEFAULT_KEY,
  DIRECTIONS,
  SCALE_INTERVALS,
  TONICS,
  intervalQuestion,
  rootNote,
  type IntervalName,
  type IntervalQuestion,
  type Scale,
  type Way,
} from "./intervals";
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
  setProgressive,
  startQuiz,
  toggleInterval,
  totals,
  type QuizState,
} from "./quiz";

const fixed = (value: number) => () => value;

/**
 * `count` numbers spread evenly over [0, 1), each in the middle of its
 * share. Picking once with each of them gives every choice as many picks as
 * its share of the odds, whichever number gives which choice (#192). This
 * assumes a pick turns one number into one choice, by cutting [0, 1) into a
 * slice per choice; a picker that drew again on a repeat would loop forever
 * on the fixed number.
 */
function evenly(count: number): number[] {
  return Array.from({ length: count }, (_, i) => (i + 0.5) / count);
}

/** What `pick` gives once with each of `count` evenly spread numbers. */
function pickEvenly<T>(count: number, pick: (random: () => number) => T): T[] {
  return evenly(count).map((value) => pick(fixed(value)));
}

/**
 * What `pick` gives with every pair of `count` evenly spread numbers: the
 * first for its first draw, the second for every draw after that. Whichever
 * of two draws decides what, each sees `count` evenly spread numbers. How
 * many numbers a question draws isn't checked: nobody can hear it.
 */
function pickEvenlyTwice<T>(
  count: number,
  pick: (random: () => number) => T,
): T[] {
  return evenly(count).flatMap((first) =>
    evenly(count).map((then) => {
      let drawn = false;
      return pick(() => {
        if (drawn) return then;
        drawn = true;
        return first;
      });
    }),
  );
}

/** Checks that `picked` holds each of `expected` equally often, and nothing else. */
function expectEven<T>(picked: readonly T[], expected: readonly T[]): void {
  const counts = new Map<T, number>();
  for (const item of picked) counts.set(item, (counts.get(item) ?? 0) + 1);
  expect(new Set(counts.keys())).toEqual(new Set(expected));
  expect(new Set(counts.values()).size).toBe(1);
}

/** The names of a group's intervals. */
const names = (scale: Scale) => SCALE_INTERVALS[scale].map(({ name }) => name);

/**
 * The quiz, now asking `interval` from its key's root, in `direction` (by
 * default the way it was asking). Tests about answering, counting and
 * settings set their question this way, so they don't depend on which
 * random number gives which interval (#192).
 */
function asking(
  state: QuizState,
  interval: IntervalName,
  direction: Way = state.question.direction,
): QuizState {
  return {
    ...state,
    question: intervalQuestion(rootNote(state.key), interval, direction, true),
  };
}

/**
 * Checks that `question` asks one of the group's intervals from `root`, in
 * `direction`, with its notes named plainly, as the quiz names them.
 */
function expectQuestion(
  question: IntervalQuestion,
  root: string,
  direction: Way,
  scale: Scale = "major",
): void {
  expect(names(scale)).toContain(question.interval);
  expect(question).toEqual(
    intervalQuestion(root, question.interval, direction, true),
  );
}

describe("startQuiz", () => {
  it("starts with a question, an empty tally and no answer", () => {
    const state = startQuiz(fixed(0));
    expect(state.mode).toBe("ascending");
    expectQuestion(state.question, "C4", "ascending");
    expect(state.tally).toEqual(emptyTally());
    expect(state.lastResult).toBeNull();
    expect(totals(state.tally)).toEqual({ answered: 0, correct: 0 });
  });
});

describe("answerQuestion", () => {
  it("counts a right answer for the interval that was asked", () => {
    const state = answerQuestion(asking(startQuiz(fixed(0)), "3M"), "3M");
    expect(state.lastResult).toEqual({ chosen: "3M", correct: true });
    expect(state.tally.ascending["3M"]).toEqual({ answered: 1, correct: 1 });
    expect(totals(state.tally)).toEqual({ answered: 1, correct: 1 });
  });

  it("counts a wrong answer against the interval that was asked", () => {
    const state = answerQuestion(asking(startQuiz(fixed(0)), "3M"), "5P");
    expect(state.lastResult).toEqual({ chosen: "5P", correct: false });
    expect(state.tally.ascending["3M"]).toEqual({ answered: 1, correct: 0 });
    expect(state.tally.ascending["5P"]).toEqual({ answered: 0, correct: 0 });
  });

  it("ignores a second answer to the same question", () => {
    const once = answerQuestion(asking(startQuiz(fixed(0)), "3M"), "5P");
    const twice = answerQuestion(once, "3M");
    expect(twice).toBe(once);
    expect(totals(twice.tally)).toEqual({ answered: 1, correct: 0 });
  });

  it("leaves the previous state unchanged", () => {
    const start = asking(startQuiz(fixed(0)), "3M");
    answerQuestion(start, "3M");
    expect(start.lastResult).toBeNull();
    expect(start.tally.ascending["3M"]).toEqual({ answered: 0, correct: 0 });
  });
});

describe("nextQuestion", () => {
  it("asks a different interval and clears the answer, keeping the tally", () => {
    const answered = answerQuestion(asking(startQuiz(fixed(0)), "3M"), "3M");
    const next = nextQuestion(answered, fixed(0));
    expectQuestion(next.question, "C4", "ascending");
    expect(next.question.interval).not.toBe("3M");
    expect(next.lastResult).toBeNull();
    expect(next.tally).toEqual(answered.tally);
  });

  it("never repeats the interval just asked", () => {
    // Each of the other six is as likely as before.
    for (const name of names("major")) {
      const start = asking(startQuiz(fixed(0)), name);
      expectEven(
        pickEvenly(
          60,
          (random) => nextQuestion(start, random).question.interval,
        ),
        names("major").filter((other) => other !== name),
      );
    }
  });
});

describe("intervalAccuracy", () => {
  it("is a whole percentage per interval, and 0 before any answer", () => {
    let state = asking(startQuiz(fixed(0)), "3M");
    expect(intervalAccuracy(state.tally.ascending, "3M")).toBe(0);

    state = answerQuestion(state, "3M"); // right
    state = asking(nextQuestion(state, fixed(0)), "2M");
    state = answerQuestion(state, "2M"); // right
    state = asking(nextQuestion(state, fixed(0)), "3M");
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
    const state = startQuiz(fixed(0), "descending");
    expect(state.mode).toBe("descending");
    expectQuestion(state.question, "C4", "descending");
  });

  it("counts descending answers apart from ascending ones", () => {
    const state = answerQuestion(
      asking(startQuiz(fixed(0), "descending"), "3M"),
      "3M",
    );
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
  it("asks every interval both ways, each way half the time", () => {
    const asked = pickEvenlyTwice(
      14,
      (random) => startQuiz(random, "both").question,
    );
    for (const question of asked) {
      expectQuestion(question, "C4", question.direction);
    }
    expectEven(
      asked.map(({ direction, interval }) => `${direction} ${interval}`),
      DIRECTIONS.flatMap((direction) =>
        names("major").map((name) => `${direction} ${name}`),
      ),
    );
  });

  it("never repeats the interval just asked, even in the other direction", () => {
    for (const name of names("major")) {
      const start = asking(startQuiz(fixed(0), "both"), name, "ascending");
      const next = pickEvenlyTwice(
        14,
        (random) => nextQuestion(start, random).question,
      );
      expect(next.map(({ interval }) => interval)).not.toContain(name);
      expect(next.map(({ direction }) => direction)).toContain("descending");
    }
  });

  it("totals both directions together", () => {
    let state = asking(startQuiz(fixed(0), "both"), "2M", "ascending");
    state = answerQuestion(state, "2M"); // right
    state = asking(nextQuestion(state, fixed(0)), "3M", "descending");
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
    const answered = answerQuestion(asking(startQuiz(fixed(0)), "3M"), "3M");
    const both = changeMode(answered, "both");
    expect(both.mode).toBe("both");
    expect(both.question).toBe(answered.question);
    expect(both.lastResult).toBe(answered.lastResult);

    const back = changeMode(both, "ascending");
    expect(back.question).toBe(answered.question);
  });

  it("replaces a question the new mode doesn't ask, keeping the tally", () => {
    const answered = answerQuestion(asking(startQuiz(fixed(0)), "3M"), "3M");
    const changed = changeMode(answered, "descending", fixed(0));
    expect(changed.mode).toBe("descending");
    expectQuestion(changed.question, "C4", "descending");
    expect(changed.lastResult).toBeNull();
    expect(changed.tally).toEqual(answered.tally);
    // Not 3M again: it was just asked.
    expectEven(
      pickEvenly(
        60,
        (random) =>
          changeMode(answered, "descending", random).question.interval,
      ),
      names("major").filter((name) => name !== "3M"),
    );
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
    const state = startQuiz(fixed(0), "ascending", {
      root: "G",
      octave: 3,
    });
    expectQuestion(state.question, "G3", "ascending");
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
      asking(startQuiz(fixed(0), "descending"), "3M"),
      "3M",
    );
    const changed = changeOctave(answered, 2, fixed(0));
    expect(changed.key).toEqual({ root: "C", octave: 2 });
    expect(changed.mode).toBe("descending");
    expectQuestion(changed.question, "C2", "descending");
    expect(changed.lastResult).toBeNull();
    expect(changed.tally).toEqual(answered.tally);
    // Not 3M again: it was just asked.
    expectEven(
      pickEvenly(
        60,
        (random) => changeOctave(answered, 2, random).question.interval,
      ),
      names("major").filter((name) => name !== "3M"),
    );
  });

  it("treats a new octave as a new start", () => {
    const start = startQuiz(fixed(0));
    const lower = changeOctave(start, 3, fixed(0));
    expect(lower.question.root).toBe("C3");
  });

  it("counts an interval the same in every octave", () => {
    let state = asking(startQuiz(fixed(0)), "3M"); // from C4
    state = answerQuestion(state, "3M");
    state = changeOctave(state, 2, fixed(0));
    state = nextQuestion(state, fixed(0));
    expect(state.question.root).toBe("C2");
    state = answerQuestion(asking(state, "3M"), "3M");
    expect(state.tally.ascending["3M"]).toEqual({ answered: 2, correct: 2 });
  });
});

describe("minor", () => {
  it("starts in major unless told otherwise", () => {
    expect(startQuiz(fixed(0)).scale).toBe("major");
    const state = startQuiz(
      fixed(0),
      "ascending",
      { root: "A", octave: 3 },
      "minor",
    );
    expect(state.scale).toBe("minor");
    expectQuestion(state.question, "A3", "ascending", "minor");
  });

  it("counts minor intervals in the tally", () => {
    let state = startQuiz(fixed(0), "descending", DEFAULT_KEY, "minor");
    state = answerQuestion(asking(state, "3m"), "3M"); // wrong: it was 3m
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
      asking(startQuiz(fixed(0), "both", { root: "E", octave: 2 }), "3M"),
      "3M",
    );
    const minor = changeScale(answered, "minor", fixed(0.2));
    expect(minor.scale).toBe("minor");
    expect(minor.key).toEqual({ root: "E", octave: 2 });
    expect(minor.mode).toBe("both");
    expect(minor.lastResult).toBeNull();
    expect(minor.tally).toEqual(answered.tally);
    expect(DIRECTIONS).toContain(minor.question.direction);
    expectQuestion(minor.question, "E2", minor.question.direction, "minor");
    // The interval just asked, 3M, isn't in minor, so all seven minor
    // intervals can come.
    expectEven(
      pickEvenlyTwice(
        14,
        (random) => changeScale(answered, "minor", random).question.interval,
      ),
      names("minor"),
    );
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

  it("changes the root and the octave together, asking from the new key", () => {
    const start = changeRotation(startQuiz(fixed(0)), { root: 1, octave: 1 });
    for (const state of pickEvenly(12, (random) =>
      nextQuestion(start, random),
    )) {
      expect(state.key.root).not.toBe("C");
      expect(state.key.octave).not.toBe(4);
      expect(state.autoChange).toBe("both");
      expectQuestion(state.question, rootNote(state.key), "ascending");
    }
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
    expect(randomKey(fixed(0)).octave).toBe(4);
    expect(randomKey(fixed(0), 2).octave).toBe(2);
    const keys = pickEvenly(120, (random) => randomKey(random, 3));
    expect(new Set(keys.map(({ octave }) => octave))).toEqual(new Set([3]));
    expectEven(
      keys.map(({ root }) => root),
      TONICS,
    );
    // Values at either end of [0, 1) still give one of the 12.
    for (const value of [0, 0.999999, 1 - 2 ** -53]) {
      expect(randomKey(fixed(value), 2)).toEqual({
        root: expect.toBeOneOf([...TONICS]),
        octave: 2,
      });
    }
  });

  it("asks the chosen group's intervals", () => {
    expectEven(
      pickEvenly(
        60,
        (random) =>
          startQuiz(random, "ascending", DEFAULT_KEY, "blues").question
            .interval,
      ),
      names("blues"),
    );
    const blues = startQuiz(fixed(0), "ascending", DEFAULT_KEY, "blues");
    const chromatic = changeScale(blues, "chromatic", fixed(0));
    expect(chromatic.scale).toBe("chromatic");
    // Any of Chromatic's, but not the one just asked.
    const fromChromatic = names("chromatic").filter(
      (name) => name !== blues.question.interval,
    );
    const changed = pickEvenly(
      110,
      (random) => changeScale(blues, "chromatic", random).question,
    );
    for (const question of changed) {
      expectQuestion(question, "C4", "ascending", "chromatic");
    }
    expectEven(
      changed.map(({ interval }) => interval),
      fromChromatic,
    );
    expectEven(
      pickEvenly(
        110,
        (random) => nextQuestion(chromatic, random).question.interval,
      ),
      names("chromatic").filter((name) => name !== chromatic.question.interval),
    );
  });

  it("spells notes plainly, as there's no key", () => {
    // F♯ up a major 7th: E♯ in a key, F here.
    const asked = pickEvenly(
      7,
      (random) =>
        startQuiz(random, "ascending", { root: "F#", octave: 3 }, "major")
          .question,
    );
    expect(asked).toContainEqual(
      expect.objectContaining({ interval: "7M", top: "F4" }),
    );
  });

  it("picks new roots from the 12 plain notes, whatever the group", () => {
    let state = startQuiz(fixed(0), "ascending", DEFAULT_KEY, "minor");
    state = changeRotation(state, { root: 1 });
    // Each of the other 11, named as TONICS names them: D♭, never C♯.
    expectEven(
      pickEvenly(110, (random) => advance(state, 1, random).key.root),
      TONICS.filter((tonic) => tonic !== "C"),
    );
  });
});

describe("harmonic intervals", () => {
  it("are melodic unless asked for", () => {
    expect(startQuiz(fixed(0)).sound).toBe("melodic");
  });

  it("play both notes together, with no direction", () => {
    const asked = pickEvenly(
      70,
      (random) =>
        startQuiz(random, "ascending", DEFAULT_KEY, "major", "harmonic")
          .question,
    );
    for (const question of asked) {
      expectQuestion(question, "C4", "harmonic");
    }
    // Every interval, equally often, as melodic questions are asked.
    expectEven(
      asked.map(({ interval }) => interval),
      names("major"),
    );
    const state = startQuiz(
      fixed(0),
      "ascending",
      DEFAULT_KEY,
      "major",
      "harmonic",
    );
    expect(nextQuestion(state, fixed(0)).question.direction).toBe("harmonic");
  });

  it("are counted apart from ascending and descending", () => {
    const state = startQuiz(fixed(0), "both", DEFAULT_KEY, "major", "harmonic");
    const answered = answerQuestion(asking(state, "3M"), "3M");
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

describe("9ths in free melodic practice (#4)", () => {
  it("can mix 2nds and 9ths, or ask just 9ths in either direction", () => {
    const chromatic = startQuiz(fixed(0), "both", DEFAULT_KEY, "chromatic");
    const mixed = changeIntervals(chromatic, ["2m", "2M", "9m", "9M"]);
    expect(mixed.chosen).toEqual(["2m", "2M", "9m", "9M"]);
    const ninths = changeIntervals(mixed, ["9m", "9M"], fixed(0));
    expect(ninths.question).toEqual({
      root: "C4",
      top: "Db5",
      interval: "9m",
      direction: "ascending",
    });
    expect(toggleInterval(ninths, "9m")).toBe(ninths);
    const answered = answerQuestion(ninths, "9m");
    expect(answered.tally.ascending["9m"]).toEqual({ answered: 1, correct: 1 });
    const down = nextQuestion(answered, fixed(0.99));
    expect(down.question).toEqual({
      root: "C4",
      top: "D5",
      interval: "9M",
      direction: "descending",
    });
    expect(answerQuestion(down, "2M").tally.descending["9M"]).toEqual({
      answered: 1,
      correct: 0,
    });
  });

  it("keeps choices with as many answers as the original scale", () => {
    const quiz = toggleInterval(startQuiz(), "9M");
    const swapped = toggleInterval(quiz, "8P");
    expect(swapped.chosen).toEqual(["2M", "3M", "4P", "5P", "6M", "7M", "9M"]);
    expect(toggleInterval(quiz, "9M").chosen).toBeNull();
  });

  it("carries a whole scale plus a 9th to the whole new scale", () => {
    const major = toggleInterval(startQuiz(), "9M");
    const chromatic = changeScale(major, "chromatic");
    expect(chromatic.chosen).toEqual([
      ...SCALE_INTERVALS.chromatic.map((i) => i.name),
      "9M",
    ]);
    expect(changeScale(chromatic, "major").chosen).toEqual(major.chosen);
  });

  it("drops 9ths for harmonic practice and when resuming the course", () => {
    const ninths = changeIntervals(startQuiz(), ["9m", "9M"]);
    const harmonic = changeSound(ninths, "harmonic", fixed(0.99));
    expect(harmonic.chosen).toBeNull();
    expect(harmonic.question.interval).toBe("8P");
    expect(toggleInterval(harmonic, "9M")).toBe(harmonic);
    const mixed = changeIntervals(ninths, ["2M", "5P", "9m"]);
    expect(changeSound(mixed, "harmonic").chosen).toEqual(["2M", "5P"]);
    const course = setProgressive(ninths, true);
    expect(course.chosen).toEqual(["5P", "8P"]);
    expect(course.chosen).toContain(course.question.interval);
  });
});

describe("choosing intervals", () => {
  /** Major with only the 4th and 5th on, asking the 4th. */
  const fourthAndFifth = () =>
    asking(changeIntervals(startQuiz(fixed(0)), ["4P", "5P"], fixed(0)), "4P");

  it("asks the whole group at first", () => {
    const state = startQuiz();
    expect(state.chosen).toBeNull();
    expect(askedIntervals(state.scale, state.chosen)).toBe(
      SCALE_INTERVALS.major,
    );
  });

  it("turns an interval off and on again", () => {
    let state = startQuiz(fixed(0));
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
    const state = fourthAndFifth();
    expectEven(
      pickEvenly(20, (random) => nextQuestion(state, random).question.interval),
      ["4P", "5P"],
    );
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
    expectEven(
      pickEvenly(
        20,
        (random) =>
          changeIntervals(answered, ["5P", "8P"], random).question.interval,
      ),
      ["5P", "8P"],
    );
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
