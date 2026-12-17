import { describe, expect, it } from "vitest";
import { DEFAULT_KEY } from "./intervals";
import {
  TO_MOVE_UP,
  goToStep,
  progressFor,
  trackOf,
  withProgress,
} from "./progress";
import {
  answerQuestion,
  askedIntervals,
  changeRotation,
  changeIntervals,
  changeMode,
  changeOctave,
  changeScale,
  changeSound,
  changeStep,
  currentProgress,
  nextQuestion,
  resetTally,
  setProgressive,
  stepBy,
  startQuiz,
  toggleInterval,
  type QuizState,
} from "./quiz";

const fixed = (value: number) => () => value;

const names = (state: QuizState) =>
  askedIntervals(state.scale, state.chosen).map(({ name }) => name);

/** Answers the current question right, then moves on. */
function answerRight(state: QuizState): QuizState {
  return nextQuestion(
    answerQuestion(state, state.question.interval),
    fixed(0.5),
  );
}

/** Progressive Major, ascending, at step 1. */
const progressive = () => setProgressive(startQuiz(fixed(0)), true, fixed(0));

/** Progressive Major, both directions mixed, at step 1. */
const progressiveBoth = () =>
  setProgressive(startQuiz(fixed(0), "both"), true, fixed(0));

/** Moved by › to a step's octave drill (#137), as the app would. */
function atDrill(state: QuizState, step: number, drill: number): QuizState {
  let at = changeStep(state, step, fixed(0));
  for (let i = 0; i < drill; i++) at = stepBy(at, 1, fixed(0));
  return at;
}

/** The state with its current progress at these points (#137). */
function withPoints(
  state: QuizState,
  points: number,
  newest: number,
): QuizState {
  return {
    ...state,
    progress: withProgress(
      state.progress,
      state.scale,
      trackOf(state.sound, state.mode),
      { ...currentProgress(state), points, newest },
    ),
  };
}

describe("setProgressive", () => {
  it("starts a group at its ladder's first two intervals", () => {
    const state = progressive();
    expect(state.progressive).toBe(true);
    expect(names(state)).toEqual(["5P", "8P"]);
    expect(["5P", "8P"]).toContain(state.question.interval);
  });

  it("keeps the current question if it's on the step", () => {
    // fixed(0.5) asks the Perfect 5th from Major, here in the steps' middle
    // octave (#137).
    const free = startQuiz(fixed(0.5), "ascending", { root: "C", octave: 3 });
    expect(free.question.interval).toBe("5P");
    expect(setProgressive(free, true).question).toBe(free.question);
  });

  it("moves to the middle octave, with a new question in it (#137)", () => {
    // The first visit's octave is 4.
    const free = startQuiz(fixed(0.5));
    const on = setProgressive(free, true, fixed(0.5));
    expect(on.key.octave).toBe(3);
    expect(on.question).not.toBe(free.question);
    expect(on.question.root).toMatch(/3$/);
  });

  it("leaves the chips as they are when turned off", () => {
    const off = setProgressive(progressive(), false);
    expect(off.progressive).toBe(false);
    expect(names(off)).toEqual(["5P", "8P"]);
  });

  it("does nothing if already so", () => {
    const state = progressive();
    expect(setProgressive(state, true)).toBe(state);
  });
});

describe("answers in progressive practice", () => {
  it("count towards the step, and free practice's don't", () => {
    const before = progressive();
    const state = answerQuestion(before, before.question.interval);
    expect(currentProgress(state).points).toBe(1);
    const free = answerQuestion(startQuiz(fixed(0)), "5P");
    expect(free.progress).toEqual({});
  });

  it("move on to the step's next octave drill first (#137)", () => {
    let state = progressive();
    for (let i = 0; i < TO_MOVE_UP; i++) state = answerRight(state);
    expect(currentProgress(state)).toMatchObject({ step: 1, drill: 1 });
    expect(state.reached).toBe(1);
    expect(state.introduced).toBeNull();
    expect(names(state)).toEqual(["5P", "8P"]);
    expect(state.key.octave).toBe(2);
  });

  it("move up after enough right answers, adding the next interval", () => {
    // From step 1's last drill.
    let state = atDrill(progressive(), 1, 3);
    for (let i = 0; i < TO_MOVE_UP - 1; i++) state = answerRight(state);
    expect(currentProgress(state).step).toBe(1);
    expect(names(state)).toEqual(["5P", "8P"]);

    const asked = state.question;
    state = answerQuestion(state, asked.interval);
    expect(currentProgress(state)).toEqual({
      step: 2,
      drill: 0,
      points: 0,
      newest: 0,
    });
    expect(names(state)).toEqual(["3M", "5P", "8P"]);
    expect(state.introduced).toBe("3M");
    // The answered question stays, with its answer.
    expect(state.question).toBe(asked);
    expect(state.lastResult?.correct).toBe(true);

    // The note stays through the next question, until it's answered.
    state = nextQuestion(state, fixed(0.5));
    expect(state.introduced).toBe("3M");
    state = answerQuestion(state, state.question.interval);
    expect(state.introduced).toBeNull();
  });
});

describe("progress for each group and way", () => {
  /** Progressive Major at step 3, ascending. */
  const atStep3 = () => changeStep(progressive(), 3, fixed(0));

  it("is kept for each direction", () => {
    const down = changeMode(atStep3(), "descending", fixed(0));
    expect(currentProgress(down).step).toBe(1);
    expect(names(down)).toEqual(["5P", "8P"]);
    const back = changeMode(down, "ascending", fixed(0));
    expect(currentProgress(back).step).toBe(3);
    expect(names(back)).toEqual(["3M", "4P", "5P", "8P"]);
  });

  it("is kept for harmonic practice apart", () => {
    const together = changeSound(atStep3(), "harmonic", fixed(0));
    expect(currentProgress(together).step).toBe(1);
    expect(names(together)).toEqual(["5P", "8P"]);
  });

  it("is kept for each group", () => {
    const minor = changeScale(atStep3(), "minor", fixed(0));
    expect(currentProgress(minor).step).toBe(1);
    expect(names(minor)).toEqual(["5P", "8P"]);
    const major = changeScale(minor, "major", fixed(0));
    expect(names(major)).toEqual(["3M", "4P", "5P", "8P"]);
  });

  it("asks the whole group at the top step", () => {
    const top = changeStep(progressive(), 6, fixed(0));
    expect(top.chosen).toBeNull();
    expect(names(top)).toHaveLength(7);
  });
});

describe("changeStep", () => {
  it("goes to a step from no answers, within the ladder", () => {
    let state = answerQuestion(progressive(), "5P");
    state = changeStep(state, 2, fixed(0));
    expect(currentProgress(state)).toEqual({
      step: 2,
      drill: 0,
      points: 0,
      newest: 0,
    });
    // Major's last place: complete, after its 6 steps (#137).
    expect(currentProgress(changeStep(state, 99, fixed(0))).step).toBe(7);
    expect(currentProgress(changeStep(state, 0, fixed(0))).step).toBe(1);
  });

  it("replaces the question if its interval is no longer asked", () => {
    const top = changeStep(progressive(), 6, fixed(0));
    const state: QuizState = {
      ...top,
      question: {
        root: "C4",
        top: "E4",
        interval: "3M",
        direction: "ascending",
      },
    };
    const down = changeStep(state, 1, fixed(0));
    expect(["5P", "8P"]).toContain(down.question.interval);
  });

  it("does nothing in free practice", () => {
    const free = startQuiz(fixed(0));
    expect(changeStep(free, 3)).toBe(free);
  });
});

describe("choosing by hand", () => {
  it("switches to free practice even when it keeps the same intervals", () => {
    // At the top step every interval is on, so "All" changes nothing else.
    const top = changeStep(progressive(), 6, fixed(0));
    const all = changeIntervals(top, null, fixed(0));
    expect(all.progressive).toBe(false);
    expect(all.chosen).toBeNull();
    expect(all.question).toBe(top.question);
    // The same set as step 1, picked by hand.
    const same = changeIntervals(progressive(), ["5P", "8P"], fixed(0));
    expect(same.progressive).toBe(false);
  });

  it("switches to free practice, keeping the chips and the progress", () => {
    const state = changeStep(progressive(), 3, fixed(0));
    const chosen = toggleInterval(state, "2M", fixed(0));
    expect(chosen.progressive).toBe(false);
    expect(names(chosen)).toEqual(["2M", "3M", "4P", "5P", "8P"]);
    // Back on, it continues from step 3.
    expect(names(setProgressive(chosen, true, fixed(0)))).toEqual([
      "3M",
      "4P",
      "5P",
      "8P",
    ]);
  });
});

describe("resetTally", () => {
  it("keeps progressive practice's steps", () => {
    const state = {
      ...progressive(),
      progress: withProgress({}, "major", "ascending", goToStep("major", 4)),
    };
    expect(resetTally(state).progress).toEqual(state.progress);
  });
});

describe("octave drills (#137), once the variety stages (#119)", () => {
  /** Progressive Major at its top interval step, one answer from its low drill. */
  function oneFromStage1(): QuizState {
    const state = changeStep(progressive(), 6, fixed(0));
    return {
      ...state,
      progress: withProgress(state.progress, "major", "ascending", {
        step: 6,
        drill: 0,
        points: TO_MOVE_UP,
        newest: 5,
      }),
    };
  }

  it("change the root every 5 questions at the interval steps", () => {
    // Not a fixed root, whose notes you could learn instead (#125).
    const free = changeRotation(startQuiz(fixed(0)), { octave: 1 });
    const on = setProgressive(free, true, fixed(0));
    expect(on.rotation).toEqual({ root: 5, octave: "manual" });
  });

  it("change the root with every question in the low octave", () => {
    const before = oneFromStage1();
    const asked = before.question;
    const state = answerQuestion(before, asked.interval);
    expect(currentProgress(state)).toMatchObject({ step: 6, drill: 1 });
    expect(state.rotation).toEqual({ root: 1, octave: "manual" });
    expect(state.key.octave).toBe(2);
    expect(state.askedInRoot).toBe(1);
    expect(state.reached).toBe(1);
    expect(state.introduced).toBeNull();
    // The answered question stays; the whole group is still asked.
    expect(state.question).toBe(asked);
    expect(state.chosen).toBeNull();
    // The note lasts until the next answer.
    const next = nextQuestion(state, fixed(0.5));
    expect(next.reached).toBe(1);
    expect(answerQuestion(next, "5P").reached).toBeNull();
  });

  it("follow ‹ and › with the rotation, and the octave", () => {
    let state = atDrill(progressive(), 3, 3);
    expect(state.rotation).toEqual({ root: 1, octave: 1 });
    state = stepBy(state, -1, fixed(0));
    expect(state.rotation).toEqual({ root: 1, octave: "manual" });
    expect(state.key.octave).toBe(4);
    state = stepBy(state, -1, fixed(0));
    expect(state.rotation).toEqual({ root: 1, octave: "manual" });
    expect(state.key.octave).toBe(2);
    state = stepBy(state, -1, fixed(0));
    expect(state.rotation).toEqual({ root: 5, octave: "manual" });
    expect(state.key.octave).toBe(3);
    // A new question in the octave: not one asked in the last.
    expect(state.question.root).toMatch(/3$/);
    // Below a step's first drill: the step before's last.
    state = stepBy(state, -1, fixed(0));
    expect(currentProgress(state)).toMatchObject({ step: 2, drill: 3 });
  });

  it("are kept for each group", () => {
    const stage3 = changeStep(progressive(), 9, fixed(0));
    const minor = changeScale(stage3, "minor", fixed(0));
    expect(minor.rotation).toEqual({ root: 5, octave: "manual" });
    const major = changeScale(minor, "major", fixed(0));
    expect(major.rotation).toEqual({ root: 1, octave: 1 });
  });

  it("switch to free practice when the octave is changed by hand (#137)", () => {
    // In the low octave drill, an answer in another octave mustn't count
    // towards it.
    const low = atDrill(progressive(), 2, 1);
    expect(low.key.octave).toBe(2);
    const changed = changeOctave(low, 4, fixed(0));
    expect(changed.progressive).toBe(false);
    expect(changed.key.octave).toBe(4);
    expect(changed.question.root).toMatch(/4$/);
    // The progress is kept, and back on, the drill sets its octave again.
    expect(changed.progress).toEqual(low.progress);
    const back = setProgressive(changed, true, fixed(0));
    expect(currentProgress(back)).toMatchObject({ step: 2, drill: 1 });
    expect(back.key.octave).toBe(2);
  });

  it("switch to free practice when the rotation is changed by hand", () => {
    const stage1 = atDrill(progressive(), 2, 1);
    const changed = changeRotation(stage1, { octave: 5 });
    expect(changed.progressive).toBe(false);
    expect(changed.rotation).toEqual({ root: 1, octave: 5 });
    // Back on, it carries on from the low drill.
    expect(setProgressive(changed, true, fixed(0)).rotation).toEqual({
      root: 1,
      octave: "manual",
    });
  });

  it("ask questions at a stage without a newest interval", () => {
    let state = changeStep(progressive(), 9, fixed(0));
    // Fewer than 20, so the group isn't completed and moved on from (#120).
    for (let i = 0; i < 10; i++) state = answerRight(state);
    expect(names(state)).toHaveLength(7);
  });
});

describe("the course", () => {
  /**
   * Progressive Major, both directions mixed, at its top step's last drill,
   * one answer from complete: the course's third level, after Major
   * ascending and descending.
   */
  function oneFromComplete(): QuizState {
    const state = withPoints(atDrill(progressiveBoth(), 6, 3), TO_MOVE_UP, 5);
    let progress = withProgress(
      state.progress,
      "major",
      "ascending",
      goToStep("major", 99),
    );
    progress = withProgress(
      progress,
      "major",
      "descending",
      goToStep("major", 99),
    );
    return { ...state, progress };
  }

  it("moves on to the next group at Next after completing one", () => {
    const before = oneFromComplete();
    const asked = before.question;
    const done = answerQuestion(before, asked.interval);
    // Still Major for the answer just given, with its feedback.
    expect(done.scale).toBe("major");
    expect(done.question).toBe(asked);
    expect(done.reached).toBe("complete");
    expect(done.courseNext).toEqual({ scale: "minor", track: "ascending" });

    const next = nextQuestion(done, fixed(0.5));
    expect(next.scale).toBe("minor");
    // The course's next level is ascending: the direction changes too.
    expect(next.mode).toBe("ascending");
    expect(next.question.direction).toBe("ascending");
    expect(next.courseNext).toBeNull();
    expect(next.enteredLevel).toEqual({ scale: "minor", track: "ascending" });
    // At step 4: P5, P8, m3, P4, M2, focused on the minor 3rd.
    expect(currentProgress(next)).toMatchObject({ step: 4, focus: "3m" });
    expect(names(next).sort()).toEqual(["2M", "3m", "4P", "5P", "8P"]);
    expect(next.rotation).toEqual({ root: 5, octave: "manual" });
    expect(["2M", "3m", "4P", "5P", "8P"]).toContain(next.question.interval);
    // The note lasts until the next answer.
    expect(
      answerQuestion(next, next.question.interval).enteredLevel,
    ).toBeNull();
  });

  it("asks the new interval more often there", () => {
    const next = nextQuestion(
      answerQuestion(oneFromComplete(), oneFromComplete().question.interval),
      fixed(0.5),
    );
    let state = next;
    const counts = new Map<string, number>();
    let seed = 1;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) % 2 ** 32;
      return seed / 2 ** 32;
    };
    for (let i = 0; i < 5000; i++) {
      state = nextQuestion(state, random);
      const name = state.question.interval;
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    // The minor 3rd, not the major 2nd at the end of the step.
    expect(counts.get("3m") ?? 0).toBeGreaterThan(
      1.4 * (counts.get("2M") ?? 0),
    );
  });

  it("still moves on after another answer, as after a reload", () => {
    const done = answerQuestion(
      oneFromComplete(),
      oneFromComplete().question.interval,
    );
    // A reload asks a new question in the completed group first.
    const reloaded: QuizState = { ...done, lastResult: null };
    const answered = answerQuestion(reloaded, reloaded.question.interval);
    expect(answered.courseNext).toEqual({ scale: "minor", track: "ascending" });
    expect(nextQuestion(answered, fixed(0.5)).scale).toBe("minor");
  });

  it("keeps further progress you already have in the next group", () => {
    const before = oneFromComplete();
    const ahead: QuizState = {
      ...before,
      progress: withProgress(before.progress, "minor", "ascending", {
        step: 6,
        points: 0,
        newest: 0,
      }),
    };
    const next = nextQuestion(
      answerQuestion(ahead, ahead.question.interval),
      fixed(0.5),
    );
    expect(currentProgress(next).step).toBe(6);
  });

  it("stays put in a completed group you chose yourself", () => {
    const done = answerQuestion(
      oneFromComplete(),
      oneFromComplete().question.interval,
    );
    const minor = changeScale(done, "minor", fixed(0));
    expect(minor.courseNext).toBeNull();
    const back = changeScale(minor, "major", fixed(0));
    expect(nextQuestion(back, fixed(0.5)).scale).toBe("major");
  });

  it("doesn't move on by › to complete, or after the last group", () => {
    const complete = changeStep(progressive(), 10, fixed(0));
    expect(complete.courseNext).toBeNull();
    expect(nextQuestion(complete, fixed(0.5)).scale).toBe("major");
  });
});

describe("the course's directions (#137)", () => {
  /**
   * Progressive Major, this way, at the top step, one answer from moving
   * on from a drill: by default its last, where the octave changes every
   * question.
   */
  function oneFromTop(
    mode: "ascending" | "descending",
    before: QuizState = progressive(),
    drill = 3,
  ): QuizState {
    const state = atDrill(changeMode(before, mode, fixed(0)), 6, drill);
    return withPoints(state, TO_MOVE_UP, 5);
  }

  it("goes on from the middle octave to the low, keeping the answer", () => {
    const before = oneFromTop("ascending", progressive(), 0);
    const asked = before.question;
    const done = answerQuestion(before, asked.interval);
    expect(currentProgress(done)).toMatchObject({ step: 6, drill: 1 });
    expect(done.reached).toBe(1);
    expect(done.rotation).toEqual({ root: 1, octave: "manual" });
    expect(done.key.octave).toBe(2);
    // The answered question keeps its feedback; the next is low.
    expect(done.question).toBe(asked);
    expect(nextQuestion(done, fixed(0.5)).question.root).toMatch(/2$/);
  });

  it("completes ascending after the top step's drills", () => {
    const before = oneFromTop("ascending");
    expect(before.rotation).toEqual({ root: 1, octave: 1 });
    const done = answerQuestion(before, before.question.interval);
    expect(currentProgress(done).step).toBe(7);
    expect(done.reached).toBe("complete");
    expect(done.courseNext).toEqual({ scale: "major", track: "descending" });
  });

  it("moves on from ascending to descending, from step 1", () => {
    const before = oneFromTop("ascending");
    const done = answerQuestion(before, before.question.interval);
    const next = nextQuestion(done, fixed(0.5));
    expect(next.scale).toBe("major");
    expect(next.mode).toBe("descending");
    expect(next.question.direction).toBe("descending");
    expect(next.enteredLevel).toEqual({ scale: "major", track: "descending" });
    // Going down is new: the whole ladder again, as an ordinary step 1
    // whose newest is the octave, with no focus.
    expect(currentProgress(next)).toEqual({
      step: 1,
      drill: 0,
      points: 0,
      newest: 0,
    });
    expect(names(next)).toEqual(["5P", "8P"]);
    // Back in the middle octave for the steps.
    expect(next.key.octave).toBe(3);
    // Ascending's progress is kept.
    expect(next.progress.major?.ascending?.step).toBe(7);
  });

  it("moves on from descending to both, at the top step", () => {
    const up = oneFromTop("ascending");
    const descending = nextQuestion(
      answerQuestion(up, up.question.interval),
      fixed(0.5),
    );
    const before = oneFromTop("descending", descending);
    const done = answerQuestion(before, before.question.interval);
    expect(done.courseNext).toEqual({ scale: "major", track: "both" });
    const next = nextQuestion(done, fixed(0.5));
    expect(next.mode).toBe("both");
    expect(next.enteredLevel).toEqual({ scale: "major", track: "both" });
    // Every interval is known both ways, so nothing is new: the top step,
    // through its drills.
    expect(currentProgress(next)).toMatchObject({
      step: 6,
      drill: 0,
      focus: null,
    });
    expect(names(next)).toHaveLength(7);
  });

  it("starts Chromatic where Major takes it, with the minor 3rd new", () => {
    // Minor both ways, one answer from complete, after Major's and Minor's
    // other levels.
    let state = setProgressive(
      startQuiz(fixed(0), "both", DEFAULT_KEY, "minor"),
      true,
      fixed(0),
    );
    state = withPoints(atDrill(state, 6, 3), TO_MOVE_UP, 5);
    let progress = state.progress;
    for (const scale of ["major", "minor"] as const) {
      for (const track of ["ascending", "descending", "both"] as const) {
        if (scale === "minor" && track === "both") continue;
        progress = withProgress(progress, scale, track, goToStep(scale, 99));
      }
    }
    state = { ...state, progress };
    const done = answerQuestion(state, state.question.interval);
    expect(done.courseNext).toEqual({ scale: "chromatic", track: "ascending" });
    const next = nextQuestion(done, fixed(0.5));
    expect(next.scale).toBe("chromatic");
    // The completion belongs to Minor, not the level we've just entered.
    expect(next.reached).toBeNull();
    expect(currentProgress(next)).toMatchObject({ step: 6, focus: "3m" });
    expect(names(next).sort()).toEqual(
      ["2M", "3M", "3m", "4P", "5P", "6M", "8P"].sort(),
    );
  });

  it("moves on through the groups alone harmonically", () => {
    const harmonic = changeSound(progressive(), "harmonic", fixed(0));
    const before = withPoints(atDrill(harmonic, 6, 3), TO_MOVE_UP, 5);
    const done = answerQuestion(before, before.question.interval);
    expect(done.courseNext).toEqual({ scale: "minor", track: "harmonic" });
    const next = nextQuestion(done, fixed(0.5));
    expect(next.scale).toBe("minor");
    expect(next.sound).toBe("harmonic");
    // The direction setting is kept for going back to melodic.
    expect(next.mode).toBe("ascending");
  });

  it("moves on by › at complete, with a new question", () => {
    // Complete by ›, which doesn't move on by itself.
    const complete = stepBy(atDrill(progressive(), 6, 3), 1, fixed(0));
    expect(currentProgress(complete).step).toBe(7);
    expect(complete.courseNext).toBeNull();
    const next = stepBy(complete, 1, fixed(0));
    expect(next.scale).toBe("major");
    expect(next.mode).toBe("descending");
    expect(next.question.direction).toBe("descending");
    expect(next.lastResult).toBeNull();
    expect(next.enteredLevel).toEqual({ scale: "major", track: "descending" });
    expect(currentProgress(next)).toEqual({
      step: 1,
      drill: 0,
      points: 0,
      newest: 0,
    });
    // Ascending stays complete.
    expect(next.progress.major?.ascending?.step).toBe(7);
  });

  it("goes nowhere by › at complete after the last level, or off the course", () => {
    for (const scale of ["chromatic", "dorian"] as const) {
      const start = setProgressive(
        startQuiz(fixed(0), "both", DEFAULT_KEY, scale),
        true,
        fixed(0),
      );
      const complete = changeStep(start, 99, fixed(0));
      expect(stepBy(complete, 1, fixed(0))).toBe(complete);
    }
  });

  it("goes back a level by ‹ at step 1, where you left it", () => {
    const complete = changeStep(progressive(), 99, fixed(0));
    const descending = stepBy(complete, 1, fixed(0));
    const back = stepBy(descending, -1, fixed(0));
    expect(back.scale).toBe("major");
    expect(back.mode).toBe("ascending");
    expect(back.question.direction).toBe("ascending");
    expect(back.lastResult).toBeNull();
    expect(back.enteredLevel).toBeNull();
    expect(back.courseNext).toBeNull();
    // Ascending is still complete, and descending keeps its step 1.
    expect(currentProgress(back).step).toBe(7);
    expect(progressFor(back.progress, "major", "descending").step).toBe(1);
    // From Minor's first level back to Major's last, both ways.
    const minor = setProgressive(
      startQuiz(fixed(0), "ascending", DEFAULT_KEY, "minor"),
      true,
      fixed(0),
    );
    const major = stepBy(minor, -1, fixed(0));
    expect(major.scale).toBe("major");
    expect(major.mode).toBe("both");
  });

  it("goes nowhere by ‹ at the first level's step 1, or off the course", () => {
    const first = progressive();
    expect(stepBy(first, -1, fixed(0))).toBe(first);
    const dorian = changeScale(first, "dorian", fixed(0));
    expect(stepBy(dorian, -1, fixed(0))).toBe(dorian);
  });

  it("is cancelled by changing the direction by hand", () => {
    const before = oneFromTop("ascending");
    const done = answerQuestion(before, before.question.interval);
    const changed = changeMode(done, "both", fixed(0));
    expect(changed.courseNext).toBeNull();
    expect(nextQuestion(changed, fixed(0.5)).mode).toBe("both");
  });
});
