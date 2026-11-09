import { describe, expect, it } from "vitest";
import { WINDOW, goToStep, withProgress } from "./progress";
import {
  answerQuestion,
  askedIntervals,
  changeRotation,
  changeIntervals,
  changeMode,
  changeScale,
  changeSound,
  changeStep,
  currentProgress,
  nextQuestion,
  resetTally,
  setProgressive,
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

describe("setProgressive", () => {
  it("starts a group at its ladder's first two intervals", () => {
    const state = progressive();
    expect(state.progressive).toBe(true);
    expect(names(state)).toEqual(["5P", "8P"]);
    expect(["5P", "8P"]).toContain(state.question.interval);
  });

  it("keeps the current question if it's on the step", () => {
    // fixed(0.5) asks the Perfect 5th from Major.
    const free = startQuiz(fixed(0.5));
    expect(free.question.interval).toBe("5P");
    expect(setProgressive(free, true).question).toBe(free.question);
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
    const state = answerQuestion(progressive(), "5P");
    expect(currentProgress(state).recent).toHaveLength(1);
    const free = answerQuestion(startQuiz(fixed(0)), "5P");
    expect(free.progress).toEqual({});
  });

  it("move up after enough right answers, adding the next interval", () => {
    let state = progressive();
    for (let i = 0; i < WINDOW - 1; i++) state = answerRight(state);
    expect(currentProgress(state).step).toBe(1);
    expect(names(state)).toEqual(["5P", "8P"]);

    const asked = state.question;
    state = answerQuestion(state, asked.interval);
    expect(currentProgress(state)).toEqual({
      step: 2,
      recent: [],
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
      recent: [],
      newest: 0,
    });
    // Major's last place: complete, after its 6 steps and 3 stages.
    expect(currentProgress(changeStep(state, 99, fixed(0))).step).toBe(10);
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

describe("variety stages", () => {
  /** Progressive Major at its top interval step, one answer from stage 1. */
  function oneFromStage1(): QuizState {
    const state = changeStep(progressive(), 6, fixed(0));
    const recent = Array.from({ length: WINDOW }, () => ({
      interval: "5P" as const,
      correct: true,
    }));
    return {
      ...state,
      progress: withProgress(state.progress, "major", "ascending", {
        step: 6,
        recent,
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

  it("change the root with every question after the top interval step", () => {
    const before = oneFromStage1();
    const asked = before.question;
    const state = answerQuestion(before, asked.interval);
    expect(currentProgress(state).step).toBe(7);
    expect(state.rotation).toEqual({ root: 1, octave: "manual" });
    expect(state.askedInRoot).toBe(1);
    expect(state.reachedStage).toBe(1);
    expect(state.introduced).toBeNull();
    // The answered question stays; the whole group is still asked.
    expect(state.question).toBe(asked);
    expect(state.chosen).toBeNull();
    // The note lasts until the next answer.
    const next = nextQuestion(state, fixed(0.5));
    expect(next.reachedStage).toBe(1);
    expect(answerQuestion(next, "5P").reachedStage).toBeNull();
  });

  it("follow ‹ and › with the rotation", () => {
    let state = changeStep(progressive(), 9, fixed(0));
    expect(state.rotation).toEqual({ root: 1, octave: 1 });
    state = changeStep(state, 8, fixed(0));
    expect(state.rotation).toEqual({ root: 1, octave: 10 });
    state = changeStep(state, 6, fixed(0));
    expect(state.rotation).toEqual({ root: 5, octave: "manual" });
  });

  it("are kept for each group", () => {
    const stage2 = changeStep(progressive(), 8, fixed(0));
    const minor = changeScale(stage2, "minor", fixed(0));
    expect(minor.rotation).toEqual({ root: 5, octave: "manual" });
    const major = changeScale(minor, "major", fixed(0));
    expect(major.rotation).toEqual({ root: 1, octave: 10 });
  });

  it("switch to free practice when the rotation is changed by hand", () => {
    const stage1 = changeStep(progressive(), 7, fixed(0));
    const changed = changeRotation(stage1, { octave: 5 });
    expect(changed.progressive).toBe(false);
    expect(changed.rotation).toEqual({ root: 1, octave: 5 });
    // Back on, it carries on from stage 1.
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
  /** Progressive Major at its last stage, one answer from complete. */
  function oneFromComplete(): QuizState {
    const state = changeStep(progressive(), 9, fixed(0));
    const recent = Array.from({ length: WINDOW }, () => ({
      interval: "5P" as const,
      correct: true,
    }));
    return {
      ...state,
      progress: withProgress(state.progress, "major", "ascending", {
        step: 9,
        recent,
        newest: 0,
      }),
    };
  }

  it("moves on to the next group at Next after completing one", () => {
    const before = oneFromComplete();
    const asked = before.question;
    const done = answerQuestion(before, asked.interval);
    // Still Major for the answer just given, with its feedback.
    expect(done.scale).toBe("major");
    expect(done.question).toBe(asked);
    expect(done.reachedStage).toBe(4);
    expect(done.courseNext).toBe("minor");

    const next = nextQuestion(done, fixed(0.5));
    expect(next.scale).toBe("minor");
    expect(next.courseNext).toBeNull();
    expect(next.enteredGroup).toBe("minor");
    // At step 4: P5, P8, m3, P4, M2, focused on the minor 3rd.
    expect(currentProgress(next)).toMatchObject({ step: 4, focus: "3m" });
    expect(names(next).sort()).toEqual(["2M", "3m", "4P", "5P", "8P"]);
    expect(next.rotation).toEqual({ root: 5, octave: "manual" });
    expect(["2M", "3m", "4P", "5P", "8P"]).toContain(next.question.interval);
    // The note lasts until the next answer.
    expect(
      answerQuestion(next, next.question.interval).enteredGroup,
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
    expect(answered.courseNext).toBe("minor");
    expect(nextQuestion(answered, fixed(0.5)).scale).toBe("minor");
  });

  it("keeps further progress you already have in the next group", () => {
    const before = oneFromComplete();
    const ahead: QuizState = {
      ...before,
      progress: withProgress(before.progress, "minor", "ascending", {
        step: 6,
        recent: [],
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
