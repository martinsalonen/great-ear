import { describe, expect, it } from "vitest";
import {
  answerMemory,
  askMemory,
  canAnswerMemory,
  canPlayMemory,
  COMPLETE,
  oneListen,
  readMemory,
  saveMemory,
  stepMemory,
} from "./memoryQuiz";
import { memoryPlayback } from "./memorySchedule";
import { COMPARE_GAP, QUARTER } from "./degreeSchedule";

const start = readMemory(null);
const random = () => 0.001;
const scored = { ...start, example: false };

describe("Musical memory", () => {
  it("waits for a complete hearing and leaves the example unscored", () => {
    const initial = askMemory(start);
    expect(initial.question.example).toBe(true);
    for (const state of [
      initial,
      { ...initial, busy: true },
      { ...initial, busy: true, heard: true },
    ]) {
      expect(canAnswerMemory(state)).toBe(false);
      expect(answerMemory(state, 2)).toBe(state);
    }
    for (const choice of [0, 2]) {
      const done = answerMemory({ ...initial, heard: true }, choice);
      expect(done.progress).toEqual(scored);
      expect(done.question).toBe(initial.question);
      expect(readMemory(saveMemory(done.progress))).toEqual(scored);
    }
  });

  it("uses the same generator in both drills and only limits One listen before an answer", () => {
    for (const drill of [0, 2, 4]) {
      const practice = askMemory({ ...scored, drill }, random);
      const once = askMemory({ ...scored, drill: drill + 1 }, random);
      expect(once.question).toEqual({ ...practice.question, drill: drill + 1 });
      expect(once.question.first).toHaveLength(4 + drill / 2);
      expect(canPlayMemory(once)).toBe(true);
      expect(canPlayMemory({ ...once, busy: true })).toBe(false);
      expect(canPlayMemory({ ...practice, heard: true })).toBe(true);
      expect(canPlayMemory({ ...once, heard: true })).toBe(false);
      expect(canPlayMemory(answerMemory({ ...once, heard: true }, 1))).toBe(
        true,
      );
    }
  });

  it("scores once, floors misses at zero and keeps the question through every promotion", () => {
    for (let drill = 0; drill < COMPLETE; drill++) {
      const ask = (points: number) => ({
        ...askMemory({ ...scored, drill, points }, random),
        heard: true,
      });
      const state = ask(7);
      expect(answerMemory(state, -1)).toBe(state);
      expect(answerMemory(state, state.question.first.length)).toBe(state);
      expect(answerMemory(state, 1).progress).toEqual({
        ...scored,
        drill,
        points: 4,
        answered: 1,
      });
      expect(answerMemory(ask(2), 1).progress.points).toBe(0);
      const done = answerMemory(state, 0);
      expect(done.progress).toEqual({
        ...scored,
        drill: drill + 1,
        correct: 1,
        answered: 1,
      });
      expect(done.question).toBe(state.question);
      expect(answerMemory(done, 1)).toBe(done);
      expect(readMemory(saveMemory(done.progress))).toEqual(done.progress);
    }
    const last = askMemory({ ...scored, drill: COMPLETE });
    expect(oneListen(last.question.drill)).toBe(true);
    expect(last.question.first).toHaveLength(6);
    expect(answerMemory({ ...last, heard: true }, 0).progress.drill).toBe(
      COMPLETE,
    );
    expect(stepMemory(last, 1)).toBe(last);
    expect(stepMemory(last, -1).progress.drill).toBe(5);
  });

  it("restores progress alone, validates saves and resets points on a manual move", () => {
    const progress = { ...scored, points: 4, answered: 12, correct: 10 };
    const state = askMemory(readMemory(saveMemory(progress)));
    expect(state).toMatchObject({
      progress,
      busy: false,
      heard: false,
      chosen: null,
    });
    expect(stepMemory(state, -1)).toBe(state);
    expect(stepMemory(state, 1).progress).toEqual({
      ...progress,
      drill: 1,
      points: 0,
    });
    expect(readMemory(saveMemory({ ...progress, correct: 13 }))).toEqual({
      ...progress,
      answered: 0,
      correct: 0,
    });
    for (const bad of [
      { version: 2, progress },
      {},
      null,
      saveMemory({ ...progress, points: 8 }),
      saveMemory({ ...progress, drill: -1 }),
      saveMemory({ ...progress, drill: COMPLETE }),
    ])
      expect(readMemory(bad)).toEqual(start);
  });

  it("schedules the same two phrases on replay with a gap and no cadence", () => {
    const { question } = askMemory(start);
    const pair = memoryPlayback(question);
    expect(pair.events.map((e) => e.midi)).toEqual([
      60, 62, 64, 62, 60, 62, 67, 62,
    ]);
    expect(pair.cues.map((c) => c.slot)).toEqual([
      0,
      1,
      2,
      3,
      null,
      0,
      1,
      2,
      3,
    ]);
    expect(pair.events[0]?.time).toBe(0);
    expect(pair.events[4]?.time).toBeCloseTo(5 * QUARTER + COMPARE_GAP);
    expect(pair.end).toBeCloseTo(10 * QUARTER + COMPARE_GAP);
    expect(memoryPlayback(question)).toEqual(pair);
  });

  it.each([0, 2, 5])(
    "compares the changed slot %i and its available neighbours",
    (changed) => {
      const { question } = askMemory(
        { ...scored, drill: 5 },
        () => (changed + 0.1) / 6,
      );
      expect(question.changed).toBe(changed);
      const pair = memoryPlayback(question);
      const clip = memoryPlayback(question, true);
      const slots = [changed - 1, changed, changed + 1].filter(
        (i) => i >= 0 && i < 6,
      );
      expect(clip.cues.map((c) => c.slot)).toEqual([...slots, null, ...slots]);
      expect(clip.events.map((e) => e.midi)).toEqual(
        [0, 6].flatMap((offset) =>
          slots.map((i) => pair.events[offset + i]!.midi),
        ),
      );
      for (let i = 0; i < 6; i++) {
        const first = pair.events[i]!,
          second = pair.events[i + 6]!;
        expect(second.midi !== first.midi).toBe(i === changed);
        expect(second.duration).toBe(first.duration);
        expect(second.time - first.time).toBeCloseTo(7 * QUARTER + COMPARE_GAP);
      }
    },
  );
});
