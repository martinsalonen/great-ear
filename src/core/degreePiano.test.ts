import { it, expect } from "vitest";
import { TONICS } from "./intervals";
import { degreeAt, pianoTonic } from "./degreePiano";
import {
  DEGREE_SCALES,
  SCALE_DEGREES,
  REGISTERS,
  degreeQuestion,
  keyTonic,
  midiOf,
} from "./degrees";
import { answeredNotes } from "./degreeSchedule";

it("keeps the listening piano independent of the question and fits every path after grading", () => {
  for (const root of TONICS)
    for (const register of REGISTERS)
      for (const scale of DEGREE_SCALES) {
        const tonic = keyTonic(root, scale);
        const degrees = SCALE_DEGREES[scale];
        const starts = new Set<number>();
        for (const degree of degrees) {
          const q = degreeQuestion(
            tonic,
            [degree],
            () => 0,
            undefined,
            scale,
            register,
          );
          starts.add(pianoTonic(q, false));
          const base = pianoTonic(q, true);
          expect(degreeAt(midiOf(q.note) - base, degrees)).toBe(degree);
          expect(
            answeredNotes(q).every((m) => m >= base && m <= base + 12),
          ).toBe(true);
        }
        expect(starts.size).toBe(1);
      }
});
it("offers both Dos only when active and rejects extra edge keys", () => {
  expect(
    [-1, 0, 1, 4, 12, 13].map((offset) => degreeAt(offset, [1, 3, 5])),
  ).toEqual([undefined, 1, undefined, 3, 1, undefined]);
  expect(degreeAt(12, [3, 5])).toBeUndefined();
});
