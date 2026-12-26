import { describe, expect, it } from "vitest";
import { DEFAULT_KEY } from "./intervals";
import { TO_MOVE_UP, goToStep, progressFor, withProgress } from "./progress";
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
  changeRound,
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
    progress: withProgress(state.progress, state.scale, state.sound, {
      ...currentProgress(state),
      points,
      newest,
    }),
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

  it("move on to the descending before adding an interval (#5)", () => {
    let state = progressive();
    for (let i = 0; i < TO_MOVE_UP; i++) state = answerRight(state);
    expect(currentProgress(state)).toMatchObject({ step: 1, drill: 1 });
    expect(state.reached).toBe(1);
    expect(state.introduced).toBeNull();
    expect(names(state)).toEqual(["5P", "8P"]);
    expect(state.key.octave).toBe(3);
    expect(state.question.direction).toBe("descending");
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

  it("switches to Free when picking a direction and resumes the saved drill", () => {
    const up = withPoints(atStep3(), 8, 3);
    const down = changeMode(up, "descending", fixed(0));
    expect(down.progressive).toBe(false);
    expect(down.question.direction).toBe("descending");
    expect(names(down)).toEqual(names(up));
    const answered = answerRight(down);
    expect(answered.progress).toEqual(up.progress);
    const back = setProgressive(answered, true, fixed(0));
    expect(currentProgress(back)).toEqual(currentProgress(up));
    expect(back.mode).toBe("ascending");
    expect(back.question.direction).toBe("ascending");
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
      progress: withProgress(
        {},
        "major",
        "melodic",
        goToStep("major", 4, "melodic"),
      ),
    };
    expect(resetTally(state).progress).toEqual(state.progress);
  });
});

describe("octave drills (#137), once the variety stages (#119)", () => {
  /** Progressive Major at its top interval step, one answer from its low drill. */
  function oneFromStage1(): QuizState {
    return withPoints(atDrill(progressive(), 6, 2), TO_MOVE_UP - 1, 5);
  }

  it("change the root every 5 questions at the interval steps", () => {
    // Not a fixed root, whose notes you could learn instead (#125).
    const free = changeRotation(startQuiz(fixed(0)), { octave: 1 });
    const on = setProgressive(free, true, fixed(0));
    expect(on.rotation).toEqual({ root: 5, octave: "manual" });
  });

  it("counts five questions from the first one on a newly earned step", () => {
    const last = withPoints(atDrill(progressive(), 1, 3), 11, 5);
    let next = answerRight(last);
    expect(currentProgress(next).step).toBe(2);
    const root = next.key.root;
    for (let i = 1; i <= 5; i++) {
      expect(next.key.root).toBe(root);
      expect(next.askedInRoot).toBe(i);
      next = answerRight(next);
    }
    expect(next.key.root).not.toBe(root);
  });

  it("change the root with every question in the low octave", () => {
    const before = oneFromStage1();
    const asked = before.question;
    const state = answerQuestion(before, asked.interval);
    expect(currentProgress(state)).toMatchObject({ step: 6, drill: 3 });
    expect(state.rotation).toEqual({ root: 1, octave: "manual" });
    expect(state.key.octave).toBe(2);
    expect(state.askedInRoot).toBe(1);
    expect(state.reached).toBe(3);
    expect(state.introduced).toBeNull();
    // The answered question stays; the whole group is still asked.
    expect(state.question).toBe(asked);
    expect(state.chosen).toBeNull();
    // The note lasts until the next answer.
    const next = nextQuestion(state, fixed(0.5));
    expect(next.reached).toBe(3);
    expect(answerQuestion(next, "5P").reached).toBeNull();
  });

  it("follow ‹ and › with the rotation, and the octave", () => {
    let state = atDrill(progressive(), 3, 5);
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
    expect(state.mode).toBe("both");
    state = stepBy(state, -1, fixed(0));
    expect(state.mode).toBe("descending");
    state = stepBy(state, -1, fixed(0));
    expect(state.mode).toBe("ascending");
    // Below a step's first drill: the step before's last.
    state = stepBy(state, -1, fixed(0));
    expect(currentProgress(state)).toMatchObject({ step: 2, drill: 5 });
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
    const low = atDrill(progressive(), 2, 3);
    expect(low.key.octave).toBe(2);
    const changed = changeOctave(low, 4, fixed(0));
    expect(changed.progressive).toBe(false);
    expect(changed.key.octave).toBe(4);
    expect(changed.question.root).toMatch(/4$/);
    // The progress is kept, and back on, the drill sets its octave again.
    expect(changed.progress).toEqual(low.progress);
    const back = setProgressive(changed, true, fixed(0));
    expect(currentProgress(back)).toMatchObject({ step: 2, drill: 3 });
    expect(back.key.octave).toBe(2);
  });

  it("switch to free practice when the rotation is changed by hand", () => {
    const stage1 = atDrill(progressive(), 2, 3);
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
  function oneFromComplete(): QuizState {
    return withPoints(atDrill(progressive(), 6, 5), TO_MOVE_UP - 1, 5);
  }

  it("moves on to the next group at Next after completing one", () => {
    const before = oneFromComplete();
    const asked = before.question;
    const done = answerQuestion(before, asked.interval);
    // Still Major for the answer just given, with its feedback.
    expect(done.scale).toBe("major");
    expect(done.question).toBe(asked);
    expect(done.reached).toBe("complete");
    expect(done.courseNext).toEqual({ scale: "minor", track: "melodic" });

    const next = nextQuestion(done, fixed(0.5));
    expect(next.scale).toBe("minor");
    // The course's next level is ascending: the direction changes too.
    expect(next.mode).toBe("ascending");
    expect(next.question.direction).toBe("ascending");
    expect(next.courseNext).toBeNull();
    expect(next.enteredLevel).toEqual({ scale: "minor", track: "melodic" });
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

  it("keeps the minor third as the focus when navigating Minor's entry step", () => {
    let state = answerRight(oneFromComplete());
    for (const by of [1, -1] as const) {
      for (let i = 1; i < 6; i++) {
        state = stepBy(state, by, fixed(0));
        expect(currentProgress(state)).toMatchObject({
          step: 4,
          drill: by === 1 ? i : 5 - i,
          focus: "3m",
        });
      }
    }
  });

  it.each(["melodic", "harmonic"] as const)(
    "direct %s round selection teaches the same interval as entering Minor from Major",
    (sound) => {
      const initial = changeSound(progressive(), sound, fixed(0));
      const completed = changeStep(initial, 7, fixed(0));
      const minor = changeScale(completed, "minor", fixed(0));
      const direct = changeRound(minor, 4, 1, fixed(0));
      const sequential = stepBy(stepBy(completed, 1, fixed(0)), 1, fixed(0));
      expect(currentProgress(direct)).toEqual(currentProgress(sequential));
      expect(currentProgress(direct)).toMatchObject({
        step: 4,
        drill: 1,
        focus: "3m",
      });
      expect(currentProgress(changeRound(minor, 3, 0))).not.toHaveProperty(
        "focus",
      );
      for (const step of [5, 7]) {
        const later = changeRound(minor, step, 0, fixed(0));
        expect(currentProgress(changeRound(later, 4, 1, fixed(0)))).toEqual(
          currentProgress(direct),
        );
      }
      const fresh = changeScale(initial, "minor", fixed(0));
      expect(currentProgress(changeRound(fresh, 4, 1))).not.toHaveProperty(
        "focus",
      );
      const saved = withPoints(direct, 7, 3);
      expect(changeRound(saved, 4, 1)).toBe(saved);
      expect(currentProgress(changeRound(saved, 4, 2))).toMatchObject({
        focus: "3m",
        points: 0,
        newest: 0,
      });
    },
  );

  it.each(["melodic", "harmonic"] as const)(
    "earning %s Minor step 4 from below keeps the same target as Step up",
    (sound) => {
      const completed = changeStep(
        changeSound(progressive(), sound),
        7,
        fixed(0),
      );
      const minor = changeScale(completed, "minor", fixed(0));
      const last = sound === "melodic" ? 5 : 3;
      const before = withPoints(changeRound(minor, 3, last, fixed(0)), 11, 5);
      const earned = answerQuestion(before, before.question.interval);
      expect(earned.introduced).toBe("3m");
      expect(currentProgress(earned)).toEqual(
        currentProgress(stepBy(before, 1, fixed(0))),
      );
    },
  );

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
    expect(answered.courseNext).toEqual({ scale: "minor", track: "melodic" });
    expect(nextQuestion(answered, fixed(0.5)).scale).toBe("minor");
  });

  it("keeps further progress you already have in the next group", () => {
    const before = oneFromComplete();
    const ahead: QuizState = {
      ...before,
      progress: withProgress(before.progress, "minor", "melodic", {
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

describe("directions within a step (#5)", () => {
  it("keeps the answered question and the interval set through every change of direction and octave", () => {
    let state = changeStep(progressive(), 2, fixed(0));
    for (const [drill, mode] of [
      "ascending",
      "descending",
      "both",
      "both",
      "both",
      "both",
    ].entries()) {
      expect(currentProgress(state)).toMatchObject({
        step: 2,
        drill,
        points: 0,
        newest: 0,
      });
      expect(state.mode).toBe(mode);
      if (mode !== "both") expect(state.question.direction).toBe(mode);
      expect(names(state)).toEqual(["3M", "5P", "8P"]);
      const asked = state.question;
      const done = answerQuestion(
        withPoints(state, TO_MOVE_UP - 1, 5),
        asked.interval,
      );
      expect(done.question).toBe(asked);
      expect(done.lastResult?.correct).toBe(true);
      expect(done.reached).toBe(drill === 5 ? null : drill + 1);
      expect(done.introduced).toBe(drill === 5 ? "4P" : null);
      expect(done.courseNext).toBeNull();
      state = nextQuestion(done, fixed(0.5));
    }
    expect(currentProgress(state)).toMatchObject({ step: 3, drill: 0 });
    expect(state.mode).toBe("ascending");
    expect(state.question.direction).toBe("ascending");
    expect(state.key.octave).toBe(3);
  });

  it("starts Chromatic where Major takes it, with the minor 3rd new", () => {
    const minor = changeScale(progressive(), "minor", fixed(0));
    const at = withPoints(atDrill(minor, 6, 5), TO_MOVE_UP - 1, 5);
    const state = {
      ...at,
      progress: withProgress(
        at.progress,
        "major",
        "melodic",
        goToStep("major", 99, "melodic"),
      ),
    };
    const done = answerQuestion(state, state.question.interval);
    expect(done.courseNext).toEqual({ scale: "chromatic", track: "melodic" });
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
    const complete = stepBy(atDrill(progressive(), 6, 5), 1, fixed(0));
    expect(currentProgress(complete).step).toBe(7);
    expect(complete.courseNext).toBeNull();
    const next = stepBy(complete, 1, fixed(0));
    expect(next.scale).toBe("minor");
    expect(next.mode).toBe("ascending");
    expect(next.question.direction).toBe("ascending");
    expect(next.lastResult).toBeNull();
    expect(next.enteredLevel).toEqual({ scale: "minor", track: "melodic" });
    expect(currentProgress(next)).toEqual({
      step: 4,
      drill: 0,
      points: 0,
      newest: 0,
      focus: "3m",
    });
    expect(next.progress.major?.melodic?.step).toBe(7);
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
    const minor = changeStep(stepBy(complete, 1, fixed(0)), 1, fixed(0));
    const back = stepBy(minor, -1, fixed(0));
    expect(back.scale).toBe("major");
    expect(back.mode).toBe("both");
    expect(back.question).not.toBe(minor.question);
    expect(back.lastResult).toBeNull();
    expect(back.enteredLevel).toBeNull();
    expect(back.courseNext).toBeNull();
    expect(currentProgress(back).step).toBe(7);
    expect(progressFor(back.progress, "minor", "melodic").step).toBe(1);
    const fresh = stepBy(
      changeScale(progressive(), "minor", fixed(0)),
      -1,
      fixed(0),
    );
    expect(fresh.scale).toBe("major");
    expect(fresh.mode).toBe("ascending");
  });

  it("goes nowhere by ‹ at the first level's step 1, or off the course", () => {
    const first = progressive();
    expect(stepBy(first, -1, fixed(0))).toBe(first);
    const dorian = changeScale(first, "dorian", fixed(0));
    expect(stepBy(dorian, -1, fixed(0))).toBe(dorian);
  });

  it("is cancelled by changing the direction by hand", () => {
    const before = withPoints(atDrill(progressive(), 6, 5), 11, 5);
    const done = answerQuestion(before, before.question.interval);
    const changed = changeMode(done, "descending", fixed(0));
    expect(changed.courseNext).toBeNull();
    expect(nextQuestion(changed, fixed(0.5)).mode).toBe("descending");
  });
});

it("jumps to a course round without discarding points for the current one", () => {
  const initial = withPoints(progressive(), 5, 1);
  expect(changeRound(initial, 1, 0)).toBe(initial);
  const moved = changeRound(initial, 2, 3, fixed(0));
  expect(currentProgress(moved)).toEqual(
    currentProgress(atDrill(initial, 2, 3)),
  );
  expect(moved.mode).toBe("both");
  expect(moved.key.octave).toBe(2);
  const free = setProgressive(initial, false);
  expect(changeRound(free, 2, 1)).toBe(free);
});
