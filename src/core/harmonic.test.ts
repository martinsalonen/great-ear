import { Note } from "tonal";
import { describe, expect, it } from "vitest";
import {
  firstHarmonicLesson,
  previewFor,
  previewNotes,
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

  it("breaks down both opening sounds and finishes each with the pair", () => {
    const state = guided();
    const before = toSaved(state);
    const lesson = previewFor(state)!;
    const { events, steps, end } = previewNotes(lesson);
    expect(steps.map((s) => s.caption)).toEqual([
      "Together",
      "Lower note",
      "Upper note",
      "Together",
      "Together",
      "Lower note",
      "Upper note",
      "Together",
    ]);
    expect(steps.map((s) => s.question.interval)).toEqual([
      "5P",
      "5P",
      "5P",
      "5P",
      "8P",
      "8P",
      "8P",
      "8P",
    ]);
    expect(end).toBeGreaterThan(6);
    expect(end).toBeLessThan(6.5);
    for (const step of steps) {
      expect(
        events.filter((e) => e.time === step.time).map((e) => e.midi),
      ).toEqual(step.notes.map((n) => n.midi));
    }
    expect(
      previewNotes(lesson, lesson.examples[0]).steps.map(
        (s) => s.question.interval,
      ),
    ).toEqual(["5P", "5P", "5P", "5P"]);
    expect(toSaved(state)).toEqual(before);
  });

  it("plays the familiar sound once, then breaks down the new one", () => {
    const { steps, end } = previewNotes(previewFor(guided("major", 3))!);
    expect(steps.map((s) => s.question.interval)).toEqual([
      "3M",
      "4P",
      "4P",
      "4P",
      "4P",
    ]);
    expect(steps.map((s) => s.notes.length)).toEqual([2, 2, 1, 1, 2]);
    expect(end).toBeGreaterThan(5);
    expect(end).toBeLessThan(5.5);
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
    expect(steps.map((s) => s.time)).toEqual([0, 0.93, 2.13]);
    expect(events.slice(2).map((e) => ({ ...e, time: 0 }))).toEqual(
      harmonicEvents(q),
    );
    expect(end).toBeCloseTo(3.63);
  });
});
