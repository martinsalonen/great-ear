import { describe, expect, it } from "vitest";
import { Note } from "tonal";
import {
  PEDAL,
  answeredNotes,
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
  hearPlayback,
  introPlayback,
  questionEvents,
  resolutionPlayback,
  rightAnswerPlayback,
  shownName,
} from "./degreeSchedule";
import {
  ALL_DEGREES,
  DEGREE_SCALES,
  REGISTERS,
  SCALE_DEGREES,
  VOICINGS,
  degreeNumber,
  isMinorScale,
  keyRange,
  keyTonic,
  midiOf,
  placeNote,
  questionPlace,
  semitones,
  type Degree,
  type DegreeQuestion,
  type DegreeScale,
} from "./degrees";
import { TONICS } from "./intervals";

/** For tests that go through every key and group: CI's runners are shared
 * and can be ten times slower than a laptop, past the 5 s default (#184). */
const EXHAUSTIVE_TIMEOUT = 20_000;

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
    // Heard ti (B4), chose do: do is played as tapping it plays it, in
    // B4's octave of the key, C4 (#32).
    const { events, shown, chosenSteps } = comparisonPlayback(question, 1);
    expect(events.map((e) => e.note)).toEqual(["C4", "B4", "C5"]);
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

  it("plays the choice just as tapping it does, in every group (#32)", () => {
    for (const scale of DEGREE_SCALES) {
      for (const register of REGISTERS) {
        for (const asked of SCALE_DEGREES[scale]) {
          const place = questionPlace("Db", asked, register);
          const heard: DegreeQuestion = {
            tonic: "Db",
            place,
            note: placeNote("Db", place),
            voicing: 0,
            scale,
            register,
          };
          for (const chosen of SCALE_DEGREES[scale]) {
            if (chosen === asked) continue;
            const tapped = hearPlayback(heard, chosen);
            const { events, shown, chosenSteps } = comparisonPlayback(
              heard,
              chosen,
            );
            expect(chosenSteps).toBe(tapped.shown.length);
            expect(events.slice(0, tapped.events.length)).toEqual(
              tapped.events,
            );
            expect(shown.slice(0, chosenSteps)).toEqual(tapped.shown);
          }
        }
      }
    }
  });
});

// --- Every scale group's chords (#155) --------------------------------

describe("cadenceEvents in every group", () => {
  /** Each chord's notes as degrees of the key, bass first. */
  function chordDegrees(scale: DegreeScale, tonic = "C"): Degree[][] {
    const key = keyTonic(tonic, scale);
    const byChroma = new Map(
      ALL_DEGREES.filter((d) => d !== "#4" || scale === "lydian")
        .filter((d) => d !== "b5" || scale !== "lydian")
        .map((d) => [Note.chroma(placeNote(key, { degree: d, octave: 0 })), d]),
    );
    return chords(cadenceEvents({ tonic: key, voicing: 0, scale })).map(
      (chord) => chord.map((n) => byChroma.get(Note.chroma(n)) ?? 1),
    );
  }

  it("plays each group's progression", () => {
    const upper = (scale: DegreeScale) =>
      chordDegrees(scale).map((chord) => new Set(chord.slice(1)));
    const set = (...degrees: Degree[]) => new Set(degrees);
    expect(upper("minor")).toEqual([
      set(1, "b3", 5),
      set(4, "b6", 1),
      set(7, 4, 5),
      set(1, "b3", 5),
    ]);
    expect(upper("melodic-minor")[1]).toEqual(set(4, 6, 1));
    expect(upper("mixolydian")).toEqual([
      set(1, 3, 5),
      set("b7", 2, 4),
      set(4, 6, 1),
      set(1, 3, 5),
    ]);
    expect(upper("dorian")).toEqual([
      set(1, "b3", 5),
      set(4, 6, 1),
      set(1, "b3", 5),
    ]);
    expect(upper("lydian")).toEqual([
      set(1, 3, 5),
      set(2, "#4", 6),
      set(1, 3, 5),
    ]);
    expect(upper("phrygian")).toEqual([
      set(1, "b3", 5),
      set("b2", 4, "b6"),
      set("b7", "b2", 4),
      set(1, "b3", 5),
    ]);
    for (const scale of ["chromatic", "major-pentatonic"] as const) {
      expect(upper(scale)).toEqual(upper("major"));
    }
    for (const scale of [
      "harmonic-minor",
      "minor-pentatonic",
      "blues",
    ] as const) {
      expect(upper(scale)).toEqual(upper("minor"));
    }
  });

  it("holds do in the bass under every chord of the modes", () => {
    for (const scale of DEGREE_SCALES) {
      const bass = chordDegrees(scale).map((chord) => chord[0]);
      const modal = ["dorian", "phrygian", "lydian", "mixolydian"].includes(
        scale,
      );
      expect(PEDAL.has(scale)).toBe(modal);
      if (modal) expect(new Set(bass)).toEqual(new Set([1]));
      else expect(bass).toEqual([1, 4, 5, 1]);
    }
  });

  it("never plays another version of an answer, but the minor V7's ti", () => {
    for (const scale of DEGREE_SCALES) {
      const answers = SCALE_DEGREES[scale];
      for (const tonic of TONICS) {
        for (const chord of chordDegrees(scale, tonic)) {
          for (const degree of chord) {
            const clash =
              !answers.includes(degree) &&
              answers.some(
                (a) =>
                  a !== degree &&
                  semitones(a) !== semitones(degree) &&
                  degreeNumber(a) === degreeNumber(degree),
              );
            const leadingNote = degree === 7 && isMinorScale(scale);
            expect(
              clash && !leadingNote,
              `${degree} in ${tonic} ${scale}`,
            ).toBe(false);
          }
        }
      }
    }
  });

  it("lasts five beats in every group, so the note comes at one moment", () => {
    for (const scale of DEGREE_SCALES) {
      const events = cadenceEvents({ tonic: "C", voicing: 1, scale });
      const end = Math.max(...events.map((e) => e.time + e.duration));
      expect(end).toBeCloseTo(3 * CHORD_SPACING + LAST_CHORD_DURATION);
      expect(Math.max(...events.map((e) => e.time))).toBeCloseTo(
        3 * CHORD_SPACING,
      );
    }
    expect([
      ...new Set(
        cadenceEvents({ tonic: "C", voicing: 0, scale: "dorian" }).map(
          (e) => e.time,
        ),
      ),
    ]).toEqual([0, CHORD_SPACING, 3 * CHORD_SPACING]);
  });

  it("moves the upper voices by small steps, in every group and key", () => {
    for (const scale of DEGREE_SCALES) {
      for (const tonic of TONICS) {
        for (const voicing of VOICINGS) {
          const upper = chords(
            cadenceEvents({ tonic: keyTonic(tonic, scale), voicing, scale }),
          ).map((chord) => chord.slice(1).map((n) => Note.midi(n) ?? 0));
          for (let i = 1; i < upper.length; i++) {
            upper[i]?.forEach((midi, voice) => {
              const before = upper[i - 1]?.[voice] ?? midi;
              expect(Math.abs(midi - before)).toBeLessThanOrEqual(2);
            });
          }
        }
      }
    }
  });
});

describe("paths in other groups", () => {
  it("follow the question's group", () => {
    const minor: DegreeQuestion = {
      tonic: "A",
      place: { degree: "b6", octave: 0 },
      note: "F4",
      voicing: 0,
      scale: "minor",
    };
    const names = (playback: { events: { note: string }[] }) =>
      playback.events.map((e) => e.note);
    expect(names(resolutionPlayback("A", minor.place, "minor"))).toEqual([
      "F4",
      "G4",
      "A4",
    ]);
    expect(names(rightAnswerPlayback("A", minor.place, true, "minor"))).toEqual(
      ["F4", "F4", "G4", "A4"],
    );
    const compared = comparisonPlayback(minor, "b7");
    expect(names(compared).slice(compared.chosenSteps)).toEqual([
      "F4",
      "G4",
      "A4",
    ]);
    expect(shownName({ degree: "b6" })).toBe("le");
  });
});

describe("introPlayback (#156)", () => {
  it("plays the chords, then the degree and its path to do", () => {
    const question = { tonic: "C", voicing: 0, scale: "major" } as const;
    const { events, shown } = introPlayback(question, 4);
    const after = events.filter((e) => e.time >= NOTE_START);
    expect(after.map((e) => e.note)).toEqual(["F4", "F4", "E4", "D4", "C4"]);
    // Timed as the reply to a right answer, from the note's moment.
    const reply = rightAnswerPlayback("C", { degree: 4, octave: 0 }, true);
    expect(after.map((e) => e.time)).toEqual(
      reply.events.map((e) => e.time + NOTE_START),
    );
    expect(events.filter((e) => e.time < NOTE_START)).toEqual(
      cadenceEvents(question),
    );
    expect(shown.map((s) => s.degree)).toEqual([4, 4, 3, 2, 1]);
    expect(shown[0]?.start).toBe(NOTE_START);
  });

  it("follows the group, in the question's octave", () => {
    const low = introPlayback(
      { tonic: "C", voicing: 1, scale: "major", register: "low" },
      7,
    );
    expect(
      low.events.filter((e) => e.time >= NOTE_START).map((e) => e.note),
    ).toEqual(["B2", "B2", "C3"]);
    const minor = introPlayback(
      { tonic: "A", voicing: 0, scale: "minor" },
      "b6",
    );
    expect(
      minor.events.filter((e) => e.time >= NOTE_START).map((e) => e.note),
    ).toEqual(["F4", "F4", "G4", "A4"]);
  });
});

describe("hearPlayback (#179)", () => {
  /** E♭ minor, middle octave, asked re (F4): the issue's example. */
  const eFlatMinor: DegreeQuestion = {
    tonic: "Eb",
    place: { degree: 2, octave: 0 },
    note: "F4",
    voicing: 0,
    scale: "minor",
    register: "middle",
  };
  const notes = (playback: { events: { note: string }[] }) =>
    playback.events.map((e) => e.note);

  it("starts every degree tried in the asked note's octave, do up to te", () => {
    const first = SCALE_DEGREES.minor.map(
      (degree) => notes(hearPlayback(eFlatMinor, degree))[0],
    );
    expect(first).toEqual(["Eb4", "F4", "Gb4", "Ab4", "Bb4", "Cb5", "Db5"]);
  });

  it("plays le and te up to the do above, not from the octave below", () => {
    expect(notes(hearPlayback(eFlatMinor, "b6"))).toEqual([
      "Cb5",
      "Db5",
      "Eb5",
    ]);
    expect(notes(hearPlayback(eFlatMinor, "b7"))).toEqual(["Db5", "Eb5"]);
  });

  it("plays the degree asked from the note itself", () => {
    expect(notes(hearPlayback(eFlatMinor, 2))).toEqual(["F4", "Eb4"]);
  });

  it("moves the others down with an asked note below do", () => {
    // Le in E♭ is C♭4, in the octave below do (E♭4).
    const askedLe: DegreeQuestion = {
      ...eFlatMinor,
      place: { degree: "b6", octave: -1 },
      note: "Cb4",
    };
    expect(notes(hearPlayback(askedLe, "b6"))).toEqual(["Cb4", "Db4", "Eb4"]);
    expect(notes(hearPlayback(askedLe, 2))).toEqual(["F3", "Eb3"]);
    expect(notes(hearPlayback(askedLe, 1))).toEqual(["Eb3"]);
  });

  it("follows the group it's given, as the page's settings do", () => {
    // Ti isn't in Minor; in Major it steps up to the do above.
    expect(notes(hearPlayback(eFlatMinor, 7, "major"))).toEqual(["D5", "Eb5"]);
  });

  // Thousands of playbacks: collected and checked once, as one expect()
  // per note is slow, with a longer limit for a busy CI runner (#184).
  it(
    "keeps one octave, within the key's range, in every key and group",
    { timeout: EXHAUSTIVE_TIMEOUT },
    () => {
      const outside: string[] = [];
      for (const scale of DEGREE_SCALES) {
        const degrees = SCALE_DEGREES[scale];
        for (const major of TONICS) {
          const tonic = keyTonic(major, scale);
          for (const register of REGISTERS) {
            const { low, high } = keyRange(tonic, register);
            for (const asked of degrees) {
              const place = questionPlace(tonic, asked, register);
              const note = placeNote(tonic, place);
              const question = {
                tonic,
                place,
                note,
                voicing: 0,
                scale,
              } as const;
              const doMidi = midiOf(
                placeNote(tonic, { degree: 1, octave: place.octave }),
              );
              for (const degree of degrees) {
                const { events } = hearPlayback(question, degree);
                const where = `${degree} after ${asked}, ${tonic} ${scale} ${register}`;
                const start = events[0]?.midi ?? NaN;
                if (!(start >= doMidi && start < doMidi + 12)) {
                  outside.push(`${where}: starts at ${start}, do is ${doMidi}`);
                }
                for (const e of events) {
                  if (!(e.midi >= low && e.midi <= high)) {
                    outside.push(`${where}: ${e.midi} not in ${low}–${high}`);
                  }
                }
              }
              expect(hearPlayback(question, asked).events[0]?.note).toBe(note);
            }
          }
        }
      }
      expect(outside).toEqual([]);
    },
  );
});

describe("comparisons in the low octave", () => {
  it("play the chosen degree in the low octave, as tapping it does (#32)", () => {
    const question: DegreeQuestion = {
      tonic: "C",
      place: { degree: 7, octave: -2 },
      note: "B2",
      voicing: 0,
      register: "low",
    };
    // Heard ti (B2), chose do: do in B2's octave of the key, C2, then ti
    // up to its do, C3.
    const played = comparisonPlayback(question, 1);
    expect(played.events[0]?.note).toBe("C2");
    expect(played.events.at(-1)?.note).toBe("C3");
  });
});

describe("answeredNotes (#29)", () => {
  it("has the path, and every degree tapped or compared on the answer", () => {
    // Heard ti (B4) in C major: its path B4 C5, and each degree from C4 to
    // B4 with its path, so C4 up to C5, the white keys only.
    expect(answeredNotes(question)).toEqual([60, 62, 64, 65, 67, 69, 71, 72]);
  });

  it("covers what Compare and the right answer's reply play", () => {
    const notes = new Set(answeredNotes(question));
    for (const chosen of SCALE_DEGREES.major) {
      for (const { midi } of comparisonPlayback(question, chosen).shown) {
        expect(notes).toContain(midi);
      }
    }
    for (const { midi } of rightAnswerPlayback("C", question.place, true)
      .shown) {
      expect(notes).toContain(midi);
    }
  });
});
