import { describe, expect, it } from "vitest";
import { intervalQuestion, rootNote, type IntervalName } from "./intervals";
import {
  NEWEST_ANSWERS,
  NEWEST_SHARE,
  drillsFor,
  lastStep,
  withProgress,
} from "./progress";
import {
  answerQuestion,
  changeScale,
  changeStep,
  currentProgress,
  stepBy,
  newestBoost,
  nextQuestion,
  resetTally,
  setProgressive,
  startQuiz,
  type QuizState,
} from "./quiz";
import { fromSaved, toSaved } from "./saved";
import { recordInHistory, type History } from "./weighting";

const fixed = (value: number) => () => value;

/** For tests that ask a great many questions: CI's runners are shared and
 * can be ten times slower than a laptop, past the 5 s default (#184). */
const MANY_QUESTIONS_TIMEOUT = 20_000;

/**
 * The quiz, now asking `interval` from its key's root, the way it was
 * asking. Set directly, so a test doesn't depend on which random number
 * gives which interval (#192).
 */
function asking(state: QuizState, interval: IntervalName): QuizState {
  const { direction } = state.question;
  return {
    ...state,
    question: intervalQuestion(rootNote(state.key), interval, direction, true),
  };
}

/** A repeatable stand-in for Math.random (a linear congruential generator). */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 2 ** 32;
    return state / 2 ** 32;
  };
}

/** How often each interval is asked over `count` questions, unanswered. */
function asked(state: QuizState, count: number): Map<IntervalName, number> {
  const random = seeded(42);
  const counts = new Map<IntervalName, number>();
  let current = state;
  for (let i = 0; i < count; i++) {
    current = nextQuestion(current, random);
    const name = current.question.interval;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return counts;
}

/**
 * The intervals asked with nothing missed: the first question, then 7,000
 * more with seed 42, unanswered. Worked out once, on first use, and shared by
 * the tests of how often each comes up and whether one repeats straight away.
 */
let unmissed: readonly IntervalName[] | undefined;
function unmissedSequence(): readonly IntervalName[] {
  if (unmissed === undefined) {
    const random = seeded(42);
    let state = startQuiz(fixed(0));
    const sequence = [state.question.interval];
    for (let i = 0; i < 7000; i++) {
      state = nextQuestion(state, random);
      sequence.push(state.question.interval);
    }
    unmissed = sequence;
  }
  return unmissed;
}

/** `times` wrong answers of `chosen` for `asked`, ascending. */
function missed(
  history: History,
  times: number,
  asked: IntervalName,
  chosen: IntervalName,
): History {
  let result = history;
  for (let i = 0; i < times; i++) {
    result = recordInHistory(result, "ascending", asked, chosen);
  }
  return result;
}

describe("answers are remembered for weighting", () => {
  it("records what was picked, per direction, right or wrong", () => {
    let state = asking(startQuiz(fixed(0)), "2M");
    state = answerQuestion(state, "3M");
    expect(state.history).toEqual({ ascending: { "2M": ["3M"] } });
    state = answerQuestion(asking(nextQuestion(state, fixed(0.5)), "5P"), "5P");
    expect(state.history.ascending?.["5P"]).toEqual(["5P"]);
  });

  it("is cleared by Reset stats", () => {
    const state = answerQuestion(startQuiz(fixed(0)), "3M");
    expect(resetTally(state).history).toEqual({});
  });

  it("is kept in the save, with unknown names left out", () => {
    const state = answerQuestion(startQuiz(fixed(0)), "3M");
    const saved = JSON.parse(JSON.stringify(toSaved(state))) as object;
    expect(fromSaved(saved, fixed(0))?.history).toEqual(state.history);
    const edited = {
      ...saved,
      history: {
        ascending: { "2M": ["3M", "9X", 7], "4P": "nope" },
        sideways: { "2M": ["2M"] },
      },
    };
    expect(fromSaved(edited, fixed(0))?.history).toEqual({
      ascending: { "2M": ["3M"] },
    });
  });
});

describe("the next question", () => {
  it("is evenly spread with nothing missed", () => {
    // The 7,000 questions after the first, as before they were shared.
    const counts = new Map<IntervalName, number>();
    for (const name of unmissedSequence().slice(1)) {
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    expect([...counts.keys()].sort(), "intervals asked").toEqual([
      "2M",
      "3M",
      "4P",
      "5P",
      "6M",
      "7M",
      "8P",
    ]);
    for (const [name, count] of counts) {
      expect(count, `${name} asked ${count} times`).toBeGreaterThan(800);
      expect(count, `${name} asked ${count} times`).toBeLessThan(1200);
    }
  });

  it("asks an interval you keep missing much more often", () => {
    // The 4th missed 5 times: weight 4 against 1 for the rest. The 5th,
    // picked for it, weighs 1 + 5 halves, which also reaches the most.
    const state: QuizState = {
      ...startQuiz(fixed(0)),
      history: missed({}, 5, "4P", "2M"),
    };
    const counts = asked(state, 7000);
    const fourth = counts.get("4P") ?? 0;
    const third = counts.get("3M") ?? 0;
    expect(fourth).toBeGreaterThan(2.5 * third);
    // Every interval is still asked.
    expect(counts.size).toBe(7);
  });

  it("follows the direction the answers were in", () => {
    // Missed going up, asked going down: no difference.
    const state: QuizState = {
      ...startQuiz(fixed(0), "descending"),
      history: missed({}, 5, "4P", "2M"),
    };
    const counts = asked(state, 7000);
    expect(counts.get("4P") ?? 0).toBeLessThan(1200);
  });

  it("repeats an interval straight away only if it needs practice", () => {
    // The 4th missed for the 5th: both weigh more than 1. The rest don't.
    const random = seeded(7);
    let state: QuizState = {
      ...startQuiz(fixed(0)),
      history: missed({}, 5, "4P", "5P"),
    };
    const repeated = new Set<IntervalName>();
    for (let i = 0; i < 2000; i++) {
      const next = nextQuestion(state, random);
      if (next.question.interval === state.question.interval) {
        repeated.add(next.question.interval);
      }
      state = next;
    }
    expect([...repeated].sort()).toEqual(["4P", "5P"]);
  });

  it("never repeats one straight away with nothing missed", () => {
    // From the first question on, so the first one asked after it counts too.
    // Questions are counted from 1, the first question.
    const sequence = unmissedSequence();
    const at = sequence.findIndex(
      (name, i) => i > 0 && name === sequence[i - 1],
    );
    const repeat =
      at === -1 ? undefined : { question: at + 1, interval: sequence[at] };
    expect(repeat, "first immediate repeat").toBeUndefined();
  });
});

describe("in progressive practice", () => {
  /** Major at step 3: the 3rd, 4th, 5th and octave; the 4th is newest. */
  const step3 = () =>
    changeStep(
      setProgressive(startQuiz(fixed(0)), true, fixed(0)),
      3,
      fixed(0),
    );

  it("asks the newest interval twice as often until it has its answers", () => {
    // It weighs 2 against 1, and so can come again straight away, at half
    // that; the others can't. After it: it 1 in 4, each other 1 in 4.
    // After another: it 2 in 4, the other two 1 in 4. In the long run it's
    // asked 2/5 of the time and each other 1/5: twice as often.
    const counts = asked(step3(), 6000);
    const newest = counts.get("4P") ?? 0;
    const other = counts.get("3M") ?? 0;
    expect(newest / other).toBeGreaterThan(1.8);
    expect(newest / other).toBeLessThan(2.2);
  });

  it("keeps asking it twice as often once it has them, in every drill (#137)", () => {
    let state = step3();
    for (const { mode } of drillsFor("melodic", 3)) {
      expect(state.mode).toBe(mode);
      const done: QuizState = {
        ...state,
        progress: withProgress(state.progress, "major", "melodic", {
          ...currentProgress(state),
          newest: NEWEST_ANSWERS,
        }),
      };
      const counts = asked(done, 6000);
      const newest = counts.get("4P") ?? 0;
      const other = counts.get("3M") ?? 0;
      expect(newest / other).toBeGreaterThan(1.8);
      expect(newest / other).toBeLessThan(2.2);
      state = stepBy(state, 1, fixed(0));
    }
  });

  it("keeps the newest about a third of the questions on a bigger step", () => {
    // Major at step 5: the 2nd, 3rd, 4th, 5th, 6th and octave; the 6th is
    // newest. Double would be 2 in 7. It weighs 2.5 against 5, a third of
    // the weight; as the interval just asked doesn't come straight back,
    // that's about 0.325 of the questions in the long run (#193).
    const counts = asked(changeStep(step3(), 5, fixed(0)), 6000);
    const share = (counts.get("6M") ?? 0) / 6000;
    expect(share).toBeGreaterThan(0.3);
    expect(share).toBeLessThan(0.37);
  });

  it(
    "keeps the newest of 12 about a third of the questions too",
    { timeout: MANY_QUESTIONS_TIMEOUT },
    () => {
      // Chromatic's top step: double would be 2 in 13. It weighs 5.5
      // against 11, a third of the weight. The interval just asked doesn't
      // come straight back: after another, the newest is 5.5 in 15.5; after
      // itself, it keeps half its weight (REPEAT_WEIGHT), 2.75 in 13.75. In
      // the long run that's 0.355 / (1 + 0.355 − 0.2), about 0.307 (#193).
      // Over 120,000 questions the share varies by about 0.0012 from seed
      // to seed, so 0.30 is about six times that below: no seed fails it.
      const chromatic = changeScale(step3(), "chromatic", fixed(0));
      const top = changeStep(chromatic, lastStep("chromatic"), fixed(0));
      const counts = asked(top, 120000);
      const share = (counts.get("4A") ?? 0) / 120000;
      expect(share).toBeGreaterThan(0.3);
      expect(share).toBeLessThan(0.33);
    },
  );

  it("still asks the newest more after mistakes on it, on a big step", () => {
    const chromatic = changeScale(step3(), "chromatic", fixed(0));
    const top = changeStep(chromatic, lastStep("chromatic"), fixed(0));
    let history: History = {};
    for (let i = 0; i < 2; i++) {
      history = recordInHistory(history, "ascending", "4A", "5P");
    }
    const counts = asked({ ...top, history }, 12000);
    const share = (counts.get("4A") ?? 0) / 12000;
    // 3 × 5.5 = 16.5 against 11 + 0.5 × 2 for the 5th picked twice, held
    // back a little by not repeating a question: well over a third.
    expect(share).toBeGreaterThan(0.42);
  });

  it("asks every interval alike once the group is complete", () => {
    const complete = changeStep(
      setProgressive(startQuiz(fixed(0)), true, fixed(0)),
      99,
      fixed(0),
    );
    const counts = asked(complete, 6000);
    const top = counts.get("7M") ?? 0;
    const other = counts.get("3M") ?? 0;
    expect(top / other).toBeGreaterThan(0.8);
    expect(top / other).toBeLessThan(1.25);
  });
});

describe("newestBoost", () => {
  it("is double up to 5 intervals, where double is already a third", () => {
    for (const count of [2, 3, 4, 5]) expect(newestBoost(count)).toBe(2);
  });

  it(`grows to give the newest ${NEWEST_SHARE.toFixed(2)} of the weight`, () => {
    for (const count of [6, 8, 12]) {
      const boost = newestBoost(count);
      expect(boost).toBeGreaterThan(2);
      expect(boost / (boost + count - 1)).toBeCloseTo(NEWEST_SHARE);
    }
  });
});
