import { describe, expect, it } from "vitest";
import { WINDOW, goToStep, withProgress } from "./progress";
import {
  answerQuestion,
  askedIntervals,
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
    expect(currentProgress(changeStep(state, 99, fixed(0))).step).toBe(6);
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
