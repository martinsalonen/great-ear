import { describe, expect, it } from "vitest";
import { Note } from "tonal";
import {
  CHORD_SPACING,
  CHORD_VELOCITY,
  LAST_CHORD_DURATION,
  NOTE_DURATION,
  NOTE_START,
  EIGHTH,
  LAST_STEP_DURATION,
  QUARTER,
  cadenceEvents,
  comparisonPlayback,
  questionEvents,
  resolutionPlayback,
  rightAnswerPlayback,
  shownName,
} from "./degreeSchedule";
import { VOICINGS, placeNote, type DegreeQuestion } from "./degrees";
import { TONICS } from "./intervals";

const question: DegreeQuestion = {
  tonic: "C",
  place: { degree: 7, octave: 0 },
  note: "B4",
  voicing: 0,
};

/** The chords of a cadence, as note names, lowest first. */
function chords(events: ReturnType<typeof cadenceEvents>): string[][] {
  const times = [...new Set(events.map((e) => e.time))];
  return times.map((time) =>
    events
      .filter((e) => e.time === time)
      .sort((a, b) => a.midi - b.midi)
      .map((e) => e.note),
  );
}

describe("cadenceEvents", () => {
  it("plays I–IV–V7–I in C, with the bass an octave below", () => {
    expect(chords(cadenceEvents(question))).toEqual([
      ["C3", "C4", "E4", "G4"],
      ["F3", "C4", "F4", "A4"],
      ["G3", "B3", "F4", "G4"],
      ["C3", "C4", "E4", "G4"],
    ]);
  });

  it("puts so, do or mi on top, depending on the voicing", () => {
    const tops = VOICINGS.map((voicing) =>
      Note.pitchClass(
        chords(cadenceEvents({ tonic: "C", voicing }))[3]?.at(-1) ?? "",
      ),
    );
    expect(tops).toEqual(["G", "C", "E"]);
  });

  it("spells every chord for the key, in all 12 keys and voicings", () => {
    for (const tonic of TONICS) {
      for (const voicing of VOICINGS) {
        const [one, four, five, last] = chords(
          cadenceEvents({ tonic, voicing }),
        ).map((chord) => new Set(chord.map((n) => Note.pitchClass(n))));
        const degree = (d: 1 | 2 | 3 | 4 | 5 | 6 | 7) =>
          Note.pitchClass(placeNote(tonic, { degree: d, octave: 0 }));
        expect(one).toEqual(new Set([degree(1), degree(3), degree(5)]));
        expect(four).toEqual(new Set([degree(4), degree(6), degree(1)]));
        // V7 without its 5th: so, ti and fa.
        expect(five).toEqual(new Set([degree(5), degree(7), degree(4)]));
        expect(last).toEqual(one);
      }
    }
  });

  it("moves the upper voices by small steps, as a pianist would", () => {
    for (const tonic of TONICS) {
      for (const voicing of VOICINGS) {
        const upper = chords(cadenceEvents({ tonic, voicing })).map((chord) =>
          chord.slice(1).map((n) => Note.midi(n) ?? 0),
        );
        for (let i = 1; i < upper.length; i++) {
          upper[i]?.forEach((midi, voice) => {
            const before = upper[i - 1]?.[voice] ?? midi;
            expect(Math.abs(midi - before)).toBeLessThanOrEqual(2);
          });
        }
      }
    }
  });

  it("times the chords evenly, softer than a single note, the last longest", () => {
    const events = cadenceEvents(question);
    expect([...new Set(events.map((e) => e.time))]).toEqual([
      0,
      CHORD_SPACING,
      2 * CHORD_SPACING,
      3 * CHORD_SPACING,
    ]);
    expect(events.every((e) => e.velocity === CHORD_VELOCITY)).toBe(true);
    expect(events.at(-1)?.duration).toBe(LAST_CHORD_DURATION);
  });
});

describe("questionEvents", () => {
  it("plays the note after the cadence", () => {
    const events = questionEvents(question, true);
    expect(events.at(-1)).toEqual({
      note: "B4",
      midi: 71,
      time: NOTE_START,
      duration: NOTE_DURATION,
    });
    // After the last chord has ended.
    const chordsEnd = Math.max(
      ...events.slice(0, -1).map((e) => e.time + e.duration),
    );
    expect(NOTE_START).toBeGreaterThan(chordsEnd);
  });

  it("starts the note about 3.3 s in", () => {
    expect(NOTE_START).toBeCloseTo(3.3);
  });

  it("plays the note alone when the key is already set", () => {
    expect(questionEvents(question, false)).toEqual([
      { note: "B4", midi: 71, time: 0, duration: NOTE_DURATION },
    ]);
  });
});

describe("resolutionPlayback", () => {
  it("plays ti to do, and shows each note while it sounds", () => {
    const { events, shown } = resolutionPlayback("C", question.place);
    expect(events.map((e) => [e.note, e.time])).toEqual([
      ["B4", 0],
      ["C5", QUARTER],
    ]);
    expect(shown.map((s) => [s.midi, shownName(s), s.start])).toEqual([
      [71, "ti", 0],
      [72, "do", QUARTER],
    ]);
    shown.forEach((s, i) => {
      expect(s.end).toBe((events[i]?.time ?? 0) + (events[i]?.duration ?? 0));
    });
  });

  it("plays a longer path as a quarter note, then eighth notes to do", () => {
    // So la ti do: so for a beat, then la, ti and do half a beat apart.
    const { events } = resolutionPlayback("C", { degree: 5, octave: 0 });
    expect(events.map((e) => [e.note, e.time])).toEqual([
      ["G4", 0],
      ["A4", QUARTER],
      ["B4", QUARTER + EIGHTH],
      ["C5", QUARTER + 2 * EIGHTH],
    ]);
    // Each note within its beat, the do left to ring.
    expect(events[0]?.duration).toBeLessThan(QUARTER);
    expect(events[1]?.duration).toBeLessThan(EIGHTH);
    expect(events.at(-1)?.duration).toBe(LAST_STEP_DURATION);
  });

  it("plays fa mi re do the same way, down", () => {
    const { events } = resolutionPlayback("C", { degree: 4, octave: 0 });
    expect(events.map((e) => e.time)).toEqual([
      0,
      QUARTER,
      QUARTER + EIGHTH,
      QUARTER + 2 * EIGHTH,
    ]);
  });

  it("spells the steps for the key", () => {
    const { events } = resolutionPlayback("F#", { degree: 7, octave: 0 });
    expect(events.map((e) => e.note)).toEqual(["E#5", "F#5"]);
  });
});

describe("rightAnswerPlayback", () => {
  it("plays the note named as a quarter note, then its path", () => {
    const { events, shown } = rightAnswerPlayback(
      "C",
      { degree: 5, octave: 0 },
      true,
    );
    expect(events.map((e) => [e.note, e.time])).toEqual([
      ["G4", 0],
      ["G4", QUARTER],
      ["A4", 2 * QUARTER],
      ["B4", 2 * QUARTER + EIGHTH],
      ["C5", 2 * QUARTER + 2 * EIGHTH],
    ]);
    // Held until the path starts on the same note, not cut off.
    expect(events[0]?.duration).toBe(QUARTER);
    expect(shown.map((s) => shownName(s))).toEqual([
      "so",
      "so",
      "la",
      "ti",
      "do",
    ]);
  });

  it("plays do, then do again, already home", () => {
    const { events } = rightAnswerPlayback("C", { degree: 1, octave: 0 }, true);
    expect(events.map((e) => [e.note, e.time])).toEqual([
      ["C4", 0],
      ["C4", QUARTER],
    ]);
  });

  it("plays only the note named when the path is off", () => {
    const { events } = rightAnswerPlayback(
      "C",
      { degree: 7, octave: 0 },
      false,
    );
    expect(events.map((e) => [e.note, e.time])).toEqual([["B4", 0]]);
  });
});

describe("comparisonPlayback", () => {
  it("plays the path of the degree chosen, then of the note heard", () => {
    // Heard ti (B4), chose do: do is played where it's nearest, C5.
    const { events, shown, chosenSteps } = comparisonPlayback(question, 1);
    expect(events.map((e) => e.note)).toEqual(["C5", "B4", "C5"]);
    expect(shown.map((s) => shownName(s))).toEqual(["do", "ti", "do"]);
    expect(chosenSteps).toBe(1);
    // Side by side, with a pause between them.
    expect(shown[1]?.start).toBeGreaterThan(shown[0]?.end ?? Infinity);
  });

  it("plays no chords: the key is already set", () => {
    const { events } = comparisonPlayback(question, 3);
    expect(events.some((e) => e.velocity === CHORD_VELOCITY)).toBe(false);
    expect(events[0]?.time).toBe(0);
  });

  it("plays a longer choice's whole path first", () => {
    // Heard ti (B4), chose mi: mi re do from E4, then ti do.
    const { shown, chosenSteps } = comparisonPlayback(question, 3);
    expect(shown.map((s) => shownName(s))).toEqual([
      "mi",
      "re",
      "do",
      "ti",
      "do",
    ]);
    expect(chosenSteps).toBe(3);
  });
});
