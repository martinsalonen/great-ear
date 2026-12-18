import { describe, expect, it } from "vitest";
import {
  BROKEN_SPACING,
  CHORD_DURATION,
  CHORD_VELOCITY,
  COMPARE_GAP,
  comparisonParts,
  endOf,
  eventsOf,
  introParts,
  keySteps,
  partAt,
  qualityParts,
  questionParts,
  rightAnswerParts,
  type ChordPart,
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
function chords(events: ReturnType<typeof eventsOf>): string[][] {
  const times = [...new Set(events.map((e) => e.time))];
  return times.map((t) =>
    events.filter((e) => e.time === t).map((e) => e.note),
  );
}

describe("questionParts", () => {
  it("plays the chord together, softer than a single note", () => {
    const events = eventsOf(questionParts(question));
    expect(chords(events)).toEqual([["E3", "G3", "Bb3", "C4"]]);
    expect(events.every((e) => e.velocity === CHORD_VELOCITY)).toBe(true);
    expect(endOf(events)).toBe(CHORD_DURATION);
  });

  it("plays it broken: each note from the lowest, then together", () => {
    const events = eventsOf(questionParts({ ...question, sound: "broken" }));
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

describe("comparisonParts (#161's review)", () => {
  it("plays the choice then the chord asked as heard, then both broken", () => {
    const events = eventsOf(comparisonParts(question, "maj7"));
    const played = chords(events);
    expect(played[0]).toEqual(["E3", "G3", "B3", "C4"]);
    expect(played[1]).toEqual(["E3", "G3", "Bb3", "C4"]);
    // Then broken: the choice's notes one by one, ending on the chord asked.
    expect(played.at(-1)).toEqual(["E3", "G3", "Bb3", "C4"]);
    expect(played.length).toBeGreaterThan(4);
  });

  it("plays a broken question's comparison once, broken", () => {
    const events = eventsOf(
      comparisonParts({ ...question, sound: "broken" }, "maj7"),
    );
    expect(chords(events).at(-1)).toEqual(["E3", "G3", "Bb3", "C4"]);
    expect(chords(events)).toHaveLength(10);
  });
});

describe("qualityParts and introParts", () => {
  it("play another quality in the question's place", () => {
    expect(chords(eventsOf(qualityParts(question, "m7")))).toEqual([
      ["Eb3", "G3", "Bb3", "C4"],
    ]);
  });

  it("introduce a quality after the one it's closest to, broken", () => {
    const events = eventsOf(
      introParts({ ...question, quality: "maj7" }, "maj7", "7"),
    );
    const played = chords(events);
    expect(played[4]).toEqual(["E3", "G3", "B3", "C4"]);
    expect(played.at(-1)).toEqual(["E3", "G3", "Bb3", "C4"]);
  });
});

describe("rightAnswerParts", () => {
  it("replies with the chord named, together, even after a broken one", () => {
    const events = eventsOf(rightAnswerParts({ ...question, sound: "broken" }));
    expect(chords(events)).toEqual([["E3", "G3", "Bb3", "C4"]]);
    expect(endOf(events)).toBe(CHORD_DURATION);
  });
});

describe("the parts of a playback (#23)", () => {
  it("say which chord sounds when, with its notes and sound", () => {
    const parts = comparisonParts(question, "maj7");
    expect(
      parts.map(({ quality, notes, sound }) => [quality, notes, sound]),
    ).toEqual([
      ["maj7", ["E3", "G3", "B3", "C4"], "together"],
      ["7", ["E3", "G3", "Bb3", "C4"], "together"],
      ["maj7", ["E3", "G3", "B3", "C4"], "broken"],
      ["7", ["E3", "G3", "Bb3", "C4"], "broken"],
    ]);
    const events = eventsOf(parts);
    // Each starts a pause after the one before ends, and the last ends
    // with the playback.
    expect(parts[0]?.start).toBe(0);
    for (const [i, part] of parts.entries()) {
      const before = parts[i - 1];
      if (before) expect(part.start).toBeCloseTo(before.end + COMPARE_GAP);
      const own = events.filter(
        (e) => e.time >= part.start - 1e-9 && e.time < part.end,
      );
      expect(endOf(own)).toBeCloseTo(part.end);
    }
    expect(parts.at(-1)?.end).toBe(endOf(events));
  });

  it("play a right answer's reply together", () => {
    expect(
      rightAnswerParts({ ...question, sound: "broken" }).map((p) => p.sound),
    ).toEqual(["together"]);
  });
});

describe("keySteps (#23)", () => {
  const midis = (notes: { midi: number }[] | null) =>
    notes?.map((n) => n.midi) ?? null;

  it("lights a chord played together at once, then gives the keys back", () => {
    const steps = keySteps(questionParts(question));
    expect(steps.map((s) => [s.time, midis(s.notes)])).toEqual([
      [0, [52, 55, 58, 60]],
      [CHORD_DURATION, null],
    ]);
    expect(steps[0]?.notes?.map((n) => n.note)).toEqual([
      "E3",
      "G3",
      "Bb3",
      "C4",
    ]);
  });

  it("lights a broken chord's keys in the order heard, and keeps them", () => {
    const parts = questionParts({ ...question, sound: "broken" });
    const steps = keySteps(parts);
    // Its notes struck together at the end light nothing new.
    expect(steps.map((s) => [s.time, midis(s.notes)])).toEqual([
      [0, [52]],
      [BROKEN_SPACING, [52, 55]],
      [2 * BROKEN_SPACING, [52, 55, 58]],
      [3 * BROKEN_SPACING, [52, 55, 58, 60]],
      [parts[0]?.end, null],
    ]);
  });

  it("shows each chord compared on its own, dark between them", () => {
    const parts: ChordPart[] = comparisonParts(
      { ...question, sound: "broken" },
      "maj7",
    );
    const steps = keySteps(parts);
    const [first, second] = parts;
    expect(steps.find((s) => s.time === first?.end)?.notes).toEqual([]);
    const lit = steps.filter((s) => s.notes && s.notes.length > 0);
    // The choice's B3 builds up first, then the asked chord's B♭3.
    expect(lit.at(3)?.notes?.map((n) => n.note)).toEqual([
      "E3",
      "G3",
      "B3",
      "C4",
    ]);
    expect(lit.at(4)?.time).toBe(second?.start);
    expect(lit.at(-1)?.notes?.map((n) => n.note)).toEqual([
      "E3",
      "G3",
      "Bb3",
      "C4",
    ]);
    expect(steps.at(-1)).toEqual({ time: second?.end, notes: null });
  });
});

describe("partAt (#23's review)", () => {
  const parts = comparisonParts({ ...question, sound: "broken" }, "maj7");

  it("names the chord each change of the keys belongs to", () => {
    const [chosen, asked] = parts;
    expect(
      keySteps(parts).map(({ time, notes }) => [
        partAt(parts, time)?.quality ?? null,
        notes?.length ?? null,
      ]),
    ).toEqual([
      [chosen?.quality, 1],
      [chosen?.quality, 2],
      [chosen?.quality, 3],
      [chosen?.quality, 4],
      // The pause between them, then the end: nothing.
      [null, 0],
      [asked?.quality, 1],
      [asked?.quality, 2],
      [asked?.quality, 3],
      [asked?.quality, 4],
      [null, null],
    ]);
    expect(chosen?.quality).toBe("maj7");
    expect(asked?.quality).toBe("7");
  });

  it("names nothing before the first chord", () => {
    expect(partAt(parts, -0.1)).toBeNull();
  });
});
