import { describe, expect, it } from "vitest";
import {
  HARMONIC_DURATION,
  HARMONIC_VELOCITY,
  NOTE_DURATION,
  NOTE_SPACING,
  harmonicEvents,
  melodicEvents,
  questionEvents,
} from "./schedule";

describe("melodicEvents", () => {
  it("plays the root, then the top note one spacing later", () => {
    expect(
      melodicEvents({
        root: "C4",
        top: "E4",
        interval: "3M",
        direction: "ascending",
      }),
    ).toEqual([
      { note: "C4", midi: 60, time: 0, duration: NOTE_DURATION },
      { note: "E4", midi: 64, time: NOTE_SPACING, duration: NOTE_DURATION },
    ]);
  });

  it("plays the top note first, then down to the root, when descending", () => {
    expect(
      melodicEvents({
        root: "C4",
        top: "E4",
        interval: "3M",
        direction: "descending",
      }),
    ).toEqual([
      { note: "E4", midi: 64, time: 0, duration: NOTE_DURATION },
      { note: "C4", midi: 60, time: NOTE_SPACING, duration: NOTE_DURATION },
    ]);
  });

  it("numbers notes spelled with sharps and flats by their pitch", () => {
    // F# major's 7th is E#, the same key on a piano as F.
    const events = melodicEvents({
      root: "F#4",
      top: "E#5",
      interval: "7M",
      direction: "ascending",
    });
    expect(events.map((event) => [event.note, event.midi])).toEqual([
      ["F#4", 66],
      ["E#5", 77],
    ]);
    expect(
      melodicEvents({
        root: "Db2",
        top: "Gb2",
        interval: "4P",
        direction: "descending",
      }).map((event) => event.midi),
    ).toEqual([42, 37]);
  });

  it("rejects a note that isn't one", () => {
    expect(() =>
      melodicEvents({
        root: "H4",
        top: "C5",
        interval: "2M",
        direction: "ascending",
      }),
    ).toThrow(RangeError);
  });

  it("ends each note before the next one starts", () => {
    expect(NOTE_DURATION).toBeLessThan(NOTE_SPACING);
    expect(NOTE_DURATION).toBeGreaterThan(0);
  });
});

describe("harmonicEvents", () => {
  const fifth = {
    root: "C4",
    top: "G4",
    interval: "5P",
    direction: "harmonic",
  } as const;

  it("plays both notes together, lower first, longer and softer", () => {
    expect(harmonicEvents(fifth)).toEqual([
      {
        note: "C4",
        midi: 60,
        time: 0,
        duration: HARMONIC_DURATION,
        velocity: HARMONIC_VELOCITY,
      },
      {
        note: "G4",
        midi: 67,
        time: 0,
        duration: HARMONIC_DURATION,
        velocity: HARMONIC_VELOCITY,
      },
    ]);
    expect(HARMONIC_DURATION).toBeGreaterThan(NOTE_DURATION);
    expect(HARMONIC_VELOCITY).toBeLessThan(1);
  });

  it("is what questionEvents plays for a harmonic question", () => {
    expect(questionEvents(fifth)).toEqual(harmonicEvents(fifth));
    const up = { ...fifth, direction: "ascending" } as const;
    expect(questionEvents(up)).toEqual(melodicEvents(up));
    // Melodic notes keep the piano's own velocity.
    expect(questionEvents(up).every((e) => e.velocity === undefined)).toBe(
      true,
    );
  });
});
