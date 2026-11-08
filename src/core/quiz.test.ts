import { describe, expect, it } from "vitest";
import {
  answerQuestion,
  emptyTally,
  intervalAccuracy,
  nextQuestion,
  startQuiz,
  totals,
} from "./quiz";

const fixed = (value: number) => () => value;

describe("startQuiz", () => {
  it("starts with a question, an empty tally and no answer", () => {
    const state = startQuiz(fixed(1 / 7)); // 3M
    expect(state.question).toEqual({ root: "C4", top: "E4", interval: "3M" });
    expect(state.tally).toEqual(emptyTally());
    expect(state.lastResult).toBeNull();
    expect(totals(state.tally)).toEqual({ answered: 0, correct: 0 });
  });
});

describe("answerQuestion", () => {
  it("counts a right answer for the interval that was asked", () => {
    const state = answerQuestion(startQuiz(fixed(1 / 7)), "3M");
    expect(state.lastResult).toEqual({ chosen: "3M", correct: true });
    expect(state.tally["3M"]).toEqual({ answered: 1, correct: 1 });
    expect(totals(state.tally)).toEqual({ answered: 1, correct: 1 });
  });

  it("counts a wrong answer against the interval that was asked", () => {
    const state = answerQuestion(startQuiz(fixed(1 / 7)), "5P");
    expect(state.lastResult).toEqual({ chosen: "5P", correct: false });
    expect(state.tally["3M"]).toEqual({ answered: 1, correct: 0 });
    expect(state.tally["5P"]).toEqual({ answered: 0, correct: 0 });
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
    expect(start.tally["3M"]).toEqual({ answered: 0, correct: 0 });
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
    expect(intervalAccuracy(state.tally, "3M")).toBe(0);

    state = answerQuestion(state, "3M"); // right
    state = nextQuestion(state, fixed(0)); // 2M
    state = answerQuestion(state, "2M"); // right
    state = nextQuestion(state, fixed(0)); // 3M (2M excluded)
    expect(state.question.interval).toBe("3M");
    state = answerQuestion(state, "4P"); // wrong

    expect(state.tally["3M"]).toEqual({ answered: 2, correct: 1 });
    expect(intervalAccuracy(state.tally, "3M")).toBe(50);
    expect(intervalAccuracy(state.tally, "2M")).toBe(100);
    expect(intervalAccuracy(state.tally, "8P")).toBe(0);
    expect(totals(state.tally)).toEqual({ answered: 3, correct: 2 });
  });
});
