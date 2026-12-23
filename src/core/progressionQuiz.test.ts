import { describe, expect, it } from "vitest";
import {
  TO_MOVE_ON,
  chordsAt,
  finalProgressionStep,
  goToProgressionStep,
  lastProgressionStep,
  newestAt,
} from "./progressionProgress";
import {
  DEFAULT_PROGRESSION_SETTINGS,
  FREE_SPEED,
  canToggle,
  canUseLength,
  changeMode,
  changeProgressionSettings,
  chosenOf,
  currentSlot,
  currentProgressionLevel,
  enterChord,
  fromSavedProgressions,
  nextProgressionQuestion,
  progressionTotals,
  removeChord,
  resetProgressionTally,
  setProgressionProgressive,
  speedOf,
  slotsToAnswer,
  startProgressionCourse,
  startProgressionQuiz,
  stepProgressionBy,
  tallyOf,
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
    const other = chosenOf(s.settings).find((n) => n !== numeral) ?? "I";
    return enterChord(s, other);
  }, state);
}

describe("answering a progression", () => {
  it("fills the slots in turn, and answers when the last is filled", () => {
    const state = startProgressionQuiz(seeded());
    const [, first, second, third] = state.question.chords as Numeral[];
    expect(slotsToAnswer(state)).toBe(3);
    expect(currentSlot(state)).toBe(0);
    const one = enterChord(state, first ?? "I");
    expect(one.entered).toEqual([first, null, null]);
    expect(one.lastResult).toBeNull();
    expect(currentSlot(one)).toBe(1);
    const two = enterChord(one, second ?? "I");
    const done = enterChord(two, third ?? "I");
    expect(done.entered).toEqual([]);
    expect(done.lastResult).toEqual({
      chosen: [first, second, third],
      correct: [true, true, true],
      speed: FREE_SPEED,
    });
  });

  it("removes any chord with its ×, and the next fills that slot (#168)", () => {
    const state = startProgressionQuiz(seeded());
    const two = ["IV", "V"].reduce(
      (s, n) => enterChord(s, n as Numeral),
      state,
    );
    const removed = removeChord(two, 0);
    expect(removed.entered).toEqual([null, "V", null]);
    expect(currentSlot(removed)).toBe(0);
    const refilled = enterChord(removed, "I");
    expect(refilled.entered).toEqual(["I", "V", null]);
    expect(refilled.lastResult).toBeNull();
    // An empty slot has nothing to remove.
    expect(removeChord(removed, 0)).toBe(removed);
    // The last slot filled answers, whatever order they were filled in.
    expect(enterChord(refilled, "IV").lastResult?.chosen).toEqual([
      "I",
      "V",
      "IV",
    ]);
  });

  it("undoes the latest chord with Backspace, even in an earlier slot", () => {
    // Review of #168: name IV and V, remove IV, fill its slot
    // with ii: Backspace removes the ii, not the V.
    const state = startProgressionQuiz(seeded(), {
      ...DEFAULT_PROGRESSION_SETTINGS,
      length: 4,
    });
    const two = ["IV", "V"].reduce(
      (s, n) => enterChord(s, n as Numeral),
      state,
    );
    const refilled = enterChord(removeChord(two, 0), "ii");
    expect(refilled.entered).toEqual(["ii", "V", null]);
    const back = takeBack(refilled);
    expect(back.entered).toEqual([null, "V", null]);
    // Then the one before it.
    expect(takeBack(back).entered).toEqual([null, null, null]);
  });

  it("removes the last chord named with Backspace, before the answer", () => {
    const state = enterChord(startProgressionQuiz(seeded()), "IV");
    expect(takeBack(state).entered).toEqual([null, null, null]);
    const back = takeBack(takeBack(state));
    expect(back.entered).toEqual([null, null, null]);
    const answered = answerRight(startProgressionQuiz(seeded()));
    expect(takeBack(answered)).toBe(answered);
    expect(removeChord(answered, 0)).toBe(answered);
  });

  it("ignores chords not being practised, and anything after the answer", () => {
    const state = startProgressionQuiz(seeded());
    expect(enterChord(state, "vii")).toBe(state);
    // A minor chord isn't asked in major.
    expect(enterChord(state, "VI")).toBe(state);
    const answered = answerRight(state);
    expect(enterChord(answered, "I")).toBe(answered);
  });

  it("marks each chord apart, and counts each in its key's stats once", () => {
    const state = startProgressionQuiz(seeded(), {
      ...DEFAULT_PROGRESSION_SETTINGS,
      length: 3,
    });
    const asked = state.question.chords.slice(1) as Numeral[];
    const [a, b] = asked;
    const wrong = chosenOf(state.settings).find((n) => n !== b) ?? "I";
    const done = enterChord(enterChord(state, a ?? "I"), wrong);
    expect(done.lastResult?.correct).toEqual([true, false]);
    expect(progressionTotals(done.tally, "major")).toEqual({
      answered: 2,
      correct: 1,
    });
    expect(progressionTotals(done.tally, "minor")).toEqual({
      answered: 0,
      correct: 0,
    });
    expect(tallyOf(done.tally, "major", b ?? "I").answered).toBeGreaterThan(0);
    expect(done.history.major?.[b ?? "I"]).toContain(wrong);
    const reset = resetProgressionTally(done);
    expect(progressionTotals(reset.tally, "major").answered).toBe(0);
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
  it("keeps the home chord, and refuses choices that can't make the length", () => {
    const state = startProgressionQuiz(seeded(), {
      ...DEFAULT_PROGRESSION_SETTINGS,
      chords: {
        ...DEFAULT_PROGRESSION_SETTINGS.chords,
        major: ["I", "IV", "V", "vi"],
      },
      length: 4,
    });
    expect(canToggle(state.settings, "I")).toBe(false);
    // Only two chords can't make a question at all (#167's review).
    expect(canToggle(state.settings, "IV")).toBe(true);
    const three = toggleNumeral(state, "IV");
    expect(chosenOf(three.settings)).toEqual(["I", "V", "vi"]);
    expect(canToggle(three.settings, "V")).toBe(false);
    expect(toggleNumeral(three, "V")).toBe(three);
    // A length the chords can't make is refused, and greyed out.
    const longest = [3, 4, 5, 6] as const;
    const refused = longest.filter((l) => !canUseLength(three.settings, l));
    for (const length of refused) {
      expect(changeProgressionSettings(three, { length })).toBe(three);
    }
  });

  it("replaces an unanswered question so the change is heard at once", () => {
    const state = startProgressionQuiz(seeded());
    const longer = changeProgressionSettings(state, { length: 6 }, seeded(2));
    expect(longer.question.chords).toHaveLength(6);
    expect(longer.question.tonic).toBe(state.question.tonic);
  });

  it("switches to minor keys, each key keeping its own chords", () => {
    const state = toggleNumeral(startProgressionQuiz(seeded()), "ii");
    const minor = changeMode(state, "minor", seeded(3));
    expect(minor.settings.mode).toBe("minor");
    expect(minor.question.mode).toBe("minor");
    expect(minor.question.chords[0]).toBe("i");
    expect(chosenOf(minor.settings)).toEqual([
      "i",
      "III",
      "iv",
      "v",
      "V",
      "VI",
      "VII",
    ]);
    const back = changeMode(minor, "major", seeded(4));
    expect(chosenOf(back.settings)).toEqual(["I", "IV", "V", "vi"]);
  });

  it("answers and counts a minor question in minor's stats", () => {
    const state = changeMode(startProgressionQuiz(seeded()), "minor", seeded());
    const done = answerRight(state);
    expect(done.lastResult?.correct.every(Boolean)).toBe(true);
    expect(progressionTotals(done.tally, "minor").answered).toBe(3);
    expect(progressionTotals(done.tally, "major").answered).toBe(0);
  });
});

describe("the course", () => {
  it("starts on a first visit at Major, introducing step 1", () => {
    const state = startProgressionCourse(seeded());
    expect(state.progressive).toBe(true);
    expect(state.introduced).toBe(1);
    expect(state.settings.mode).toBe("major");
    expect(chosenOf(state.settings)).toEqual(chordsAt("major", 1));
    expect(state.settings.length).toBe(3);
    expect(state.settings.keyRotation).toBe(5);
    // Each step starts slow and speeds up through its drills (#170).
    expect(speedOf(state)).toBe("slow");
    expect(speedOf(stepProgressionBy(state, 1, seeded(1)))).toBe("medium");
    expect(
      speedOf(stepProgressionBy(stepProgressionBy(state, 1), 1, seeded(1))),
    ).toBe("fast");
    // Free practice plays at one speed, with no setting for it.
    expect(speedOf(setProgressionProgressive(state, false))).toBe(FREE_SPEED);
    expect(FREE_SPEED).toBe("medium");
    expect(state.question.chords).toHaveLength(3);
  });

  it("moves on as the drill is passed, and introduces a new step's chord", () => {
    let state = startProgressionCourse(seeded());
    const random = seeded(9);
    let reached: (number | "complete" | null)[] = [];
    for (let i = 0; i < 200 && state.progress.major?.step !== 2; i++) {
      state = answerRight(state);
      reached = [...reached, state.reached];
      if (state.progress.major?.step !== 2) {
        state = nextProgressionQuestion(state, random);
      }
    }
    expect(reached).toContain(1);
    expect(reached).toContain(2);
    expect(state.progress.major).toEqual(goToProgressionStep("major", 2));
    expect(state.introduced).toBe(2);
    expect(chosenOf(state.settings)).toEqual(chordsAt("major", 2));
    state = nextProgressionQuestion(state, random);
    expect(
      state.question.chords.every((n) => chordsAt("major", 2).includes(n)),
    ).toBe(true);
  });

  it("replays an answered question at the speed it was heard at", () => {
    // #171's review: the answer that passes a drill moves the course on
    // to a faster one, but the replays compare with what was heard.
    const course = startProgressionCourse(seeded());
    const ready: ProgressionQuizState = {
      ...course,
      progress: {
        major: {
          ...goToProgressionStep("major", 1, 0),
          points: TO_MOVE_ON - 1,
          newest: { I: 5, IV: 5, V: 5 },
        },
      },
    };
    expect(speedOf(ready)).toBe("slow");
    const done = answerRight(ready);
    expect(done.reached).toBe(1);
    expect(speedOf(done)).toBe("medium");
    expect(done.lastResult?.speed).toBe("slow");
  });

  it("loses points for wrong answers", () => {
    const course = startProgressionCourse(seeded());
    const state = {
      ...course,
      progress: { major: { ...goToProgressionStep("major", 1), points: 10 } },
    };
    const wrong = answerWrong(state);
    expect(wrong.progress.major?.points).toBeLessThan(10);
  });

  it("steps with ‹ and ›, past Major's end into Minor", () => {
    const state = startProgressionCourse(seeded());
    const up = stepProgressionBy(state, 1, seeded(3));
    expect(up.progress.major).toEqual(goToProgressionStep("major", 1, 1));
    expect(up.settings.keyRotation).toBe(1);
    expect(stepProgressionBy(state, -1)).toBe(state);
    let end = state;
    for (let i = 0; i < 16; i++) end = stepProgressionBy(end, 1, seeded(i));
    expect(end.progress.major?.step).toBe(finalProgressionStep("major"));
    expect(end.settings.length).toBe(5);
    const minor = stepProgressionBy(end, 1, seeded(20));
    expect(minor.settings.mode).toBe("minor");
    expect(minor.enteredLevel).toBe("minor");
    expect(minor.question.mode).toBe("minor");
    expect(chosenOf(minor.settings)).toEqual(chordsAt("minor", 1));
    // And back down into Major's end.
    const back = stepProgressionBy(minor, -1, seeded(21));
    expect(back.settings.mode).toBe("major");
  });

  it("moves on to Minor at Next once Major is complete, introducing it", () => {
    const last = lastProgressionStep("major");
    const course = startProgressionCourse(seeded());
    const ready: ProgressionQuizState = {
      ...course,
      introduced: null,
      progress: {
        major: {
          ...goToProgressionStep("major", last, 3),
          points: TO_MOVE_ON - 1,
          newest: Object.fromEntries(
            newestAt("major", last).map((n) => [n, 5]),
          ),
        },
      },
    };
    const followed = setProgressionProgressive(
      setProgressionProgressive(ready, false),
      true,
      seeded(),
    );
    const done = answerRight(followed);
    expect(done.reached).toBe("complete");
    expect(done.courseNext).toBe("minor");
    const next = nextProgressionQuestion(done, seeded(6));
    expect(next.settings.mode).toBe("minor");
    expect(next.enteredLevel).toBe("minor");
    expect(next.introduced).toBe(1);
    expect(next.question.chords[0]).toBe("i");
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
    state = {
      ...state,
      progress: {
        ...state.progress,
        major: { ...goToProgressionStep("major", 2), points: 7 },
        minor: goToProgressionStep("minor", 3, 1),
      },
    };
    // The course sets its step's chords, as it would have.
    state = setProgressionProgressive(
      setProgressionProgressive(state, false),
      true,
      seeded(),
    );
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
      version: 2,
      settings: {
        mode: "dorian",
        chords: { major: ["vi", "bogus"], minor: "x" },
        length: 9,
        keyRotation: 7,
      },
      tally: { major: { I: { answered: 3, correct: 5 }, V: "x" } },
      progressive: "yes",
      progress: { major: { step: 99, drill: -1, points: 1000 } },
      history: { major: { I: ["I", "zz", "V", "VI"] } },
    });
    // I and vi can't make a question, so major's chords fall back too.
    expect(restored?.settings).toEqual(DEFAULT_PROGRESSION_SETTINGS);
    expect(restored?.tally.major.I).toEqual({ answered: 3, correct: 3 });
    expect(restored?.tally.major.V).toBeUndefined();
    expect(restored?.progressive).toBe(false);
    expect(restored?.progress.major?.step).toBe(finalProgressionStep("major"));
    expect(restored?.history).toEqual({ major: { I: ["I", "V"] } });
    expect(fromSavedProgressions({ version: 4 })).toBeNull();
    expect(fromSavedProgressions(undefined)).toBeNull();
  });

  it("keeps a saved course's points within the target", () => {
    const restored = fromSavedProgressions({
      version: 2,
      progressive: true,
      progress: {
        major: { step: 2, drill: 1, points: 1000, newest: { ii: 9, V: 3 } },
      },
    });
    expect(restored?.progress.major).toEqual({
      ...goToProgressionStep("major", 2, 1),
      points: TO_MOVE_ON,
      newest: { ii: 5 },
    });
  });

  it("reads a version-1 save (#164) as Major's", () => {
    const restored = fromSavedProgressions(
      {
        version: 1,
        settings: {
          chosen: ["I", "ii", "IV", "V", "vi", "vii"],
          length: 5,
          keyRotation: 10,
        },
        tally: {
          I: { answered: 4, correct: 3 },
          vi: { answered: 2, correct: 1 },
        },
        progressive: true,
        progress: { step: 3, drill: 1, points: 9, newest: { vi: 2 } },
        history: { major: { vi: ["vi", "ii"] } },
      },
      seeded(),
    );
    expect(restored?.settings.mode).toBe("major");
    expect(restored?.tally.major).toEqual({
      I: { answered: 4, correct: 3 },
      vi: { answered: 2, correct: 1 },
    });
    expect(restored?.tally.minor).toEqual({});
    expect(restored?.progressive).toBe(true);
    expect(restored?.progress.major).toEqual({
      ...goToProgressionStep("major", 3, 1),
      points: 9,
      newest: { vi: 2 },
    });
    expect(restored?.progress.minor).toBeUndefined();
    expect(restored?.history).toEqual({ major: { vi: ["vi", "ii"] } });
    // The course sets its step's chords, as on the other pages.
    expect(restored?.settings.chords.major).toEqual(chordsAt("major", 3));
  });
});

describe("the third level", () => {
  const settings = {
    mode: "minor",
    chords: { major: ["I", "IV", "V", "vi"], minor: ["i", "VI", "VII"] },
    length: 4,
    keyRotation: 10,
  } as const;
  const major = goToProgressionStep("major", 6);
  const minor = goToProgressionStep("minor", 6);
  const old = {
    version: 2,
    progressive: true,
    settings,
    progress: { major, minor },
    tally: {
      major: { vi: { answered: 4, correct: 3 } },
      minor: { VI: { answered: 8, correct: 5 } },
    },
    history: { major: { vi: ["vi", "IV"] }, minor: { VI: ["VI", "VII"] } },
  };

  it.each([
    ["major", "minor", { version: 1, progressive: false, progress: major }],
    ["minor", "borrowed", { ...old, progressive: false }],
  ] as const)(
    "resumes a legacy Free save from %s",
    (level, nextLevel, save) => {
      const random = seeded();
      const free = fromSavedProgressions(save, random)!;
      const practised = nextProgressionQuestion(answerRight(free), random);
      expect(currentProgressionLevel(practised)).toBeNull();
      expect(practised.level).toBe(level);
      expect(practised.introduced).toBeNull();
      const resumed = setProgressionProgressive(practised, true, random);
      expect(currentProgressionLevel(resumed)).toBe(level);
      const next = nextProgressionQuestion(answerRight(resumed), random);
      expect(next.level).toBe(nextLevel);
      expect(next.introduced).toBe(1);
    },
  );

  it.each([false, true])(
    "advances through completed Minor after Major (re-earned %s)",
    (reEarn) => {
      const random = seeded();
      let state = fromSavedProgressions(
        { ...old, settings: { ...settings, mode: "major" } },
        random,
      )!;
      if (reEarn) {
        state = stepProgressionBy(state, -1, random);
        for (let i = 0; i < 100; i++) {
          state = answerRight(state);
          if (state.reached === "complete") break;
          state = nextProgressionQuestion(state, random);
        }
        expect(state.reached).toBe("complete");
      } else {
        state = answerRight(state);
      }
      const review = nextProgressionQuestion(state, random);
      expect(review.level).toBe("minor");
      expect(review.progress.minor).toEqual(minor);
      expect(review.introduced).toBeNull();
      const next = nextProgressionQuestion(answerRight(review), random);
      expect(next.level).toBe("borrowed");
      expect(next.introduced).toBe(1);
    },
  );

  it.each([false, true])(
    "keeps Minor's pending move through Free (reload %s)",
    (reload) => {
      const random = seeded();
      const done = fromSavedProgressions(old, random)!;
      let free = setProgressionProgressive(done, false, random);
      if (reload)
        free = fromSavedProgressions(toSavedProgressions(free), random)!;
      const practised = nextProgressionQuestion(answerRight(free), random);
      expect(currentProgressionLevel(practised)).toBeNull();
      expect(practised.settings).toEqual(settings);
      const resumed = setProgressionProgressive(practised, true, random);
      expect(resumed.level).toBe("minor");
      expect(resumed.progress.minor).toEqual(minor);
      const next = nextProgressionQuestion(answerRight(resumed), random);
      expect(next.level).toBe("borrowed");
      expect(next.progress.minor).toEqual({ ...minor, points: 4 });
      expect(next.introduced).toBe(1);

      // Stepping back is an explicit choice to stay and review Minor.
      const review = stepProgressionBy(next, -1, random);
      const left = setProgressionProgressive(review, false, random);
      const back = setProgressionProgressive(
        reload
          ? fromSavedProgressions(toSavedProgressions(left), random)!
          : left,
        true,
        random,
      );
      expect(nextProgressionQuestion(answerRight(back), random).level).toBe(
        "minor",
      );
    },
  );

  it("moves on from a completed v2 save and keeps both records through every drill", () => {
    const random = seeded(6);
    const restored = fromSavedProgressions(old, random)!;
    expect(restored.courseNext).toBe("borrowed");
    // Even a missed question on reload must leave Minor complete.
    let state = nextProgressionQuestion(answerWrong(restored), random);
    expect(state.introduced).toBe(1);
    expect(state.question.mode).toBe("major");
    expect(state.question.chords[0]).toBe("I");
    expect(currentProgressionLevel(state)).toBe("borrowed");
    const previous = stepProgressionBy(state, -1, random);
    expect(previous.level).toBe("minor");
    expect(previous.progress.minor).toEqual(minor);
    const initial = state;
    const visited = new Set<string>();
    for (let i = 0; i < 500; i++) {
      const { step, drill } =
        state.progress.borrowed ?? goToProgressionStep("borrowed", 1);
      visited.add([step, drill].join("."));
      expect(chosenOf(state.settings)).toEqual(chordsAt("borrowed", step));
      state = answerRight(state);
      if (state.reached === "complete") break;
      state = nextProgressionQuestion(state, random);
    }
    expect(visited.size).toBe(10);
    expect(state.reached).toBe("complete");
    expect(state.courseNext).toBeNull();
    expect(state.question.chords).toHaveLength(5);
    expect(stepProgressionBy(state, 1)).toBe(state);
    const saved = toSavedProgressions(state);
    expect(saved.settings).toEqual(settings);
    expect(saved.progress).toEqual({
      major,
      minor,
      borrowed: goToProgressionStep("borrowed", 4),
    });
    expect(saved.history).toMatchObject({
      major: initial.history.major,
      minor: initial.history.minor,
    });
    expect(saved.tally).toMatchObject({
      major: initial.tally.major,
      minor: initial.tally.minor,
    });
    expect(progressionTotals(saved.tally, "borrowed").answered).toBeGreaterThan(
      240,
    );
    const back = fromSavedProgressions(saved, random)!;
    expect(back.courseNext).toBeNull();
    expect(back.tally).toEqual(state.tally);
    expect(back.history).toEqual(state.history);
    expect(back.progress).toEqual(state.progress);
  });

  it("restores Free choices and resumes Borrowed even after changing key mode and reloading", () => {
    const borrowed = {
      step: 3,
      drill: 2,
      points: 13,
      newest: { vi: 4, VI: 3 },
    };
    const state = fromSavedProgressions(
      {
        ...old,
        version: 3,
        level: "borrowed",
        progress: { major, minor, borrowed },
      },
      seeded(),
    )!;
    expect(state.question.mode).toBe("major");
    expect(state.progress.borrowed).toEqual(borrowed);
    const free = setProgressionProgressive(
      enterChord(state, "iv"),
      false,
      seeded(),
    );
    expect(free.entered).toEqual([]);
    expect(free.settings).toEqual(settings);
    expect(free.question.mode).toBe("minor");
    const changed = changeMode(free, "major", seeded());
    expect(chosenOf(changed.settings)).toEqual(settings.chords.major);
    const reloaded = fromSavedProgressions(
      toSavedProgressions(answerRight(changed)),
      seeded(),
    )!;
    expect(currentProgressionLevel(reloaded)).toBeNull();
    const back = setProgressionProgressive(reloaded, true, seeded());
    expect(back.lastResult).toBeNull();
    expect(back.level).toBe("borrowed");
    expect(back.settings.length).toBe(4);
    expect(back.progress).toEqual({ major, minor, borrowed });
    expect(back.history.borrowed).toBeUndefined();
    expect(chosenOf(back.settings)).toEqual(chordsAt("borrowed", 3));
    expect(toSavedProgressions(back).settings).toEqual(changed.settings);
  });
});
