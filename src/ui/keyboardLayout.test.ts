import { describe, expect, it } from "vitest";
import { answeredNotes, introPlayback } from "../core/degreeSchedule";
import {
  DEGREE_SCALES,
  REGISTERS,
  SCALE_DEGREES,
  keyTonic,
  placeNote,
  questionPlace,
} from "../core/degrees";
import { ALL_INTERVALS, TONICS } from "../core/intervals";
import {
  CHORD_GROUPS,
  CHORD_OCTAVES,
  GROUP_QUALITIES,
  INVERSIONS,
  lowestNote,
  midiOf,
  questionNotes,
} from "../core/chords";
import { Interval } from "tonal";
import { WHITE_KEYS, isWhite, keysFrom } from "./keyboardLayout";

/** Whether every note is on the keyboard drawn from the lowest. */
function allShown(notes: readonly number[]): boolean {
  const { whites, blacks } = keysFrom(Math.min(...notes));
  const shown = new Set([...whites, ...blacks]);
  return whites.length === WHITE_KEYS && notes.every((n) => shown.has(n));
}

describe("keysFrom", () => {
  it("draws white keys from the one at or below the lowest note", () => {
    const { whites, blacks } = keysFrom(60, 3); // C4: C, D, E
    expect(whites).toEqual([60, 62, 64]);
    expect(blacks).toEqual([61, 63]);
    expect(keysFrom(61, 2).whites).toEqual([60, 62]); // C#4 starts on C4
  });

  it("shows every interval up to a major 9th from any root (#29)", () => {
    const largest = Math.max(
      ...ALL_INTERVALS.map(({ name }) => Interval.semitones(name) ?? NaN),
    );
    // A major 9th, the first compound interval planned (#4), and more
    // than any interval asked today.
    expect(largest).toBeLessThanOrEqual(14);
    // Roots from C2 to B4 (OCTAVES), and every note up to 14 semitones.
    for (let root = 36; root <= 71; root++) {
      const notes = Array.from({ length: 15 }, (_, i) => root + i);
      expect(allShown(notes), `root ${root}`).toBe(true);
    }
  });

  it("shows every note an answered scale degree can play (#29)", () => {
    for (const scale of DEGREE_SCALES) {
      for (const tonic of new Set(
        TONICS.flatMap((t) => [t, keyTonic(t, scale)]),
      )) {
        for (const register of REGISTERS) {
          for (const degree of SCALE_DEGREES[scale]) {
            const place = questionPlace(tonic, degree, register);
            const question = {
              tonic,
              place,
              note: placeNote(tonic, place),
              voicing: 0,
              scale,
              register,
            } as const;
            const at = `${scale} ${tonic} ${register} ${degree}`;
            expect(allShown(answeredNotes(question)), at).toBe(true);
            // A degree's introduction, too (#156).
            const intro = introPlayback(question, degree).shown;
            expect(allShown(intro.map((s) => s.midi)), `intro ${at}`).toBe(
              true,
            );
          }
        }
      }
    }
  });

  it("shows every chord an answered chord question can play (#23)", () => {
    // Every group's qualities, in every root, octave, inversion and
    // placement: the chord asked, those compared and those tapped.
    for (const group of CHORD_GROUPS) {
      const qualities = GROUP_QUALITIES[group];
      for (const root of TONICS) {
        for (const octave of CHORD_OCTAVES) {
          for (const inversion of INVERSIONS) {
            for (const shift of [0, -1] as const) {
              for (const quality of qualities) {
                const question = {
                  root,
                  octave,
                  quality,
                  inversion,
                  shift,
                  sound: "together",
                } as const;
                const { whites, blacks } = keysFrom(
                  lowestNote(question, qualities),
                );
                const shown = new Set([...whites, ...blacks]);
                const notes = qualities.flatMap((q) =>
                  questionNotes(question, q).map(midiOf),
                );
                const at = `${group} ${root}${octave} ${inversion} ${shift} ${quality}`;
                expect(
                  notes.every((n) => shown.has(n)),
                  at,
                ).toBe(true);
              }
            }
          }
        }
      }
    }
  });

  it("knows the white keys", () => {
    expect([60, 61, 62, 63, 64, 65].map(isWhite)).toEqual([
      true,
      false,
      true,
      false,
      true,
      true,
    ]);
  });
});
