import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  answerDegree,
  changeDegreeSettings,
  changeScale,
  currentLevel,
  currentNewest,
  currentStep,
  degreeTotals,
  emptyTallies,
  fromSavedDegrees,
  nextDegreeQuestion,
  resetDegreeTally,
  setDegreeProgressive,
  startDegreeCourse,
  startDegreeQuiz,
  stepDegreeBy,
  toSavedDegrees,
  toggleDegree,
  type DegreeQuizState,
} from "./degreeQuiz";
import { Note } from "tonal";
import { STARTING_DEGREES, keyTonic } from "./degrees";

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

// --- Scale groups (#155) ----------------------------------------------

describe("changeScale", () => {
  it("switches the degrees, respells the key and plays the chords", () => {
    const start = startDegreeQuiz(fixed(0.1));
    const tonic = start.question.tonic;
    const state = changeScale(start, "minor", fixed(0.5));
    expect(state.settings.scale).toBe("minor");
    expect(state.settings.degrees).toEqual([1, "b3", 5]);
    expect(Note.chroma(state.question.tonic)).toBe(Note.chroma(tonic));
    expect(state.question.tonic).toBe(keyTonic(tonic, "minor"));
    expect(state.question.scale).toBe("minor");
    expect(state.settings.degrees).toContain(state.question.place.degree);
    expect(state.withCadence).toBe(true);
    expect(state.lastResult).toBeNull();
    expect(state.inKey).toBe(1);
  });

  it("plays the chords even when they're set for new keys only", () => {
    let state = changeDegreeSettings(startDegreeQuiz(fixed(0.1)), {
      cadence: "key-change",
      keyRotation: "manual",
    });
    state = nextDegreeQuestion(answerRight(state), fixed(0.3));
    expect(state.withCadence).toBe(false);
    expect(changeScale(state, "dorian").withCadence).toBe(true);
  });

  it("does nothing when the group stays the same", () => {
    const state = startDegreeQuiz(fixed(0.1));
    expect(changeScale(state, "major")).toBe(state);
  });

  it("keeps asking the group, in keys spelled for it", () => {
    let state = changeScale(startDegreeQuiz(fixed(0.1)), "blues", fixed(0.4));
    for (const value of [0.1, 0.35, 0.6, 0.85]) {
      state = nextDegreeQuestion(answerRight(state), fixed(value));
      expect(state.question.scale).toBe("blues");
      expect(state.settings.degrees).toContain(state.question.place.degree);
      expect(state.question.tonic).toBe(
        keyTonic(state.question.tonic, "blues"),
      );
    }
  });

  it("switches degrees within the group", () => {
    const state = changeScale(startDegreeQuiz(fixed(0.1)), "minor", fixed(0.5));
    expect(toggleDegree(state, "b7").settings.degrees).toEqual([
      1,
      "b3",
      5,
      "b7",
    ]);
  });
});

describe("stats across groups", () => {
  it("counts ♯4 in the ♭5 row", () => {
    let state = changeScale(startDegreeQuiz(fixed(0.1)), "lydian", fixed(0.5));
    state = {
      ...state,
      question: { ...state.question, place: { degree: "#4", octave: 0 } },
    };
    state = answerDegree(state, "#4");
    expect(state.tally.b5).toEqual({ answered: 1, correct: 1 });
    expect(degreeTotals(state.tally)).toEqual({ answered: 1, correct: 1 });
  });

  it("keeps one row per pitch", () => {
    expect(Object.keys(emptyTallies())).toHaveLength(12);
  });
});

describe("saving a group", () => {
  it("restores the group and its degrees", () => {
    let state = changeScale(startDegreeQuiz(fixed(0.1)), "dorian", fixed(0.5));
    state = answerRight(state);
    const restored = fromSavedDegrees(
      JSON.parse(JSON.stringify(toSavedDegrees(state))),
      fixed(0.7),
    );
    expect(restored?.settings).toEqual(state.settings);
    expect(restored?.tally).toEqual(state.tally);
    expect(restored?.question.scale).toBe("dorian");
  });

  it("reads a save from before groups as Major", () => {
    const restored = fromSavedDegrees({
      version: 1,
      settings: { degrees: [1, 3, 5, 7], keyRotation: 5 },
      tally: { 7: { answered: 3, correct: 2 } },
    });
    expect(restored?.settings.scale).toBe("major");
    expect(restored?.settings.degrees).toEqual([1, 3, 5, 7]);
    expect(restored?.tally[7]).toEqual({ answered: 3, correct: 2 });
  });

  it("drops degrees the group doesn't have, and unknown groups", () => {
    const minor = fromSavedDegrees({
      version: 1,
      settings: { scale: "minor", degrees: [1, 3, "b3", "b7"] },
    });
    expect(minor?.settings.degrees).toEqual([1, "b3", "b7"]);
    const unknown = fromSavedDegrees({
      version: 1,
      settings: { scale: "locrian", degrees: [1, 3, 5] },
    });
    expect(unknown?.settings.scale).toBe("major");
    const few = fromSavedDegrees({
      version: 1,
      settings: { scale: "lydian", degrees: [1] },
    });
    expect(few?.settings.degrees).toEqual([1, 3, "#4", 5]);
  });
});

// --- Progressive practice (#156) --------------------------------------

/** A seeded random(), so long runs vary but repeat. */
function seeded(seed = 156): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 2 ** 32;
    return s / 2 ** 32;
  };
}

/** Answers right and goes on, `count` times. */
function runRight(state: DegreeQuizState, count: number, random = seeded()) {
  let at = state;
  for (let i = 0; i < count; i++) {
    at = nextDegreeQuestion(answerRight(at), random);
  }
  return at;
}

describe("startDegreeCourse", () => {
  it("opens in progressive practice at Major's first step", () => {
    const state = startDegreeCourse(seeded());
    expect(state.progressive).toBe(true);
    expect(currentLevel(state)).toBe("major");
    expect(state.settings.degrees).toEqual([1, 3, 5]);
    expect(state.settings.keyRotation).toBe(5);
    expect(state.settings.octave).toBe("middle");
    expect(state.settings.octaveRotation).toBe("manual");
    expect(currentNewest(state)).toBeNull();
  });
});

describe("the course", () => {
  it("moves through the drills: low, then high, then every octave", () => {
    let state = startDegreeCourse(seeded());
    state = runRight(state, 12);
    expect(currentStep(state)).toMatchObject({ step: 1, drill: 1 });
    expect(state.settings.octave).toBe("low");
    expect(state.settings.keyRotation).toBe(1);
    expect(state.question.register).toBe("low");
    state = runRight(state, 12);
    expect(state.question.register).toBe("high");
    state = runRight(state, 12);
    expect(currentStep(state)).toMatchObject({ step: 1, drill: 3 });
    expect(state.settings.octaveRotation).toBe(1);
    const registers = new Set<string | undefined>();
    for (let i = 0; i < 6; i++) {
      state = nextDegreeQuestion(answerRight(state), seeded(i));
      registers.add(state.question.register);
    }
    expect(registers.size).toBeGreaterThan(1);
  });

  it("says when a drill is reached, and brings in the next degree", () => {
    let state = startDegreeCourse(seeded());
    for (let i = 0; i < 11; i++) {
      state = nextDegreeQuestion(answerRight(state), seeded(i));
    }
    state = answerRight(state);
    expect(state.reached).toBe(1);
    state = runRight(nextDegreeQuestion(state, seeded()), 36);
    expect(currentStep(state)).toMatchObject({ step: 2, drill: 0 });
    expect(state.introduced).toBe(6);
    expect(state.settings.degrees).toEqual([1, 3, 5, 6]);
  });

  it("asks the newest degree at least about a third of the time", () => {
    let state = changeLevelStep(startDegreeCourse(seeded()), 2);
    let newest = 0;
    const random = seeded(7);
    for (let i = 0; i < 600; i++) {
      if (state.question.place.degree === 6) newest++;
      state = nextDegreeQuestion(answerRight(state), random);
      state = {
        ...state,
        progress: { major: { ...currentStep(state)!, points: 0 } },
      };
    }
    expect(newest / 600).toBeGreaterThan(0.28);
  });

  it("asks a degree you miss more often", () => {
    let state = startDegreeQuiz(seeded(), {
      ...DEFAULT_SETTINGS,
      degrees: [1, 2, 3, 4, 5, 6, 7],
    });
    // Fa missed four times: weight 4, against 1 for each of the others.
    state = { ...state, history: { degrees: { 4: [1, 1, 3, 5] } } };
    const random = seeded(3);
    let fa = 0;
    for (let i = 0; i < 700; i++) {
      state = nextDegreeQuestion(state, random);
      if (state.question.place.degree === 4) fa++;
    }
    expect(fa / 700).toBeGreaterThan(0.25);
  });

  it("completes a level and goes on to the next at Next", () => {
    const top = {
      step: 5,
      drill: 3,
      points: 11,
      newest: 5,
    };
    let state = startDegreeCourse(seeded());
    state = { ...state, progress: { major: top } };
    state = answerRight(state);
    expect(state.reached).toBe("complete");
    expect(state.courseNext).toBe("minor");
    state = nextDegreeQuestion(state, seeded());
    expect(currentLevel(state)).toBe("minor");
    expect(state.enteredLevel).toBe("minor");
    expect(state.introduced).toBe("b3");
    expect(state.settings.degrees).toEqual([1, "b3", 5]);
    expect(state.question.tonic).toBe(keyTonic(state.question.tonic, "minor"));
    expect(state.withCadence).toBe(true);
  });

  it("goes a drill at a time with ‹ and ›, and between levels", () => {
    let state = startDegreeCourse(seeded());
    state = stepDegreeBy(state, 1, seeded());
    expect(currentStep(state)).toMatchObject({ step: 1, drill: 1 });
    expect(state.question.register).toBe("low");
    const first = stepDegreeBy(state, -1, seeded());
    // Major's first drill has nothing before it.
    expect(stepDegreeBy(first, -1)).toBe(first);
    state = {
      ...state,
      progress: { major: { step: 6, drill: 0, points: 0, newest: 0 } },
    };
    state = stepDegreeBy(state, 1, seeded());
    expect(currentLevel(state)).toBe("minor");
    state = stepDegreeBy(state, -1, seeded());
    expect(currentLevel(state)).toBe("major");
  });

  it("is left by choosing degrees, a group, the key or octave changes", () => {
    const state = startDegreeCourse(seeded());
    expect(toggleDegree(state, 7).progressive).toBe(false);
    expect(changeScale(state, "dorian").progressive).toBe(false);
    expect(changeDegreeSettings(state, { keyRotation: 1 }).progressive).toBe(
      false,
    );
    expect(changeDegreeSettings(state, { octave: "high" }).progressive).toBe(
      false,
    );
    expect(
      changeDegreeSettings(state, { cadence: "key-change" }).progressive,
    ).toBe(true);
    expect(changeDegreeSettings(state, { resolution: false }).progressive).toBe(
      true,
    );
  });

  it("comes back on Major from a group outside the course", () => {
    const dorian = changeScale(startDegreeQuiz(seeded()), "dorian", seeded());
    const on = setDegreeProgressive(dorian, true, seeded());
    expect(currentLevel(on)).toBe("major");
    expect(on.question.scale).toBe("major");
    expect(on.settings.degrees).toEqual([1, 3, 5]);
  });

  function changeLevelStep(state: DegreeQuizState, step: number) {
    let at = state;
    for (let i = 1; i < step; i++) {
      for (let d = 0; d < 4; d++) at = stepDegreeBy(at, 1, seeded(d));
    }
    return at;
  }
});

describe("saving the course", () => {
  it("restores progress, history and the mode", () => {
    let state = runRight(startDegreeCourse(seeded()), 14);
    state = answerDegree(state, state.question.place.degree === 1 ? 3 : 1);
    const restored = fromSavedDegrees(
      JSON.parse(JSON.stringify(toSavedDegrees(state))),
      seeded(),
    );
    expect(restored?.progressive).toBe(true);
    expect(restored?.progress).toEqual(state.progress);
    expect(restored?.history).toEqual(state.history);
    expect(restored?.settings).toEqual(state.settings);
  });

  it("keeps a save from before the course in free practice", () => {
    const restored = fromSavedDegrees({
      version: 1,
      settings: { scale: "major", degrees: [1, 3, 5, 7] },
    });
    expect(restored?.progressive).toBe(false);
    expect(restored?.settings.octave).toBe("middle");
    expect(restored?.settings.octaveRotation).toBe("manual");
  });

  it("keeps broken progress within the course", () => {
    const restored = fromSavedDegrees({
      version: 1,
      progressive: true,
      progress: {
        major: { step: 40, drill: 9, points: 99, newest: -2 },
        minor: { step: 2, drill: 2, points: 30, newest: 9 },
        locrian: { step: 1 },
      },
      history: { degrees: { 3: [3, "x", 5], b3: "no" } },
    });
    expect(restored?.progress.major?.step).toBe(6);
    expect(restored?.progress.minor).toEqual({
      step: 2,
      drill: 2,
      points: 12,
      newest: 5,
    });
    expect(Object.keys(restored?.progress ?? {})).toEqual(["major", "minor"]);
    expect(restored?.history).toEqual({ degrees: { 3: [3, 5] } });
  });
});

describe("resetting the stats", () => {
  it("clears the recent answers too, keeping the course's place", () => {
    let state = startDegreeCourse(seeded());
    state = answerDegree(state, state.question.place.degree === 1 ? 3 : 1);
    state = stepDegreeBy(nextDegreeQuestion(state, seeded()), 1, seeded());
    expect(Object.keys(state.history)).not.toHaveLength(0);
    const reset = resetDegreeTally(state);
    expect(reset.history).toEqual({});
    expect(reset.tally).toEqual(emptyTallies());
    expect(reset.progress).toEqual(state.progress);
  });
});

describe("a completed level in a save", () => {
  it("moves on to the next level at Next, after a reload", () => {
    let state = startDegreeCourse(seeded());
    state = {
      ...state,
      progress: { major: { step: 5, drill: 3, points: 11, newest: 5 } },
    };
    state = answerRight(state);
    expect(state.courseNext).toBe("minor");
    const restored = fromSavedDegrees(
      JSON.parse(JSON.stringify(toSavedDegrees(state))),
      seeded(),
    );
    expect(restored?.courseNext).toBe("minor");
    const next = nextDegreeQuestion(restored!, seeded());
    expect(currentLevel(next)).toBe("minor");
  });

  it("advances after leaving a completed level for Free practice and resuming", () => {
    const complete = answerRight({
      ...startDegreeCourse(seeded()),
      progress: { major: { step: 5, drill: 3, points: 11, newest: 5 } },
    });
    const free = setDegreeProgressive(complete, false, seeded());
    expect(free.courseNext).toBeNull();
    const resumed = setDegreeProgressive(free, true, seeded());
    const next = nextDegreeQuestion(resumed, seeded());
    expect(currentLevel(next)).toBe("minor");
    expect(next.introduced).toBe("b3");
  });

  it("stays put when the last level is complete", () => {
    const restored = fromSavedDegrees({
      version: 1,
      progressive: true,
      settings: { scale: "chromatic" },
      progress: { chromatic: { step: 6 } },
    });
    expect(restored?.courseNext).toBeNull();
  });
});
