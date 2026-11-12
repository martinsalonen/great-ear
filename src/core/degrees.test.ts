import { describe, expect, it } from "vitest";
import { Note, Scale } from "tonal";
import {
  DEGREES,
  PLACES,
  STARTING_DEGREES,
  degreeLabel,
  degreeQuestion,
  keyRange,
  midiOf,
  nearestPlace,
  otherTonic,
  placeNote,
  QUESTION_HIGH,
  QUESTION_LOW,
  questionPlace,
  resolution,
  tonicNote,
  type Degree,
} from "./degrees";
import { TONICS } from "./intervals";

const fixed = (value: number) => () => value;

/** A random() that returns the given values in turn. */
function sequence(...values: number[]): () => number {
  let index = 0;
  return () => values[index++ % values.length] ?? 0;
}

describe("degreeLabel", () => {
  it("names each degree by number and movable-do syllable", () => {
    expect(DEGREES.map(degreeLabel)).toEqual([
      "1 do",
      "2 re",
      "3 mi",
      "4 fa",
      "5 so",
      "6 la",
      "7 ti",
    ]);
  });

  it("starts a first session with do, mi and so", () => {
    expect(STARTING_DEGREES).toEqual([1, 3, 5]);
  });
});

describe("tonicNote", () => {
  it("keeps the tonic between G3 and F#4", () => {
    const midis = TONICS.map((tonic) => midiOf(tonicNote(tonic)));
    expect(Math.min(...midis)).toBe(midiOf("G3"));
    expect(Math.max(...midis)).toBe(midiOf("F#4"));
    expect(tonicNote("C")).toBe("C4");
    expect(tonicNote("Bb")).toBe("Bb3");
  });
});

describe("placeNote", () => {
  it("spells each degree as the key's major scale does, in all 12 keys", () => {
    for (const tonic of TONICS) {
      const scale = Scale.get(`${tonic} major`).notes;
      const spelled = DEGREES.map((degree) =>
        Note.pitchClass(placeNote(tonic, { degree, octave: 0 })),
      );
      expect(spelled).toEqual(scale);
    }
  });

  it("spells F# major's 7th as E#, not F", () => {
    expect(placeNote("F#", { degree: 7, octave: 0 })).toBe("E#5");
  });

  it("moves notes below the tonic and to the do above", () => {
    expect(placeNote("C", { degree: 5, octave: -1 })).toBe("G3");
    expect(placeNote("C", { degree: 7, octave: -1 })).toBe("B3");
    expect(placeNote("C", { degree: 1, octave: 1 })).toBe("C5");
    expect(placeNote("G", { degree: 1, octave: 1 })).toBe("G4");
  });
});

describe("PLACES", () => {
  it("has every degree in the octave below the tonic and the one from it up", () => {
    const midis = PLACES.map((place) => midiOf(placeNote("C", place)));
    expect(PLACES[0]).toEqual({ degree: 1, octave: -1 });
    expect(PLACES.at(-1)).toEqual({ degree: 7, octave: 0 });
    expect(midis).toEqual([...midis].sort((a, b) => a - b));
    expect(new Set(midis).size).toBe(14);
    for (const degree of DEGREES) {
      expect(PLACES.filter((p) => p.degree === degree)).toHaveLength(2);
    }
  });
});

describe("keyRange", () => {
  it("spans the do an octave below the tonic to the do above it", () => {
    expect(keyRange("C")).toEqual({ low: midiOf("C3"), high: midiOf("C5") });
    for (const tonic of TONICS) {
      const { low, high } = keyRange(tonic);
      expect(high - low).toBe(24);
    }
  });

  it("holds every note of every path to do, in every key", () => {
    for (const tonic of TONICS) {
      const { low, high } = keyRange(tonic);
      for (const place of PLACES) {
        for (const step of resolution(place)) {
          const midi = midiOf(placeNote(tonic, step));
          expect(midi).toBeGreaterThanOrEqual(low);
          expect(midi).toBeLessThanOrEqual(high);
        }
      }
    }
  });
});

describe("degreeQuestion", () => {
  it("asks one of the given degrees, spelled in the key", () => {
    const question = degreeQuestion("D", [1, 3, 5], fixed(0.5));
    expect([1, 3, 5]).toContain(question.place.degree);
    expect(question.tonic).toBe("D");
    expect(question.note).toBe(placeNote("D", question.place));
  });

  it("asks every note in the same octave, G3 to F#4, whatever the key", () => {
    for (const tonic of TONICS) {
      for (const degree of DEGREES) {
        const midi = midiOf(placeNote(tonic, questionPlace(tonic, degree)));
        expect(midi).toBeGreaterThanOrEqual(midiOf(QUESTION_LOW));
        expect(midi).toBeLessThanOrEqual(midiOf(QUESTION_HIGH));
      }
    }
    const question = degreeQuestion("Bb", [5, 7], fixed(0));
    expect(question.place).toEqual(questionPlace("Bb", 5));
  });

  it("can give any degree any note of that octave, so height tells nothing", () => {
    for (const degree of DEGREES) {
      const midis = new Set(
        TONICS.map((tonic) =>
          midiOf(placeNote(tonic, questionPlace(tonic, degree))),
        ),
      );
      expect(midis.size).toBe(12);
    }
  });

  it("puts a degree above the tonic in some keys and below it in others", () => {
    for (const degree of [3, 5] as const) {
      const octaves = new Set(
        TONICS.map((tonic) => questionPlace(tonic, degree).octave),
      );
      expect(octaves).toEqual(new Set([-1, 0]));
    }
  });

  it("picks the cadence's voicing at random", () => {
    const voicings = [0, 0.5, 0.99].map(
      (value) => degreeQuestion("C", [2, 4], sequence(0, value)).voicing,
    );
    expect(voicings).toEqual([0, 1, 2]);
  });

  it("doesn't ask the previous degree straight away, from three or more", () => {
    for (const value of [0, 0.4, 0.99]) {
      const question = degreeQuestion("C", [1, 3, 5], fixed(value), 3);
      expect(question.place.degree).not.toBe(3);
    }
  });

  it("may repeat it with only two to pick from, so it isn't a giveaway", () => {
    const question = degreeQuestion("C", [1, 3], fixed(0.99), 3);
    expect(question.place.degree).toBe(3);
  });

  it("needs degrees to ask, and a random number in [0, 1)", () => {
    expect(() => degreeQuestion("C", [])).toThrow(RangeError);
    expect(() => degreeQuestion("C", [1, 3], fixed(1))).toThrow(RangeError);
  });
});

describe("otherTonic", () => {
  it("never picks the current key", () => {
    for (const value of [0, 0.5, 0.99]) {
      expect(otherTonic("C", fixed(value))).not.toBe("C");
    }
    expect(TONICS).toContain(otherTonic(undefined, fixed(0.3)));
  });
});

describe("resolution", () => {
  const degreesOf = (degree: Degree, octave: -1 | 0 | 1 = 0) =>
    resolution({ degree, octave }).map(
      ({ degree: d, octave: o }) => `${d}${o === 0 ? "" : o > 0 ? "'" : ","}`,
    );

  it("steps re, mi and fa down to do", () => {
    expect(degreesOf(2)).toEqual(["2", "1"]);
    expect(degreesOf(3)).toEqual(["3", "2", "1"]);
    expect(degreesOf(4)).toEqual(["4", "3", "2", "1"]);
  });

  it("steps so, la and ti up to the do above", () => {
    expect(degreesOf(5)).toEqual(["5", "6", "7", "1'"]);
    expect(degreesOf(6)).toEqual(["6", "7", "1'"]);
    expect(degreesOf(7)).toEqual(["7", "1'"]);
  });

  it("steps so, la and ti below the tonic up to the tonic", () => {
    expect(degreesOf(5, -1)).toEqual(["5,", "6,", "7,", "1"]);
    expect(degreesOf(7, -1)).toEqual(["7,", "1"]);
  });

  it("leaves a do where it is", () => {
    expect(degreesOf(1)).toEqual(["1"]);
    expect(degreesOf(1, 1)).toEqual(["1'"]);
  });

  it("moves one scale step at a time, never by more than a whole tone", () => {
    for (const tonic of TONICS) {
      for (const place of PLACES) {
        const midis = resolution(place).map((p) => midiOf(placeNote(tonic, p)));
        for (let i = 1; i < midis.length; i++) {
          const step = Math.abs((midis[i] ?? 0) - (midis[i - 1] ?? 0));
          expect([1, 2]).toContain(step);
        }
      }
    }
  });
});

describe("nearestPlace", () => {
  it("can play a chosen do in the octave above, a semitone from ti", () => {
    expect(nearestPlace("C", 1, midiOf("B4"))).toEqual({
      degree: 1,
      octave: 1,
    });
  });

  it("plays a chosen degree where it's nearest the note asked", () => {
    // In C: ti asked as B3 (below); do chosen is C4, not C5.
    expect(nearestPlace("C", 1, midiOf("B3"))).toEqual({
      degree: 1,
      octave: 0,
    });
    // la asked as A4; so chosen is G4, not G3.
    expect(nearestPlace("C", 5, midiOf("A4"))).toEqual({
      degree: 5,
      octave: 0,
    });
    // re has one place only.
    expect(nearestPlace("C", 2, midiOf("B4"))).toEqual({
      degree: 2,
      octave: 0,
    });
  });
});
