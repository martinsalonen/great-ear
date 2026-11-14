import { describe, expect, it } from "vitest";
import {
  BROKEN_SPACING,
  CHORD_DURATION,
  CHORD_VELOCITY,
  comparisonEvents,
  endOf,
  introEvents,
  qualityEvents,
  questionEvents,
  rightAnswerEvents,
} from "./chordSchedule";
import type { ChordQuestion } from "./chords";

const question: ChordQuestion = {
  root: "C",
  octave: 3,
  quality: "7",
  inversion: 1,
  shift: 0,
  sound: "together",
};

/** The chords played, as note names, by start time. */
function chords(events: ReturnType<typeof questionEvents>): string[][] {
  const times = [...new Set(events.map((e) => e.time))];
  return times.map((t) =>
    events.filter((e) => e.time === t).map((e) => e.note),
  );
}

describe("questionEvents", () => {
  it("plays the chord together, softer than a single note", () => {
    const events = questionEvents(question);
    expect(chords(events)).toEqual([["E3", "G3", "Bb3", "C4"]]);
    expect(events.every((e) => e.velocity === CHORD_VELOCITY)).toBe(true);
    expect(endOf(events)).toBe(CHORD_DURATION);
  });

  it("plays it broken: each note from the lowest, then together", () => {
    const events = questionEvents({ ...question, sound: "broken" });
    const starts = events.map((e) => e.time);
    expect(starts.slice(0, 4)).toEqual([
      0,
      BROKEN_SPACING,
      2 * BROKEN_SPACING,
      3 * BROKEN_SPACING,
    ]);
    expect(chords(events).at(-1)).toEqual(["E3", "G3", "Bb3", "C4"]);
  });
});

describe("comparisonEvents (#161's review)", () => {
  it("plays the choice then the chord asked as heard, then both broken", () => {
    const events = comparisonEvents(question, "maj7");
    const played = chords(events);
    expect(played[0]).toEqual(["E3", "G3", "B3", "C4"]);
    expect(played[1]).toEqual(["E3", "G3", "Bb3", "C4"]);
    // Then broken: the choice's notes one by one, ending on the chord asked.
    expect(played.at(-1)).toEqual(["E3", "G3", "Bb3", "C4"]);
    expect(played.length).toBeGreaterThan(4);
  });

  it("plays a broken question's comparison once, broken", () => {
    const events = comparisonEvents({ ...question, sound: "broken" }, "maj7");
    expect(chords(events).at(-1)).toEqual(["E3", "G3", "Bb3", "C4"]);
    expect(chords(events)).toHaveLength(10);
  });
});

describe("qualityEvents and introEvents", () => {
  it("play another quality in the question's place", () => {
    expect(chords(qualityEvents(question, "m7"))).toEqual([
      ["Eb3", "G3", "Bb3", "C4"],
    ]);
  });

  it("introduce a quality after the one it's closest to, broken", () => {
    const events = introEvents({ ...question, quality: "maj7" }, "maj7", "7");
    const played = chords(events);
    expect(played[4]).toEqual(["E3", "G3", "B3", "C4"]);
    expect(played.at(-1)).toEqual(["E3", "G3", "Bb3", "C4"]);
  });
});

describe("rightAnswerEvents", () => {
  it("replies with the chord named, together, even after a broken one", () => {
    const events = rightAnswerEvents({ ...question, sound: "broken" });
    expect(chords(events)).toEqual([["E3", "G3", "Bb3", "C4"]]);
    expect(endOf(events)).toBe(CHORD_DURATION);
  });
});
