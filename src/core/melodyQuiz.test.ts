import { describe, expect, it } from "vitest";
import { startDrill, melodyCourseComplete } from "./melodyProgress";
import {
  enterNote,
  hearingsLeft,
  melodyStarted,
  nextMelodyQuestion,
  noteTotals,
  playbackEnded,
  requestPlayback,
  resetMelodyStats,
  startMelodyCourse,
  stepMelodyBy,
  takeBack,
  type MelodyQuizState,
} from "./melodyQuiz";
import type { Tune } from "./melodies";
import { toSavedMelodies, fromSavedMelodies } from "./melodySaved";

const fixed = () => 0;
function hear(state: MelodyQuizState) {
  return playbackEnded(melodyStarted(requestPlayback(state)));
}

function answer(
  state: MelodyQuizState,
  notes: Tune = state.question.notes.slice(state.entered.length),
) {
  return notes.reduce(enterNote, hear(state));
}

function reload(state: MelodyQuizState) {
  const restored = fromSavedMelodies(
    JSON.parse(JSON.stringify(toSavedMelodies(state))),
    fixed,
  );
  if (!restored) throw new Error("could not restore");
  return restored;
}

describe("answering a melody", () => {
  it.each(["practice", "recall"] as const)(
    "counts the first note once in %s, including after a retry",
    (drill) => {
      const first = startMelodyCourse(fixed, startDrill(1, drill));
      expect(enterNote(first, 2)).toBe(first);
      const loading = requestPlayback(first);
      expect(requestPlayback(loading)).toBe(loading);
      const failed = playbackEnded(loading);
      expect(failed).toEqual(first);
      expect(melodyStarted(failed)).toBe(failed);
      const playing = melodyStarted(requestPlayback(failed));
      expect(requestPlayback(playing)).toBe(playing);
      expect(melodyStarted(playing)).toBe(playing);
      expect(enterNote(playing, 1)).toBe(playing);
      const heard = playbackEnded(playing);
      expect(heard.hearings).toBe(1);
      const partial = enterNote(heard, 2);
      const replay = hear(partial);
      expect(replay.question).toBe(first.question);
      expect(replay.entered).toEqual([1, 2]);
      expect(takeBack(replay).entered).toEqual([1]);
      expect(takeBack(heard)).toBe(heard);
      expect(nextMelodyQuestion(partial)).toBe(partial);
      expect(enterNote(partial, 8)).toBe(partial);
      const third = hear(replay);
      expect(hearingsLeft(third)).toBe(drill === "recall" ? 0 : Infinity);
      if (drill === "recall") expect(requestPlayback(third)).toBe(third);
      else expect(hear(third).hearings).toBe(4);
      const complete = enterNote(enterNote(third, 2), 1);
      expect(hearingsLeft(complete)).toBe(Infinity);
      expect(requestPlayback(complete).playback).toBe("pending");
      expect(hear(complete)).toEqual(complete);
      expect(takeBack(complete)).toBe(complete);
      expect(enterNote(complete, 1)).toBe(complete);
    },
  );

  it.each(["practice", "recall"] as const)(
    "accepts entry and undo during a replay in %s",
    (drill) => {
      const first = startMelodyCourse(fixed, startDrill(1, drill));
      const partial = enterNote(hear(first), 2);
      const pending = requestPlayback(partial);
      expect(takeBack(pending).entered).toEqual([1]);
      const replay = melodyStarted(pending);
      expect(requestPlayback(replay)).toBe(replay);
      const tapped = enterNote(replay, 3);
      expect(tapped.entered).toEqual([1, 2, 3]);
      expect(takeBack(tapped)).toEqual(replay);
      const done = enterNote(tapped, 2);
      expect(done.stats.tunes.answered).toBe(1);
      expect(enterNote(done, 1)).toBe(done);
      expect(requestPlayback(done).playback).toBe("pending");
    },
  );

  it("allows comparisons to replace a pending or playing comparison", () => {
    const done = answer(startMelodyCourse(fixed, startDrill(2, "recall")));
    const pending = requestPlayback(done);
    expect(requestPlayback(pending)).not.toBe(pending);
    const playing = melodyStarted(pending);
    const replacement = requestPlayback(playing);
    expect(replacement.playback).toBe("pending");
    expect(playbackEnded(melodyStarted(replacement))).toEqual(done);
  });

  it("clears stats and session weighting without changing the course or current tune", () => {
    const first = startMelodyCourse(fixed);
    const done = answer(first, [3, 3, 3]);
    expect(done.history.missed.size).toBeGreaterThan(0);
    const partial = enterNote(hear(nextMelodyQuestion(done, fixed)), 2);
    const reset = resetMelodyStats(partial);
    expect(reset).toEqual({
      ...partial,
      stats: first.stats,
      history: first.history,
    });
    expect(enterNote(enterNote(reset, 3), 2).stats.tunes.answered).toBe(1);
  });

  it("checks the E D D C example once and uses the last occurrence of a degree for review", () => {
    const state = startMelodyCourse(fixed, startDrill(2));
    const question = { ...state.question, notes: [3, 2, 2, 1] as const };
    const done = answer({ ...state, question }, [3, 1, 2, 1]);
    expect(done.lastResult).toEqual({
      correct: [true, false, true, true],
      perfect: false,
    });
    expect(done.stats.degrees[2]).toEqual({ answered: 2, correct: 1 });
    expect(done.stats.tunes).toEqual({ answered: 1, correct: 0 });
    expect(noteTotals(done.stats)).toEqual({ answered: 4, correct: 3 });
    expect(done.history.missed.size).toBe(0);
    expect(answer({ ...state, question }, [3, 2, 1, 1]).history.missed).toEqual(
      new Set([2]),
    );
    expect(state.history.missed.size).toBe(0);
    expect(state.stats.degrees).toEqual({});
    expect(answer({ ...state, question }).lastResult?.perfect).toBe(true);
  });

  it("gives do for free, then keeps only the last three tunes across key changes", () => {
    let s = startMelodyCourse(fixed);
    const seen: Tune[] = [];
    expect(s.question.introduce).toBe(true);
    const first = s.question.tonic;
    for (let i = 0; i < 5; i++) {
      expect(s.question.tonic).toBe(first);
      seen.push(s.question.notes);
      const done = answer(s);
      expect(noteTotals(done.stats)).toEqual({
        answered: (i + 1) * 3,
        correct: (i + 1) * 3,
      });
      expect(done.progress.points).toBe((i + 1) * 3);
      s = nextMelodyQuestion(done, () => i * 0.18);
      expect(s.question.introduce).toBe(false);
      expect(s.entered).toEqual([1]);
      expect(s.hearings).toBe(0);
    }
    expect(s.question.tonic).not.toBe(first);
    expect(s.history.recent).toEqual(seen.slice(-3));
  });

  it("leaves the old tune available for comparison until Next introduces the new step", () => {
    const s = startMelodyCourse(fixed, {
      ...startDrill(1, "recall"),
      points: 27,
      streak: 1,
      completed: 10,
    });
    const done = answer(s);
    expect(done.progress).toEqual(startDrill(2));
    expect(done.question).toBe(s.question);
    const next = nextMelodyQuestion(done, fixed);
    expect(next.question).toMatchObject({
      step: 2,
      drill: "practice",
      introduce: true,
    });
    expect(next.entered).toEqual([]);
    expect(next.lastResult).toBeNull();
    expect(next.question.tonic).not.toBe(s.question.tonic);
  });

  it("moves by drill and leaves stats intact", () => {
    const first = startMelodyCourse(fixed);
    expect(stepMelodyBy(first, -1)).toBe(first);
    const done = answer(first);
    const recall = stepMelodyBy(done, 1, fixed);
    expect(recall.stats).toEqual(done.stats);
    expect(recall.progress).toEqual(startDrill(1, "recall"));
    expect(recall.question.introduce).toBe(false);
    const next = nextMelodyQuestion(answer(recall), fixed);
    expect(next.question.tonic).not.toBe(recall.question.tonic);
    const two = stepMelodyBy(next, 1, fixed);
    expect(two.question.introduce).toBe(true);
    expect(stepMelodyBy(two, -1, fixed).progress).toEqual(recall.progress);
  });

  it("can finish all 18 drills with correct answers", () => {
    let seed = 83;
    const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
    let s = startMelodyCourse(random);
    const drills = new Set<string>();
    for (let i = 0; i < 1000 && !melodyCourseComplete(s.progress); i++) {
      drills.add(s.question.step + s.question.drill);
      const done = answer(s);
      expect(done.question.courseWasComplete).toBe(false);
      s = nextMelodyQuestion(done, random);
    }
    expect(drills.size).toBe(18);
    expect(melodyCourseComplete(s.progress)).toBe(true);
    expect(s.question.courseWasComplete).toBe(true);
    expect(s.progress).toMatchObject({
      step: 9,
      drill: "complete",
      points: 30,
      streak: 2,
    });
    expect(s.stats.tunes.correct).toBe(s.stats.tunes.answered);
    expect(reload(s).progress).toEqual(s.progress);
    expect(stepMelodyBy(s, 1, fixed)).toBe(s);
    const back = stepMelodyBy(s, -1, fixed);
    expect(back.progress).toEqual(startDrill(9, "recall"));
    const returned = stepMelodyBy(back, 1, fixed);
    expect(melodyCourseComplete(returned.progress)).toBe(true);
    expect(melodyCourseComplete(reload(returned).progress)).toBe(true);
    expect(returned.question.notes).toHaveLength(8);
    expect(returned.question.courseWasComplete).toBe(true);
    expect(returned.stats).toEqual(s.stats);
  });
});

describe("Melodies saves", () => {
  it("recognises full final Recall counters and only allows completion at the end", () => {
    const progress = {
      ...startDrill(9, "recall"),
      points: 30,
      streak: 2,
      completed: 8,
    };
    const restored = fromSavedMelodies({ version: 1, progress }, fixed);
    expect(restored?.progress).toEqual({ ...progress, drill: "complete" });
    expect(restored?.question.drill).toBe("recall");
    expect(restored?.question.courseWasComplete).toBe(true);
    const invalid = { ...progress, step: 8, drill: "complete" };
    expect(
      fromSavedMelodies({ version: 1, progress: invalid }, fixed)?.progress,
    ).toEqual(startDrill());
  });

  it("restores course and separate do counts but discards a partial tune and its hearings", () => {
    const initial = startMelodyCourse(fixed, startDrill(6, "recall"));
    const done = answer({
      ...initial,
      question: { ...initial.question, notes: [1, 8, 5, 8, 1] },
    });
    const partial = enterNote(hear(nextMelodyQuestion(done, fixed)), 5);
    const restored = reload(partial);
    expect(restored.progress).toEqual({
      step: 6,
      drill: "recall",
      points: 5,
      target: 2,
      streak: 1,
      completed: 1,
    });
    expect(restored.stats).toEqual(done.stats);
    expect(restored.stats.degrees[1]?.correct).toBe(2);
    expect(restored.stats.degrees[8]?.correct).toBe(2);
    expect(restored.history.recent).toEqual([]);
    expect(restored.entered).toEqual([]);
    expect(restored.hearings).toBe(0);
    expect(restored.lastResult).toBeNull();
  });

  it("counts completed answers, even misses, across reloads in step 9", () => {
    let s = startMelodyCourse(fixed, startDrill(9));
    for (let i = 1; i <= 3; i++) {
      expect(s.question.notes).toHaveLength(7);
      const wrong = answer(s, [8, 8, 8, 8, 8, 8, 8]);
      expect(wrong.lastResult?.perfect).toBe(false);
      s = reload(wrong);
      expect(s.progress.completed).toBe(i);
    }
    expect(s.question.notes).toHaveLength(8);
  });

  it("recovers a damaged save with a completed nonfinal drill", () => {
    const saved = toSavedMelodies(startMelodyCourse(fixed));
    const progress = {
      ...startDrill(3),
      points: 999,
      target: 999,
      completed: 10,
    };
    const restored = fromSavedMelodies({ ...saved, progress }, fixed);
    if (!restored) throw new Error("could not restore");
    expect(restored.progress).toEqual(startDrill(3));
    expect(answer(restored).progress.points).toBe(4);
  });

  it("validates the format, bounds the counters and drops impossible stats", () => {
    for (const data of [
      null,
      undefined,
      [],
      { version: "1" },
      { version: 2 },
    ]) {
      expect(fromSavedMelodies(data)).toBeNull();
    }
    const progress = {
      step: 3,
      drill: "recall",
      points: -5,
      target: 10,
      streak: 9,
      completed: 1,
    };
    const stats = {
      degrees: {
        1: { correct: 2, answered: 1 },
        2: { answered: 2, correct: 1 },
        9: { answered: 1, correct: 1 },
      },
      tunes: { answered: 1.5, correct: 1 },
    };
    const restored = fromSavedMelodies({ version: 1, progress, stats }, fixed);
    expect(restored?.stats).toEqual({
      degrees: { 2: { answered: 2, correct: 1 } },
      tunes: { answered: 0, correct: 0 },
    });
    expect(restored?.progress).toEqual({
      ...progress,
      points: 0,
      target: 5,
      streak: 1,
    });
    for (const broken of [
      {},
      null,
      { step: 10, drill: "practice" },
      { step: 2, drill: "unknown" },
    ]) {
      expect(
        fromSavedMelodies({ version: 1, progress: broken }, fixed)?.progress,
      ).toEqual(startDrill());
    }
  });
});
