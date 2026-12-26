import { Note } from "tonal";
import { describe, expect, it } from "vitest";
import {
  firstHarmonicLesson,
  previewFor,
  firstExample,
  splitNotes,
} from "./harmonic";
import { intervalQuestion, TONICS, type Scale } from "./intervals";
import {
  answerQuestion,
  changeSound,
  setProgressive,
  startQuiz,
  stepBy,
} from "./quiz";
import { fromSaved, toSaved } from "./saved";
import { harmonicEvents } from "./schedule";

function guided(scale: Scale = "major", step = 1, focus?: string) {
  return fromSaved(
    {
      version: 1,
      settings: { sound: "harmonic", progressive: true, scale },
      progress: { [scale]: { harmonic: { step, drill: 0, focus } } },
    },
    () => 0,
  )!;
}

describe("harmonic previews", () => {
  it("only opens automatically for Major's first drill with no harmonic answers", () => {
    const initial = guided();
    expect(firstHarmonicLesson(initial)).toBe(true);
    expect(firstHarmonicLesson(stepBy(initial, 1))).toBe(false);
    expect(firstHarmonicLesson(guided("minor"))).toBe(false);
    expect(firstHarmonicLesson(answerQuestion(initial, "5P"))).toBe(false);
    const free = setProgressive(initial, false);
    expect(firstHarmonicLesson(free)).toBe(false);
    expect(previewFor(free)).toBeNull();
    expect(
      firstHarmonicLesson(setProgressive(answerQuestion(free, "8P"), true)),
    ).toBe(false);
    const melodic = setProgressive(startQuiz(), true);
    expect(previewFor(melodic)).toBeNull();
    expect(
      firstHarmonicLesson(
        changeSound(answerQuestion(melodic, "5P"), "harmonic"),
      ),
    ).toBe(true);
    expect(previewFor(guided("major", 7))).toBeNull();
  });

  it.each([
    ["major", 1, undefined, "8P", "5P"],
    ["major", 2, undefined, "3M", "5P"],
    ["major", 3, undefined, "4P", "3M"],
    ["minor", 4, "3m", "3m", "2M"],
    ["minor", 6, undefined, "7m", "6m"],
    ["chromatic", 6, "3m", "3m", "3M"],
    ["chromatic", 8, undefined, "7M", "7m"],
    ["chromatic", 9, undefined, "6m", "6M"],
    ["chromatic", 11, undefined, "4A", "4P"],
  ] as const)(
    "compares the focus with its closest available choice in %s step %i",
    (scale, step, focus, target, comparison) => {
      const lesson = previewFor(guided(scale, step, focus))!;
      expect(lesson.examples.map((q) => q.interval)).toEqual([
        comparison,
        target,
      ]);
    },
  );

  it("keeps the examples on their own root, independent of the scored interval", () => {
    const quiz = guided();
    for (const tonic of TONICS) {
      const state = {
        ...quiz,
        question: intervalQuestion(tonic + "3", "5P", "harmonic"),
      };
      const lesson = previewFor(state)!;
      const [a, b] = lesson.examples;
      expect(a.root).toBe(b.root);
      expect(
        Math.abs(Note.chroma(a.root)! - Note.chroma(tonic)!),
      ).toBeGreaterThanOrEqual(3);
      expect(
        previewFor({
          ...state,
          question: intervalQuestion(tonic + "3", "8P", "harmonic"),
        }),
      ).toEqual(lesson);
    }
  });

  it("stays on one example and opens later lessons on their focus", () => {
    const quiz = guided();
    const before = toSaved(quiz);
    const lesson = previewFor(quiz)!;
    expect(firstExample(lesson)).toBe(lesson.examples[0]);
    for (const card of lesson.examples) {
      const { steps, events, end } = splitNotes(card, "example");
      expect(steps.map((step) => step.caption)).toEqual([
        "Lower note",
        "Upper note",
        "Together",
      ]);
      expect(steps.every((step) => step.question === card)).toBe(true);
      expect(steps.map((step) => step.notes.length)).toEqual([1, 1, 2]);
      expect(end).toBeGreaterThan(2.5);
      expect(end).toBeLessThan(3);
      for (const step of steps) {
        expect(events.filter((event) => event.time === step.time)).toEqual(
          step.notes,
        );
      }
    }
    const later = previewFor(guided("major", 3))!;
    expect(firstExample(later).interval).toBe("4P");
    expect(later.examples[0].interval).toBe("3M");
    expect(toSaved(quiz)).toEqual(before);
  });

  it.each(["feedback", "example", "slow"] as const)(
    "spaces the three attacks evenly and syncs the keys at %s speed",
    (pace) => {
      const { events, steps } = splitNotes(
        intervalQuestion("Db3", "3m", "harmonic"),
        pace,
      );
      const spacing = events[1]!.time;
      expect(spacing).toBeGreaterThan(0);
      expect(events.map((note) => note.time)).toEqual([
        0,
        spacing,
        2 * spacing,
        2 * spacing,
      ]);
      expect(steps.map((step) => step.time)).toEqual([0, spacing, 2 * spacing]);
      expect(events[0]!.duration).toEqual(events[1]!.duration);
      expect(events[0]!.duration).toBeLessThan(spacing);
    },
  );

  it("plays a triplet ending on the unchanged harmonic question", () => {
    const q = intervalQuestion("F#3", "5P", "harmonic");
    const { events, steps, end } = splitNotes(q, "feedback");
    expect(events.map((e) => e.note)).toEqual(["F#3", "C#4", "F#3", "C#4"]);
    expect(steps.map((step) => step.caption)).toEqual([
      "Lower note",
      "Upper note",
      "Together",
    ]);
    expect(steps[0]!.time).toBe(0);
    expect(steps[1]!.time).toBeCloseTo(0.375, 3);
    expect(steps[2]!.time).toBeCloseTo(0.75, 3);
    expect(events[0]!.duration).toBeLessThan(events[1]!.time);
    expect(events[1]!.time + events[1]!.duration).toBeLessThan(events[2]!.time);
    expect(events.slice(2).map((event) => ({ ...event, time: 0 }))).toEqual(
      harmonicEvents(q),
    );
    expect(steps.flatMap((step) => step.notes)).toEqual(events);
    expect(end).toBeCloseTo(steps[2]!.time + 1.5);
  });

  it("splits the original pitches low to high and finishes with the exact question", () => {
    const q = intervalQuestion("Db2", "3m", "harmonic");
    const { events, steps, end } = splitNotes(q);
    expect(events.map((e) => e.note)).toEqual(["Db2", "Fb2", "Db2", "Fb2"]);
    expect(steps.map((s) => s.caption)).toEqual([
      "Lower note",
      "Upper note",
      "Together",
    ]);
    expect(steps.map((s) => s.time)).toEqual([0, 0.93, 1.86]);
    expect(events.slice(2).map((e) => ({ ...e, time: 0 }))).toEqual(
      harmonicEvents(q),
    );
    expect(end).toBeCloseTo(3.36);
  });
});
