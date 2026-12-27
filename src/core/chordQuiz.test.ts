import { describe, expect, it } from "vitest";
import {
  DEFAULT_CHORD_SETTINGS,
  answerChord,
  changeChordGroup,
  changeChordSettings,
  chordTotals,
  currentChordLevel,
  currentChordStep,
  emptyChordTallies,
  fromSavedChords,
  nextChordQuestion,
  resetChordTally,
  setChordProgressive,
  startChordCourse,
  startChordQuiz,
  stepChordBy,
  toSavedChords,
  toggleChord,
  toggleInversion,
  type ChordQuizState,
} from "./chordQuiz";

function seeded(seed = 161): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 2 ** 32;
    return s / 2 ** 32;
  };
}

function answerRight(state: ChordQuizState): ChordQuizState {
  return answerChord(state, state.question.quality);
}

function runRight(state: ChordQuizState, count: number, random = seeded()) {
  let at = state;
  for (let i = 0; i < count; i++)
    at = nextChordQuestion(answerRight(at), random);
  return at;
}

describe("startChordCourse", () => {
  it("opens the course at Triads step 1, broken, root position", () => {
    const state = startChordCourse(seeded());
    expect(currentChordLevel(state)).toBe("triads");
    expect(state.settings.chosen).toEqual(["M", "m"]);
    expect(state.question.sound).toBe("broken");
    expect(state.question.inversion).toBe(0);
    expect(state.settings.rootRotation).toBe(5);
  });
});

describe("answering", () => {
  it("counts the first answer, per quality and sound", () => {
    const state = startChordQuiz(seeded());
    const once = answerRight(state);
    expect(once.tally.together[state.question.quality]).toEqual({
      answered: 1,
      correct: 1,
    });
    expect(answerChord(once, "aug")).toBe(once);
    expect(chordTotals(once.tally)).toEqual({ answered: 1, correct: 1 });
  });

  it("fits an added Major option below C6 before grading, preserving the question", () => {
    const quiz = startChordQuiz(() => 0, {
      ...DEFAULT_CHORD_SETTINGS,
      chosen: ["m", "dim"],
      octave: 4,
      inversions: [2],
    });
    const state: ChordQuizState = {
      ...quiz,
      question: {
        ...quiz.question,
        root: "A",
        quality: "m",
        inversion: 2,
        shift: 0,
      },
    };
    const expanded = toggleChord(state, "M");
    expect(expanded.question).toEqual({ ...state.question, shift: -1 });
    expect(toggleChord(answerRight(state), "M").question).toEqual(
      state.question,
    );
  });

  it("keeps the root for as long as set", () => {
    let state = changeChordSettings(startChordQuiz(seeded()), {
      rootRotation: 5,
    });
    const root = state.question.root;
    for (let i = 0; i < 4; i++) {
      state = nextChordQuestion(answerRight(state), seeded(i));
      expect(state.question.root).toBe(root);
    }
    state = nextChordQuestion(answerRight(state), seeded());
    expect(state.question.root).not.toBe(root);
  });
});

describe("the chord course", () => {
  it("goes broken, together, inversions, then octaves", () => {
    let state = startChordCourse(seeded());
    // Step 1 needs 5 right on each of major and minor as well as 12 points.
    state = runRight(state, 40);
    expect(currentChordStep(state)?.drill).toBeGreaterThanOrEqual(1);
    state = stepChordBy(startChordCourse(seeded()), 1, seeded());
    expect(state.question.sound).toBe("together");
    state = stepChordBy(stepChordBy(state, 1, seeded()), 1, seeded());
    // All the inversions a triad has.
    expect(state.settings.inversions).toEqual([0, 1, 2]);
    expect(state.settings.octaveRotation).toBe(1);
  });

  it("brings in diminished after step 1, to be introduced", () => {
    let state = startChordCourse(seeded());
    state = {
      ...state,
      progress: {
        triads: { step: 1, drill: 3, points: 11, newest: { M: 5, m: 5 } },
      },
    };
    state = answerRight(state);
    expect(state.introduced).toBe("dim");
    expect(state.settings.chosen).toEqual(["M", "m", "dim"]);
  });

  it("goes on to Sevenths after Triads", () => {
    let state = startChordCourse(seeded());
    state = {
      ...state,
      progress: {
        triads: { step: 3, drill: 3, points: 11, newest: { aug: 5 } },
      },
    };
    state = answerRight(state);
    expect(state.reached).toBe("complete");
    state = nextChordQuestion(state, seeded());
    expect(currentChordLevel(state)).toBe("sevenths");
    // Dominant 7th and minor 7th first, in the answers' order.
    expect(state.settings.chosen).toEqual(["m7", "7"]);
  });

  it("is left by any setting chosen by hand, keeping its place", () => {
    const state = stepChordBy(startChordCourse(seeded()), 1, seeded());
    for (const left of [
      toggleChord(state, "dim"),
      changeChordGroup(state, "sevenths"),
      changeChordSettings(state, { sound: "broken" }),
      changeChordSettings(state, { inversions: [0, 1, 2, 3] }),
      changeChordSettings(state, { rootRotation: 10 }),
    ]) {
      expect(left.progressive).toBe(false);
      expect(left.progress).toEqual(state.progress);
    }
    const back = setChordProgressive(
      changeChordSettings(state, { sound: "broken" }),
      true,
    );
    expect(currentChordStep(back)).toEqual(currentChordStep(state));
  });
});

describe("chord saves", () => {
  it("restore settings, stats, course and recent answers", () => {
    let state = runRight(startChordCourse(seeded()), 10);
    state = answerChord(state, state.question.quality === "M" ? "m" : "M");
    const restored = fromSavedChords(
      JSON.parse(JSON.stringify(toSavedChords(state))),
      seeded(),
    );
    expect(restored?.settings).toEqual(state.settings);
    expect(restored?.tally).toEqual(state.tally);
    expect(restored?.progress).toEqual(state.progress);
    expect(restored?.history).toEqual(state.history);
    expect(restored?.progressive).toBe(true);
  });

  it("fall back for broken parts", () => {
    const restored = fromSavedChords({
      version: 1,
      settings: { group: "ninths", chosen: ["M"], octave: 2, sound: "loud" },
      progress: { triads: { step: 9, drill: 7, points: 40 } },
      history: { together: { M: ["M", "x"], q: ["M"] } },
    });
    expect(restored?.settings).toEqual({
      ...DEFAULT_CHORD_SETTINGS,
    });
    expect(restored?.progress.triads?.step).toBe(4);
    expect(restored?.history).toEqual({ together: { M: ["M"] } });
    expect(fromSavedChords({ version: 2 })).toBeNull();
  });
});

describe("resetChordTally", () => {
  it("clears the stats and recent answers, keeping the course", () => {
    let state = runRight(startChordCourse(seeded()), 3);
    state = resetChordTally(state);
    expect(state.tally).toEqual(emptyChordTallies());
    expect(state.history).toEqual({});
    expect(state.progress).not.toEqual({});
  });
});

describe("choosing inversions", () => {
  it("keeps at least one, and leaves the course", () => {
    const course = startChordCourse(seeded());
    const both = toggleInversion(course, 2, seeded());
    expect(both.settings.inversions).toEqual([0, 2]);
    expect(both.progressive).toBe(false);
    const only = toggleInversion(both, 0, seeded());
    expect(only.settings.inversions).toEqual([2]);
    expect(toggleInversion(only, 2)).toBe(only);
  });

  it("returns to Triads when the course starts from a group outside it", () => {
    const sus = changeChordGroup(startChordQuiz(seeded()), "sus", seeded());
    const on = setChordProgressive(sus, true, seeded());
    expect(currentChordLevel(on)).toBe("triads");
    expect(on.settings.chosen).toEqual(["M", "m"]);
  });
});

describe("introducing a level's first chords", () => {
  it("introduces Major and Minor before the first question", () => {
    expect(startChordCourse(seeded()).introduced).toBe("m");
  });

  it("introduces Dominant 7th and Minor 7th on reaching Sevenths", () => {
    let state = startChordCourse(seeded());
    state = {
      ...state,
      progress: {
        triads: { step: 3, drill: 3, points: 11, newest: { aug: 5 } },
      },
    };
    state = nextChordQuestion(answerRight(state), seeded());
    expect(state.introduced).toBe("m7");
  });

  it("clears it at the first answer", () => {
    const state = answerRight(startChordCourse(seeded()));
    expect(state.introduced).toBeNull();
  });
});

describe("inversions across groups (#162's review)", () => {
  it("keep only those the new group has, else root position", () => {
    let state = changeChordGroup(startChordQuiz(seeded()), "sevenths");
    state = toggleInversion(toggleInversion(state, 3), 0);
    expect(state.settings.inversions).toEqual([3]);
    const triads = changeChordGroup(state, "triads", seeded());
    expect(triads.settings.inversions).toEqual([0]);
    const mixed = changeChordGroup(
      toggleInversion(state, 1),
      "triads",
      seeded(),
    );
    expect(mixed.settings.inversions).toEqual([1]);
    expect(changeChordGroup(state, "sus").settings.inversions).toEqual([0]);
  });

  it("are fitted to the group in a save too", () => {
    const restored = fromSavedChords({
      version: 1,
      settings: { group: "triads", inversions: [3] },
    });
    expect(restored?.settings.inversions).toEqual([0]);
  });
});

describe("a completed level in a save (#162's review)", () => {
  it("moves on to the next level at Next, after a reload", () => {
    let state = startChordCourse(seeded());
    state = {
      ...state,
      progress: {
        triads: { step: 3, drill: 3, points: 11, newest: { aug: 5 } },
      },
    };
    state = answerRight(state);
    expect(state.courseNext).toBe("sevenths");
    const restored = fromSavedChords(
      JSON.parse(JSON.stringify(toSavedChords(state))),
      seeded(),
    );
    expect(restored?.courseNext).toBe("sevenths");
    const next = nextChordQuestion(restored!, seeded());
    expect(currentChordLevel(next)).toBe("sevenths");
  });

  it("advances after leaving a completed level for Free and resuming", () => {
    const completed = fromSavedChords(
      {
        version: 1,
        progressive: true,
        settings: { group: "triads" },
        progress: { triads: { step: 4 } },
      },
      seeded(),
    )!;
    expect(completed.courseNext).toBe("sevenths");
    const free = setChordProgressive(completed, false);
    expect(free.courseNext).toBeNull();
    const resumed = setChordProgressive(free, true, seeded());
    expect(
      currentChordLevel(nextChordQuestion(answerRight(resumed), seeded())),
    ).toBe("sevenths");
  });

  it("stays put when the last level is complete", () => {
    const restored = fromSavedChords({
      version: 1,
      progressive: true,
      settings: { group: "sevenths" },
      progress: { sevenths: { step: 5 } },
    });
    expect(restored?.courseNext).toBeNull();
  });
});
