import { describe, expect, it } from "vitest";
import {
  COMPARE_PAUSE,
  HARMONIC_DURATION,
  HARMONIC_VELOCITY,
  NOTE_DURATION,
  NOTE_SPACING,
  SECOND_NOTE_DURATION,
  LANDING_DURATION,
  comparison,
  harmonicEvents,
  keySteps,
  landingEvents,
  melodicEvents,
  questionEvents,
  sequenceEvents,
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
      {
        note: "E4",
        midi: 64,
        time: NOTE_SPACING,
        duration: SECOND_NOTE_DURATION,
      },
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
      {
        note: "C4",
        midi: 60,
        time: NOTE_SPACING,
        duration: SECOND_NOTE_DURATION,
      },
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

  it("holds the second note a little longer than the first", () => {
    expect(SECOND_NOTE_DURATION).toBeGreaterThan(NOTE_DURATION);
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
    expect(HARMONIC_DURATION).toBeGreaterThan(SECOND_NOTE_DURATION);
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

describe("sequenceEvents", () => {
  const third = {
    root: "C4",
    top: "E4",
    interval: "3M",
    direction: "ascending",
  } as const;
  const fourth = { ...third, top: "F4", interval: "4P" } as const;
  // A melodic interval ends when its second note does.
  const melodicLength = NOTE_SPACING + SECOND_NOTE_DURATION;

  it("plays one interval just as questionEvents does", () => {
    expect(sequenceEvents([third])).toEqual({
      events: questionEvents(third),
      parts: [{ question: third, start: 0, end: melodicLength }],
    });
  });

  it("plays the next interval a pause after the last one ends", () => {
    const { events, parts } = sequenceEvents([third, fourth]);
    const second = melodicLength + COMPARE_PAUSE;
    expect(events).toEqual([
      { note: "C4", midi: 60, time: 0, duration: NOTE_DURATION },
      {
        note: "E4",
        midi: 64,
        time: NOTE_SPACING,
        duration: SECOND_NOTE_DURATION,
      },
      { note: "C4", midi: 60, time: second, duration: NOTE_DURATION },
      {
        note: "F4",
        midi: 65,
        time: second + NOTE_SPACING,
        duration: SECOND_NOTE_DURATION,
      },
    ]);
    expect(parts).toEqual([
      { question: third, start: 0, end: melodicLength },
      { question: fourth, start: second, end: second + melodicLength },
    ]);
    // Nothing sounds during the pause.
    const first = parts[0];
    if (!first) throw new Error("expected a first part");
    expect(
      events.filter((e) => e.time + e.duration > first.end && e.time < second),
    ).toEqual([]);
  });

  it("times harmonic intervals by how long they're held", () => {
    const together = { ...third, direction: "harmonic" } as const;
    const { events, parts } = sequenceEvents([together, together], 0.5);
    expect(events.map((e) => e.time)).toEqual([
      0,
      0,
      HARMONIC_DURATION + 0.5,
      HARMONIC_DURATION + 0.5,
    ]);
    expect(events.every((e) => e.velocity === HARMONIC_VELOCITY)).toBe(true);
    expect(parts.map((p) => [p.start, p.end])).toEqual([
      [0, HARMONIC_DURATION],
      [HARMONIC_DURATION + 0.5, 2 * HARMONIC_DURATION + 0.5],
    ]);
  });

  it("plays nothing for no intervals", () => {
    expect(sequenceEvents([])).toEqual({ events: [], parts: [] });
  });
});

describe("comparison", () => {
  it("plays the interval chosen, then the one asked, from the same root", () => {
    const asked = {
      root: "D4",
      top: "A4",
      interval: "5P",
      direction: "ascending",
    } as const;
    expect(comparison(asked, "4P")).toEqual([
      { root: "D4", top: "G4", interval: "4P", direction: "ascending" },
      asked,
    ]);
  });

  it("keeps the direction asked, harmonic included", () => {
    for (const direction of ["descending", "harmonic"] as const) {
      const asked = {
        root: "C4",
        top: "E4",
        interval: "3M",
        direction,
      } as const;
      const [chosen, last] = comparison(asked, "3m");
      expect(chosen).toEqual({
        root: "C4",
        top: "Eb4",
        interval: "3m",
        direction,
      });
      expect(last).toBe(asked);
    }
  });

  it("spells the chosen interval's top note plainly", () => {
    // A major 3rd from B#3 is D##4; the app writes it as E4.
    const asked = {
      root: "B#3",
      top: "E#4",
      interval: "4P",
      direction: "ascending",
    } as const;
    expect(comparison(asked, "3M")[0]?.top).toBe("E4");
  });
});

describe("landingEvents", () => {
  const sixth = {
    root: "A3",
    top: "F#4",
    interval: "6M",
    direction: "ascending",
  } as const;

  it("plays only the note an ascending interval lands on: the top one", () => {
    expect(landingEvents(sixth)).toEqual([
      { note: "F#4", midi: 66, time: 0, duration: LANDING_DURATION },
    ]);
  });

  it("plays the root, going down, and the top note of two together", () => {
    const down = { ...sixth, direction: "descending" } as const;
    expect(landingEvents(down).map((e) => e.note)).toEqual(["A3"]);
    const together = { ...sixth, direction: "harmonic" } as const;
    expect(landingEvents(together).map((e) => e.note)).toEqual(["F#4"]);
    // At the piano's own velocity, not softened as for two notes at once.
    expect(landingEvents(together)[0]?.velocity).toBeUndefined();
  });

  it("is the second note the question played, and rings longer", () => {
    for (const direction of ["ascending", "descending"] as const) {
      const question = { ...sixth, direction };
      expect(landingEvents(question)[0]?.note).toBe(
        melodicEvents(question)[1]?.note,
      );
    }
    expect(LANDING_DURATION).toBeGreaterThan(SECOND_NOTE_DURATION);
  });

  it("is what questionEvents and sequenceEvents play for a landing", () => {
    expect(questionEvents(sixth, "landing")).toEqual(landingEvents(sixth));
    expect(sequenceEvents([sixth], undefined, "landing")).toEqual({
      events: landingEvents(sixth),
      parts: [{ question: sixth, start: 0, end: LANDING_DURATION }],
    });
  });
});

describe("keySteps", () => {
  const up = {
    root: "C4",
    top: "E4",
    interval: "3M",
    direction: "ascending",
  } as const;
  const C4 = { note: "C4", midi: 60 };
  const E4 = { note: "E4", midi: 64 };

  it("lights each key as its note starts, in the order heard, going up", () => {
    const { parts } = sequenceEvents([up]);
    expect(keySteps(parts)).toEqual([
      { time: 0, notes: [C4] },
      { time: NOTE_SPACING, notes: [C4, E4] },
      { time: NOTE_SPACING + SECOND_NOTE_DURATION, notes: null },
    ]);
  });

  it("lights the top note first going down", () => {
    const { parts } = sequenceEvents([{ ...up, direction: "descending" }]);
    expect(keySteps(parts).map((step) => step.notes)).toEqual([
      [E4],
      [E4, C4],
      null,
    ]);
  });

  it("lights both keys at once for notes played together", () => {
    const { parts } = sequenceEvents([{ ...up, direction: "harmonic" }]);
    expect(keySteps(parts)).toEqual([
      { time: 0, notes: [C4, E4] },
      { time: HARMONIC_DURATION, notes: null },
    ]);
  });

  it("shows a comparison's intervals one at a time, the chosen one first", () => {
    const asked = { ...up, top: "F4", interval: "4P" } as const;
    const { parts } = sequenceEvents(comparison(asked, "3M"));
    const second = parts[1]?.start ?? NaN;
    expect(keySteps(parts)).toEqual([
      { time: 0, notes: [C4] },
      { time: NOTE_SPACING, notes: [C4, E4] },
      // Dark in the pause, so the two never run together.
      { time: parts[0]?.end, notes: [] },
      { time: second, notes: [C4] },
      { time: second + NOTE_SPACING, notes: [C4, { note: "F4", midi: 65 }] },
      { time: parts[1]?.end, notes: null },
    ]);
    expect(second).toBe((parts[0]?.end ?? NaN) + COMPARE_PAUSE);
  });

  it("changes the keys exactly when the notes start", () => {
    const { events, parts } = sequenceEvents([
      up,
      { ...up, direction: "descending" },
    ]);
    const lit = keySteps(parts).filter((step) => step.notes?.length);
    expect(lit.map((step) => step.time)).toEqual(events.map((e) => e.time));
  });
});
